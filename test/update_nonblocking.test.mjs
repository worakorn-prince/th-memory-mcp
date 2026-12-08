// Regression: the startup auto-update check must never block the MCP handshake.
//
// We point MEMORY_UPDATE_API_URL at a local HTTP server that accepts the TCP
// connection and then never answers. Against that server:
//   1. `node dist/index.js` must still answer a JSON-RPC `initialize` quickly.
//   2. `fetchLatestVersion()` must reject on its own 3s timeout (not hang).
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import fs from "node:fs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

const { fetchLatestVersion } = await import("../dist/lib/update.js");

// Accepts connections and never writes a response, so any un-timed-out fetch
// to it would hang forever.
function startHangingServer() {
  const sockets = new Set();
  const server = http.createServer(() => {
    /* deliberately never respond */
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        port,
        url: `http://127.0.0.1:${port}/releases`,
        close: () =>
          new Promise((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

function spawnServer(extraEnv) {
  return spawn(process.execPath, [join(root, "dist", "index.js")], {
    cwd: root,
    env: { ...process.env, ...extraEnv },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
}

// Writes a JSON-RPC initialize request to stdin and resolves with the matching
// response object, or rejects if none arrives within timeoutMs / the child dies.
function initializeWithin(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    let stderr = "";
    let settled = false;

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout.off("data", onData);
      child.off("exit", onExit);
      child.off("error", onError);
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk) => {
      buffer += chunk.toString();
      let nl;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue; // ignore any non-protocol noise
        }
        if (msg && msg.id === 1 && (msg.result || msg.error)) finish(null, msg);
      }
    };
    const onExit = (code) =>
      finish(
        new Error(
          `child exited (${code}) before initialize response; stderr: ${stderr}`
        )
      );
    const onError = (err) => finish(err);

    const timer = setTimeout(
      () =>
        finish(
          new Error(
            `no initialize response within ${timeoutMs}ms; stderr: ${stderr}`
          )
        ),
      timeoutMs
    );

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.stdout.on("data", onData);
    child.once("exit", onExit);
    child.once("error", onError);

    child.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "update-nonblocking-test", version: "1.0.0" },
        },
      }) + "\n"
    );
  });
}

test(
  "MCP initialize succeeds while the update check hangs",
  { timeout: 20000 },
  async () => {
    const hanging = await startHangingServer();
    const db = join(os.tmpdir(), `th-mem-nonblock-${Date.now()}.db`);
    const child = spawnServer({
      MEMORY_AUTO_UPDATE: "on",
      MEMORY_UPDATE_API_URL: hanging.url,
      MEMORY_DB_PATH: db,
      NODE_ENV: "test",
    });
    try {
      const response = await initializeWithin(child, 3000);
      assert.equal(response.id, 1);
      assert.ok(response.result, "initialize should return a result");
      assert.equal(
        response.result?.serverInfo?.name,
        "th-memory-mcp",
        `unexpected initialize result: ${JSON.stringify(response.result)}`
      );
    } finally {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGKILL");
      await exited;
      await hanging.close();
      try {
        fs.rmSync(db, { force: true });
      } catch {
        /* Windows may still hold the lock briefly; temp file cleanup is best-effort */
      }
    }
  }
);

test(
  "fetchLatestVersion rejects within 5s against an unresponsive server",
  { timeout: 20000 },
  async () => {
    const hanging = await startHangingServer();
    const previous = process.env.MEMORY_UPDATE_API_URL;
    process.env.MEMORY_UPDATE_API_URL = hanging.url;
    const started = Date.now();
    let guard;
    try {
      const timeoutGuard = new Promise((_, reject) => {
        guard = setTimeout(
          () => reject(new Error("fetchLatestVersion did not reject within 5000ms")),
          5000
        );
      });
      await Promise.race([
        fetchLatestVersion().then(
          () => {
            throw new Error("expected fetchLatestVersion to reject");
          },
          (err) => err
        ),
        timeoutGuard,
      ]);
    } finally {
      clearTimeout(guard);
      if (previous === undefined) delete process.env.MEMORY_UPDATE_API_URL;
      else process.env.MEMORY_UPDATE_API_URL = previous;
      await hanging.close();
    }
    const elapsed = Date.now() - started;
    assert.ok(elapsed <= 5000, `rejected after ${elapsed}ms, expected <= 5000ms`);
  }
);
