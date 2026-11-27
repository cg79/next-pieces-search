import { test } from "node:test";
import assert from "node:assert/strict";
import { collectOffers, compareOffers, deliveryDays, matchOffer, normalizeCode, priceBasis, type Offer } from "../lib/offers";
import { parsePreferences, parseSelection, quoteCsv, quoteTotals } from "../lib/workshop";
import type { LoggedSearch } from "../lib/search-log";
const suppliers = [{ siteId: "materom", name: "Materom", url: "https://shop.materom.ro" }];
const search = (id: number, code = "W 712", brand = "MANN", price: number | null = 25): LoggedSearch => ({
  id, piece_guid: "p", piece_name: "Filtru", site_id: "materom", term: "W712", started_at: id, duration_ms: 10, result_count: 1, error: null,
  results: [{ id, code, brand, name: "Filtru", price_value: price, price_currency: "RON", price_with_vat: 0, stock_status: "available", stock_qty: 3, source_url: "https://shop.materom.ro/p" }],
});
const request = { code: "W-712", brand: "MANN" };
const sample = (): Offer => collectOffers([search(1)], request, suppliers)[0]!;

test("codes match through separators, brands remain distinct and VIN compatibility is never inferred", () => {
  assert.equal(normalizeCode(" w.712 / 3 "), "W7123");
  assert.equal(matchOffer(request, { code: "w712", brand: "Mann" }), "exact");
  assert.equal(matchOffer(request, { code: "w712", brand: "Other" }), "other_brand");
  assert.equal(matchOffer({ code: "", brand: "MANN" }, { code: "w712", brand: "MANN" }), "review");
  assert.equal(matchOffer(request, { code: "w713", brand: "MANN" }), "review");
});
test("comparison keeps latest supplier offers, does not merge brands and treats zero as unknown", () => {
  const offers = collectOffers([search(1), search(2, "W712", "MANN", 0), search(3, "W712", "OTHER", 30)], request, suppliers);
  assert.equal(offers.length, 2);
  assert.equal(offers.find((o) => o.brand === "MANN")!.price, null);
  assert.equal(offers.find((o) => o.brand === "MANN")!.checkedAt, 2);
  const emptyCode = collectOffers([search(1, ""), search(2, "")], request, suppliers);
  assert.equal(emptyCode.length, 2);
  const raw = search(5); raw.results[0]!.source_url = "https://evil.test"; raw.results[0]!.stock_qty = 0;
  const [offer] = collectOffers([raw], request, suppliers);
  assert.equal(offer!.url, null); assert.equal(offer!.stock, false);
});
test("prices use distinct currency and VAT groups and unknown tax does not create a cheapest ranking", () => {
  const a = sample();
  const b = { ...a, id: "2:2", price: 10, currency: "EUR", vat: true };
  assert.notEqual(priceBasis(a), priceBasis(b));
  assert.equal(compareOffers({ ...a, price: 1, vat: null, supplier: "B" }, { ...a, price: 100, vat: null, supplier: "A" }) > 0, true);
  const totals = quoteTotals([a, b, { ...a, id: "3:3", price: null }], { [a.id]: 2, [b.id]: 3, "3:3": 1 });
  assert.equal(totals.length, 2);
  assert.equal(totals.find((g) => g.basis === priceBasis(a))!.total, 50);
  assert.equal(totals.find((g) => g.basis === priceBasis(a))!.unknown, 1);
  assert.equal(totals.find((g) => g.basis === priceBasis(b))!.total, 30);
});
test("delivery filtering understands explicit bounds without inventing dates", () => {
  assert.equal(deliveryDays("în 1-3 zile lucrătoare"), 3);
  assert.equal(deliveryDays("24–48 ore"), 2);
  assert.equal(deliveryDays("azi"), 0);
  assert.equal(deliveryDays("la comandă"), null);
  assert.equal(deliveryDays("2026-11-30"), null);
});
test("local settings and selections reject malformed values and CSV protects spreadsheet formulas", () => {
  assert.deepEqual(parseSelection({ "1:1": 2, "evil": 1, "2:2": -1, "3:3": 1.5 }), { "1:1": 2 });
  const prefs = parsePreferences({ brands: [" Mann ", 2], suppliers: "bad", maxDays: -2, inStock: "yes" });
  assert.deepEqual(prefs, { brands: ["MANN"], suppliers: [], maxDays: null, inStock: false });
  const offer = { ...sample(), name: '=HYPERLINK("evil")' };
  const csv = quoteCsv([offer], { [offer.id]: 2 });
  assert.match(csv, /'\=HYPERLINK/);
  assert.match(csv, /""evil""/);
  assert.match(csv, /"2"/);
});


test("quote totals never add amounts whose currency or tax basis is unknown", () => {
  const offer = sample();
  for (const uncertain of [{ ...offer, currency: "" }, { ...offer, vat: null }]) {
    const [total] = quoteTotals([uncertain], { [offer.id]: 2 });
    assert.equal(total!.total, 0);
    assert.equal(total!.unknown, 2);
  }
});
