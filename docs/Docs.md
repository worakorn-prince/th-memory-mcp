# th-memory-mcp — Full Documentation

The complete reference: requirements, quick start, architecture, all 16 tools, the CLI, authentication, scope isolation, encryption, backups and troubleshooting.

For a one-screen overview see [../README.md](../README.md). Harness setup guides live in [`../setup/`](../setup/).

---

## Requirements

- **Node.js 22.23.4+, 24.22.1+, or 26.12.1+** — patched releases only; the server relies on `import.meta.url` and the native `better-sqlite3-multiple-ciphers@13.1.1` driver. Node.js 20 is EOL and unsupported. CI tests the minimum patched version of each supported line (22/24/26).
- **npm** — for `npm install`, `npm run build`, `npm test`. No external services, accounts, or API keys — everything lives in a single local SQLite file.
- **OpenCode** — the host that loads the MCP server and the auto-capture plugin (any build with MCP over stdio + plugins). The plugin uses `node:sqlite` on OpenCode Desktop/Node 22.5+ and falls back to `bun:sqlite` on the Bun-based CLI.
- **OS: Windows / macOS / Linux** — cross-platform (Node); Windows: set `MEMORY_DB_PATH` with `setx`, macOS/Linux: `export` in your shell profile.

> **Security:** Use a patched Node.js release — check your runtime with `npx is-my-node-vulnerable`. `npm audit` covers npm dependencies only, not Node.js core CVEs.

> **Audit:** Audited by [AddonAudit](https://addonaudit.com/addon/io-github-worakorn-prince-th-memory-mcp/) — v2.4.3 passed every published check with 0 advisories (critical/high/medium/low, audited 9 Nov 2026). This is an automated smoke test, not a security guarantee.

## Quick Start

**Fastest path:** `npm run quickstart` (after cloning) builds, wires `opencode.json`/`opencode.jsonc`, deploys the plugin, and sets `MEMORY_DB_PATH` — the steps below are the manual equivalent. **npm alternative:** `npm install -g th-memory-mcp` (or `npx th-memory-mcp`) and point `mcp.command` to `th-memory-mcp` instead of `dist/index.js` (plugin still from this repo; not on GitHub Packages anymore).

```bash
# 1. Clone and build
git clone https://github.com/worakorn-prince/th-memory-mcp.git
cd th-memory-mcp && npm install && npm run build
# 2. Share one DB between the server and the plugin
setx MEMORY_DB_PATH "$PWD/data/memory.db"      # Windows (PowerShell)
# export MEMORY_DB_PATH="$PWD/data/memory.db"  # macOS/Linux — add to your shell profile (~/.zshrc)
```

3. Merge this into `~/.config/opencode/opencode.json` (replace `<REPO>` with the absolute clone path; ready-made block in [`../setup/opencode.example.json`](../setup/opencode.example.json)). `MEMORY_DB_PATH` must be the SAME file for server and plugin — a system/user-level env var covers both; `environment` below covers the server only. Example rules: [`../setup/AGENTS.memory.example.md`](../setup/AGENTS.memory.example.md) (attachable at project level).

```json
{ "instructions": ["<REPO>/setup/AGENTS.memory.example.md"],
  "mcp": { "memory": { "type": "local", "command": ["node", "<REPO>/dist/index.js"], "enabled": true, "environment": { "MEMORY_DB_PATH": "<REPO>/data/memory.db" } } } }
```

**npm users (no clone):** if you installed from npm (`npm i -g th-memory-mcp` or `npx th-memory-mcp`), use this pathless block instead — pick one of the two, not both ([`../setup/opencode.npx.example.json`](../setup/opencode.npx.example.json)):

```json
{ "mcp": { "memory": { "type": "local", "command": ["npx", "-y", "th-memory-mcp"], "enabled": true } } }
```

Choose one: the repo-clone block uses `<ABSOLUTE_PATH>` (from `setup/opencode.example.json`); the npm block uses `npx -y` (from `setup/opencode.npx.example.json`). On Windows, replace `~` in `MEMORY_DB_PATH` with a full path (e.g. `C:/Users/<you>/.th-memory/memory.db`); `~` works on macOS/Linux.

4. (Optional) Auto-capture: deploy the dual-mode plugin to a **directory** (OpenCode V2 only auto-discovers local plugins from a folder) — `src/plugin/learning-capture.ts` → `~/.config/opencode/plugins/learning-capture/index.ts`
5. **Restart OpenCode** (config loads at startup only), then try: *"Remember that I prefer pnpm"* → new session → *"What package manager do I prefer?"*

The plugin works in both modes: OpenCode V2 calls the default export's `id` + `setup(ctx)` (domain hooks for prompt/tool/compaction/failure events), while V1 (1.18.29+) calls the same default export's `server()`, which returns the legacy hook object. One file, no runtime import of `@opencode/plugin` (types only), so it loads under both Node and Bun.

If startup reports `Failed to load plugin ... Received protocol 'bun:'` or the plugin is silently ignored on V2, you are on an older install layout. Re-deploy the current `src/plugin/learning-capture.ts` to `~/.config/opencode/plugins/learning-capture/index.ts`; a legacy `~/.config/opencode/plugins/learning-capture.ts` is renamed to `.bak-<timestamp>` by `npm run quickstart` (never deleted). It loads `node:sqlite` first and only falls back to `bun:sqlite` under Bun.

## Architecture

OpenCode loads the plugin `learning-capture` (dual-mode V1/V2, Node/Bun) — auto-captures prompt/tool/error into the DB, injects the profile on compaction — and the MCP server `th-memory-mcp` (Node stdio) exposing the 16 tools on that same SQLite DB; global rules (`memory-protocol.md`) teach the AI to use them.

## Why th-memory-mcp?

- **Context-based learning, not fine-tuning** — captures your preferences, corrections, and habits, then recalls them next session; no data leaves your machine.
- **100% local & private** — one SQLite file, no cloud, no external API; secrets (`api_key=`, `password:`, `token`) filtered before storage.
- **Low overhead & resilient** — tool calls are capped (bounded output, low single-digit ms on typical databases) and degrade gracefully if the DB is unavailable; at 20,000 memories the latest v3.0.1 normal-profile run measured a full `retrieve` at 73.5 ms — see [PERFORMANCE.md](PERFORMANCE.md).
- **Open & extensible** — MIT licensed; 16 documented tools, rule-based distill, auto-capture plugin; Node + the native `better-sqlite3-multiple-ciphers@13.1.1` driver; no other native extensions.

## Performance

Measured with the internal benchmark harness on the same machine and deterministic seed 42;
profile normal = **20,000 memories / 5,000 queries**. Each cell shows the latest three runs for
that version, ordered oldest → newest. The v3.0.0 retro used the same harness and framework as
v3.0.1. Absolute values are machine-specific; the direction and proportion of changes matter more
than any single value.

| metric | 2.5.1 | 3.0.0 | 3.0.1 |
|---|---:|---:|---:|
| insert throughput (mem/s) | 352.6 / 331.9 / 320.5 | 331.7 / 277.4 / 361.5 | 348.0 / 337.4 / 352.9 |
| `retrieve` @20k (ms) | 103.9 / 106.2 / 90.3 | 75.8 / 87.2 / 82.2 | 76.7 / 74.4 / 73.5 |
| `get_context` @20k (ms) | 102.5 / 116.5 / 86.2 | 70.3 / 70.7 / 80.5 | 70.5 / 68.5 / 69.5 |
| `recall` p95 (ms) | 1.00 / 2.00 / 1.00 | 1.00 / 2.00 / 1.00 | 2.00 / 2.00 / 1.00 |
| DB size (MB) | 101.1 / 101.1 / 101.1 | 101.1 / 101.3 / 100.7 | 100.7 / 100.7 / 100.7 |

In profile normal, v3.0.0/v3.0.1 `retrieve` / `get_context` took ~68–87 ms, faster than the
~86–116 ms measured for 2.5.1. Peak RSS is higher for v3.0.x: quick ~262–306 MB vs ~110–199 MB
for 2.5.1, and normal ~432 MB vs ~113–203 MB. This coincides with the auth/encryption modules
and native `better-sqlite3-multiple-ciphers`; these runs do not isolate which component consumed
the extra memory. The latest v3.0.0 and v3.0.1 quality results are unchanged: storage 100%, scope
selection 100%, cross-scope contamination 0%, supersession 100%, R@5 90.6%, MRR 1.000,
semantic-hard MRR 0.955, non-crash 100%, and graph hop1 100%.

The 2.5.2 root-cause fixes remain in place: FTS5 index writes no longer scan the whole table per
record, and retrieval no longer re-reads and re-decodes every embedding BLOB. The retrieval cache
is an **exact** contiguous scan — no ANN, no approximation — bounded by
`MEMORY_VECTOR_CACHE_MB` (default 64 MB, `0` disables it). Full method, all three profile tables,
quality gates and reproduction commands: **[PERFORMANCE.md](PERFORMANCE.md)**.

## Highlights

- **Structured memory** — preferences with confidence scoring plus `lesson` records (situation → mistake → correction), not just flat facts.
- **Lifecycle, temporal & conflict-aware** — states (active/stale/superseded/archived), confidence/importance/salience scoring, per-type decay, validity intervals for point-in-time truth and supersession chains; duplicate/contradiction resolution keeps both sides of ambiguous evidence.
- **Hybrid retrieval** — `get_context` blends FTS5 keyword search with dependency-free lexical fuzzy matching (hashed n-gram similarity, 512-dim FNV-1a) via RRF fusion, then assembles a token-budgeted context with optional memory-graph expansion.
- **Consolidation** — clusters similar memories into derived ones with full provenance (`derived_from` links).
- **First-class Thai / i18n** — Thai-aware FTS5: Thai text is word-segmented (`Intl.Segmenter`) and indexed with a mark-aware tokenizer, so words inside unspaced Thai text are searchable and tone marks stay significant (`ติดตัง` ≠ `ติดตั้ง`); a tone-tolerant `looseForm` channel, curated TH↔EN synonyms, and a personal Thai dict round it out — all reusable standalone via the zero-dep `thai-fts` CLI ([thai-fts.md](thai-fts.md)); Thai and English are accepted interchangeably.

## Works with other harnesses

A standard MCP server: 16 tools anywhere MCP-over-stdio works; all harnesses share one SQLite file via `MEMORY_DB_PATH`. Auto-capture needs a hook runtime (built into OpenCode, bridged for Claude Code).

| Feature | OpenCode | Claude Code | Qwen Code | Codex | Cursor | DeepSeek Harness (dsh) |
|---|---|---|---|---|---|---|
| 16 MCP tools | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ `mcp__memory__*` |
| Auto-capture (background) | ✅ plugin | ✅ [hooks](../setup/CLAUDE_CODE_HOOKS.md) | ⚠️ adapter | ❌ manual | ❌ Rules | ❌ manual |
| Profile injection | ✅ compaction | ✅ UserPromptSubmit | ❌ `get_profile` | ❌ `get_profile` | ❌ `get_profile` | ❌ `get_context` |
| Lexical fuzzy matching | ✅ (v2.0) | ✅ (v2.0) | ✅ (v2.0) | ✅ (v2.0) | ✅ (v2.0) | ✅ (v2.0) |

- **Claude Code** ([../setup/CLAUDE_CODE_HOOKS.md](../setup/CLAUDE_CODE_HOOKS.md)) — drop-in hooks replace the plugin: capture + profile injection on `UserPromptSubmit`/`PreCompact`, distill on `SessionEnd`. **Qwen Code** ([../setup/QWEN_SETUP.md](../setup/QWEN_SETUP.md)) — MCP fully; hooks need a small Gemini-CLI adapter. **Codex** ([../setup/CODEX_SETUP.md](../setup/CODEX_SETUP.md)) · **Cursor** ([../setup/CURSOR_SETUP.md](../setup/CURSOR_SETUP.md)) — manual tools. **DeepSeek Harness** ([../setup/DSH_SETUP.md](../setup/DSH_SETUP.md)) — official MCP bridge (`@deepseek-ai/dsh-mcp-client`), tools exposed as `mcp__memory__*`; no auto-capture — rely on explicit `remember`/`recall` plus a short shared model instruction.

## Authentication (opt-in)

Default is **off** — v2.5.2 behaviour (caller-supplied `userId`, auto-created on first write). Set `MEMORY_AUTH=on` to require a server-verified identity at startup. Identity is read from the **process environment only**, never from tool arguments.

| Flag | Values | Default | Effect |
|---|---|---|---|
| `MEMORY_AUTH` | `off` \| `on` | `off` | `on` = resolve identity at startup and stop auto-creating users from caller ids; missing/invalid/revoked token exits the server with code 2 |
| `MEMORY_AUTH_TOKEN` | token (`thm_<userId>_<secret>`) | — | identity source (inline) |
| `MEMORY_AUTH_TOKEN_FILE` | path | — | identity source (file; 0600 recommended, trailing whitespace trimmed) |

```bash
th-memory auth add-user alice --name Alice --role writer   # admin CLI, MEMORY_AUTH not required
th-memory auth issue-token alice --label laptop            # prints the token ONCE — store it now
th-memory auth list                                        # labels + hash prefixes, never tokens
th-memory auth revoke <hash-prefix|label>                  # sets revoked_at
```

Tokens are stored **hash-only** (`sha256`) in `auth_tokens`; the plaintext is printed exactly once by `issue-token`. With `MEMORY_AUTH=on`, minting users is blocked on **all** production write paths — `create_memory` throws for an unknown `userId`, and `import_memory` skips payload users (an unknown row owner fails the whole import atomically) — so users/tokens are created via the admin CLI only. Ph-1 closes identity minting only — per-tool RBAC (Ph-2) and scope-ownership binding (Ph-3) complete the picture, so this is **not yet a full authorization boundary** (see [SECURITY.md](../SECURITY.md)).

### Authorization (opt-in)

With `MEMORY_AUTH=on`, every tool call passes one role gate (`withAuth` in `src/auth/guard.ts`); with it off the gate is a pass-through and behaviour is unchanged. Roles are ranked and stored per user (`th-memory auth add-user <id> --role <role>`): `admin` ⊇ `owner` ⊇ `writer` ⊇ `reader`.

| Role | Tools allowed |
|---|---|
| `reader` | `recall`, `get_profile`, `get_context`, `memory_stats`, `search_history`, `get_recent_interactions` |
| `writer` | reader tools + `remember`, `save_lesson`, `update_memory`, `link_memory` |
| `owner` | writer tools + `forget`, `merge_memory`, `consolidate`, `export_memory`, `import_memory`, `extract_memories` |
| `admin` | all 16 (superset of `owner`; user/token admin is CLI-only, not an MCP tool) |

A call above the caller's role returns a normal bounded tool error — `error: denied: <tool> requires role <minRole> (auth enforced)` with `isError: true`. The handler never runs, so a denied call changes nothing; the caller's own roles are not echoed, and one bounded (redacted, 240-char) line is written to stderr. A tool with no policy entry cannot register at all (server boot fails), so a new tool cannot slip in unpoliced.

Roles gate **tools, not data**: scope-ownership binding (caller `userId` vs the authenticated identity, project/session membership, grants) is Phase 3. Interim gap: `search_history` and `get_recent_interactions` read interactions, which are shared/unscoped today, so any authenticated role can read them until Phase 3 adds `interactions.user_id`.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run build` | compile TypeScript → `dist/` |
| `npm start` | run the MCP server (stdio) from `dist/index.js` |
| `npm run distill` | interactions → profile sections + prune old data (`RETENTION_DAYS`, default 30) |
| `npm test` | build + full suite via `scripts/run-tests.mjs` (529 tests: 528 pass, 0 fail, 1 skip; `MEMORY_DB_PATH` is removed from the environment before the run so tests do not touch the user's real DB) |
| `node test/<name>.test.mjs` | run one suite: `capture`, `distill`, `lifecycle`, `temporal`, `conflict`, `retrieval`, `graph`, `context`, `consolidation`, `benchmark`, `security`, `thai_fts` |
| `node test/smoke.mjs` | end-to-end smoke test over JSON-RPC (16 tools) |

## Tools (16)

| Tool | Description |
|------|-------------|
| `remember` | upsert preference (category+key); re-save +0.1 confidence (cap 1.0) |
| `recall` | search preferences + lessons (FTS5) + recent matching interactions — run before a new task |
| `get_profile` | profile sections + top preferences + 5 most recent lessons |
| `save_lesson` | record a lesson from a correction (situation / mistake / correction) |
| `search_history` | search past prompts by keyword (200-char snippets) |
| `forget` | delete one row (preference/lesson/interaction) by id (+type avoids cross-table id clash) |
| `memory_stats` | counts by kind, DB size, oldest/newest interaction, profile sections |
| `get_recent_interactions` | recent raw interactions (filter by kind) — Smart Distill feedstock |
| `export_memory` | export to JSON under `data/exports/` only (filename auto-sanitized) |
| `get_context` | task-relevant memories via hybrid retrieval (+ graph expansion), token-budgeted |
| `consolidate` | cluster similar memories via embedding similarity; optionally create derived memories linked via `derived_from` |
| `link_memory` | typed link between two memories: supports/contradicts/supersedes/derived_from/related_to/caused_by/depends_on |
| `merge_memory` | merge a duplicate into canonical memory (source superseded; provenance in `metadata.merged_from`) |
| `update_memory` | update fields in place, or create a superseding memory when `content` changes (`supersede=false` edits in place) |
| `import_memory` | import from JSON (validates type, dedupes, never overwrites blindly); dry-run by default, `apply=true` to insert |
| `extract_memories` | scan recent interactions for memory-intent phrases, propose candidates (deterministic, no LLM); dry-run by default, `apply=true` to create (source=captured) |

## CLI (`th-memory`)

| Binary | Entry | Purpose |
|--------|-------|---------|
| `th-memory-mcp` | `dist/index.js` | MCP server (stdio) — the 16 tools above |
| `th-memory` | `dist/cli.js` | zero-dep local CLI (same DB via `MEMORY_DB_PATH`) |

Usage: `th-memory [--db <path>] [--json] [--plain] <command> [options]` — per-command help via `th-memory <command> --help`. `highlight`/`recall --highlight`: matches underlined (`ESC[4m`) on a color TTY, else `[mem]`…`[/mem]` markers (piped, `--plain`, `--json`).

| Flag | Effect |
|------|--------|
| `--db <path>` | use this SQLite file (sets `MEMORY_DB_PATH`) |
| `--json` | print JSON `{ok,data}` instead of plain text |
| `--plain` / `--no-color` | disable colors |
| `-h, --help` / `-V, --version` | show help / print version |

| Command | Usage |
|---------|-------|
| `remember` | `remember --category <c> --key <k> --value <v\|->` — save a preference (`--value -` reads from stdin) |
| `recall` | `recall <topic> [--limit <n>] [--highlight]` — search memory |
| `forget` | `forget <id> [--type <t>]` — delete by id (`t`: `memory\|preference\|lesson\|interaction`) |
| `export` | `export [--include-interactions] [--filename <n>]` — export to `data/exports/*.json` |
| `import` | `import (--file <p>\|--json <s>) [--apply] [--user-id <id>]` — import backup (dry-run by default) |
| `stats` | `stats` — memory statistics |
| `profile` | `profile` — distilled user profile |
| `history` | `history [--query <q>] [--limit <n>]` — search past prompts (no query = recent prompts) |
| `recent` | `recent [--limit <n>] [--kind <k>]` — recent interactions (`k`: `prompt\|tool_call\|error`) |
| `highlight` | `highlight [text...] -q <topic> [--limit <n>]` — highlight topic matches (empty text = stdin pipe) |
| `auth` | `auth <add-user\|issue-token\|list\|revoke\|backfill-interactions> [opts]` — opt-in identity/token admin (see below) |
| `grant` | `grant <add\|remove\|list> --user <id> --kind` `USER`, `PROJECT`, `SESSION`, `GLOBAL` `--ref <target> --permission read\|write` — scope grants admin (see below) |
| `db` | `db <rekey\|verify-backup\|restore\|drill> [opts]` — encryption admin: rotate the key, verify a backup, restore it, rehearse a restore (see Encryption at Rest) |

```bash
th-memory remember --category coding_pref --key package_manager --value pnpm
th-memory recall pnpm --limit 5
echo "I prefer pnpm for installs" | th-memory highlight -q pnpm

# Scope grants (Phase 3, opt-in, requires MEMORY_AUTH=on)
th-memory grant add --user alice --kind USER --ref bob --permission read
th-memory grant list --user alice
```

## Daily usage

The AI accepts Thai and English interchangeably; long-term care: `npm run distill` summarizes stats and prunes interactions older than 30 days.

- "Remember that..." → `remember` — save a preference
- "Summarize memory" / "distill memory" → **Smart Distill** — AI reads `get_recent_interactions`, finds patterns, saves insights itself
- "How is my memory?" / "memory status" → `memory_stats`
- "Export memory" / "backup memory" → `export_memory`
- "Search history..." → `search_history` · "Forget..." → `forget`

## data/ structure

```
data/
├── memory.db          # SQLite (WAL mode) — main DB (+ .db-wal, .db-shm); path overridable via MEMORY_DB_PATH
└── exports/           # JSON files from export_memory (writeable only in this dir)
# everything in data/ is git-ignored
```

## Scope Isolation (Phase 3, opt-in, requires `MEMORY_AUTH=on`)

With `MEMORY_AUTH=on`, every tool's scope is derived **from the verified identity**, never from raw arguments:

- **Ownership**: writes (preferences, lessons, memories) go to the caller's own USER scope by default. Writing another user's scope requires an explicit grant.
- **Grants**: `th-memory grant add --user <id> --kind` `USER`, `PROJECT`, `SESSION`, `GLOBAL` `--ref <target> --permission read|write` allows cross-scope access. Grants are non-escalatable: read never implies write.
- **Read filtering**: `recall`, `get_profile`, `search_history`, `get_recent_interactions`, `memory_stats`, `export_memory` only return rows the identity may see (own USER + GLOBAL, plus granted scopes; anonymous interactions visible to owner/admin only).
- **Capture attribution**: optional `MEMORY_CAPTURE_USER=<external_id>` (read by the plugin/capture core) tags new interaction rows; unknown id → NULL (never mints a user). NULL interactions are owner/admin-only in enforcement.
- **Audit**: every enforced decision (allow + deny) is recorded in `audit_log` with bounded, content-free fields (`tool`, `kind`, `decision`, `reason`, `scope_kind`, `scope_ref`). Legacy mode writes no audit rows.

See `SECURITY.md` for the full threat model, role matrix, and grant semantics.

## Encryption at Rest (Phase 4, opt-in, requires `MEMORY_ENCRYPTION=on`)

With `MEMORY_ENCRYPTION=on` and a key, the entire database file — including WAL and SHM files — is encrypted via SQLCipher (via `better-sqlite3-multiple-ciphers`):

- **One-time migration**: an existing plaintext DB is migrated on first startup (verified copy, then an atomic `.enc.bak` → live swap). The migration handles FTS5 correctly (virtual tables are recreated from their own DDL and their shadow tables are never copied by hand), and `recoverEncryptionState()` repairs a crash at any point on the next start.
- **Start from a quiet database**: stop every process that has the file open (the MCP server *and* the capture plugin) before enabling encryption for the first time. The conversion copy is not one long snapshot, so a concurrent writer makes the verification abort (fail-closed) instead of promoting an incomplete file.
- **All data encrypted**: main DB, WAL, SHM, FTS5 indexes, vector embeddings — everything.
- **Key sources** (exactly one is used, highest first):
  | Variable | Use |
  |---|---|
  | `MEMORY_ENCRYPTION_KEY` | base64 32 bytes inline |
  | `MEMORY_ENCRYPTION_KEY_FILE` | path to a `0600` file holding the base64 key |
  | `MEMORY_ENCRYPTION_KEY_CMD` | command that prints the key (run without a shell, 5 s timeout) — for an OS keyring |
- **OS keyring examples** (`MEMORY_ENCRYPTION_KEY_CMD`): macOS `security find-generic-password -s th-memory-mcp -w`; Linux `secret-tool lookup service th-memory-mcp`; Windows any wrapper that prints the key (e.g. a PowerShell one-liner over a DPAPI-protected file).
- **Backup**: `th-memory db backup [--out <file>]` vacuum-copies the live database into a hidden staging file, opens it with the key (`integrity_check` + row counts) and only then renames it into place — a killed backup can never leave a partial `<name>`. The boot-time pre-migration backup (`backupDatabase()`) uses the same path, and `backupEncryptedDB()` keeps the previous copy as `<name>.1`. Verify any copy with `th-memory db verify-backup <file>`; a partial or corrupted copy is reported, never used.
- **Restore / drill**: `th-memory db restore <backup> --to <path> [--force]` and `th-memory db drill [--backup <file>]` (restores into a temp dir, verifies integrity and compares row counts with the live DB).
- **Key rotation**: `th-memory db rekey --new-key-file <path>` (or `--new-key <base64>`); crash-safe, and the old key stops working immediately.
- **Cipher**: AES-256-CBC (SQLCipher default), page size 4096, KDF iterations 256000 (`MEMORY_ENCRYPTION_KDF_ITER`).
- **Default (off)**: byte-identical to a plaintext install — no encryption overhead, no extra native build if the driver is already installed.

```bash
# Generate a key
openssl rand -base64 32

# Enable encryption
export MEMORY_ENCRYPTION=on
export MEMORY_ENCRYPTION_KEY="<your-base64-key>"
th-memory-mcp  # or th-memory <command>

# Rotate the key (server stopped)
th-memory db rekey --new-key-file ./new.key

# Take a backup, verify it, then rehearse a restore
th-memory db backup --out data/backups/memory.db
th-memory db verify-backup data/backups/memory.db
th-memory db drill --backup data/backups/memory.db
```

## Known Limitations

- **Encryption is application-layer** — a local user with filesystem access to `data/memory.db` AND the encryption key (in env/process memory) can decrypt. For defense-in-depth: OS full-disk encryption (BitLocker / FileVault / LUKS) + restrict key access.
- **Key in process memory** — the decoded key resides in process memory; OS-level protections (no swap, locked memory) recommended for high-security environments.
- **`MEMORY_ENCRYPTION_KEY_CMD` is trusted** — it runs an operator-supplied program with the server's privileges; treat it as an admin-only setting.
- **No HSM/TPM integration** — the key comes from env, a file, or a command (an OS keyring through the command form is supported; there is no bundled native keyring client).
- **Backup is encrypted with the same key** — if the key is compromised, all backups are compromised. Keep one generation (`<name>.1`) and rehearse restores with `db drill`.
- **Not a full boundary until OS-level isolation** — scope isolation + encryption is application-layer; OS-level DB file access bypasses app-level checks.

## License

[MIT](../LICENSE) © 2026 worakorn-prince — see [LICENSE](../LICENSE) for the full text.
