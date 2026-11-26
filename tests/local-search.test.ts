import { test } from "node:test";
import assert from "node:assert/strict";
import { localCall, newLocalJob } from "../lib/local-search";
test("a local job hands out one task per supplier and finishes without FullSD", () => {
  const job = newLocalJob("W712", ["materom", "eoriginal"]);
  assert.equal(job.details!.length, 2);
  const first = localCall(job, { action: "next" }) as {
    task: { pieceGuid: string; siteId: string; terms: string[] };
  };
  assert.deepEqual(first.task.terms, ["W712"]);
  const done = {
    action: "finish",
    pieceGuid: first.task.pieceGuid,
    siteId: first.task.siteId,
  };
  localCall(job, done);
  localCall(job, done); // retried finish must not drop the next task
  assert.equal(job.pending!.length, 1);
  const second = localCall(job, { action: "next" }) as {
    task: { pieceGuid: string; siteId: string };
  };
  localCall(job, {
    action: "finish",
    pieceGuid: second.task.pieceGuid,
    siteId: second.task.siteId,
  });
  assert.deepEqual(localCall(job, { action: "next" }), {
    stopped: true,
    reason: "completed",
  });
});
