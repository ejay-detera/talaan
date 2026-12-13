const TYPE_MAP = {
  feat: { branchPrefix: "feat", commitPrefix: "feat" },
  feature: { branchPrefix: "feat", commitPrefix: "feat" },
  fix: { branchPrefix: "fix", commitPrefix: "fix" },
  bug: { branchPrefix: "fix", commitPrefix: "fix" },
  issue: { branchPrefix: "issue", commitPrefix: "fix" },
  chore: { branchPrefix: "chore", commitPrefix: "chore" },
};

const FORBIDDEN_PATTERNS = [
  /(^|\/)\.env(\..+)?$/i,
  /\.pem$/i,
  /(^|\/)backups\/.*\.talaan\.enc$/i,
  /(^|\/)supabase\/\.temp(\/|$)/i,
];

export function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

export function resolveBaseTarget(mode) {
  return mode === "promote" ? "main" : "staging";
}

export function parseShipArgs(argv, env = {}) {
  const flags = new Set();
  const positional = [];

  for (const arg of argv) {
    if (arg === "--dry-run" || arg === "--dry" || arg === "--no-merge") flags.add(arg);
    else if (arg.startsWith("--")) throw new Error(`Unknown flag: ${arg}`);
    else positional.push(arg);
  }

  const dryRun = flags.has("--dry-run") || flags.has("--dry") || env.npm_config_dry_run === "true";
  const noMerge = flags.has("--no-merge");

  if (positional[0] === "promote") {
    return { mode: "promote", type: "promote", issueNumber: null, message: "", dryRun, noMerge: true };
  }

  if (positional.length === 0) {
    return { mode: "interactive", type: null, issueNumber: null, message: "", dryRun, noMerge };
  }

  const rawType = positional[0].toLowerCase();
  const mapped = TYPE_MAP[rawType];
  if (!mapped) {
    throw new Error(
      `Unsupported type "${positional[0]}". Use feat, fix, bug, issue, chore, or promote.`
    );
  }

  const type = mapped.branchPrefix;
  let rest = positional.slice(1);
  let issueNumber = null;

  if (type === "issue" && rest.length > 1 && /^#?\d+$/.test(rest[0])) {
    issueNumber = rest[0].replace(/^#/, "");
    rest = rest.slice(1);
  }

  const message = rest.join(" ").trim();
  if (!message) {
    throw new Error(`Missing summary message for type "${type}".`);
  }

  return { mode: "ship", type, issueNumber, message, dryRun, noMerge };
}

export function buildShipPlan({ type, issueNumber, message }) {
  const mapped = TYPE_MAP[type];
  if (!mapped) throw new Error(`Unsupported ship type: ${type}`);

  const slug = slugify(message);
  if (!slug) throw new Error("Summary message must contain alphanumeric characters.");

  const branchSuffix = issueNumber ? `${issueNumber}-${slug}` : slug;
  return {
    branch: `${mapped.branchPrefix}/${branchSuffix}`,
    commitTitle: `${mapped.commitPrefix}: ${message}`,
    commitBody: issueNumber ? `Closes #${issueNumber}` : "",
    baseBranch: resolveBaseTarget("ship"),
  };
}

export function parsePorcelainPaths(porcelainOutput) {
  if (!porcelainOutput) return [];
  return porcelainOutput
    .split(/\r?\n/)
    .filter((line) => line.length > 3)
    .map((line) => line.slice(3).split(" -> ").pop().trim());
}

export function findForbiddenFiles(paths) {
  return paths.filter((rawPath) => {
    const normalized = rawPath.replace(/\\/g, "/").trim();
    if (!normalized) return false;
    if (/(^|\/)\.env\.example$/i.test(normalized)) return false;
    return FORBIDDEN_PATTERNS.some((re) => re.test(normalized));
  });
}
