import { test } from "node:test";
import assert from "node:assert/strict";
import { searchTask } from "../lib/search-task";
import type { IPartSearchResult } from "../src/server/parts-scraper/facade";

const offer: IPartSearchResult = {
  code: "W712", name: "Filtru ulei", brand: "MANN", category: "Filtre",
  imageUrl: null, price: { value: 25, currency: "RON", withVat: false },
  stock: { status: "available", qty: 2 }, delivery: null, sourceUrl: null, raw: {},
};
function fixture(useAiAgent = false) {
  const records: { term: string; results: IPartSearchResult[]; error?: string }[] = [];
  const logs: string[] = [];
  const options: Parameters<typeof searchTask>[0] = {
    useAiAgent, terms: ["Filtru ulei", "W712"], signal: new AbortController().signal,
    queriedTerms: [],
    scrape: async () => assert.fail("unexpected scraper call"),
    agent: async () => assert.fail("unexpected AI call"),
    agentReady: async () => assert.fail("unchecked mode must not check Claude"),
    record: (record) => { records.push(record); },
    log: async (message) => { logs.push(message); },
  };
  return { options, records, logs };
}

test("selected AI searches directly, never invokes the scraper and records the offers", async () => {
  const { options, records, logs } = fixture(true);
  options.agentReady = async () => true;
  options.agent = async () => [offer];
  assert.deepEqual(await searchTask(options), [offer]);
  assert.deepEqual(options.queriedTerms, options.terms);
  assert.equal(records[0]!.term, "agent: Filtru ulei");
  assert.deepEqual(records[0]!.results, [offer]);
  assert.ok(logs.some((line) => line.includes("preia navigarea")));
});

test("unchecked mode retries the next term after scraper failure without calling AI", async () => {
  const { options, records } = fixture();
  options.scrape = async (term) => {
    if (term === "Filtru ulei") throw new Error("upstream timeout");
    return [offer];
  };
  assert.deepEqual(await searchTask(options), [offer]);
  assert.deepEqual(options.queriedTerms, options.terms);
  assert.equal(records[0]!.error, "upstream timeout");
  assert.deepEqual(records[1]!.results, [offer]);
});

test("unchecked empty searches finish without automatic AI fallback", async () => {
  const { options, records } = fixture();
  options.scrape = async () => [];
  assert.deepEqual(await searchTask(options), []);
  assert.equal(records.length, 2);
});

test("selected AI without a Claude login records an error and never runs a scraper", async () => {
  const { options, records, logs } = fixture(true);
  options.agentReady = async () => false;
  await assert.rejects(searchTask(options), /AI_AGENT_UNAVAILABLE/);
  assert.equal(records[0]!.error, "AI_AGENT_UNAVAILABLE");
  assert.ok(logs.some((line) => line.includes("claude auth login")));
});

test("an AI failure is recorded and propagated instead of becoming a successful empty result", async () => {
  const { options, records } = fixture(true);
  options.agentReady = async () => true;
  options.agent = async () => { throw new Error("AGENT_TIMEOUT"); };
  await assert.rejects(searchTask(options), /AGENT_TIMEOUT/);
  assert.equal(records[0]!.error, "AGENT_TIMEOUT");
});

test("authentication errors stop term retries and cancellation never starts an agent", async () => {
  const { options, records } = fixture();
  options.scrape = async () => { throw new Error("authentication required"); };
  await assert.rejects(searchTask(options), /authentication required/);
  assert.equal(records.length, 1);
  options.useAiAgent = true;
  options.signal = AbortSignal.abort();
  await assert.rejects(searchTask(options), /SEARCH_ABORTED/);
  assert.equal(records.length, 1);
});

test("unrelated results do not stop the search before an exact code is found", async () => {
  const { options, records } = fixture();
  options.preferredCode = "W-712";
  options.scrape = async (term) => [{ ...offer, code: term === "W712" ? "W 712" : "OTHER" }];
  const found = await searchTask(options);
  assert.equal(records.length, 2);
  assert.equal(found[0]!.code, "W 712");
});

test("exact requested brand is prioritised before truncation and explicit auth failures are not retried", async () => {
  const { options } = fixture();
  options.preferredCode = "W712"; options.preferredBrand = "MANN";
  options.scrape = async () => [{ ...offer, brand: "OTHER" }, { ...offer, code: "OTHER" }, offer];
  const results = await searchTask(options);
  assert.equal(results[0]!.brand, "MANN"); assert.equal(results[0]!.code, "W712");
  let attempts = 0;
  options.scrape = async () => { attempts++; throw new Error("AUTH_REQUIRED"); };
  await assert.rejects(searchTask(options), /AUTH_REQUIRED/);
  assert.equal(attempts, 1);
});
