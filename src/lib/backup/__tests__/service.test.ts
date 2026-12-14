import { describe, it, expect, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import {
  createSystemBackup,
  resolveBackupPlan,
  selectBackupChainObjectsToPrune,
  restoreSystemBackup,
} from "../service";
import { packEncryptedBackup } from "../bundle";

describe("Monthly Full + Daily Differential Backup & Restore Service (SAM Phase 2 — T-018)", () => {
  const key = crypto.randomBytes(32).toString("hex");
  const origKey = process.env.BACKUP_ENCRYPTION_KEY;

  beforeEach(() => {
    process.env.BACKUP_ENCRYPTION_KEY = key;
  });

  afterEach(() => {
    if (origKey !== undefined) process.env.BACKUP_ENCRYPTION_KEY = origKey;
    else delete process.env.BACKUP_ENCRYPTION_KEY;
  });

  it("forces Full on 1st of month or when no monthly Full baseline exists, else Differential", () => {
    const day1 = resolveBackupPlan({
      existingObjectNames: [],
      now: new Date("2026-12-01T18:00:00Z"),
    });
    expect(day1.backupType).toBe("full");

    const day3NoBase = resolveBackupPlan({
      existingObjectNames: ["backup-full-2026-11-01T18-00-00Z_11111111.talaan.enc"],
      now: new Date("2026-12-03T18:00:00Z"),
    });
    expect(day3NoBase.backupType).toBe("full");

    const day3WithBase = resolveBackupPlan({
      existingObjectNames: [
        "backup-full-2026-12-01T18-00-00Z_aaaa1111.talaan.enc",
        "backup-diff-2026-12-02T18-00-00Z_bbbb2222.talaan.enc",
      ],
      now: new Date("2026-12-03T18:00:00Z"),
    });
    expect(day3WithBase.backupType).toBe("differential");
    expect(day3WithBase.baseBackupAt).toBe("2026-12-01T18:00:00.000Z");
  });

  it("prunes only expired monthly chains and protects active Full baselines", () => {
    const objects = [
      // Expired chain (> 60 days old relative to 2026-12-20)
      "backup-full-2026-09-01T18-00-00Z_11111111.talaan.enc",
      "backup-diff-2026-09-15T18-00-00Z_22222222.talaan.enc",
      // Older chain kept as part of last 2 monthly chains (2026-11)
      "backup-full-2026-11-01T18-00-00Z_33333333.talaan.enc",
      "backup-diff-2026-11-28T18-00-00Z_44444444.talaan.enc",
      // Current month chain (2026-12)
      "backup-full-2026-12-01T18-00-00Z_55555555.talaan.enc",
      "backup-diff-2026-12-20T18-00-00Z_66666666.talaan.enc",
    ];

    const toDelete = selectBackupChainObjectsToPrune(
      objects,
      60,
      new Date("2026-12-20T18:00:00Z")
    );

    expect(toDelete).toEqual([
      "backup-full-2026-09-01T18-00-00Z_11111111.talaan.enc",
      "backup-diff-2026-09-15T18-00-00Z_22222222.talaan.enc",
    ]);
  });

  it("executes dry-run verification without touching DB or Storage, and rejects mismatched Full+Diff chain", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const baseTables = {
      stores: [
        {
          id: storeId,
          owner_id: "22222222-2222-4222-8222-222222222222",
          name: "Store A",
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
      customers: [],
      pages: [],
      entries: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          page_id: null,
          store_id: storeId,
          customer_id: null,
          extracted_customer_name: null,
          item: "Ice",
          quantity: 1,
          unit_price: 5,
          amount: 5,
          entry_type: "cash_sale" as const,
          line_discrepancy: false,
          confidence: 1,
          needs_review: false,
          confirmed_by_user: true,
          created_at: "2026-12-01T01:00:00Z",
        },
      ],
      reminders: [],
      audit_logs: [],
    };

    const full = packEncryptedBackup({
      backupType: "full",
      includeStorage: true,
      tables: baseTables,
      storageObjects: [
        {
          path: `${storeId}/p1.enc`,
          content_type: "application/octet-stream",
          base64_data: Buffer.from("p1").toString("base64"),
        },
      ],
    });

    const diff = packEncryptedBackup({
      backupType: "differential",
      baseBackupId: full.manifest.backup_id,
      baseBackupAt: full.manifest.created_at,
      includeStorage: true,
      tables: baseTables,
      storageObjects: [
        {
          path: `${storeId}/p2.enc`,
          content_type: "application/octet-stream",
          base64_data: Buffer.from("p2").toString("base64"),
        },
      ],
    });

    let writeCalled = false;
    const mockAdmin = {
      from: () => {
        writeCalled = true;
        throw new Error("Should not touch DB during dryRun");
      },
      storage: {
        from: () => {
          writeCalled = true;
          throw new Error("Should not touch Storage during dryRun");
        },
      },
    };

    const dryResult = await restoreSystemBackup({
      admin: mockAdmin as never,
      archives: [full.archive, diff.archive],
      dryRun: true,
    });

    expect(writeCalled).toBe(false);
    expect(dryResult.dryRun).toBe(true);
    expect(dryResult.verified).toBe(true);
    expect(dryResult.totalStorageObjects).toBe(2);
    expect(dryResult.ledgerChecksum.confirmed_cash_centavos).toBe(500);

    // Mismatched diff referencing a different full backup must fail closed
    const badDiff = packEncryptedBackup({
      backupType: "differential",
      baseBackupId: "99999999-9999-4999-8999-999999999999",
      baseBackupAt: full.manifest.created_at,
      includeStorage: false,
      tables: baseTables,
      storageObjects: [],
    });

    await expect(
      restoreSystemBackup({
        admin: mockAdmin as never,
        archives: [full.archive, badDiff.archive],
        dryRun: true,
      })
    ).rejects.toThrow(/base_backup_id/);
  });

  it("coerces PostgREST stringified numeric columns across customers, entries, store_items, and entry_costs during backup export", async () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const custId = "22222222-2222-4222-8222-222222222222";
    const entryId = "33333333-3333-4333-8333-333333333333";

    const tableData: Record<string, unknown[]> = {
      stores: [{ id: storeId, owner_id: custId, name: "Store A", created_at: "2026-12-01T00:00:00Z" }],
      customers: [{ id: custId, store_id: storeId, name: "Aling Nena", normalized_name: "aling nena", phone_optional: null, email_optional: null, credit_limit: "500.00", created_at: "2026-12-01T00:00:00Z" }],
      pages: [],
      entries: [{ id: entryId, page_id: null, store_id: storeId, customer_id: custId, extracted_customer_name: "Aling Nena", extracted_customer_phone: null, extracted_customer_email: null, item: "Sardinas", quantity: "2", unit_price: "25.00", amount: "50.00", unapplied_amount: "0.00", cost_price: "21.00", entry_type: "credit", line_discrepancy: false, confidence: "1.0", needs_review: false, confirmed_by_user: true, created_at: "2026-12-01T00:00:00Z" }],
      audit_logs: [],
      store_items: [{ store_id: storeId, normalized_name: "sardinas", name: "Sardinas", unit_price: "25.00", cost_price: "21.00", stock_qty: "10" }],
      entry_costs: [{ entry_id: entryId, cost_price: "21.00", receipt_reference: "OR-1" }],
      reminder_dispatches: [],
    };

    const mockAdmin = {
      rpc: async () => ({ error: null }),
      from: (table: string) => {
        const chain = {
          select: () => chain,
          order: () => chain,
          range: async () => ({ data: tableData[table] ?? [], error: null }),
          insert: async () => ({ error: null }),
        };
        return chain;
      },
      storage: {
        from: () => ({
          list: async () => ({ data: [], error: null }),
          upload: async () => ({ error: null }),
        }),
      },
    };

    const res = await createSystemBackup({
      admin: mockAdmin as never,
      requestedType: "full",
      includeStorage: false,
      uploadToBucket: false,
    });

    expect(res.verified).toBe(true);
    expect(res.manifest.ledger_checksum.confirmed_credit_centavos).toBe(5000);
  });
});
