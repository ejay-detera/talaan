import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "@/lib/supabase/admin";
import { restoreSystemBackup } from "@/lib/backup/service";

async function main() {
  const args = process.argv.slice(2);
  const confirmRestore = args.includes("--confirm-restore");
  const files: string[] = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--full" && args[i + 1]) {
      files[0] = args[++i];
    } else if (args[i] === "--diff" && args[i + 1]) {
      files[1] = args[++i];
    } else if (!args[i].startsWith("--")) {
      files.push(args[i]);
    }
  }

  if (files.length === 0) {
    console.error(
      "Usage: npm run backup:restore -- --full <full.talaan.enc> [--diff <diff.talaan.enc>] [--confirm-restore]"
    );
    process.exit(1);
  }

  const archives = files.map((f) => fs.readFileSync(path.resolve(process.cwd(), f)));
  const admin = createAdminClient();

  const result = await restoreSystemBackup({
    admin,
    archives,
    dryRun: !confirmRestore,
  });

  console.log(
    JSON.stringify(
      {
        mode: result.dryRun ? "DRY_RUN_VERIFIED_NO_WRITES" : "RESTORED_AND_VERIFIED",
        verified: result.verified,
        table_counts: result.tableCounts,
        total_storage_objects: result.totalStorageObjects,
        ledger_checksum: result.ledgerChecksum,
        manifests: result.manifests.map((m) => ({
          backup_id: m.backup_id,
          backup_type: m.backup_type,
          created_at: m.created_at,
        })),
      },
      null,
      2
    )
  );
}

main().catch((err: unknown) => {
  console.error("Restore failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
