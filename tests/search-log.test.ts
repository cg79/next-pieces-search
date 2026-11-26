import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
test("search results are stored in a local SQLite file, https links only, and cleared per run", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-log-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  const log = await import("../lib/search-log");
  const base = {
    pieceGuid: "p",
    pieceName: "Filtru",
    siteId: "materom",
    term: "W712",
    startedAt: 1,
    durationMs: 40,
  };
  log.recordSearch({
    ...base,
    runGuid: "run-a",
    results: [
      {
        code: "W712",
        name: "Filtru ulei",
        brand: "MANN",
        category: "Filtre",
        imageUrl: "javascript:alert(1)",
        price: { value: 25, currency: "RON", withVat: false },
        stock: { status: "available", qty: 3 },
        delivery: "2 zile",
        sourceUrl: "https://shop.materom.ro/x",
        raw: {},
      },
    ],
  });
  log.recordSearch({
    ...base,
    runGuid: "run-b",
    results: [],
    error: "timeout",
  });
  const [search] = log.searchesFor("run-a");
  assert.equal(search!.result_count, 1);
  assert.deepEqual(
    {
      price: search!.results[0]!.price_value,
      vat: search!.results[0]!.price_with_vat,
      delivery: search!.results[0]!.delivery,
      url: search!.results[0]!.source_url,
      image: search!.results[0]!.image_url,
    },
    {
      price: 25,
      vat: 0,
      delivery: "2 zile",
      url: "https://shop.materom.ro/x",
      image: null,
    },
  );
  log.clearSearches("run-a");
  assert.equal(log.searchesFor("run-a").length, 0);
  assert.equal(log.searchesFor("run-b")[0]!.error, "timeout");
});
