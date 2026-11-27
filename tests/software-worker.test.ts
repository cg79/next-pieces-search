import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
test("implementation worker recovers interrupted runs and honours cancellation before calling Claude", { timeout: 15_000 }, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-software-worker-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  const software = await import("../lib/software/store");
  const interrupted = await software.queueSoftwareRun("Rulare întreruptă pentru test.");
  interrupted.status = "failed"; await software.saveSoftwareRun(interrupted);
  const cancelled = await software.queueSoftwareRun("Această rulare este anulată înainte de pornire.");
  await software.stopSoftwareRun(cancelled.id);
  interrupted.status = "running"; await software.saveSoftwareRun(interrupted);
  let output = "";
  const worker = spawn(process.execPath, ["--import", "tsx", "software-worker.ts"], { cwd: process.cwd(), env: { ...process.env, PARTS_LOCAL_DATA_DIR: directory }, stdio: ["ignore", "pipe", "pipe"] });
  worker.stdout.on("data", (chunk) => { output += String(chunk); });
  worker.stderr.on("data", (chunk) => { output += String(chunk); });
  let exited = false;
  const exit = new Promise<void>((resolve) => worker.once("exit", () => { exited = true; resolve(); }));
  try {
    const deadline = Date.now() + 8000;
    let runs = await software.softwareRuns();
    while (runs.some(software.isActive) && Date.now() < deadline && !exited) { await delay(50); runs = await software.softwareRuns(); }
    assert.ok(!runs.some(software.isActive), output);
    assert.equal(runs.find((r) => r.id === interrupted.id)!.error, "WORKER_RESTARTED");
    assert.equal(runs.find((r) => r.id === cancelled.id)!.status, "cancelled");
    assert.ok(runs.every((r) => r.modifiedFiles.length === 0));
    assert.equal(await software.softwareWorkerAlive(), true);
  } finally {
    if (!exited) worker.kill("SIGTERM");
    await Promise.race([exit, delay(3000)]);
    if (!exited) { worker.kill("SIGKILL"); await exit; }
    await rm(directory, { recursive: true, force: true });
  }
});
