// Chunk 1 safety tests: dependency drift detection + atomic dist/ swap.
// No network: everything runs against temp directories and in-memory objects.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { depDrift } = await import("../dist/lib/update.js");
const { swapInStagedDist } = await import("../dist/lib/dist-swap.js");

function tempRoot() {
  return mkdtempSync(join(tmpdir(), "th-mem-swap-"));
}

function cleanup(root) {
  rmSync(root, { recursive: true, force: true });
}

test("depDrift: identical packages report no drift", () => {
  const local = { dependencies: { zod: "^4.6.7", "@modelcontextprotocol/sdk": "^1.32.1" } };
  const remote = { dependencies: { zod: "^4.6.7", "@modelcontextprotocol/sdk": "^1.32.1" } };
  assert.deepEqual(depDrift(local, remote), []);
});

test("depDrift: changed version spec is reported", () => {
  const local = { dependencies: { zod: "^4.6.7" } };
  const remote = { dependencies: { zod: "^5.0.0" } };
  assert.deepEqual(depDrift(local, remote), ["zod"]);
});

test("depDrift: dependency added upstream is reported", () => {
  const local = { dependencies: {} };
  const remote = { dependencies: { newpkg: "^1.0.0" } };
  assert.deepEqual(depDrift(local, remote), ["newpkg"]);
});

test("depDrift: dependency removed upstream is reported", () => {
  const local = { dependencies: { gone: "^1.0.0" } };
  const remote = { dependencies: {} };
  assert.deepEqual(depDrift(local, remote), ["gone"]);
});

test("depDrift: optionalDependencies participate in the comparison", () => {
  const local = { dependencies: { zod: "^4.6.7" }, optionalDependencies: { fsevents: "^2.3.3" } };
  const remote = { dependencies: { zod: "^4.6.7" }, optionalDependencies: { fsevents: "^2.4.0" } };
  assert.deepEqual(depDrift(local, remote), ["fsevents"]);
});

test("swapInStagedDist: replaces dist with dist.updating and drops dist.old", () => {
  const root = tempRoot();
  try {
    mkdirSync(join(root, "dist"), { recursive: true });
    writeFileSync(join(root, "dist", "index.js"), "old");
    mkdirSync(join(root, "dist.updating"), { recursive: true });
    writeFileSync(join(root, "dist.updating", "index.js"), "new");

    swapInStagedDist(root);

    assert.equal(readFileSync(join(root, "dist", "index.js"), "utf8"), "new");
    assert.equal(existsSync(join(root, "dist.updating")), false);
    assert.equal(existsSync(join(root, "dist.old")), false);
  } finally {
    cleanup(root);
  }
});

test("swapInStagedDist: missing staging throws and leaves the previous dist intact", () => {
  const root = tempRoot();
  try {
    mkdirSync(join(root, "dist"), { recursive: true });
    writeFileSync(join(root, "dist", "index.js"), "old");

    assert.throws(() => swapInStagedDist(root), /MCP servers/);

    assert.equal(readFileSync(join(root, "dist", "index.js"), "utf8"), "old");
    assert.equal(existsSync(join(root, "dist.old")), false);
  } finally {
    cleanup(root);
  }
});
