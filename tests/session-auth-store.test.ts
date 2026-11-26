import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
let directory: string;
let sessions: typeof import("../lib/session-store");
let store: typeof import("../lib/store");
let auth: typeof import("../lib/authentication");
const scope = {
  appOrigin: "https://fullsd.com",
  serviceGuid: "garage-a",
  siteId: "eoriginal",
  connectionRevision: "revision-1",
};
before(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "parts-auth-test-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  store = await import("../lib/store");
  sessions = await import("../lib/session-store");
  auth = await import("../lib/authentication");
});
after(async () => {
  await rm(directory, { recursive: true, force: true });
});
test("sessions are encrypted and isolated by application, service, supplier and revision", async () => {
  const session = {
    entryUrl: "https://www3.eoriginal.ro/#/",
    storageState: { cookies: [], origins: [] },
    sessionStorage: { token: "private-token" },
  };
  await sessions.saveSession(scope, session);
  assert.equal(
    (await sessions.loadSession(scope))?.sessionStorage.token,
    "private-token",
  );
  assert.equal(
    (
      await readFile(
        path.join(directory, `${sessions.sessionId(scope)}.session`),
      )
    )
      .toString()
      .includes("private-token"),
    false,
  );
  for (const changed of [
    { serviceGuid: "garage-b" },
    { siteId: "materom" },
    { connectionRevision: "new-revision" },
    { appOrigin: "https://other.test" },
  ])
    assert.equal(
      await sessions.loadSession({ ...scope, ...changed }),
      undefined,
    );
  const id = sessions.sessionId(scope);
  await store.writePrivateJson(`${id}.session`, `session:${id}`, {
    ...session,
    expiresAt: 0,
  });
  assert.equal(await sessions.loadSession(scope), undefined);
  await sessions.saveSession(scope, session);
  await sessions.forgetSession(scope);
  assert.equal(await sessions.loadSession(scope), undefined);
});
test("operator commands require same-origin pairing and the current one-time request", async () => {
  const code = await store.pairingCode();
  await writeFile(path.join(directory, "heartbeat"), "ready");
  const job = {
    runGuid: randomUUID(),
    capability: "c".repeat(64),
    appOrigin: "https://fullsd.com",
    state: "awaiting_auth" as const,
    updatedAt: Date.now(),
    authentication: {
      requestId: randomUUID(),
      siteId: "eoriginal",
      deadline: Date.now() + 60_000,
      message: "waiting",
    },
  };
  await store.enqueue(job);
  const request = (origin = "http://127.0.0.1:3050", token = code) =>
    new Request("http://127.0.0.1:3050/api/authentication", {
      method: "POST",
      headers: { host: "127.0.0.1:3050", origin, "x-parts-local-code": token },
    });
  const body = {
    runGuid: job.runGuid,
    requestId: job.authentication.requestId,
    action: "confirm",
  };
  await assert.rejects(
    auth.submitAuthentication(request("https://evil.test"), body),
    /NOT_AUTHORIZED/,
  );
  await assert.rejects(
    auth.submitAuthentication(request(undefined, "0".repeat(64)), body),
    /NOT_AUTHORIZED/,
  );
  await assert.rejects(
    auth.submitAuthentication(request(), { ...body, requestId: randomUUID() }),
    /STALE_AUTHENTICATION/,
  );
  await auth.submitAuthentication(request(), body);
  await auth.submitAuthentication(request(), { ...body, action: "cancel" });
  assert.deepEqual(
    await store.readPrivateJson(
      auth.commandFile(job.runGuid, job.authentication.requestId),
      `auth:${job.authentication.requestId}`,
    ),
    { action: "confirm" },
  );
});
test("aborting an operator wait removes the pending request and command", async () => {
  const job = {
    runGuid: randomUUID(),
    capability: "d".repeat(64),
    appOrigin: "https://fullsd.com",
    state: "running" as import("../lib/store").LocalJob["state"],
    updatedAt: Date.now(),
  };
  await store.enqueue(job);
  const controller = new AbortController();
  const waiting = auth.waitForOperator(
    job,
    "materom",
    Date.now() + 60_000,
    controller.signal,
  );
  controller.abort();
  await assert.rejects(waiting, /SEARCH_ABORTED/);
  const saved = (await store.jobs()).find(
    (item) => item.runGuid === job.runGuid,
  )!;
  assert.equal(saved.authentication, undefined);
  assert.equal(saved.state, "running");
});
