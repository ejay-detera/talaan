import { describe, expect, it } from "vitest";
import {
  buildShipPlan,
  findForbiddenFiles,
  parsePorcelainPaths,
  parseShipArgs,
  resolveBaseTarget,
  slugify,
} from "../lib/ship-helpers.mjs";

describe("slugify", () => {
  it("normalizes mixed text into a concise kebab-case branch slug", () => {
    expect(slugify("Fix: Auth Token Refresh & Cookie Bug!")).toBe(
      "fix-auth-token-refresh-cookie-bug"
    );
  });

  it("caps slug length at 50 characters without trailing hyphen", () => {
    const slug = slugify(
      "this is a very long feature description that should be clipped cleanly at boundary"
    );
    expect(slug.length).toBeLessThanOrEqual(50);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("parseShipArgs", () => {
  it("parses feat, fix/bug, chore, and issue arguments", () => {
    expect(parseShipArgs(["feat", "add csv export"])).toEqual({
      mode: "ship",
      type: "feat",
      issueNumber: null,
      message: "add csv export",
      dryRun: false,
      noMerge: false,
    });

    expect(parseShipArgs(["bug", "handle empty receipt", "--dry-run"])).toEqual({
      mode: "ship",
      type: "fix",
      issueNumber: null,
      message: "handle empty receipt",
      dryRun: true,
      noMerge: false,
    });

    expect(parseShipArgs(["issue", "#42", "fix balance rounding", "--no-merge"])).toEqual({
      mode: "ship",
      type: "issue",
      issueNumber: "42",
      message: "fix balance rounding",
      dryRun: false,
      noMerge: true,
    });

    expect(parseShipArgs(["chore", "update ci workflow"])).toEqual({
      mode: "ship",
      type: "chore",
      issueNumber: null,
      message: "update ci workflow",
      dryRun: false,
      noMerge: false,
    });
  });

  it("parses explicit promote mode", () => {
    expect(parseShipArgs(["promote", "--dry-run"])).toEqual({
      mode: "promote",
      type: "promote",
      issueNumber: null,
      message: "",
      dryRun: true,
      noMerge: true,
    });
  });

  it("honors npm_config_dry_run env when npm consumes --dry-run", () => {
    expect(parseShipArgs(["chore", "test dry"], { npm_config_dry_run: "true" })).toEqual({
      mode: "ship",
      type: "chore",
      issueNumber: null,
      message: "test dry",
      dryRun: true,
      noMerge: false,
    });
  });

  it("rejects unknown categories", () => {
    expect(() => parseShipArgs(["release", "yolo"])).toThrow(/Unsupported type/i);
  });
});

describe("buildShipPlan & resolveBaseTarget", () => {
  it("always targets staging for normal ship types and main only for promote", () => {
    expect(resolveBaseTarget("ship")).toBe("staging");
    expect(resolveBaseTarget("promote")).toBe("main");
  });

  it("builds branch names, conventional commits, and issue trailers", () => {
    expect(
      buildShipPlan({ type: "feat", issueNumber: null, message: "add offline queue" })
    ).toEqual({
      branch: "feat/add-offline-queue",
      commitTitle: "feat: add offline queue",
      commitBody: "",
      baseBranch: "staging",
    });

    expect(
      buildShipPlan({ type: "issue", issueNumber: "19", message: "fix total mismatch" })
    ).toEqual({
      branch: "issue/19-fix-total-mismatch",
      commitTitle: "fix: fix total mismatch",
      commitBody: "Closes #19",
      baseBranch: "staging",
    });

    expect(
      buildShipPlan({ type: "chore", issueNumber: null, message: "clean scripts" })
    ).toEqual({
      branch: "chore/clean-scripts",
      commitTitle: "chore: clean scripts",
      commitBody: "",
      baseBranch: "staging",
    });
  });
});

describe("findForbiddenFiles", () => {
  it("blocks secret and backup artifacts while allowing safe env examples", () => {
    const flagged = findForbiddenFiles([
      ".env",
      ".env.local",
      "keys/server.pem",
      "backups/2026-12.talaan.enc",
      "supabase/.temp/cli-latest",
      ".env.example",
      "src/lib/ledger/math.ts",
    ]);

    expect(flagged).toEqual([
      ".env",
      ".env.local",
      "keys/server.pem",
      "backups/2026-12.talaan.enc",
      "supabase/.temp/cli-latest",
    ]);
  });

  it("preserves first filename character on leading-space porcelain lines", () => {
    const raw = " M AGENTS.md\n?? .env.local\nR  old.txt -> new.txt\n";
    expect(parsePorcelainPaths(raw)).toEqual(["AGENTS.md", ".env.local", "new.txt"]);
  });
});
