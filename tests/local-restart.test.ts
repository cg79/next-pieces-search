import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { newLocalJob } from "../lib/local-search";
test("'Caută din nou' on a local search recomputes terms: piece first, then code", async () => {
  process.env.PARTS_LOCAL_DATA_DIR = await mkdtemp(
    path.join(tmpdir(), "parts-local-"),
  );
  const store = await import("../lib/store");
  const route = await import("../app/api/start/route");
  const job = newLocalJob(
    { pieceName: "Conducte frana", code: "88.35.001", brand: "", vin: "" },
    ["eoriginal"],
  );
  // A search saved by an older version: code first.
  job.details = job.details!.map((d) => ({
    ...d,
    terms: ["88.35.001", "Conducte frana 88.35.001"],
  }));
  job.state = "finished";
  job.pending = [];
  await store.enqueue(job);
  const res = await route.POST(
    new Request("http://127.0.0.1:3050/api/start", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3050",
        origin: "http://127.0.0.1:3050",
        "x-parts-local-code": await store.pairingCode(),
        "content-type": "application/json",
      },
      body: JSON.stringify({ runGuid: job.runGuid, sites: ["eoriginal"] }),
    }),
  );
  assert.equal(res.status, 200);
  const saved = (await store.jobs())[0]!;
  assert.deepEqual(saved.pending![0]!.terms, ["Conducte frana", "88.35.001"]);
  assert.deepEqual(saved.details![0]!.terms, ["Conducte frana", "88.35.001"]);
});
