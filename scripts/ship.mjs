#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  buildShipPlan,
  findForbiddenFiles,
  parsePorcelainPaths,
  parseShipArgs,
} from "./lib/ship-helpers.mjs";

const PROTECTED_BRANCHES = new Set(["main", "staging"]);
const isWin = process.platform === "win32";

function runBin(bin, args, { capture = false, shell = false, trim = true } = {}) {
  const out = execFileSync(bin, args, {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
    shell,
  });
  return trim ? out?.trim() : out;
}

const git = (args, opts = {}) => runBin("git", args, opts);
const gh = (args, opts = {}) => runBin("gh", args, opts);
const runNpm = (args) => runBin(isWin ? "npm.cmd" : "npm", args, { shell: isWin });
const runNpx = (args) => runBin(isWin ? "npx.cmd" : "npx", args, { shell: isWin });

function listDirtyFiles() {
  const out = git(["status", "--porcelain", "-uall"], { capture: true, trim: false });
  return parsePorcelainPaths(out);
}

async function promptMissingArgs(parsed) {
  if (parsed.mode !== "interactive") return parsed;
  const rl = readline.createInterface({ input, output });
  try {
    const rawType = (await rl.question("Change type (feat | fix | bug | issue | chore): ")).trim();
    let issueNumber = "";
    if (rawType.toLowerCase() === "issue") {
      issueNumber = (await rl.question("Issue number (optional, e.g. 42): ")).trim();
    }
    const message = (await rl.question("Short summary message: ")).trim();
    const args = [rawType, ...(issueNumber ? [issueNumber] : []), message];
    if (parsed.dryRun) args.push("--dry-run");
    if (parsed.noMerge) args.push("--no-merge");
    return parseShipArgs(args);
  } finally {
    rl.close();
  }
}

async function runPromote(dryRun) {
  git(["fetch", "origin", "staging", "main"]);
  const ahead = git(["log", "--oneline", "origin/main..origin/staging"], { capture: true });
  if (!ahead) {
    console.log("staging has no commits ahead of main. Nothing to promote.");
    return;
  }

  console.log("\nCommits queued in staging -> main:\n" + ahead + "\n");
  if (dryRun) {
    console.log("[dry-run] Would prompt for confirmation and open PR staging -> main.");
    return;
  }

  const rl = readline.createInterface({ input, output });
  let confirm = "";
  try {
    confirm = (await rl.question('Type "promote" to open PR from staging to main: ')).trim();
  } finally {
    rl.close();
  }

  if (confirm !== "promote") {
    console.log("Aborted. main was not touched.");
    return;
  }

  const prUrl = gh(
    ["pr", "create", "--base", "main", "--head", "staging", "--title", "release: promote staging to main", "--body", `## Commits\n\n${ahead}`],
    { capture: true }
  );
  console.log(`Promotion PR opened: ${prUrl}`);
  console.log("Verify CI checks and Staging Preview, then merge manually on GitHub.");
}

function switchToWorkBranch(targetBranch) {
  const current = git(["rev-parse", "--abbrev-ref", "HEAD"], { capture: true });
  if (!PROTECTED_BRANCHES.has(current)) return current;

  const branchExists = (() => {
    try { git(["show-ref", "--verify", "--quiet", `refs/heads/${targetBranch}`]); return true; }
    catch { return false; }
  })();

  const baseSha = git(["rev-parse", "origin/staging"], { capture: true });
  const headSha = git(["rev-parse", "HEAD"], { capture: true });
  const needsStash = !branchExists && baseSha !== headSha;

  if (needsStash) git(["stash", "push", "--include-untracked", "-m", "ship-auto-stash"]);
  try {
    if (branchExists) git(["checkout", targetBranch]);
    else git(["checkout", "-b", targetBranch, "origin/staging"]);
  } finally {
    if (needsStash) git(["stash", "pop"]);
  }
  return targetBranch;
}

async function waitAndMergePr(prUrl, noMerge) {
  if (noMerge) {
    console.log(`PR ready (auto-merge skipped): ${prUrl}`);
    return;
  }

  let checks = [];
  for (let i = 0; i < 4; i++) {
    try {
      const raw = gh(["pr", "checks", prUrl, "--json", "bucket"], { capture: true });
      checks = JSON.parse(raw || "[]");
      if (checks.length > 0) break;
    } catch {
      // GitHub may take a few seconds after PR creation to register workflow runs
    }
    if (i < 3) await new Promise((r) => setTimeout(r, 3000));
  }

  if (checks.length > 0) {
    gh(["pr", "checks", prUrl, "--watch", "--fail-fast", "--interval", "5"]);
  }

  gh(["pr", "merge", prUrl, "--squash", "--delete-branch"]);
  git(["checkout", "staging"]);
  git(["pull", "--ff-only", "origin", "staging"]);
  console.log(`Merged to staging. main was NOT touched; run "npm run ship:promote" when ready.`);
}

async function main() {
  const parsed = await promptMissingArgs(parseShipArgs(process.argv.slice(2), process.env));
  gh(["auth", "status"], { capture: true });

  if (parsed.mode === "promote") return runPromote(parsed.dryRun);

  const dirty = listDirtyFiles();
  if (dirty.length === 0) throw new Error("Working tree is clean. Nothing to ship.");

  const forbidden = findForbiddenFiles(dirty);
  if (forbidden.length > 0) {
    throw new Error(`Refusing to commit sensitive/backup file(s): ${forbidden.join(", ")}`);
  }

  const plan = buildShipPlan(parsed);
  if (parsed.dryRun) {
    console.log("[dry-run] Plan:", { ...plan, files: dirty, merge: parsed.noMerge ? "manual" : "squash" });
    return;
  }

  git(["fetch", "origin", "staging"]);
  const activeBranch = switchToWorkBranch(plan.branch);

  runNpm(["run", "lint"]);
  runNpx(["tsc", "--noEmit"]);
  runNpm(["test"]);

  const staged = git(["diff", "--cached", "--name-only"], { capture: true });
  if (!staged) git(["add", "-A"]);

  const commitArgs = ["commit", "-m", plan.commitTitle];
  if (plan.commitBody) commitArgs.push("-m", plan.commitBody);
  git(commitArgs);
  git(["push", "-u", "origin", activeBranch]);

  const body = `${plan.commitBody || plan.commitTitle}\n\nAutomated PR to \`staging\`.`;
  const existingPr = gh(
    ["pr", "list", "--head", activeBranch, "--base", "staging", "--state", "open", "--json", "url", "--jq", ".[0].url"],
    { capture: true }
  );
  const prUrl =
    existingPr ||
    gh(
      ["pr", "create", "--base", "staging", "--head", activeBranch, "--title", plan.commitTitle, "--body", body],
      { capture: true }
    );
  console.log(existingPr ? `Updated PR: ${prUrl}` : `Opened PR: ${prUrl}`);
  await waitAndMergePr(prUrl, parsed.noMerge);
}

main().catch((err) => {
  console.error(`ship failed: ${err.message}`);
  process.exit(1);
});
