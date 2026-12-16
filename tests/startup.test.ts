import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import os from "node:os";
import path from "node:path";
import { stopWorkers, prepareStart } from "../scripts/stop-workers.mjs";

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "parts-startup-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
function worker(t: { after: (fn: () => void) => void }, code: string) {
  const child = spawn(process.execPath, ["-e", code], { stdio: ["ignore", "pipe", "ignore"] });
  t.after(() => { if (child.exitCode === null) child.kill("SIGKILL"); });
  return child;
}

test("duplicate startup leaves the existing server's workers and locks alone", async (t) => {
  const dir = await fixture(t);
  const child = worker(t, 'setInterval(() => {}, 1000); console.log("ready");');
  await once(child.stdout!, "data");
  await writeFile(path.join(dir, "worker.pid"), String(child.pid));
  await assert.rejects(prepareStart(dir, async () => true), /3050/);
  assert.equal(await readFile(path.join(dir, "worker.pid"), "utf8"), String(child.pid));
  assert.doesNotThrow(() => process.kill(child.pid!, 0));
});

test("startup waits for graceful shutdown before removing the old lock", async (t) => {
  const dir = await fixture(t);
  const child = worker(t, 'process.on("SIGTERM", () => setTimeout(() => process.exit(0), 300)); setInterval(() => {}, 1000); console.log("ready");');
  await once(child.stdout!, "data");
  await writeFile(path.join(dir, "worker.pid"), String(child.pid));
  await stopWorkers(dir);
  assert.throws(() => process.kill(child.pid!, 0), { code: "ESRCH" });
  await assert.rejects(readFile(path.join(dir, "worker.pid")), { code: "ENOENT" });
});

test("a worker that cannot stop blocks startup and keeps its lock", async (t) => {
  const dir = await fixture(t);
  const child = worker(t, 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000); console.log("ready");');
  await once(child.stdout!, "data");
  await writeFile(path.join(dir, "worker.pid"), String(child.pid));
  await assert.rejects(stopWorkers(dir, { timeoutMs: 100 }), /nu s-a oprit/);
  assert.equal(await readFile(path.join(dir, "worker.pid"), "utf8"), String(child.pid));
});
