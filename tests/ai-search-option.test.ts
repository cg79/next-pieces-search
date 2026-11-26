import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("AI selection is validated, saved in the queue, preserved on restart and changeable only when idle", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-ai-mode-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = await import("../lib/store");
  const local = await import("../app/api/local-search/route");
  const start = await import("../app/api/start/route");
  const request = async (route: string, body: unknown) => new Request(`http://127.0.0.1:3050/api/${route}`, {
    method: "POST",
    headers: { host: "127.0.0.1:3050", origin: "http://127.0.0.1:3050", "content-type": "application/json", "x-parts-local-code": await store.pairingCode() },
    body: JSON.stringify(body),
  });
  const piece = { pieceName: "Filtru", code: "W712", sites: ["materom"] };
  assert.equal((await local.POST(await request("local-search", { ...piece, useAiAgent: "false" }))).status, 400);
  assert.equal((await store.jobs()).length, 0);
  assert.equal((await local.POST(await request("local-search", { ...piece, useAiAgent: true }))).status, 200);
  const [job] = await store.jobs();
  assert.equal(job!.useAiAgent, true);
  assert.equal((await start.POST(await request("start", { runGuid: job!.runGuid, sites: ["materom"], useAiAgent: false }))).status, 409);
  assert.equal((await store.jobs())[0]!.useAiAgent, true);
  job!.state = "finished";
  await store.updateJob(job!);
  const restart = { runGuid: job!.runGuid, sites: ["materom"] };
  assert.equal((await start.POST(await request("start", restart))).status, 200);
  let saved = (await store.jobs())[0]!;
  assert.equal(saved.useAiAgent, true);
  saved.state = "finished";
  await store.updateJob(saved);
  assert.equal((await start.POST(await request("start", { ...restart, useAiAgent: "true" }))).status, 400);
  assert.equal((await start.POST(await request("start", { ...restart, useAiAgent: false }))).status, 200);
  saved = (await store.jobs())[0]!;
  assert.equal(saved.useAiAgent, false);
});
