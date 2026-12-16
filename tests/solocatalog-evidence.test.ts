import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLocalPieces, newLocalJob, editLocalJob } from "../lib/local-search";
const vin = "WBAVG91090VG00000";
const evidence = { source: "solocatalog", vin, code: "34 32 6762823", nameOriginal: "Pipe", nameRo: "conductă", figure: "34_1808", callout: "01", quantity: "1", notes: "Production: up to 2015-07", notesRo: "Producție: până la 2015-07", productionStart: "", productionEnd: "2015-07", conditionCode: "S205A=No", conditions: [{ label: "optionCodes", value: "S205A=No" }], fitment: "vin-confirmed", release: "2020-01", capturedAt: "2026-12-16T10:00:00Z" };
const payload = { vin, pieces: [{ pieceName: "conductă", code: evidence.code, brand: "", identification: evidence }] };
test("catalogue evidence survives parsing, job construction and supplier grouping", () => {
  const pieces = parseLocalPieces(payload);
  const job = newLocalJob(pieces, ["materom", "eoriginal"]);
  assert.equal(job.details?.length, 2);
  assert.deepEqual(job.details?.[0].identification, evidence);
  assert.equal(job.details?.[0].identification?.productionEnd, "2015-07");
  assert.equal(job.pending?.[0].terms[0], evidence.code);
});
test("editing a code or VIN withdraws stale catalogue evidence without changing other pieces", () => {
  const pieces = parseLocalPieces(payload), job = newLocalJob([...pieces, { ...pieces[0], code: "OTHER", identification: undefined }], ["materom"]);
  const id = job.details![0].pieceGuid!;
  editLocalJob(job, { ...pieces[0], code: "CHANGED", identification: undefined }, id);
  assert.equal(job.details![0].identification, undefined);
  assert.equal(job.details![1].code, "OTHER");
  assert.equal(parseLocalPieces({ vin: "1HGCM82633A004352", pieces: payload.pieces })[0].identification, undefined);
});
test("oversized or malformed provenance is rejected", () => {
  assert.throws(() => parseLocalPieces({ vin, pieces: [{ ...payload.pieces[0], identification: { ...evidence, conditions: [{label: "x", value: { secret: true }}] } }] }), /INVALID_REQUEST/);
  assert.throws(() => parseLocalPieces({ vin, pieces: [{ ...payload.pieces[0], identification: { ...evidence, notes: "x".repeat(17000) } }] }), /INVALID_REQUEST/);
});
