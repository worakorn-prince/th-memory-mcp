// th-memory update — auto-update from GitHub Releases (in-place, no reinstall).
import { fail, type Globals } from "./shared.js";
import { currentVersion, fetchLatestVersion, downloadTarball, needsUpdate, stagingPaths } from "../../lib/update.js";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";

const REPO = "worakorn-prince/th-memory-mcp";
const STAGE_DIR = join(tmpdir(), "th-memory-update");

export async function runUpdate(opts: Record<string, string | boolean | undefined>, globals: Globals): Promise<number> {
  const checkOnly = opts["check"] === true || opts["check-only"] === true;
  const apply = opts["apply"] === true;
  const yes = opts["yes"] === true || opts["y"] === true;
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

  // Stage: npm pack latest into temp dir
  rmSync(STAGE_DIR, { recursive: true, force: true });
  mkdirSync(STAGE_DIR, { recursive: true });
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
    if (!pkgEntry) fail("extracted tarball has no package.json", json);
    extractedPkgDir = join(extractDir, pkgEntry);
  }

  const newDist = join(extractedPkgDir, "dist");
  if (!existsSync(newDist)) fail("extracted release has no dist/", json);

  // Backup current dist + data
  rmSync(backup, { recursive: true, force: true });
  mkdirSync(backup, { recursive: true });
  copyTree(dist, join(backup, "dist"));
  if (existsSync(data)) copyTree(data, join(backup, "data"));

  // Apply: replace dist in place
  rmSync(dist, { recursive: true, force: true });
  copyTree(newDist, dist);

  // Update package.json version
  const pkgPath = join(root, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  pkg.version = latest;
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

  if (json) {
    process.stdout.write(JSON.stringify({ ok: true, data: { current: cur, updatedTo: latest, backedUpTo: backup } }) + "\n");
  } else {
    process.stdout.write(`Updated ${cur} -> ${latest}\nBackup saved at ${backup}\nRestart the MCP server to load the new version.\n`);
  }

  // Cleanup stage
  rmSync(STAGE_DIR, { recursive: true, force: true });
  return 0;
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
