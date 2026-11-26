import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rename, rm, writeFile, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

let directory: string;
let GET: typeof import("../app/api/events/route").GET;
const previousDir = process.env.PARTS_LOCAL_DATA_DIR;
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "parts-events-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  ({ GET } = await import("../app/api/events/route"));
});
after(async () => {
  if (previousDir === undefined) delete process.env.PARTS_LOCAL_DATA_DIR;
  else process.env.PARTS_LOCAL_DATA_DIR = previousDir;
  await rm(directory, { recursive: true, force: true });
});
const request = (host = "127.0.0.1:3050", signal?: AbortSignal) =>
  new Request("http://127.0.0.1:3050/api/events", { headers: { host }, signal });
const decode = (value?: Uint8Array) => new TextDecoder().decode(value);
async function waitFor(predicate: () => boolean) {
  const deadline = Date.now() + 3000;
  while (!predicate() && Date.now() < deadline) await delay(20);
  assert.ok(predicate(), "expected an SSE update");
}

test("rejects foreign hosts", async () => {
  assert.equal((await GET(request("evil.test"))).status, 403);
});

test("pushes actual changes, ignores idle heartbeats, catches crashes and reconnects", async (t) => {
  const heartbeat = path.join(directory, "heartbeat");
  await writeFile(heartbeat, "ready");
  const abort = new AbortController();
  t.after(() => abort.abort());
  const response = await GET(request("localhost:3050", abort.signal));
  assert.equal(response.headers.get("Content-Type"), "text/event-stream");
  const reader = response.body!.getReader();
  assert.match(decode((await reader.read()).value), /data: ready/);
  const messages: string[] = [];
  const reading = (async () => {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) return;
      messages.push(decode(chunk.value));
    }
  })();
  await writeFile(heartbeat, "ready");
  await writeFile(path.join(directory, "ignored.session"), "private");
  await writeFile(path.join(directory, "ignored.job.tmp"), "temporary");
  // Longer than the old refresh interval: idle pages must stay idle.
  await delay(3200);
  assert.deepEqual(messages, []);

  const job = path.join(directory, "11111111-1111-1111-1111-111111111111.job");
  await writeFile(job + ".tmp", "encrypted");
  await rename(job + ".tmp", job);
  await waitFor(() => messages.length > 0);
  assert.match(messages.at(-1)!, /data: changed/);
  for (const file of ["accounts", "search-log.sqlite"]) {
    const count = messages.length;
    await writeFile(path.join(directory, file), "changed");
    await waitFor(() => messages.length > count);
  }

  // Make heartbeat expire without relying on a graceful shutdown/removal.
  const count = messages.length;
  const stale = new Date(Date.now() - 16_000);
  await utimes(heartbeat, stale, stale);
  await waitFor(() => messages.length > count);
  const offlineCount = messages.length;
  await writeFile(heartbeat, "ready");
  await waitFor(() => messages.length > offlineCount);
  abort.abort();
  await reading;

  const reconnected = await GET(request());
  const nextReader = reconnected.body!.getReader();
  assert.match(decode((await nextReader.read()).value), /data: ready/);
  await nextReader.cancel();
});

test("cleans up an already aborted request", async () => {
  const abort = new AbortController();
  abort.abort();
  const response = await GET(request("127.0.0.1:3050", abort.signal));
  assert.equal((await response.body!.getReader().read()).done, true);
});
