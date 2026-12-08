// th-memory update — auto-update from GitHub Releases (in-place, no reinstall).
import { fail, type Globals } from "./shared.js";
import {
  currentVersion,
  fetchLatestVersion,
  needsUpdate,
  depDrift,
  stagingPaths,
  type PackageJson,
} from "../../lib/update.js";
import { swapInStagedDist } from "../../lib/dist-swap.js";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = "worakorn-prince/th-memory-mcp";
const STAGE_DIR = join(tmpdir(), "th-memory-update");

export async function runUpdate(opts: Record<string, string | boolean | undefined>, globals: Globals): Promise<number> {
  const checkOnly = opts["check"] === true || opts["check-only"] === true;
  const apply = opts["apply"] === true;
  const yes = opts["yes"] === true || opts["y"] === true;
  const force = opts["force"] === true;
  const json = globals.json;

  const latest = await fetchLatestVersion();
  const cur = currentVersion();
  const hasUpdate = needsUpdate(latest);

  if (checkOnly) {
    if (json) {
      process.stdout.write(JSON.stringify({ ok: true, data: { current: cur, latest, updateAvailable: hasUpdate } }) + "\n");
    } else {
      process.stdout.write(`th-memory ${cur}\nlatest: ${latest}\n` + (hasUpdate ? "update available\n" : "up to date\n"));
    }
    return 0;
  }

  if (!hasUpdate) {
    if (json) process.stdout.write(JSON.stringify({ ok: true, data: { current: cur, latest, updateAvailable: false } }) + "\n");
    else process.stdout.write(`Already up to date (${cur}).\n`);
    return 0;
  }

  if (!apply && !yes) {
    fail(`New version ${latest} available (current ${cur}). Re-run with --apply to install.`, json);
  }

  const { root, dist, data, backup } = stagingPaths();
  const distUpdating = join(root, "dist.updating");

  // Stage: npm pack latest into temp dir
  rmSync(STAGE_DIR, { recursive: true, force: true });
  mkdirSync(STAGE_DIR, { recursive: true });

  try {
    const packOut = join(STAGE_DIR, "th-memory-mcp.tgz");
    execFileSync("npm", ["pack", `${REPO}@${latest}`, "--pack-destination", STAGE_DIR], { stdio: "pipe", cwd: STAGE_DIR });

    // Extract
    const extractDir = join(STAGE_DIR, "extract");
    mkdirSync(extractDir, { recursive: true });
    execFileSync("tar", ["-xzf", packOut, "-C", extractDir], { stdio: "pipe" });

    // Locate package root inside extracted tarball
    let extractedPkgDir = join(extractDir, "package");
    if (!existsSync(extractedPkgDir) || !existsSync(join(extractedPkgDir, "package.json"))) {
      const entries = readdirSync(extractDir);
      const pkgEntry = entries.find(e => existsSync(join(extractDir, e, "package.json")));
      if (!pkgEntry) failClean("extracted tarball has no package.json", json);
      extractedPkgDir = join(extractDir, pkgEntry);
    }

    const newDist = join(extractedPkgDir, "dist");
    if (!existsSync(newDist)) failClean("extracted release has no dist/", json);

    // Dependency guard: an in-place copy cannot install new node_modules, so a
    // release whose dependency specs changed would break at require() time.
    const pkgPath = join(root, "package.json");
    const localPkg = JSON.parse(readFileSync(pkgPath, "utf8")) as PackageJson;
    const remotePkg = JSON.parse(readFileSync(join(extractedPkgDir, "package.json"), "utf8")) as PackageJson;
    const drift = depDrift(localPkg, remotePkg);
    if (drift.length > 0 && !force) {
      failClean(
        `This update changes dependencies (${drift.join(", ")}). In-place update would break the runtime. Run: npm install -g th-memory-mcp@${latest}`,
        json,
      );
    }
    if (drift.length > 0) {
      process.stderr.write(
        `[th-memory] warning: dependencies changed (${drift.join(", ")}). An in-place update does NOT install them; cold start may fail. Prefer: npm install -g th-memory-mcp@${latest}\n`,
      );
    }

    // Backup current dist + data
    rmSync(backup, { recursive: true, force: true });
    mkdirSync(backup, { recursive: true });
    copyTree(dist, join(backup, "dist"));
    if (existsSync(data)) copyTree(data, join(backup, "data"));

    // Stage the new dist, then swap it in atomically (with rollback).
    rmSync(distUpdating, { recursive: true, force: true });
    copyTree(newDist, distUpdating);
    swapInStagedDist(root);

    // Only after the swap succeeded: record the new version.
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as PackageJson & { version?: string };
    pkg.version = latest;
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

    if (json) {
      process.stdout.write(JSON.stringify({ ok: true, data: { current: cur, updatedTo: latest, backedUpTo: backup } }) + "\n");
    } else {
      process.stdout.write(`Updated ${cur} -> ${latest}\nBackup saved at ${backup}\nRestart the MCP server to load the new version.\n`);
    }

    return 0;
  } finally {
    // Always clean the stage dir and any un-swapped staging tree.
    rmSync(STAGE_DIR, { recursive: true, force: true });
    rmSync(distUpdating, { recursive: true, force: true });
  }
}

function failClean(message: string, asJson: boolean): never {
  rmSync(STAGE_DIR, { recursive: true, force: true });
  return fail(message, asJson);
}

function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    const s = join(src, entry);
    const d = join(dest, entry);
    const st = statSync(s);
    if (st.isDirectory()) copyTree(s, d);
    else copyFileSync(s, d);
  }
}
