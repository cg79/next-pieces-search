import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import type { IPartSearchResult } from "../src/server/parts-scraper/facade";

test("batch API stores shared work context and edits and clears only the identified piece", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-batch-api-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = await import("../lib/store");
  const log = await import("../lib/search-log");
  const local = await import("../app/api/local-search/route");
  const start = await import("../app/api/start/route");
  const request = async (body: unknown) => new Request("http://127.0.0.1:3050/api/local-search", {
    method: "POST", headers: { host: "127.0.0.1:3050", origin: "http://127.0.0.1:3050", "content-type": "application/json", "x-parts-local-code": await store.pairingCode() }, body: JSON.stringify(body),
  });
  const pieces = [{ pieceName: "Filtru", code: "A1" }, { pieceName: "Filtru", code: "B2" }];
  assert.equal((await local.POST(await request({ pieces, sites: ["materom"], vin: "VIN1", vehicleLabel: "Dacia", workOrder: "R-123" }))).status, 200);
  const job = (await store.jobs())[0]!;
  assert.equal(job.pending!.length, 2);
  assert.equal(job.details![1]!.vin, "VIN1");
  assert.equal(job.workOrder, "R-123");
  const offer: IPartSearchResult = { code: "A1", name: "Filtru", brand: "MANN", category: "", imageUrl: null, price: { value: 25, currency: "RON", withVat: false }, stock: { status: "available", qty: 2 }, sourceUrl: null, delivery: null, raw: {} };
  for (const task of job.pending!) log.recordSearch({ runGuid: job.runGuid, pieceGuid: task.pieceGuid, pieceName: task.pieceName, siteId: task.siteId, term: task.code!, startedAt: Date.now(), durationMs: 10, results: [offer] });
  job.state = "finished";
  await store.updateJob(job);
  const target = job.details![0]!;
  assert.equal((await local.POST(await request({ runGuid: job.runGuid, pieceGuid: target.pieceGuid, pieceName: "Filtru ulei", code: "A3" }))).status, 200);
  const edited = (await store.jobs())[0]!;
  assert.equal(edited.details![0]!.code, "A3"); assert.equal(edited.details![1]!.code, "B2");
  assert.deepEqual(log.searchesFor(job.runGuid).map((s) => s.piece_name).sort(), ["Filtru", "Filtru ulei"]);
  assert.equal((await start.POST(await request({ runGuid: job.runGuid, action: "clearLog", pieceGuid: target.pieceGuid, pieceName: "Filtru ulei", siteId: "materom" }))).status, 200);
  const remaining = log.searchesFor(job.runGuid);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0]!.piece_guid, job.details![1]!.pieceGuid);
  assert.equal((await local.POST(await request({ pieces: [{ code: "A" }, {}], sites: ["materom"] }))).status, 400);
  assert.equal((await store.jobs()).length, 1);
});
