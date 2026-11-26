import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
test("a finished search can be restarted, a refusal is reported, and the log is capped", async () => {
  process.env.PARTS_LOCAL_DATA_DIR = await mkdtemp(
    path.join(tmpdir(), "parts-restart-"),
  );
  const store = await import("../lib/store");
  const route = await import("../app/api/start/route");
  const runGuid = randomUUID();
  const job: import("../lib/store").LocalJob = {
    runGuid,
    capability: "a".repeat(64),
    appOrigin: "http://localhost:3000",
    state: "finished",
    updatedAt: 1,
    started: true,
  };
  await store.enqueue(job);
  for (let i = 0; i < 305; i++)
    job.log = [...(job.log ?? []), { at: i, level: "info", message: "x" }];
  await store.addLog(job, "ultimul");
  assert.equal(job.log!.length, 300);
  const code = await store.pairingCode();
  const call = () =>
    route.POST(
      new Request("http://127.0.0.1:3050/api/start", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3050",
          origin: "http://127.0.0.1:3050",
          "x-parts-local-code": code,
          "content-type": "application/json",
        },
        body: JSON.stringify({ runGuid, sites: ["materom"] }),
      }),
    );
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json({ error: "ACTIVE_SEARCH" }, { status: 409 });
    const refused = await call();
    assert.equal(refused.status, 409);
    assert.equal((await store.jobs())[0]!.state, "finished");
    globalThis.fetch = async () => Response.json({ data: { restarted: true } });
    assert.equal((await call()).status, 200);
  } finally {
    globalThis.fetch = realFetch;
  }
  const saved = (await store.jobs())[0]!;
  assert.equal(saved.state, "queued");
  assert.equal(saved.started, true);
  assert.match(saved.log!.at(-1)!.message, /repornită/);
  // Clearing the log: allowed when idle, refused while the worker is running the job.
  const clear = () =>
    route.POST(
      new Request("http://127.0.0.1:3050/api/start", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3050",
          origin: "http://127.0.0.1:3050",
          "x-parts-local-code": code,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          runGuid,
          action: "clearLog",
          pieceName: "Filtru",
          siteId: "materom",
        }),
      }),
    );
  await store.addLog((await store.jobs())[0]!, "Filtru · materom: pas");
  assert.equal((await clear()).status, 200);
  const cleared = (await store.jobs())[0]!;
  // Only this piece's lines go; the job-level line stays.
  assert.ok(
    cleared.log!.length > 0 &&
      !cleared.log!.some((e) => e.message.includes("Filtru")),
  );

  await store.updateJob({ ...cleared, state: "running" });
  await store.addLog({ ...cleared, state: "running" }, "pas");
  assert.equal((await clear()).status, 409);
  assert.equal((await store.jobs())[0]!.log?.length, cleared.log!.length + 1);
});
