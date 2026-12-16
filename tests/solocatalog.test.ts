import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const directory = await mkdtemp(path.join(tmpdir(), "solo-tests-"));
process.env.PARTS_LOCAL_DATA_DIR = directory;
after(() => rm(directory, { recursive: true, force: true }));
const { createSoloCatalogClient, SoloCatalogError, saveSoloCatalogKey, soloCatalogStatus } = await import("../lib/solocatalog");
const { pairingCode } = await import("../lib/store");
const KEY = `scapi_${"test".repeat(10)}`;
const VIN = "WBAVG91090VG00000";
const decodeFixture = JSON.parse(await readFile(new URL("./fixtures/solocatalog-decode.json", import.meta.url), "utf8"));
const searchFixture = JSON.parse(await readFile(new URL("./fixtures/solocatalog-parts.json", import.meta.url), "utf8"));
const response = (data: unknown) => Response.json(data, { headers: { "x-search-plan": "free", "x-search-limit": "100", "x-search-remaining": "98", "x-search-charged": "1" } });

test("documented endpoints use the server key, fixed destination and no redirects; decode preserves uncertainty", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const client = createSoloCatalogClient(KEY, async (url, init) => { calls.push({ url: String(url), init }); return response(decodeFixture); });
  const result = await client.decode(` ${VIN.toLowerCase()} `);
  assert.equal(calls[0]!.url, "https://solocatalog.com/api/v1/vin/decode");
  assert.equal(calls[0]!.init!.redirect, "error");
  assert.equal(calls[0]!.init!.cache, "no-store");
  assert.equal(new Headers(calls[0]!.init!.headers).get("Authorization"), `Bearer ${KEY}`);
  assert.deepEqual(JSON.parse(calls[0]!.init!.body as string), { vin: VIN, lang: "en" });
  assert.equal(result.vehicle.model, "320d N47");
  assert.equal(result.vehicle.productionMonth, "2007-09");
  assert.equal(result.vehicle.productionStart, "2007-09-01");
  assert.equal(result.vehicle.productionEnd, "2007-09-28");
  assert.match(result.vehicle.transmission, /not fixed/);
  assert.equal(result.usage.remaining, 98);
  assert.equal(JSON.stringify(result).includes(KEY), false);
});
test("textual parts are candidates, original OE codes and diagram positions are preserved", async () => {
  const client = createSoloCatalogClient(KEY, async (url, init) => {
    assert.equal(String(url), "https://solocatalog.com/api/v1/lookup");
    assert.deepEqual(JSON.parse(init!.body as string), { vin: VIN, q: "brake pipe", lang: "en" });
    return response(searchFixture);
  });
  const result = await client.search(VIN, " brake pipe ");
  assert.equal(result.parts.length, 13);
  assert.equal(result.parts[0]!.code, "34 30 1161568");
  assert.equal(result.parts[0]!.figure, "34_1489");
  assert.equal(result.parts[0]!.callout, "08");
  assert.equal(result.parts[0]!.fitment, "catalogue-candidate");
  assert.match(result.parts[0]!.name, /bracket/i);
  assert.equal(result.parts.every((part) => part.fitment === "catalogue-candidate"), true);
});
test("invalid input never reaches SoloCatalog", async () => {
  let calls = 0;
  const client = createSoloCatalogClient(KEY, async () => { calls++; return response({}); });
  await assert.rejects(client.decode("VIN"), /INVALID_VIN/);
  await assert.rejects(client.decode("WBAVG91090VG0000I"), /INVALID_VIN/);
  await assert.rejects(client.search(VIN, " "), /INVALID_PART_QUERY/);
  await assert.rejects(client.search(VIN, "x".repeat(81)), /INVALID_PART_QUERY/);
  assert.equal(calls, 0);
});
test("provider failures are typed and never retried or returned with upstream secrets", async () => {
  for (const [status, code] of [[401, "SOLO_AUTH_FAILED"], [403, "SOLO_AUTH_FAILED"], [402, "SOLO_QUOTA_EXHAUSTED"], [404, "SOLO_NOT_FOUND"], [429, "SOLO_RATE_LIMITED"], [500, "SOLO_UNAVAILABLE"]] as const) {
    let calls = 0;
    const client = createSoloCatalogClient(KEY, async () => { calls++; return new Response(`secret: ${KEY}`, { status }); });
    await assert.rejects(client.decode(VIN), (error) => error instanceof SoloCatalogError && error.code === code && !error.message.includes(KEY));
    assert.equal(calls, 1);
  }
});
test("mismatched VIN, malformed and oversized responses fail closed; reflected keys are redacted", async () => {
  for (const data of [{}, { ...decodeFixture, vin: "1HGCM82633A004352" }, { ...decodeFixture, error: KEY }]) {
    const client = createSoloCatalogClient(KEY, async () => response(data));
    await assert.rejects(client.decode(VIN), /SOLO_INVALID_RESPONSE/);
  }
  const malformed = createSoloCatalogClient(KEY, async () => new Response("<html>bad gateway</html>"));
  await assert.rejects(malformed.decode(VIN), /SOLO_INVALID_RESPONSE/);
  const oversized = createSoloCatalogClient(KEY, async () => new Response("x".repeat(1_048_577)));
  await assert.rejects(oversized.decode(VIN), /SOLO_INVALID_RESPONSE/);
  const reflected = createSoloCatalogClient(KEY, async () => response({ ...decodeFixture, model: KEY }));
  assert.equal((await reflected.decode(VIN)).vehicle.model, "[redacted]");
  const wrongSearch = createSoloCatalogClient(KEY, async () => response({ ...searchFixture, vehicle: { vin: "1HGCM82633A004352" } }));
  await assert.rejects(wrongSearch.search(VIN, "brake"), /SOLO_INVALID_RESPONSE/);
});

test("full BMW diagram preserves mounting conditions and repeated callouts, then proxies its image safely", async () => {
  const raw = JSON.parse(await readFile(new URL("./fixtures/solocatalog-bmw-mounting.json", import.meta.url), "utf8"));
  const calls: string[] = [];
  const client = createSoloCatalogClient(KEY, async (url, init) => {
    calls.push(String(url));
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${KEY}`);
    if (String(url).endsWith("/vin/decode")) return response(decodeFixture);
    if (String(url).includes("/images/")) return new Response(new Uint8Array([137,80,78,71]), { headers: { "content-type": "image/png" } });
    return response(raw);
  });
  const result = await client.diagram(VIN, "34_1489");
  assert.equal(result.imageAvailable, true);
  assert.equal(result.parts[3].productionEnd, "2015-07");
  assert.equal(result.parts[3].fitment, "vin-confirmed");
  assert.match(result.parts[3].remark, /up to 2015-07/);
  assert.equal(result.parts.filter((p) => p.callout === "04").length, 2);
  assert.equal(result.callouts.filter((p) => p.callout === "11").length, 2);
  assert.equal((await client.image(VIN, "34_1489")).type, "image/png");
  assert.equal(calls.length, 3); // Reuses diagram and VIN context, including for the image.
  assert.equal(calls[1], `https://solocatalog.com/api/v1/catalogue/bmw/vins/${VIN}/figures/34_1489?vin=${VIN}`);
  assert.equal(calls[2], "https://solocatalog.com/api/v1/catalogue/bmw/images/149009?render=detail-v1");
  await assert.rejects(client.diagram(VIN, "../../account"), /INVALID_DIAGRAM/);
  assert.equal(calls.length, 3);
});
test("diagram links from outside the fixed catalogue origin never receive the key", async () => {
  const raw = JSON.parse(await readFile(new URL("./fixtures/solocatalog-bmw-rear.json", import.meta.url), "utf8"));
  for (const diagramUrl of ["https://evil.example/diagram.png", "//evil.example/diagram.png", "/api/v1/account", "https://solocatalog.com@evil.example/api/v1/catalogue/bmw/images/1"]) {
    let calls = 0;
    const client = createSoloCatalogClient(KEY, async () => { calls++; return response(calls === 1 ? decodeFixture : { ...raw, diagramUrl }); });
    assert.equal((await client.diagram(VIN, "34_1808")).imageAvailable, false);
    await assert.rejects(client.image(VIN, "34_1808"), /SOLO_IMAGE_UNAVAILABLE/);
    assert.equal(calls, 2);
  }
});
test("native figure lists are filtered in vehicle context without claiming fitment", async () => {
  let calls = 0;
  const client = createSoloCatalogClient(KEY, async () => response(++calls === 1 ? decodeFixture : [
    { figureNumber: "34_1808", name: "Brake pipe rear", sectionName: "Brakes" },
    { figureNumber: "34_1489", name: "Brake pipe rear/mounting", sectionName: "Brakes" },
    { figureNumber: "11_0001", name: "Engine block", sectionName: "Engine" },
  ]));
  assert.equal((await client.diagrams(VIN, "brake pipe")).total, 2);
  assert.equal(calls, 2);
});
test("key storage is encrypted and local API requires paired same-origin requests", async (t) => {
  await saveSoloCatalogKey(KEY);
  assert.deepEqual(await soloCatalogStatus(), { configured: true });
  const bytes = await readFile(path.join(directory, "solocatalog-settings"));
  assert.equal(bytes.includes(KEY), false);
  const { parseLocalPieces, newLocalJob } = await import("../lib/local-search");
  const { enqueue, jobs } = await import("../lib/store");
  const identified = parseLocalPieces({ vin: VIN, pieces: [{ pieceName: "conductă", code: "34 32 6762823", brand: "", identification: {
    source: "solocatalog", vin: VIN, code: "34 32 6762823", nameOriginal: "Pipe", nameRo: "conductă", figure: "34_1808", callout: "01", quantity: "1",
    notes: "Production: up to 2015-07", notesRo: "Producție: până la 2015-07", productionStart: "", productionEnd: "2015-07", conditionCode: "S205A=No", conditions: [], fitment: "vin-confirmed", release: "2020-01", capturedAt: "2026-12-16T10:00:00Z",
  } }] });
  const job = newLocalJob(identified, ["materom"]); await enqueue(job);
  assert.deepEqual((await jobs()).find((value) => value.runGuid === job.runGuid)?.details?.[0].identification, identified[0].identification);
  assert.equal((await readFile(path.join(directory, `${job.runGuid}.job`))).includes("Production: up to"), false);
  const code = await pairingCode();
  const { POST } = await import("../app/api/solocatalog/route");
  const request = (body: unknown, origin = "http://127.0.0.1:3050", token = code) => new Request("http://127.0.0.1:3050/api/solocatalog", {
    method: "POST", headers: { host: "127.0.0.1:3050", origin, "X-Parts-Local-Code": token, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => { calls++; return response(decodeFixture); });
  assert.equal((await POST(request({ action: "decode", vin: VIN }, "https://evil.example"))).status, 403);
  assert.equal((await POST(request({ action: "status" }, undefined, "bad"))).status, 403);
  const status = await POST(request({ action: "status" }));
  assert.deepEqual(await status.json(), { configured: true });
  assert.equal(calls, 0);
  assert.equal(status.headers.get("Cache-Control"), "no-store");
  assert.equal((await POST(request({ action: "decode", vin: "bad" }))).status, 400);
  assert.equal((await POST(request({ action: "raw-proxy", url: "https://evil.example" }))).status, 400);
  assert.equal((await POST(request({ action: "configure", apiKey: "x".repeat(5000) }))).status, 400);
  const decoded = await POST(request({ action: "decode", vin: VIN }));
  assert.equal(decoded.status, 200);
  assert.equal(JSON.stringify(await decoded.json()).includes(KEY), false);
  assert.equal(calls, 1);
  assert.equal((await POST(request({ action: "disconnect" }))).status, 200);
  assert.deepEqual(await soloCatalogStatus(), { configured: false });
  assert.equal((await POST(request({ action: "decode", vin: VIN }))).status, 503);
});
