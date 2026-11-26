import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mapWebcatRows, type WebcatArticleRow, } from "@/server/parts-scraper/adapters/webcat/map-search-response";
// Real, captured hidden-field values from a live search for "W712" on
// webcat-solutions.com / web4.carparts-cat.com during investigation.
const inStockRow: WebcatArticleRow = {
    internalId: "4001825",
    code: "W712",
    brand: "MANN-FILTER",
    category: "Filtru ulei",
    erpstatus: "5",
    hiddenErpValue: "https://web4.carparts-cat.com/App_Themes/172/img/erp/K_NNA.gif|Deservire azi, în funcţie de ora comenzii. Detalii in coş.|Preţ client (cu TVA)#27,91 RON|istInternerPreis=0|Menge:1|<div></div><div data-group-id=\"AdditionalInfo\">\n\t<div class='anerp_btn anerp_deliveryterm' data-id='dlvterm' data-toggle='tooltip' data-placement='top' title='Termen de livrare estimativ pentru o bucată: miercuri, 16:30,  15 iulie 2026; Valabil până la: miercuri, 14:00, 15 iulie 2026' style=\"background-color: #64a638;\">\n\t<span class=\"anerp_ico anerp_deliveryterm_ico\"></span>\n\t<div style=\"vertical-align: middle; width: auto; padding-top: 5px; padding-left: 1px; padding-right: 3px;\">Azi 16:30 (14:00)</div>\n</div></div>",
};
// Real captured example with a "starting from" price containing embedded
// HTML (a warning <span>) after the number, and a different erpstatus.
const supplierStockRow: WebcatArticleRow = {
    internalId: "287055472",
    code: "OC21",
    brand: "MAHLE",
    category: "Filtru ulei",
    erpstatus: "3",
    hiddenErpValue: "https://web4.carparts-cat.com/App_Themes/172/img/erp/K_Ge.gif|Disponibil in stocul furnizorului. Detalii in coş.|Preţ client (cu TVA), de la#6,72 <span style='cursor:help;' title='Atenție!!'>RON*</span>|istInternerPreis=0|Menge:1|<div></div><div data-group-id=\"AdditionalInfo\">\n\t<div class='anerp_btn anerp_deliveryterm' data-id='dlvterm' data-toggle='tooltip' data-placement='top' title='Termen de livrare estimativ pentru o bucată: vineri, 12:05,  17 iulie 2026; Valabil până la: miercuri, 15:30, 15 iulie 2026'  style=\"background-color: #ebba00;\">\n\t<span class=\"anerp_ico anerp_deliveryterm_ico\"></span>\n</div></div>",
};
const noErpDataRow: WebcatArticleRow = {
    internalId: "999",
    code: "XYZ",
    brand: "SOME BRAND",
    category: "Category",
    erpstatus: null,
    hiddenErpValue: null,
};
describe("mapWebcatRows", () => {
    it("parses price (with VAT) and delivery text from the hidden erp field", () => {
        const [result] = mapWebcatRows([inStockRow]);
        assert.deepEqual(result.code, "W712");
        assert.deepEqual(result.brand, "MANN-FILTER");
        assert.deepEqual(result.name, "MANN-FILTER W712");
        assert.deepEqual(result.category, "Filtru ulei");
        assert.deepEqual(result.price, { value: 27.91, currency: "RON", withVat: true });
        assert.deepEqual(result.stock, { status: "available", qty: null });
        assert.deepEqual(result.delivery, "Termen de livrare estimativ pentru o bucată: miercuri, 16:30,  15 iulie 2026; Valabil până la: miercuri, 14:00, 15 iulie 2026");
    });
    it("parses a 'starting from' price with embedded HTML after the number", () => {
        const [result] = mapWebcatRows([supplierStockRow]);
        assert.deepEqual(result.price, { value: 6.72, currency: "RON", withVat: true });
        assert.deepEqual(result.stock, { status: "available", qty: null });
        assert.ok(result.delivery?.includes("vineri, 12:05"));
    });
    it("maps a row with no erp data to unknown_ask_supplier and null price/delivery", () => {
        const [result] = mapWebcatRows([noErpDataRow]);
        assert.equal(result.price, null);
        assert.deepEqual(result.stock, { status: "unknown_ask_supplier", qty: null });
        assert.equal(result.delivery, null);
    });
    it("keeps the raw row under raw for undecoded fields", () => {
        const [result] = mapWebcatRows([inStockRow]);
        assert.deepEqual(result.raw.erpstatus, "5");
        assert.deepEqual(result.raw.internalId, "4001825");
    });
});
