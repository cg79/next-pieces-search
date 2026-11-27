import { test } from "node:test";
import assert from "node:assert/strict";
import { editLocalJob, localCall, newLocalJob, parseLocalPieces, taskKey } from "../lib/local-search";
import { jobViews, matchesHistory } from "../lib/job-view";
import type { LoggedSearch } from "../lib/search-log";
const pieces = [{ pieceName: "Filtru", code: "A1", brand: "MANN", vin: "VIN1" }, { pieceName: "Filtru", code: "B2", brand: "BOSCH", vin: "VIN1" }];
test("batch parsing validates all rows, keeps legacy input and supplies shared VIN", () => {
  assert.deepEqual(parseLocalPieces(pieces[0]!), [pieces[0]]);
  assert.equal(parseLocalPieces({ pieces: [{ code: "A1" }], vin: "VIN1" })[0]!.vin, "VIN1");
  for (const input of [{ pieces: [] }, { pieces: [{}] }, { pieces: Array(21).fill({ code: "A" }) }, { pieces: [{ code: 123 }] }]) assert.throws(() => parseLocalPieces(input), /INVALID_REQUEST/);
});
test("same-name pieces have independent stable IDs shared across suppliers and edits affect only the target", () => {
  const job = newLocalJob(pieces, ["materom", "eoriginal"], false, { vehicleLabel: "Dacia", workOrder: "R-123" });
  assert.equal(job.pending!.length, 4);
  const [a, a2, b] = job.pending!;
  assert.equal(a!.pieceGuid, a2!.pieceGuid); assert.notEqual(a!.pieceGuid, b!.pieceGuid);
  assert.deepEqual(a!.terms, ["A1", "Filtru MANN"]);
  assert.throws(() => editLocalJob(job, pieces[0]!), /INVALID_REQUEST/);
  editLocalJob(job, { ...pieces[0]!, code: "A3" }, a!.pieceGuid);
  assert.deepEqual(job.details!.map((d) => d.code), ["A3", "A3", "B2", "B2"]);
  assert.ok(matchesHistory(job, "Dacia VIN1 R-123"));
  assert.equal(matchesHistory(job, "does-not-exist"), false);
  const finish = { action: "finish", pieceGuid: a!.pieceGuid, siteId: a!.siteId, error: "SEARCH_TIMEOUT" };
  localCall(job, finish); localCall(job, finish);
  assert.equal(job.pending!.length, 3);
  assert.equal(job.taskProgress![taskKey(a!.pieceGuid, a!.siteId)]!.status, "failed");
});
test("offer views isolate piece IDs and exclude old attempts, including a new attempt with no offers", () => {
  const job = newLocalJob(pieces, ["materom"]);
  const [a, b] = job.pending!;
  job.resultSince = { [taskKey(a!.pieceGuid, "materom")]: 100, [taskKey(b!.pieceGuid, "materom")]: 1 };
  const result = (id: number, pieceGuid: string, at: number): LoggedSearch => ({ id, piece_guid: pieceGuid, piece_name: "Filtru", site_id: "materom", term: "A1", started_at: at, duration_ms: 10, result_count: 1, error: null, results: [{ id, code: "A1", brand: "MANN", name: "Filtru", price_value: 25, price_currency: "RON", price_with_vat: 0 }] });
  const views = jobViews(job, [result(1, a!.pieceGuid, 50), result(2, b!.pieceGuid, 50)], []);
  assert.equal(views[0]!.offers.length, 0);
  assert.equal(views[1]!.offers.length, 1);
  assert.equal(views[1]!.offers[0]!.match, "review");
});


test("duplicate suppliers cannot create duplicate tasks and history tolerates accents and code separators", () => {
  const job = newLocalJob({ pieceName: "Conducte frână", code: "AB-123", brand: "ATE", vin: "VIN1" }, ["materom", "materom"]);
  assert.equal(job.pending!.length, 1);
  assert.equal(job.details!.length, 1);
  assert.equal(matchesHistory(job, "frana AB123"), true);
  assert.equal(matchesHistory(job, "!!!"), false);
});
