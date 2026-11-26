import { test } from "node:test";
import assert from "node:assert/strict";
import { editLocalJob, localCall, newLocalJob } from "../lib/local-search";
test("a local job hands out one task per supplier and finishes without FullSD", () => {
  const job = newLocalJob({ pieceName: "", code: "W712", brand: "", vin: "" }, [
    "materom",
    "eoriginal",
  ]);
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
test("editing a local search updates every supplier row, the terms and the log prefixes", () => {
  const job = newLocalJob(
    { pieceName: "Filtru", code: "W712", brand: "MANN", vin: "" },
    ["materom"],
  );
  assert.deepEqual(job.details![0]!.terms, ["W712", "Filtru MANN W712"]);
  job.log = [{ at: 1, level: "info", message: "Filtru · materom: gata" }];
  editLocalJob(job, {
    pieceName: "Filtru ulei",
    code: "W713",
    brand: "MANN",
    vin: "V1",
  });
  assert.deepEqual(job.details![0]!.terms, ["W713", "Filtru ulei MANN W713"]);
  assert.equal(job.details![0]!.vin, "V1");
  assert.equal(job.log![0]!.message, "Filtru ulei · materom: gata");
});
