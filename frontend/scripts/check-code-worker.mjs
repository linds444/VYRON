// Smoke-test the emitted, trusted compiler bundle with a worker-like host.
// The test source is an input string; it must only be transpiled, never run.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const directory = new URL("../dist/", import.meta.url);
const assets = new URL("assets/", directory);
const workers = readdirSync(assets).filter((name) => /^codeWorkspace\.worker-.*\.js$/.test(name));
assert.equal(workers.length, 1);
const [worker] = workers;
assert(!readFileSync(new URL("sw.js", directory), "utf8").includes(worker), "compiler must not be precached");
let result;
const self = { postMessage(value) { result = value; } };
runInNewContext(readFileSync(new URL(worker, assets), "utf8"), { self, TextEncoder, TextDecoder, console });
self.onmessage({ data: {
  name: "probe.ts",
  language: "typescript",
  text: "const count: number = 7; throw new Error('must not execute');",
} });
assert.match(result.output, /const count = 7/);
assert.equal(result.diagnostics.length, 0);
self.onmessage({ data: { name: "bad.ts", language: "typescript", text: "const = ;" } });
assert(result.diagnostics.length > 0);
assert.equal(result.output, undefined);
console.log("Built code worker: valid emit, invalid diagnostics, no source execution, on-demand load.");
