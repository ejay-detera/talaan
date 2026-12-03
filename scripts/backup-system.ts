import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "@/lib/supabase/admin";
import { createSystemBackup, pruneExpiredBackups } from "@/lib/backup/service";

function parseArgs(argv: string[]) {
  let requestedType: "auto" | "full" | "differential" = "auto";
  let includeStorage = true;
  let uploadToBucket = true;
  let outDir = path.resolve(process.cwd(), "backups");

  for (const arg of argv) {
    if (arg === "--type=full") requestedType = "full";
    else if (arg === "--type=differential") requestedType = "differential";
    else if (arg === "--no-storage") includeStorage = false;
    else if (arg === "--no-upload") uploadToBucket = false;
    else if (arg.startsWith("--out-dir=")) {
      outDir = path.resolve(process.cwd(), arg.slice("--out-dir=".length));
    }
  }
  return { requestedType, includeStorage, uploadToBucket, outDir };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const admin = createAdminClient();

  const result = await createSystemBackup({
    admin,
    requestedType: opts.requestedType,
    includeStorage: opts.includeStorage,
    uploadToBucket: opts.uploadToBucket,
  });

  fs.mkdirSync(opts.outDir, { recursive: true });
  const localPath = path.join(opts.outDir, result.filename);
  fs.writeFileSync(localPath, result.archive);

  let prunedCount = 0;
  if (opts.uploadToBucket) {
    const pruneRes = await pruneExpiredBackups({ admin });
    prunedCount = pruneRes.pruned.length;
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        local_file: localPath,
        filename: result.filename,
        backup_type: result.backupType,
        base_backup_id: result.manifest.base_backup_id,
        bytes: result.bytes,
        verified: result.verified,
        uploaded_to_bucket: opts.uploadToBucket,
        table_counts: result.manifest.table_counts,
        storage_object_count: result.manifest.storage_object_count,
        net_utang_centavos: result.manifest.ledger_checksum.net_utang_centavos,
        pruned_expired_count: prunedCount,
      },
      null,
      2
    )
  );
}

main().catch((err: unknown) => {
  console.error("Backup failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
