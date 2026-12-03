import fs from "node:fs";
import path from "node:path";
import { unpackAndVerifyBackup } from "@/lib/backup/bundle";

function main() {
  const targetArg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!targetArg) {
    console.error("Usage: npm run backup:verify -- <path-to-archive.talaan.enc>");
    process.exit(1);
  }

  const fullPath = path.resolve(process.cwd(), targetArg);
  const archive = fs.readFileSync(fullPath);
  const payload = unpackAndVerifyBackup(archive);

  console.log(
    JSON.stringify(
      {
        verified: true,
        file: fullPath,
        backup_id: payload.manifest.backup_id,
        backup_type: payload.manifest.backup_type,
        base_backup_id: payload.manifest.base_backup_id,
        created_at: payload.manifest.created_at,
        table_counts: payload.manifest.table_counts,
        storage_object_count: payload.manifest.storage_object_count,
        ledger_checksum: payload.manifest.ledger_checksum,
        payload_sha256: payload.manifest.payload_sha256,
      },
      null,
      2
    )
  );
}

try {
  main();
} catch (err: unknown) {
  console.error("Verification FAILED:", err instanceof Error ? err.message : String(err));
  process.exit(1);
}
