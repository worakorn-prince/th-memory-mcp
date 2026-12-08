#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { rememberInput, rememberHandler } from "./tools/remember.js";
import { recallInput, recallHandler } from "./tools/recall.js";
import { profileInput, getProfileHandler } from "./tools/profile.js";
import { saveLessonInput, saveLessonHandler } from "./tools/lesson.js";
import { searchHistoryInput, searchHistoryHandler } from "./tools/history.js";
import { forgetInput, forgetHandler } from "./tools/forget.js";
import { memoryStatsHandler } from "./tools/memory_stats.js";
import {
  recentInteractionsInput,
  getRecentInteractionsHandler,
} from "./tools/recent_interactions.js";
import {
  exportMemoryInput,
  exportMemoryHandler,
} from "./tools/export_memory.js";
import { contextInput, contextHandler } from "./tools/context.js";
import { redactSecrets } from "./lib/redact.js";
import { consolidateInput, consolidateHandler } from "./tools/consolidate.js";
import { linkMemoryInput, linkMemoryHandler } from "./tools/link_memory.js";
import { mergeMemoryInput, mergeMemoryHandler } from "./tools/merge_memory.js";
import { updateMemoryInput, updateMemoryHandler } from "./tools/update_memory.js";
import { importMemoryInput, importMemoryHandler } from "./tools/import_memory.js";
import { extractMemoriesInput, extractMemoriesHandler } from "./tools/extract_memories.js";
import { VERSION } from "./lib/config.js";
import { currentVersion, fetchLatestVersion, needsUpdate } from "./lib/update.js";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { resolveIdentity, setIdentity } from "./auth/identity.js";
import { withAuth } from "./auth/guard.js";

// Identity is resolved once, before any tool is registered, from the process
// environment only. With MEMORY_AUTH=on a missing/invalid/revoked token is
// fatal: one bounded stderr line + exit 2, stdout stays protocol-clean.
// Default (MEMORY_AUTH unset/off) resolves to legacy and touches no extra DB.
function bootstrapIdentity(): void {
  try {
    setIdentity(resolveIdentity());
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const msg = redactSecrets(raw).replace(/[\r\n]+/g, " ").slice(0, 240);
    process.stderr.write(`[th-memory-mcp] auth: ${msg}\n`);
    process.exit(2);
  }
}
bootstrapIdentity();

const server = new McpServer({
  name: "th-memory-mcp",
  version: VERSION,
});

server.registerTool(
  "remember",
  {
    title: "Remember preference",
    description:
      "Save or update a user preference (category+key upsert). Re-saving the same key increases confidence by 0.1 (cap 1.0). Returns the row id for forget().",
    inputSchema: rememberInput,
  },
  withAuth("remember", (args) => rememberHandler(args))
);

server.registerTool(
  "recall",
  {
    title: "Recall memory",
    description:
      "Search preferences + lessons via full-text index, plus recent matching interactions. Use before starting a new task.",
    inputSchema: recallInput,
  },
  withAuth("recall", (args) => recallHandler(args))
);

server.registerTool(
  "get_profile",
  {
    title: "Get user profile",
    description:
      "Get the distilled user profile: profile sections, top preferences by confidence (max 15), and the 5 most recent lessons. Optional userId/sessionId/projectId scope the auto-projected memories; without them only GLOBAL memories are included.",
    inputSchema: profileInput,
  },
  withAuth("get_profile", (args) => getProfileHandler(args))
);

server.registerTool(
  "save_lesson",
  {
    title: "Save lesson",
    description:
      "Record a lesson learned from a correction: what situation, what mistake, what is the correct way. Call immediately after the user corrects your work.",
    inputSchema: saveLessonInput,
  },
  withAuth("save_lesson", (args) => saveLessonHandler(args))
);

server.registerTool(
  "search_history",
  {
    title: "Search prompt history",
    description:
      "Search past user prompts (kind='prompt') by keyword. Returns timestamped snippets truncated to 200 chars each.",
    inputSchema: searchHistoryInput,
  },
  withAuth("search_history", (args) => searchHistoryHandler(args))
);

server.registerTool(
  "forget",
  {
    title: "Forget a memory entry",
    description:
      "Delete one memory row (preference, lesson or interaction) by id and sync the search index. Pass type when you know it (ids from remember are preference ids, from save_lesson are lesson ids).",
    inputSchema: forgetInput,
  },
  withAuth("forget", (args) => forgetHandler(args))
);

server.registerTool(
  "memory_stats",
  {
    title: "Memory statistics",
    description:
      "Summarize memory usage: interaction counts by kind, preference/lesson totals, DB file size, oldest/newest interaction timestamps, and profile sections.",
    inputSchema: {},
  },
  withAuth("memory_stats", () => memoryStatsHandler())
);

server.registerTool(
  "get_recent_interactions",
  {
    title: "Recent interactions",
    description:
      "List recently captured raw interactions (newest first) as [id] ts [kind] content lines. Optionally filter by kind. Use for auditing history or before distilling memory.",
    inputSchema: recentInteractionsInput,
  },
  withAuth("get_recent_interactions", (args) => getRecentInteractionsHandler(args))
);

server.registerTool(
  "export_memory",
  {
    title: "Export memory to JSON",
    description:
      "Export preferences, lessons, profile (and optionally raw interactions) to a JSON file under data/exports/. Only writes inside that directory. Returns the file path, size in bytes and a JSON preview.",
    inputSchema: exportMemoryInput,
  },
  withAuth("export_memory", (args) => exportMemoryHandler(args))
);

server.registerTool(
  "get_context",
  {
    title: "Get assembled context",
    description:
      "Assemble relevant memories for the current task via hybrid retrieval (+ optional memory-graph expansion), with token budgeting. Use to load memory into context before a task.",
    inputSchema: contextInput,
  },
  withAuth("get_context", (args) => contextHandler(args))
);

server.registerTool(
  "consolidate",
  {
    title: "Consolidate memories",
    description:
      "Cluster similar memories via embedding similarity and optionally create derived/consolidated memories linked via 'derived_from'. Use during periodic consolidation.",
    inputSchema: consolidateInput,
  },
  withAuth("consolidate", (args) => consolidateHandler(args))
);

server.registerTool(
  "link_memory",
  {
    title: "Link two memories",
    description:
      "Create a typed relationship between two memories in the graph (supports/contradicts/supersedes/derived_from/related_to/caused_by/depends_on).",
    inputSchema: linkMemoryInput,
  },
  withAuth("link_memory", (args) => linkMemoryHandler(args))
);

server.registerTool(
  "merge_memory",
  {
    title: "Merge memories",
    description:
      "Merge a duplicate/near-duplicate memory into a canonical one. The source becomes superseded and provenance is recorded in metadata.merged_from.",
    inputSchema: mergeMemoryInput,
  },
  withAuth("merge_memory", (args) => mergeMemoryHandler(args))
);

server.registerTool(
  "update_memory",
  {
    title: "Update a memory",
    description:
      "Update mutable fields (summary/importance/confidence/valid_from/valid_until/metadata) in place. If content changes, a superseding memory is created by default (set supersede=false to edit in place).",
    inputSchema: updateMemoryInput,
  },
  withAuth("update_memory", (args) => updateMemoryHandler(args))
);

server.registerTool(
  "import_memory",
  {
    title: "Import memories",
    description:
      "Import memories from a JSON array or a .json file inside data/exports/. Validates type, dedupes against existing memories, and never overwrites active memory blindly. Dry-run by default; pass apply=true to insert.",
    inputSchema: importMemoryInput,
  },
  withAuth("import_memory", (args) => importMemoryHandler(args))
);

server.registerTool(
  "extract_memories",
  {
    title: "Extract memories from interactions",
    description:
      "Scan recent captured interactions for memory-intent phrases and propose memory candidates (deterministic, no LLM). Dry-run by default; pass apply=true to create them (source=captured).",
    inputSchema: extractMemoriesInput,
  },
  withAuth("extract_memories", (args) => extractMemoriesHandler(args))
);

function isSupportedHarness(): boolean {
  const env = process.env as Record<string, string | undefined>;
  if (env.OPENCODE || env.CLAUDE_CODE_ENTRYPOINT || env.CLAUDECODE) return true;
  const harness = (env.MCP_HARNESS ?? env.HARNESS ?? "").toLowerCase();
  if (harness.includes("opencode") || harness.includes("claude")) return true;
  const argv = process.argv.join(" ").toLowerCase();
  if (argv.includes("opencode") || argv.includes("claude")) return true;
  return false;
}

function childStderrTail(e: unknown): string {
  const stderr = (e as { stderr?: unknown } | null)?.stderr;
  if (typeof stderr !== "string") return "";
  const trimmed = stderr.trim();
  if (!trimmed) return "";
  return trimmed.length > 500 ? "..." + trimmed.slice(-500) : trimmed;
}

async function maybeAutoUpdate(): Promise<void> {
  if (process.env.MEMORY_AUTO_UPDATE === "off") return;
  try {
    const latest = await fetchLatestVersion();
    if (!needsUpdate(latest)) return;
    process.stderr.write(`[th-memory-mcp] update available: ${currentVersion()} -> ${latest}\n`);
    if (process.env.MEMORY_AUTO_APPLY !== "on") {
      process.stderr.write(`[th-memory-mcp] run 'th-memory update --apply' to install.\n`);
      return;
    }
    // Best-effort in-place update via the installed CLI; never throws to the caller.
    try {
      const cliPath = join(dirname(fileURLToPath(import.meta.url)), "dist", "cli.js");
      if (existsSync(cliPath)) {
        execFileSync(process.execPath, [cliPath, "update", "--apply", "--yes"], {
          stdio: "pipe",
          encoding: "utf8",
          timeout: 120000,
        });
        process.stderr.write(`[th-memory-mcp] auto-update applied: ${currentVersion()} -> ${latest}\n`);
      } else {
        process.stderr.write(`[th-memory-mcp] dist/cli.js missing; run 'th-memory update --apply' manually.\n`);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const tail = childStderrTail(e);
      process.stderr.write(
        `[th-memory-mcp] auto-update failed: ${message}${tail ? ` (child stderr: ${tail})` : ""}\n`
      );
      process.stderr.write(`[th-memory-mcp] run 'npm install -g th-memory-mcp@${latest}' manually if this persists.\n`);
    }
  } catch {
    /* silently ignore update check failures */
  }
}

async function main(): Promise<void> {
  if (!isSupportedHarness()) {
    console.error(
      "[th-memory-mcp] note: running outside OpenCode/Claude Code — auto-capture unavailable, MCP tools still work. See README 'Works with other harnesses'."
    );
  }
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[th-memory-mcp] ready on stdio`);
  // Fire-and-forget: the update check must never delay the handshake or crash
  // the process when GitHub is unreachable. maybeAutoUpdate swallows failures
  // internally; the extra catch guards against anything thrown outside its try.
  void maybeAutoUpdate().catch(() => {});
}

main().catch((e) => {
  const msg = e instanceof Error ? e.message : String(e);
  console.error(`[th-memory-mcp] fatal: ${redactSecrets(msg)}`);
  process.exit(1);
});
