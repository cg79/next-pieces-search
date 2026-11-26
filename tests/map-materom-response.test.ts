import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapMateromResults, type MateromArticleRaw, } from "@/server/parts-scraper/adapters/materom/map-search-response";
// Real, captured response from a live search for "6460T9" on
// shop.materom.ro during investigation.
const articleWithStock: MateromArticleRaw = {
    salesOrganization: "MATR",
    id: null,
    type: "non-tecdoc",
    name: "GARNITURA",
    mfrpn: "6460T9",
    manufacturer: {
        type: "tecdoc",
        name: "PSA OE",
        manufacturer_number: 80162,
    },
    thumbnail: "",
    pricingVariants: [
        {
            type: "stock",
            salePrice: "3.12",
            isVatExempt: false,
            currency: "RON",
            stock: 14,
            supplierStock: 0,
            delivery: "poimâine la ora 07:30",
            moq: 2,
        },
        {
            type: "special_order",
            salePrice: "4.82",
            isVatExempt: false,
            currency: "RON",
            stock: 0,
            supplierStock: 5,
            delivery: "3-5 zile",
            moq: 1,
        },
    ],
};
const articleWithNoVariants: MateromArticleRaw = {
    salesOrganization: "MATR",
    id: null,
    type: "tecdoc",
    name: "INEL DE ETANSARE",
    mfrpn: "341.1025.010",
    manufacturer: { type: "tecdoc", name: "FA1", manufacturer_number: 367 },
    thumbnail: null,
    pricingVariants: [],
};
describe("mapMateromResults", () => {
    it("prefers the in-stock ('stock') variant over a special-order one, and reports price without VAT", () => {
        const [result] = mapMateromResults([articleWithStock]);
        assert.deepEqual(result.code, "6460T9");
        assert.deepEqual(result.name, "GARNITURA");
        assert.deepEqual(result.brand, "PSA OE");
        assert.deepEqual(result.price, { value: 3.12, currency: "RON", withVat: false });
        assert.deepEqual(result.stock, { status: "available", qty: 14 });
        assert.deepEqual(result.delivery, "poimâine la ora 07:30");
    });
    it("falls back to the first variant when no 'stock' variant has real stock", () => {
        const specialOrderOnly: MateromArticleRaw = {
            ...articleWithStock,
            pricingVariants: [articleWithStock.pricingVariants[1]],
        };
        const [result] = mapMateromResults([specialOrderOnly]);
        assert.deepEqual(result.price, { value: 4.82, currency: "RON", withVat: false });
        assert.deepEqual(result.stock, { status: "available", qty: 0 });
        assert.deepEqual(result.delivery, "3-5 zile");
    });
    it("maps an article with no pricing variants to unknown_ask_supplier and null price", () => {
        const [result] = mapMateromResults([articleWithNoVariants]);
        assert.equal(result.price, null);
        assert.deepEqual(result.stock, { status: "unknown_ask_supplier", qty: null });
        assert.equal(result.delivery, null);
    });
    it("keeps the raw article and selected variant under raw for undecoded fields", () => {
        const [result] = mapMateromResults([articleWithStock]);
        assert.deepEqual(result.raw.mfrpn, "6460T9");
        assert.deepEqual((result.raw.selectedVariant as {
            moq: number;
        } | null)?.moq, 2);
    });
});
