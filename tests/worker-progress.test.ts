import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { newLocalJob } from "../lib/local-search";

test("isolated worker completes queued cancellations and records failures without supplier accounts or browser access", { timeout: 25_000 }, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-worker-progress-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  const store = await import("../lib/store");
  const control = await import("../lib/job-control");
  const piece = { pieceName: "Filtru test", code: "TEST-CODE", brand: "", vin: "" };
  const cancelled = newLocalJob(piece, ["materom", "eoriginal"]);
  const failed = newLocalJob(piece, ["materom", "eoriginal"]);
  await store.enqueue(cancelled);
  await store.enqueue(failed);
  await control.requestCancellation(cancelled.runGuid);
  let output = "";
  const worker = spawn(process.execPath, ["--import", "tsx", "worker.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, PARTS_LOCAL_DATA_DIR: directory, PARTS_CDP_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  worker.stdout.on("data", (chunk) => { output = (output + String(chunk)).slice(-10000); });
  worker.stderr.on("data", (chunk) => { output = (output + String(chunk)).slice(-10000); });
  let exited = false;
  const exit = new Promise<void>((resolve) => worker.once("exit", () => { exited = true; resolve(); }));
  try {
    const deadline = Date.now() + 18_000;
    let queue = await store.jobs();
    while (queue.some((job) => job.state !== "finished") && Date.now() < deadline && !exited) {
      await delay(50);
      queue = await store.jobs();
    }
    assert.ok(queue.every((job) => job.state === "finished"), output);
    const stopped = queue.find((job) => job.runGuid === cancelled.runGuid)!;
    const errors = queue.find((job) => job.runGuid === failed.runGuid)!;
    assert.deepEqual(Object.values(stopped.taskProgress!).map((p) => p.status), ["cancelled", "cancelled"]);
    assert.deepEqual(Object.values(errors.taskProgress!).map((p) => p.status), ["failed", "failed"]);
    assert.ok(Object.values(errors.taskProgress!).every((p) => p.error === "AUTH_REQUIRED" && p.finishedAt));
    assert.equal(stopped.pending!.length, 0);
    assert.equal(errors.pending!.length, 0);
    assert.equal(stopped.authentication, undefined);
    assert.equal(errors.authentication, undefined);
    assert.equal(stopped.pendingResult, undefined);
    assert.equal(errors.pendingResult, undefined);
  } finally {
    if (!exited) worker.kill("SIGTERM");
    await Promise.race([exit, delay(4000)]);
    if (!exited) { worker.kill("SIGKILL"); await exit; }
    await rm(directory, { recursive: true, force: true });
  }
});
