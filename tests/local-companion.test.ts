import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
let directory: string;
let store: typeof import("../lib/store");
let route: typeof import("../app/api/agent/route");
const previousDir = process.env.PARTS_LOCAL_DATA_DIR;
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "parts-local-test-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  store = await import("../lib/store");
  route = await import("../app/api/agent/route");
});
after(async () => {
  if (previousDir === undefined) delete process.env.PARTS_LOCAL_DATA_DIR;
  else process.env.PARTS_LOCAL_DATA_DIR = previousDir;
  await rm(directory, { recursive: true, force: true });
});
function request(origin: string, code: string, body: unknown) {
  return new Request("http://127.0.0.1:3050/api/agent", {
    method: "POST",
    headers: {
      host: "127.0.0.1:3050",
      origin,
      "x-parts-local-code": code,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}
test("requires both an approved origin and the local pairing code", async () => {
  const code = await store.pairingCode();
  assert.equal(
    (await route.POST(request("https://evil.test", code, { action: "health" })))
      .status,
    403,
  );
  assert.equal(
    (
      await route.POST(
        request("https://fullsd.com", "a".repeat(64), { action: "health" }),
      )
    ).status,
    403,
  );
  const offline = await route.POST(
    request("https://fullsd.com", code, { action: "health" }),
  );
  assert.deepEqual(await offline.json(), { ready: false, sites: [] });
  await writeFile(path.join(directory, "heartbeat"), "ready");
  const ready = await route.POST(
    request("https://fullsd.com", code, { action: "health" }),
  );
  assert.deepEqual(await ready.json(), { ready: true, sites: [] });
});
test("persists an encrypted, idempotent queue and durable result outbox", async () => {
  const code = await store.pairingCode();
  const job = {
    runGuid: randomUUID(),
    capability: "c".repeat(64),
    appOrigin: "https://fullsd.com",
    state: "queued" as const,
    updatedAt: Date.now(),
  };
  const response = await route.POST(
    request(job.appOrigin, code, { ...job, action: "enqueue" }),
  );
  assert.equal(response.status, 200);
  await Promise.all(Array.from({ length: 5 }, () => store.enqueue(job)));
  assert.equal(
    (await store.jobs()).filter((item) => item.runGuid === job.runGuid).length,
    1,
  );
  assert.equal(
    (await readFile(store.jobPath(job.runGuid)))
      .toString()
      .includes(job.capability),
    false,
  );
  const updated = {
    ...job,
    pendingResult: { action: "finish", candidates: [{ name: "result" }] },
  };
  await store.updateJob(updated);
  await store.enqueue(job);
  assert.deepEqual(
    (await store.jobs()).find((item) => item.runGuid === job.runGuid),
    updated,
  );
  assert.throws(() => store.jobPath("../../outside"), /INVALID_REQUEST/);
});
test("rejects callback origin substitution", async () => {
  const response = await route.POST(
    request("https://fullsd.com", await store.pairingCode(), {
      action: "enqueue",
      runGuid: randomUUID(),
      capability: "d".repeat(64),
      appOrigin: "https://evil.test",
    }),
  );
  assert.equal(response.status, 400);
});
