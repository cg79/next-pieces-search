import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapEoriginalArticles, type EoriginalArticleRaw, type EoriginalPriceRaw, } from "@/server/parts-scraper/adapters/eoriginal/map-search-response";
const articlesFixture: Record<string, EoriginalArticleRaw> = {
    a_d4f76e8a: {
        rID: "a_d4f76e8a",
        type: "article",
        articleName: "LASER TOOLS LSR2645",
        genericName: "Cheie filtru ulei",
        anr: "LSR2645",
        aid: 5577981,
        ikey: "LSR2645",
        db: 2,
        sid: 4072,
        img: "AUTOTOTAL\\4072\\LSR2645.JPG",
        brand: "LASER TOOLS",
        pret: false,
        stoc: false,
    },
};
// Real, captured response for a_d4f76e8a — out of stock (the site's
// "Verifica disponibilitatea" CTA opens a request-a-quote form, not a
// real quantity, so this must map to status "unknown_ask_supplier").
const pricesFixtureOutOfStock: Record<string, EoriginalPriceRaw> = {
    a_d4f76e8a: {
        txt: "LSR2645 CHEIE CU LANT PENTRU FILTRU DE ULEI - DIAMETRU 125MM-LASER TOOLS",
        articleType: "AM",
        stoc: {
            index: 1,
            text: "Verifica disponibilitatea",
            extra_text: "",
            max_qty: 0,
            qty: 1,
            loader: 0,
            warehouse: 0,
            tmc: 0,
            tdd: 0,
            supid: 4072,
            textb: "Verifica disponibilitatea",
        },
        pret: {
            priceBase: {
                px: 60.8,
                pa: 60.8,
                pb: 60.8,
                discount: 0,
                pv_v: 110.35,
                pv_v_x: 110.35,
                pv_desc: "Pret vanzare, TVA inclus",
                currency: "Lei",
                sup_id: 4072,
            },
        },
        qty: 1,
        type: "article",
    },
};
// Synthetic — mirrors the real schema above with different values, to
// exercise the "available" branch (no real in-stock example was
// captured during investigation).
const pricesFixtureInStock: Record<string, EoriginalPriceRaw> = {
    a_d4f76e8a: {
        ...pricesFixtureOutOfStock.a_d4f76e8a,
        stoc: {
            index: 0,
            text: "In stoc",
            extra_text: "",
            max_qty: 25,
            qty: 12,
            loader: 0,
            warehouse: 1,
            tmc: 0,
            tdd: 0,
            supid: 4072,
            textb: "In stoc",
        },
    },
};
describe("mapEoriginalArticles", () => {
    it("maps an out-of-stock article to status unknown_ask_supplier with no qty", () => {
        const [result] = mapEoriginalArticles(articlesFixture, pricesFixtureOutOfStock);
        assert.deepEqual(result.code, "LSR2645");
        assert.deepEqual(result.name, "LASER TOOLS LSR2645");
        assert.deepEqual(result.brand, "LASER TOOLS");
        assert.deepEqual(result.category, "Cheie filtru ulei");
        assert.equal(result.imageUrl, null);
        assert.deepEqual(result.price, { value: 110.35, currency: "Lei", withVat: true });
        assert.deepEqual(result.stock, { status: "unknown_ask_supplier", qty: null });
    });
    it("maps an in-stock article to status available with its qty", () => {
        const [result] = mapEoriginalArticles(articlesFixture, pricesFixtureInStock);
        assert.deepEqual(result.stock, { status: "available", qty: 12 });
    });
    it("returns null price and unknown_ask_supplier stock when no price entry arrived (timeout)", () => {
        const [result] = mapEoriginalArticles(articlesFixture, {});
        assert.equal(result.price, null);
        assert.deepEqual(result.stock, { status: "unknown_ask_supplier", qty: null });
    });
    it("keeps the raw article and price entry under raw for undecoded fields", () => {
        const [result] = mapEoriginalArticles(articlesFixture, pricesFixtureOutOfStock);
        assert.deepEqual(result.raw.anr, "LSR2645");
        assert.deepEqual((result.raw.priceEntry as EoriginalPriceRaw | null)?.stoc?.tmc, 0);
    });
});
