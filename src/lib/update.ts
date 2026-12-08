// Auto-update for th-memory-mcp.
// Stages + applies updates in place; never deletes the database;
// always backs up dist + data before writing anything.
import { VERSION } from "./config.js";
import { copyFileSync, existsSync, mkdirSync, writeFileSync, rmSync, renameSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createWriteStream } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_API_BASE =
  "https://api.github.com/repos/worakorn-prince/th-memory-mcp/releases";

// Read the override at call time (not import time) so tests can point the
// releases API at a local server without a separate module instance.
function releasesApiBase(): string {
  return process.env.MEMORY_UPDATE_API_URL ?? DEFAULT_API_BASE;
}

function latestUrl(): string {
  return `${releasesApiBase().replace(/\/+$/, "")}/latest`;
}

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))); // .../dist/lib/update.js -> repo root
const DIST_DIR = join(ROOT, "dist");
const DATA_DIR = join(ROOT, "data");
const BACKUP_ROOT = join(ROOT, ".update-backup");
const STAGE_DIR = join(tmpdir(), "th-memory-update");

export function parseSemver(v: string): [number, number, number] {
  const m = v.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
  if (!m) throw new Error(`invalid semver: ${v}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function gt(a: string, b: string): boolean {
  const [a1, a2, a3] = parseSemver(a);
  const [b1, b2, b3] = parseSemver(b);
  if (a1 !== b1) return a1 > b1;
  if (a2 !== b2) return a2 > b2;
  return a3 > b3;
}

export function currentVersion(): string {
  return VERSION;
}

export async function fetchLatestVersion(): Promise<string> {
  const res = await fetch(latestUrl(), {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "th-memory-mcp" },
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) throw new Error(`GitHub releases API HTTP ${res.status}`);
  const json = (await res.json()) as { tag_name?: string };
  if (!json.tag_name) throw new Error("release tag_name missing");
  return json.tag_name.replace(/^v/, "");
}

export async function downloadTarball(url: string, outPath: string): Promise<void> {
  const res = await fetch(url, {
    headers: { "User-Agent": "th-memory-mcp" },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`download tarball HTTP ${res.status}`);
  if (!res.body) throw new Error("no response body");
  await pipeline(res.body as unknown as NodeJS.ReadableStream, createWriteStream(outPath));
}

export type PackageJson = {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

function depMap(pkg: PackageJson): Record<string, string> {
  return { ...(pkg.dependencies ?? {}), ...(pkg.optionalDependencies ?? {}) };
}

export function depDrift(local: PackageJson, remote: PackageJson): string[] {
  const localDeps = depMap(local);
  const remoteDeps = depMap(remote);
  const names = new Set([...Object.keys(localDeps), ...Object.keys(remoteDeps)]);
  const drifted: string[] = [];
  for (const name of names) {
    if (localDeps[name] !== remoteDeps[name]) drifted.push(name);
  }
  return drifted.sort();
}

export function needsUpdate(latest: string): boolean {
  try {
    return gt(latest, currentVersion());
  } catch {
    return false;
  }
}

export function stagingPaths(): { root: string; dist: string; data: string; backup: string } {
  return { root: ROOT, dist: DIST_DIR, data: DATA_DIR, backup: BACKUP_ROOT };
}
