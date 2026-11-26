import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalizeSupplierUrl, isCustomSupplierUrl } from "../lib/supplier-site";
import { isAllowedSupplierUrl } from "../src/server/parts-scraper/hosted/browser-scope";
import { safeCandidate } from "../src/server/parts-scraper/search-result";
import { toResult } from "../lib/agent";

test("custom websites normalize HTTPS and reject credentials, session parameters and local destinations", () => {
  assert.equal(normalizeSupplierUrl("www.autodoc24.ro"), "https://www.autodoc24.ro/");
  for (const value of ["", "http://shop.example/", "https://u:secret@shop.example/", "https://localhost/", "https://127.0.0.1/", "https://[::1]/", "https://router.local/", "https://shop.example:8443/", "https://shop.example/?token=secret", "javascript:alert(1)"])
    assert.throws(() => normalizeSupplierUrl(value), /INVALID_SITE/);
  assert.equal(isCustomSupplierUrl("https://autodoc24.ro/search", "https://www.autodoc24.ro/"), true);
  for (const url of ["https://autodoc24.ro.evil.test/", "https://other.autodoc24.ro/", "https://www.webcat-solutions.com/ro/portal/", "http://www.autodoc24.ro/", "https://user:secret@www.autodoc24.ro/"])
    assert.equal(isAllowedSupplierUrl("custom-test", url, "https://www.autodoc24.ro/"), false);
  assert.equal(isAllowedSupplierUrl("custom-test", "https://www.autodoc24.ro/"), false);
  assert.equal(isAllowedSupplierUrl("unknown", "https://www.webcat-solutions.com/ro/portal/"), false);
  const offer = toResult({ code: "W712", name: "Filtru", url: "https://www.autodoc24.ro/parts/1" });
  assert.equal(safeCandidate(offer, "custom-test", "https://www.autodoc24.ro/").sourceUrl, offer.sourceUrl);
  assert.equal(safeCandidate({ ...offer, sourceUrl: "https://evil.test/" }, "custom-test", "https://www.autodoc24.ro/").sourceUrl, null);
});

test("supplier CRUD accepts optional credentials, encrypts secrets and queues custom sites only with AI", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-custom-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  t.after(() => rm(directory, { recursive: true, force: true }));
  const accounts = await import("../lib/accounts");
  const store = await import("../lib/store");
  const route = await import("../app/api/accounts/route");
  const local = await import("../app/api/local-search/route");
  const restart = await import("../app/api/start/route");
  const request = async (body: unknown, authorized = true) => new Request("http://127.0.0.1:3050/api/accounts", {
    method: "POST", headers: { host: "127.0.0.1:3050", origin: "http://127.0.0.1:3050", "content-type": "application/json", "x-parts-local-code": authorized ? await store.pairingCode() : "0".repeat(64) }, body: JSON.stringify(body),
  });
  assert.equal((await route.POST(await request({ action: "add", url: "www.autodoc24.ro" }, false))).status, 403);
  assert.equal((await route.POST(await request({ action: "add", url: "www.autodoc24.ro" }))).status, 200);
  const supplier = (await accounts.accountViews()).find((site) => site.custom)!;
  assert.equal(supplier.name, "autodoc24.ro");
  assert.equal(supplier.username, "");
  assert.equal(supplier.configured, true);
  assert.equal((await accounts.getAccount(supplier.siteId))!.password, "");
  assert.ok((await accounts.readySites()).includes(supplier.siteId));
  const duplicate = await route.POST(await request({ action: "add", url: "https://autodoc24.ro/search" }));
  assert.equal((await duplicate.json()).error, "SUPPLIER_EXISTS");
  assert.equal((await route.POST(await request({ action: "add", url: "https://localhost/" }))).status, 400);
  await accounts.saveAccount({ siteId: supplier.siteId, username: "", password: "optional-secret", enabled: true });
  assert.ok(!(await readFile(path.join(directory, "accounts"))).includes("optional-secret"));
  assert.ok(!JSON.stringify(await accounts.accountViews()).includes("optional-secret"));
  await accounts.saveAccount({ siteId: supplier.siteId, username: "", password: "", enabled: false });
  assert.equal((await accounts.getAccount(supplier.siteId))!.password, "optional-secret");
  assert.ok(!(await accounts.readySites()).includes(supplier.siteId));
  const piece = { code: "W712", sites: [supplier.siteId] };
  const noAI = await local.POST(await request(piece));
  assert.equal((await noAI.json()).error, "AI_REQUIRED");
  assert.equal((await local.POST(await request({ ...piece, useAiAgent: true }))).status, 200);
  const job = (await store.jobs())[0]!;
  assert.equal(job.pending![0]!.siteId, supplier.siteId);
  job.state = "finished";
  await store.updateJob(job);
  const noAIRestart = await restart.POST(await request({ runGuid: job.runGuid, sites: [supplier.siteId], useAiAgent: false }));
  assert.equal((await noAIRestart.json()).error, "AI_REQUIRED");
  await accounts.deleteAccount(supplier.siteId);
  assert.ok(!(await accounts.supplierSites()).some((site) => site.id === supplier.siteId));
  assert.equal((await local.POST(await request({ ...piece, useAiAgent: true }))).status, 400);
});
