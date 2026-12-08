# th-memory-mcp — เอกสารฉบับเต็ม

ข้อมูลครบถ้วน: ความต้องการของระบบ, เริ่มใช้งาน, สถาปัตยกรรม, เครื่องมือทั้ง 16 ตัว, CLI, การยืนยันตัวตน, การแยกขอบเขตข้อมูล (scope), การเข้ารหัส, การสำรองข้อมูล และการแก้ปัญหา

ภาพรวมแบบสั้นดูที่ [../README.th.md](../README.th.md) · คู่มือตั้งค่าตามเครื่องมืออยู่ใน [`../setup/`](../setup/)

---

## Requirements (ความต้องการระบบ)

- **Node.js 22.23.4+, 24.22.1+ หรือ 26.12.1+ และ npm** — เฉพาะรุ่นที่ได้รับ patch; server ใช้ `import.meta.url` และ native driver `better-sqlite3-multiple-ciphers@13.1.1`; CI ทดสอบรุ่น patch ขั้นต่ำของแต่ละ line (22/24/26); Node 20 EOL แล้ว เม.ย. 2026 และไม่รองรับ — ติดตั้ง dependencies และรัน build/test ด้วย npm (`npm install`, `npm run build`, `npm test`); ไม่ต้องมี external services, บัญชี หรือ API key — ทุกอย่างอยู่ในไฟล์ SQLite เดียวในเครื่อง
- **OpenCode** — โปรแกรมหลักที่โหลด MCP server และ plugin auto-capture (รองรับ MCP over stdio + plugins); plugin ใช้ `node:sqlite` บน OpenCode Desktop/Node 22.5+ และ fallback ไป `bun:sqlite` บน CLI ที่ใช้ Bun
- **OS: Windows / macOS / Linux** — ข้ามแพลตฟอร์ม (Node); Windows ตั้ง `MEMORY_DB_PATH` ด้วย `setx`, macOS/Linux ใช้ `export` ใน shell profile

> **ความปลอดภัย:** ใช้ Node.js รุ่นที่ได้รับ patch — ตรวจ runtime ด้วย `npx is-my-node-vulnerable`; `npm audit` ครอบคลุมเฉพาะ dependencies ของ npm ไม่ครอบคลุม CVE ใน Node.js core

> **การตรวจสอบ:** ผ่านการ audit โดย [AddonAudit](https://addonaudit.com/addon/io-github-worakorn-prince-th-memory-mcp/) — v2.4.3 ผ่านทุกข้อที่เผยแพร่ด้วย 0 advisories (critical/high/medium/low, ตรวจเมื่อ 9 พ.ย. 2026) เป็นการทดสอบอัตโนมัติ ไม่ใช่การรับประกันความปลอดภัย

## Quick Start (เริ่มใช้งานไว)

**ทางที่เร็วที่สุด:** `npm run quickstart` (หลัง clone) — build, ต่อไฟล์ `opencode.json`/`opencode.jsonc`, วาง plugin และตั้ง `MEMORY_DB_PATH` ให้ในคำสั่งเดียว (ขั้นตอนด้านล่างคือสิ่งที่สคริปต์ทำ) **ติดตั้งผ่าน npm (อีกทาง):** `npm install -g th-memory-mcp` (หรือ `npx th-memory-mcp`) แล้วชี้ `mcp.command` ไปที่ `th-memory-mcp` แทน `dist/index.js` (plugin ยังมาจาก repo นี้; ไม่พับลิชขึ้น GitHub Packages แล้ว)

```bash
# 1. Clone และ build
git clone https://github.com/worakorn-prince/th-memory-mcp.git
cd th-memory-mcp && npm install && npm run build
# 2. ให้ server และ plugin ใช้ DB เดียวกัน (Windows; macOS/Linux ใช้ export แบบบรรทัดล่าง)
setx MEMORY_DB_PATH "$PWD/data/memory.db"      # Windows (PowerShell)
# export MEMORY_DB_PATH="$PWD/data/memory.db"  # macOS/Linux — เพิ่มใน shell profile (~/.zshrc)
```

3. Merge นี่เข้า `~/.config/opencode/opencode.json` (แทน `<REPO>` ด้วย path เต็มของโฟลเดอร์ที่ clone; บล็อกสำเร็จรูปดู [`../setup/opencode.example.json`](../setup/opencode.example.json)) — `MEMORY_DB_PATH` ต้องชี้ไฟล์ DB เดียวกันทั้ง server และ plugin:

```json
{ "instructions": ["<REPO>/setup/AGENTS.memory.example.md"],
  "mcp": { "memory": { "type": "local", "command": ["node", "<REPO>/dist/index.js"], "enabled": true, "environment": { "MEMORY_DB_PATH": "<REPO>/data/memory.db" } } } }
```

**ผู้ใช้ npm (ไม่ clone repo):** ถ้าติดตั้งจาก npm (`npm i -g th-memory-mcp` หรือ `npx th-memory-mcp`) ให้ใช้บล็อกแบบไม่มี absolute path นี้แทน — เลือกทางใดทางหนึ่งเท่านั้น ([`../setup/opencode.npx.example.json`](../setup/opencode.npx.example.json)):

```json
{ "mcp": { "memory": { "type": "local", "command": ["npx", "-y", "th-memory-mcp"], "enabled": true } } }
```

เลือกทางใดทางหนึ่ง — repo clone ใช้ `<ABSOLUTE_PATH>` (จาก `setup/opencode.example.json`), ผู้ใช้ npm ใช้ `npx -y` (จาก `setup/opencode.npx.example.json`) และบน Windows ต้องแทน `~` ใน `MEMORY_DB_PATH` ด้วย path เต็ม (เช่น `C:/Users/<you>/.th-memory/memory.db`); `~` ใช้ได้บน macOS/Linux

4. (Optional) เปิด auto-capture: deploy plugin แบบ dual-mode ลง **โฟลเดอร์** (OpenCode V2 auto-discover local plugin จากโฟลเดอร์เท่านั้น) — `src/plugin/learning-capture.ts` → `~/.config/opencode/plugins/learning-capture/index.ts`
5. **Restart OpenCode** (config โหลดตอน start เท่านั้น) แล้วลองใช้: *"จำไว้ว่าฉันชอบใช้ pnpm"* → เปิด session ใหม่ → *"ฉันชอบ package manager อะไร?"*

plugin ไฟล์เดียวรองรับทั้งสองโหมด: OpenCode V2 เรียก `id` + `setup(ctx)` จาก default export (ลงทะเบียน domain hooks สำหรับ prompt/tool/compaction/event ล้มเหลว) ส่วน V1 (1.18.29+) เรียก `server()` จาก default export เดียวกันเพื่อรับ legacy hook object — ไม่มี runtime import ของ `@opencode/plugin` (ใช้ `import type` เท่านั้น) จึงโหลดได้ทั้ง Node และ Bun

ถ้าตอน start แจ้ง `Failed to load plugin ... Received protocol 'bun:'` หรือ V2 ไม่โหลด plugin เลย แสดงว่าใช้ layout การติดตั้งแบบเก่า — ให้ deploy `src/plugin/learning-capture.ts` ตัวล่าสุดไปที่ `~/.config/opencode/plugins/learning-capture/index.ts`; ไฟล์เก่า `~/.config/opencode/plugins/learning-capture.ts` จะถูก `npm run quickstart` เปลี่ยนชื่อเป็น `.bak-<timestamp>` (ไม่ลบ) และตัว plugin จะลอง `node:sqlite` ก่อนแล้ว fallback ไป `bun:sqlite` เฉพาะตอนรันบน Bun

## สถาปัตยกรรม

OpenCode โหลดสองส่วน: **plugin** `learning-capture` (dual-mode V1/V2, Node/Bun) — จับ prompt/tool/error ลง DB อัตโนมัติและฉีด profile กลับตอน compaction — และ **MCP server** `th-memory-mcp` (Node stdio) เปิด 16 tools บน SQLite DB เดียวกัน; กฎกลาง (`memory-protocol.md`) สอน AI ให้ใช้ tools

## ทำไมต้องใช้ th-memory-mcp?

- **Context-based learning, local 100%** — จับความชอบ/การถูกแก้/พฤติกรรม แล้วเรียกกลับเข้า context ครั้งหน้า โดยไม่ส่งข้อมูลออกนอกเครื่อง; SQLite ไฟล์เดียว ไม่มีคลาวด์/external API และกรอง secret (`api_key=`, `password:`, `token`) ก่อนบันทึกเสมอ
- **เบา ทนทาน เปิดกว้าง** — tool calls มีเพดาน (ขนาด output จำกัด, ระดับ ms ที่ DB ขนาดปกติ) และ graceful degradation เมื่อ DB ไม่พร้อม; ที่ 20,000 memories รอบ normal-profile ล่าสุดของ v3.0.1 วัด `retrieve` เต็มรูปแบบได้ 73.5 ms — ดู [PERFORMANCE.md](PERFORMANCE.md); Node + native driver `better-sqlite3-multiple-ciphers@13.1.1` เท่านั้น (ไม่มี native extension อื่น); MIT license, 16 tools, rule-based distill, plugin auto-capture
- **Lifecycle & temporal** — states (active/stale/superseded/archived), confidence/importance/salience, decay ต่อ type, validity intervals รองรับ point-in-time truth และ supersession chains
- **Conflict-aware & consolidation** — ตรวจจับ duplicate/contradiction และเก็บทั้งสองฝ่ายของหลักฐานที่ขัดแย้ง; คลัสเตอร์ความจำที่คล้ายกันเป็น derived memory พร้อม provenance (`derived_from`)
- **Hybrid retrieval & ไทย** — `get_context` ผสาน FTS5 + local vector embedding (RRF fusion) แบบ token budget พร้อมขยายผ่าน memory graph; tokenize ไทยใน distill และ Thai-aware FTS5 แบ่งคำไทยด้วย `Intl.Segmenter` + tokenizer ที่เก็บวรรณยุกต์/สระไว้ใน token ทำให้ค้นคำไทยในข้อความที่เขียนติดกันได้ และวรรณยุกต์ยังมีผลต่อการ match (`ติดตัง` ≠ `ติดตั้ง`); มีช่องแบบทนวรรณยุกต์ (`looseForm`), คำพ้อง TH↔EN และพจนานุกรมไทยส่วนตัว นำกลับไปใช้ standalone ได้ผ่าน CLI ไร้ dependency `thai-fts` ([thai-fts.md](thai-fts.md)); รับไทย/อังกฤษสลับกันได้

## Performance (ประสิทธิภาพ)

วัดด้วย benchmark harness ภายในบนเครื่องเดียวกันและ seed 42 แบบ deterministic;
profile normal = **20,000 memories / 5,000 queries** แต่ละช่องแสดง 3 รอบล่าสุดของ version
นั้น เรียงจากเก่าไปใหม่ การ retro v3.0.0 ใช้ harness และ framework เดียวกับ v3.0.1 ตัวเลข
สัมบูรณ์ขึ้นกับเครื่อง จึงควรดูทิศทางและสัดส่วนของการเปลี่ยนแปลงมากกว่าค่าเดี่ยว

| metric | 2.5.1 | 3.0.0 | 3.0.1 |
|---|---:|---:|---:|
| insert throughput (mem/s) | 352.6 / 331.9 / 320.5 | 331.7 / 277.4 / 361.5 | 348.0 / 337.4 / 352.9 |
| `retrieve` @20k (ms) | 103.9 / 106.2 / 90.3 | 75.8 / 87.2 / 82.2 | 76.7 / 74.4 / 73.5 |
| `get_context` @20k (ms) | 102.5 / 116.5 / 86.2 | 70.3 / 70.7 / 80.5 | 70.5 / 68.5 / 69.5 |
| `recall` p95 (ms) | 1.00 / 2.00 / 1.00 | 1.00 / 2.00 / 1.00 | 2.00 / 2.00 / 1.00 |
| DB size (MB) | 101.1 / 101.1 / 101.1 | 101.1 / 101.3 / 100.7 | 100.7 / 100.7 / 100.7 |

ใน profile normal v3.0.0/v3.0.1 ใช้เวลา `retrieve` / `get_context` ~68–87 ms เร็วกว่า ~86–116 ms
ของ 2.5.1 ส่วน peak RSS ของ v3.0.x สูงขึ้น: quick ~262–306 MB เทียบกับ ~110–199 MB ของ 2.5.1
และ normal ~432 MB เทียบกับ ~113–203 MB ช่วงที่เพิ่มขึ้นตรงกับโมดูล auth/encryption และ
native `better-sqlite3-multiple-ciphers` แต่ยังไม่ได้วัดแยกว่าส่วนใดกิน memory เพิ่ม คุณภาพ
ล่าสุดของ v3.0.0 และ v3.0.1 เหมือนเดิมทุกตัว: storage 100%, scope selection 100%, cross-scope
contamination 0%, supersession 100%, R@5 90.6%, MRR 1.000, semantic-hard MRR 0.955, non-crash 100%
และ graph hop1 100%

การแก้ที่ต้นเหตุใน 2.5.2 ยังอยู่: การเขียน index บน FTS5 ไม่สแกนทั้งตารางต่อ record และการค้น
ไม่อ่าน+decode embedding BLOB ทั้งหมดใหม่ทุกครั้ง — cache ฝั่งค้นเป็นการสแกนแบบ **exact**
(ไม่ใช่ ANN/ประมาณผล) จำกัดด้วย `MEMORY_VECTOR_CACHE_MB` (default 64 MB, `0` = ปิด) วิธีวัด
ตารางครบทั้ง 3 profile, quality gates และคำสั่ง reproduce อยู่ที่
**[PERFORMANCE.md](PERFORMANCE.md)**

## Scripts

| คำสั่ง | คำอธิบาย |
|-------|----------|
| `npm run build` | compile TypeScript → `dist/` |
| `npm start` | รัน MCP server (stdio) จาก `dist/index.js` |
| `npm run distill` | interactions → profile sections + prune ข้อมูลเก่า (env `RETENTION_DAYS` default 30) |
| `npm test` | build + เทสทั้งชุดผ่าน entry point `scripts/run-tests.mjs` (529 tests: ผ่าน 528, fail 0, skip 1; ลบ `MEMORY_DB_PATH` ออกจาก environment ก่อนรัน เทสต์จึงไม่แตะ DB จริงของผู้ใช้) |
| `node test/<name>.test.mjs` | รันทีละ suite: `capture`, `distill`, `lifecycle`, `temporal`, `conflict`, `retrieval`, `graph`, `context`, `consolidation`, `benchmark`, `security` |
| `node test/smoke.mjs` | smoke test end-to-end ผ่าน JSON-RPC (16 tools) |

## Tools (16)

| Tool | คำอธิบาย |
|------|----------|
| `remember` | upsert preference (category+key); ยืนยันซ้ำ +0.1 confidence (cap 1.0) |
| `recall` | ค้น preferences + lessons (FTS5) + interactions ล่าสุดที่ match — ใช้ก่อนเริ่มงานใหม่ |
| `get_profile` | profile sections + top preferences + lessons ล่าสุด 5 รายการ |
| `save_lesson` | บันทึกบทเรียนจากการถูกแก้ (situation / mistake / correction) |
| `search_history` | ค้น prompt เก่าด้วย keyword (snippet 200 chars) |
| `forget` | ลบ row เดียว (preference/lesson/interaction) ตาม id (+type กัน id ชนข้ามตาราง) |
| `memory_stats` | counts แยก kind, ขนาด DB, interaction เก่า/ใหม่สุด, profile sections |
| `get_recent_interactions` | interactions ล่าสุดแบบดิบ (กรองตาม kind) — วัตถุดิบของ Smart Distill |
| `export_memory` | export เป็น JSON ลง `data/exports/` เท่านั้น (sanitize filename) |
| `get_context` | ประกอบความจำที่เกี่ยวข้องผ่าน hybrid retrieval (+ ขยายผ่าน graph), token budgeting |
| `consolidate` | คลัสเตอร์ความจำที่คล้ายกันด้วย embedding; สร้าง derived memory ผูกด้วย `derived_from` ได้ |
| `link_memory` | ลิงก์แบบมีประเภทระหว่างความจำสองอัน: supports/contradicts/supersedes/derived_from/related_to/caused_by/depends_on |
| `merge_memory` | รวมความจำซ้ำเข้า canonical (ต้นทาง superseded; provenance ใน `metadata.merged_from`) |
| `update_memory` | แก้ฟิลด์ที่เปลี่ยนได้ในที่ หรือสร้างความจำแทนที่เมื่อ `content` เปลี่ยน (`supersede=false` = แก้ในที่) |
| `import_memory` | นำเข้าจาก JSON (ตรวจ type, dedup, ไม่เขียนทับมืดบอด); dry-run by default, `apply=true` เพื่อเพิ่ม |
| `extract_memories` | สแกน interactions หาเจตนาบันทึกความจำ เสนอ candidates (ไม่ใช้ LLM); dry-run, `apply=true` เพื่อสร้าง (source=captured) |

## CLI (`th-memory`)

ไบนารี 2 ตัวใน `package.json` (`bin`): `th-memory-mcp` — MCP server (stdio) จาก `dist/index.js` (tools 16 ตัวข้างบน) และ `th-memory` — CLI ภายในเครื่องแบบ zero-dep (`dist/cli.js`, ใช้ DB เดียวกันผ่าน `MEMORY_DB_PATH`)

วิธีใช้: `th-memory [--db <path>] [--json] [--plain] <command> [options]` — help รายคำสั่ง: `th-memory <command> --help`; `highlight`/`recall --highlight` ขีดเส้นใต้ส่วนที่ตรง (`ESC[4m`) บน TTY สี มิฉะนั้นใช้ `[mem]`…`[/mem]` (pipe, `--plain`, `--json`)

| แฟล็ก | ผล |
|------|-----|
| `--db <path>` | ใช้ไฟล์ SQLite นี้ (ตั้งค่า `MEMORY_DB_PATH`) |
| `--json` | พิมพ์ JSON `{ok,data}` แทนข้อความธรรมดา |
| `--plain` / `--no-color` | ปิดสี |
| `-h, --help` / `-V, --version` | แสดง help / เวอร์ชัน |

| คำสั่ง | วิธีใช้ |
|--------|---------|
| `remember` | `remember --category <c> --key <k> --value <v\|->` — บันทึก preference (`--value -` อ่านจาก stdin) |
| `recall` | `recall <topic> [--limit <n>] [--highlight]` — ค้นความจำ |
| `forget` | `forget <id> [--type <t>]` — ลบตาม id (`t`: `memory\|preference\|lesson\|interaction`) |
| `export` | `export [--include-interactions] [--filename <n>]` — export ไป `data/exports/*.json` |
| `import` | `import (--file <p>\|--json <s>) [--apply] [--user-id <id>]` — นำเข้า backup (dry-run by default) |
| `stats` / `profile` | `stats` — สถิติความจำ; `profile` — โปรไฟล์ผู้ใช้ที่กลั่นแล้ว |
| `history` | `history [--query <q>] [--limit <n>]` — ค้น prompt เก่า (ไม่ใส่ query = ล่าสุด) |
| `recent` | `recent [--limit <n>] [--kind <k>]` — interactions ล่าสุด (`k`: `prompt\|tool_call\|error`) |
| `highlight` | `highlight [text...] -q <topic> [--limit <n>]` — ไฮไลต์คำที่ match (ไม่ใส่ text = อ่านจาก stdin) |

```bash
th-memory remember --category coding_pref --key package_manager --value pnpm
echo "I prefer pnpm for installs" | th-memory highlight -q pnpm
```

## ติดตั้งกับ OpenCode

จุดเพิ่มเติมจาก Quick Start: ตั้ง `MEMORY_DB_PATH` เป็น env var ระดับระบบ/ผู้ใช้ (เช่น `setx MEMORY_DB_PATH "D:/path/to/memory.db"`) จะครอบทั้ง server และ plugin โดยอัตโนมัติทุกโปรเจกต์ (plugin รันใน process เดียวกับ OpenCode); ส่วน `environment` ใน mcp ครอบเฉพาะ server — ใช้ [`../setup/opencode.example.json`](../setup/opencode.example.json) เป็นบล็อกสำเร็จรูป (global หรือ project) และกฎความจำตัวอย่างใน [`../setup/AGENTS.memory.example.md`](../setup/AGENTS.memory.example.md) (แนบระดับโปรเจกต์แทนได้)

## ใช้งานกับ DeepSeek Harness (dsh)

[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (`dsh`, agent harness แบบ everything-is-a-plugin ของ DeepSeek AI) มี MCP client ในตัว (`@deepseek-ai/dsh-mcp-client`) — ต่อ th-memory-mcp ผ่าน MCP bridge ได้โดยไม่ต้องเขียนปลั๊กอิน: 16 tools ถูก expose เป็น `mcp__memory__<tool>` (เช่น `mcp__memory__remember`)

**ไม่ซ้ำซ้อน** — dsh มีความจำระดับ session (session persistence, compaction, ค้น session เก่า) แต่ตั้งใจ delegate **ความจำระยะยาวข้าม session** ไปยัง memory MCP server (ซึ่งคือจุดที่ th-memory-mcp ถนัด: hybrid retrieval, conflict/temporal, ภาษาไทย)

วิธีติดตั้ง: [../setup/DSH_SETUP.md](../setup/DSH_SETUP.md) · ไฟล์ patch สำเร็จรูป: [`../setup/dsh/cordis.memory.example.yml`](../setup/dsh/cordis.memory.example.yml)

> dsh ยังเป็น developer preview (มี breaking changes ได้) — ใช้ช่อง MCP bridge ซึ่งเป็นขอบเขตที่เสถียร; auto-capture แบบ `learning-capture` ยังไม่รองรับบน dsh — ใช้การเรียก `mcp__memory__*` ชัดเจน + model instruction สั้นๆ แทน เหมือน Cursor/Codex

## การใช้งานประจำวัน

AI รับไทย/อังกฤษสลับกันได้ตลอด; ดูแลระยะยาว: รัน `npm run distill` เป็นครั้งคราวเพื่อสรุปสถิติ + ลบ interactions เก่าเกิน 30 วัน

- "จำไว้ว่า..." / "Remember that..." → `remember` — บันทึกความชอบ
- "สรุปความจำ" / "Summarize memory" / "distill memory" → **Smart Distill** — AI อ่าน `get_recent_interactions` วิเคราะห์ pattern แล้วบันทึก insight เอง
- "ระบบความจำเป็นไงบ้าง" / "memory status" → `memory_stats`
- "สำรองความจำ" / "Export memory" → `export_memory`
- "ค้นประวัติ..." / "Search history..." → `search_history` · "ลืม..." / "Forget..." → `forget`

## โครงสร้าง data/

```
data/
├── memory.db          # SQLite (WAL mode) — DB หลัก (+ .db-wal, .db-shm); override path ได้ผ่าน MEMORY_DB_PATH
└── exports/           # ไฟล์ JSON จาก tool export_memory (เขียนได้เฉพาะ dir นี้); นอกนั้นใน data/ ถูก git ignore
```

## ความปลอดภัย (opt-in)

ค่าเริ่มต้นไม่ตั้งอะไร = พฤติกรรมเหมือน 2.5.x ทุกไบต์ (ไม่มี auth, DB เป็น plaintext, ไม่มี I/O เพิ่ม)

### Authentication (Phase 1)

`MEMORY_AUTH=on` เปิด identity ที่ตรวจสอบจาก environment เท่านั้น (`MEMORY_AUTH_TOKEN` หรือ `MEMORY_AUTH_TOKEN_FILE`):

- เก็บเฉพาะ `sha256(token)` — plaintext พิมพ์ครั้งเดียวตอน `th-memory auth issue-token`
- token หาย/ผิด/ถูกเพิกถอน → stderr หนึ่งบรรทัด + exit 2 (ไม่มี fallback ไป plaintext)
- ไม่สร้าง user ใหม่จาก tool call (มีแต่ CLI): `th-memory auth add-user <id> --role <reader|writer|owner|admin>`

### Authorization / RBAC (Phase 2)

ทุก 16 tools ผ่าน choke point เดียว (`withAuth`) และถูก gate ด้วย role:

| Role | ทำอะไรได้ |
|---|---|
| `reader` | 6 read tools (`recall`, `get_profile`, `get_context`, `memory_stats`, `search_history`, `get_recent_interactions`) |
| `writer` | reader + `remember`, `save_lesson`, `update_memory`, `link_memory` |
| `owner` | writer + `forget`, `merge_memory`, `consolidate`, `export_memory`, `import_memory`, `extract_memories` |
| `admin` | ทั้งหมด (superset ผ่าน ranking) |

การถูกปฏิเสธคืนผลลัพธ์แบบ bounded `isError: true` (ไม่ throw MCP error) และไม่ echo role ของผู้เรียก

### การแยกขอบเขตข้อมูล (Phase 3)

- scope มาจาก identity ที่ตรวจสอบแล้ว ไม่ใช่จาก arguments — `userId` ที่ส่งมาเป็น "การตรวจ" ไม่ใช่ "อำนาจ"
- `scope_grants` ให้สิทธิ์ข้ามขอบเขตได้ (`USER`/`PROJECT`/`SESSION`/`GLOBAL` × `read|write`) — read ไม่ imply write
- `audit_log` บันทึกทุกการตัดสิน (allow + deny) แบบ bounded และไม่มีเนื้อหา
- `MEMORY_CAPTURE_USER=<external_id>` ใช้ระบุเจ้าของ interaction ที่ plugin เก็บ (ไม่รู้จัก → NULL ไม่สร้าง user)
- CLI: `th-memory grant add|remove|list`, `th-memory auth backfill-interactions --user <id>`

### การเข้ารหัสฐานข้อมูล (Encryption at Rest, opt-in)

`MEMORY_ENCRYPTION=on` + key เข้ารหัสทั้งไฟล์ (main DB, WAL, SHM, FTS5, embeddings) ด้วย SQLCipher
(`better-sqlite3-multiple-ciphers`):

| แหล่งคีย์ (ใช้ตัวแรกที่ตั้ง) | ตัวอย่าง |
|---|---|
| `MEMORY_ENCRYPTION_KEY` | base64 ของ 32 ไบต์ |
| `MEMORY_ENCRYPTION_KEY_FILE` | path ของไฟล์ `0600` ที่เก็บ base64 |
| `MEMORY_ENCRYPTION_KEY_CMD` | คำสั่งที่พิมพ์คีย์ออกมา (ไม่มี shell, timeout 5 วินาที) — ใช้กับ OS keyring |

```bash
openssl rand -base64 32                 # สร้างคีย์
export MEMORY_ENCRYPTION=on
export MEMORY_ENCRYPTION_KEY="<base64-32-bytes>"

th-memory db backup                     # backup (เก็บรุ่นก่อนหน้าเป็น .1)
th-memory db verify-backup <file>       # ตรวจว่า backup เปิดด้วยคีย์ได้ + integrity ok
th-memory db drill                      # ซ้อม restore ลง temp แล้วเทียบ row count
th-memory db restore <backup> --to <path> [--force]
th-memory db rekey --new-key-file <path>   # เปลี่ยนคีย์ (หยุด server ก่อน)
```

**ก่อนเปิด encryption ครั้งแรก:** หยุดทุก process (server + plugin + CLI อื่น) เพราะการย้ายข้อมูล
ไม่ใช่ snapshot เดียว และจะ abort แบบ fail-closed ถ้ามีคนเขียนระหว่างนั้น

### ข้อจำกัดที่ยังเหลือ

- การเข้ารหัสและการแยกขอบเขตเป็น **application layer** — ผู้ที่มีสิทธิ์ระดับ OS และเข้าถึงคีย์ได้ยังอ่านได้
  ควรใช้ full-disk encryption ร่วมด้วย
- คีย์อยู่ในหน่วยความจำ process; ไม่มี HSM/TPM ในตัว (ใช้ OS keyring ผ่าน `MEMORY_ENCRYPTION_KEY_CMD`)
- backup ใช้คีย์เดียวกัน — คีย์รั่วเท่ากับ backup รั่ว
- `MEMORY_ENCRYPTION_KEY_CMD` เป็นคำสั่งที่ผู้ดูแลให้มา และรันด้วยสิทธิ์ของ server (ตั้งได้เฉพาะผู้ดูแล)

## License

[MIT](../LICENSE) © 2026 worakorn-prince
