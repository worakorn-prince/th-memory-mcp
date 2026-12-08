// Atomic in-place swap of a staged dist/ tree with rollback.
//
// The new build is written to <root>/dist.updating first; the live tree is
// renamed to <root>/dist.old, then the staged tree is renamed into place. If
// the second rename fails (Windows EBUSY/EPERM while another MCP instance is
// running), the previous dist/ is restored so the install is never left
// without a working dist/.
import { existsSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

const RUNNING_SERVERS_HINT =
  "Close any running MCP servers (opencode/Claude/Codex) and retry.";

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function swapInStagedDist(rootDir: string): void {
  const dist = join(rootDir, "dist");
  const distNew = join(rootDir, "dist.updating");
  const distOld = join(rootDir, "dist.old");

  const hasLiveDist = existsSync(dist);
  if (!hasLiveDist && !existsSync(distNew)) {
    throw new Error(
      `nothing to swap in: both ${dist} and ${distNew} are missing. ${RUNNING_SERVERS_HINT}`
    );
  }

  // Drop a stale leftover from an interrupted run; force = ignore missing.
  rmSync(distOld, { recursive: true, force: true });

  if (hasLiveDist) {
    try {
      renameSync(dist, distOld);
    } catch (e) {
      throw new Error(
        `could not move the live dist/ aside: ${messageOf(e)}. ${RUNNING_SERVERS_HINT}`
      );
    }
  }

  try {
    renameSync(distNew, dist);
  } catch (e) {
    if (!hasLiveDist) {
      throw new Error(
        `could not install dist/ from dist.updating/: ${messageOf(e)}. ${RUNNING_SERVERS_HINT}`
      );
    }
    try {
      renameSync(distOld, dist);
    } catch (restoreError) {
      throw new Error(
        `could not rename dist.updating/ into place: ${messageOf(e)}. The previous dist/ could not be restored either (${messageOf(restoreError)}); it is still at ${distOld}, move it back to ${dist} manually. ${RUNNING_SERVERS_HINT}`
      );
    }
    throw new Error(
      `could not rename dist.updating/ into place: ${messageOf(e)}. The previous dist/ was restored. ${RUNNING_SERVERS_HINT}`
    );
  }

  // Best-effort: a leftover dist.old must not fail an otherwise good update.
  try {
    rmSync(distOld, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
