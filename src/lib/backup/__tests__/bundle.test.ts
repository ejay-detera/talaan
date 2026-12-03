import { describe, it, expect, beforeEach, afterEach } from "vitest";
import crypto from "node:crypto";
import {
  computeLedgerChecksum,
  packEncryptedBackup,
  unpackAndVerifyBackup,
  buildBackupFilename,
  parseBackupFilename,
} from "../bundle";

describe("AES-256-GCM Backup Bundle & Integrity Verification (SAM Phase 2 — T-017)", () => {
  const keyA = crypto.randomBytes(32).toString("hex");
  const keyB = crypto.randomBytes(32).toString("base64");
  const origKey = process.env.BACKUP_ENCRYPTION_KEY;
  const origPrev = process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;

  beforeEach(() => {
    process.env.BACKUP_ENCRYPTION_KEY = keyA;
    delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
  });

  afterEach(() => {
    if (origKey !== undefined) process.env.BACKUP_ENCRYPTION_KEY = origKey;
    else delete process.env.BACKUP_ENCRYPTION_KEY;
    if (origPrev !== undefined) process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS = origPrev;
    else delete process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS;
  });

  const sampleTables = {
    stores: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        owner_id: "22222222-2222-4222-8222-222222222222",
        name: "Aling Nena Store",
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
    customers: [
      {
        id: "33333333-3333-4333-8333-333333333333",
        store_id: "11111111-1111-4111-8111-111111111111",
        name: "Mang Jose",
        normalized_name: "mang jose",
        phone_optional: "enc:v1:abc:def:ghi",
        credit_limit: 500,
        created_at: "2026-12-01T00:00:00Z",
      },
    ],
    pages: [],
    entries: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        page_id: null,
        store_id: "11111111-1111-4111-8111-111111111111",
        customer_id: "33333333-3333-4333-8333-333333333333",
        extracted_customer_name: null,
        item: "Sardinas",
        quantity: 2,
        unit_price: 24.5,
        amount: 49,
        entry_type: "credit" as const,
        line_discrepancy: false,
        confidence: 1,
        needs_review: false,
        confirmed_by_user: true,
        created_at: "2026-12-01T01:00:00Z",
      },
      {
        id: "55555555-5555-4555-8555-555555555555",
        page_id: null,
        store_id: "11111111-1111-4111-8111-111111111111",
        customer_id: "33333333-3333-4333-8333-333333333333",
        extracted_customer_name: null,
        item: "Bayad",
        quantity: null,
        unit_price: null,
        amount: 20,
        entry_type: "payment" as const,
        line_discrepancy: false,
        confidence: 1,
        needs_review: false,
        confirmed_by_user: true,
        created_at: "2026-12-01T02:00:00Z",
      },
    ],
    reminders: [],
    audit_logs: [],
  };

  it("computes exact centavo checksums ignoring unconfirmed entries", () => {
    const checksum = computeLedgerChecksum([
      ...sampleTables.entries,
      {
        ...sampleTables.entries[0],
        id: "66666666-6666-4666-8666-666666666666",
        amount: 999,
        confirmed_by_user: false,
      },
    ]);

    expect(checksum).toEqual({
      confirmed_entry_count: 2,
      confirmed_credit_centavos: 4900,
      confirmed_payment_centavos: 2000,
      confirmed_cash_centavos: 0,
      net_utang_centavos: 2900,
    });
  });

  it("packs, gzips, AES-256-GCM encrypts (TLBK), and unpacks full & differential bundles", () => {
    const { archive, manifest } = packEncryptedBackup({
      backupType: "full",
      includeStorage: true,
      tables: sampleTables,
      storageObjects: [
        {
          path: "11111111-1111-4111-8111-111111111111/page-1.enc",
          content_type: "application/octet-stream",
          base64_data: Buffer.from("TLN1-encrypted-bytes").toString("base64"),
        },
      ],
      now: new Date("2026-12-01T18:00:00Z"),
    });

    expect(archive.subarray(0, 4).toString("ascii")).toBe("TLBK");
    expect(manifest.backup_type).toBe("full");
    expect(manifest.ledger_checksum.net_utang_centavos).toBe(2900);

    const unpacked = unpackAndVerifyBackup(archive);
    expect(unpacked.manifest).toEqual(manifest);
    expect(unpacked.tables.customers).toHaveLength(1);
    expect(unpacked.storage_objects).toHaveLength(1);
  });

  it("rejects tampered archive bytes and wrong encryption keys", () => {
    const { archive } = packEncryptedBackup({
      backupType: "differential",
      baseBackupId: "77777777-7777-4777-8777-777777777777",
      baseBackupAt: "2026-12-01T18:00:00Z",
      includeStorage: false,
      tables: sampleTables,
      storageObjects: [],
    });

    const tampered = Buffer.from(archive);
    tampered[tampered.length - 1] ^= 0xff;
    expect(() => unpackAndVerifyBackup(tampered)).toThrow();

    process.env.BACKUP_ENCRYPTION_KEY = keyB;
    expect(() => unpackAndVerifyBackup(archive)).toThrow();
  });

  it("supports zero-downtime key rotation via BACKUP_ENCRYPTION_KEY_PREVIOUS", () => {
    const { archive } = packEncryptedBackup({
      backupType: "full",
      includeStorage: false,
      tables: sampleTables,
      storageObjects: [],
    });

    process.env.BACKUP_ENCRYPTION_KEY = keyB;
    process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS = keyA;

    const unpacked = unpackAndVerifyBackup(archive);
    expect(unpacked.tables.stores[0].name).toBe("Aling Nena Store");
  });

  it("builds and parses deterministic monthly/daily backup filenames", () => {
    const id = "abcdef12-3456-4789-8abc-def012345678";
    const name = buildBackupFilename(
      "differential",
      new Date("2026-12-03T18:00:00Z"),
      id
    );
    expect(name).toBe("backup-diff-2026-12-03T18-00-00Z_abcdef12.talaan.enc");

    const parsed = parseBackupFilename(name);
    expect(parsed).toEqual({
      name,
      backupType: "differential",
      monthKey: "2026-12",
      createdAtIso: "2026-12-03T18:00:00.000Z",
      idPrefix: "abcdef12",
    });
  });
});
