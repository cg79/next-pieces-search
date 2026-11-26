import type { IPartSearchResult } from "@/server/parts-scraper/facade";

// One distinct article, already extracted from the results table's DOM
// (see webcat-adapter.ts's page.evaluate) — one row per genart/einspeiser
// group, deduplicated by internalId.
export interface WebcatArticleRow {
  internalId: string;
  code: string;
  brand: string;
  category: string;
  erpstatus: string | null;
  // Raw value of the erp_status_pnl's hidden <input>, pipe-delimited:
  // iconUrl|tooltipText|priceLabel#priceValueHtml|istInternerPreis=N|Menge:N|deliveryHtmlFragment
  hiddenErpValue: string | null;
}

const DELIVERY_TITLE_PATTERN = /data-id=['"]dlvterm['"][^>]*title=['"]([^'"]+)['"]/;
const PRICE_NUMBER_PATTERN = /([\d.]+,\d+|\d+)/;
const CURRENCY_PATTERN = /\b(RON|LEI|EUR)\b/i;

function parseErpValue(hiddenValue: string | null): {
  price: IPartSearchResult["price"];
  delivery: string | null;
} {
  if (!hiddenValue) {
    return { price: null, delivery: null };
  }

  const segments = hiddenValue.split("|");
  const priceSegment = segments[2] ?? "";
  const hashIdx = priceSegment.indexOf("#");

  let price: IPartSearchResult["price"] = null;
  if (hashIdx !== -1) {
    const valueText = priceSegment.slice(hashIdx + 1);
    const numMatch = PRICE_NUMBER_PATTERN.exec(valueText);
    if (numMatch) {
      const currencyMatch = CURRENCY_PATTERN.exec(valueText);
      const normalized = numMatch[1].replace(/\./g, "").replace(",", ".");
      price = {
        value: parseFloat(normalized),
        // The label consistently reads "Preţ client (cu TVA)" — "with VAT".
        currency: (currencyMatch?.[1] ?? "RON").toUpperCase(),
        withVat: true,
      };
    }
  }

  const deliverySegment = segments.slice(5).join("|");
  const deliveryMatch = DELIVERY_TITLE_PATTERN.exec(deliverySegment);
  const delivery = deliveryMatch ? deliveryMatch[1] : null;

  return { price, delivery };
}

function mapWebcatRow(row: WebcatArticleRow): IPartSearchResult {
  const { price, delivery } = parseErpValue(row.hiddenErpValue);

  return {
    code: row.code,
    // No separate descriptive product name is exposed for exact-code
    // matches on this platform — brand + code is the most useful honest
    // synthesis of what's actually available.
    name: `${row.brand} ${row.code}`.trim(),
    brand: row.brand,
    category: row.category,
    imageUrl: null,
    price,
    stock: price ? { status: "available", qty: null } : { status: "unknown_ask_supplier", qty: null },
    delivery,
    // webcat's real catalog lives on a session-token-bound domain — never
    // safe to turn into a persisted/shareable link (see webcat/session.ts).
    sourceUrl: null,
    raw: { ...row },
  };
}

function mapWebcatRows(rows: WebcatArticleRow[]): IPartSearchResult[] {
  return rows.map(mapWebcatRow);
}

export { mapWebcatRows };
