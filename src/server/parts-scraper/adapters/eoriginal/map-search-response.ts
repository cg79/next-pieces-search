import type { IPartSearchResult } from "@/server/parts-scraper/facade";

export interface EoriginalArticleRaw {
  rID: string;
  anr: string;
  articleName: string;
  brand: string;
  genericName: string;
  img: string;
  [key: string]: unknown;
}

export interface EoriginalPriceRaw {
  stoc?: {
    text: string;
    qty: number;
    [key: string]: unknown;
  };
  pret?: {
    priceBase?: {
      pv_v: number;
      currency: string;
      [key: string]: unknown;
    };
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface EoriginalDoSearchResponse {
  result: {
    result: {
      articles: Record<string, EoriginalArticleRaw>;
    };
  };
}

export interface EoriginalGetPricesResponse {
  result: Record<string, EoriginalPriceRaw>;
}

const OUT_OF_STOCK_CTA_TEXT = "Verifica disponibilitatea";

function derivePrice(
  priceEntry: EoriginalPriceRaw | undefined,
): IPartSearchResult["price"] {
  const base = priceEntry?.pret?.priceBase;
  if (!base) {
    return null;
  }
  return { value: base.pv_v, currency: base.currency, withVat: true };
}

function deriveStock(
  priceEntry: EoriginalPriceRaw | undefined,
): IPartSearchResult["stock"] {
  const stoc = priceEntry?.stoc;
  if (!stoc || stoc.text === OUT_OF_STOCK_CTA_TEXT) {
    return { status: "unknown_ask_supplier", qty: null };
  }
  return { status: "available", qty: stoc.qty };
}

function mapEoriginalArticles(
  articlesById: Record<string, EoriginalArticleRaw>,
  pricesById: Record<string, EoriginalPriceRaw>,
): IPartSearchResult[] {
  return Object.entries(articlesById).map(([rID, article]) => {
    const priceEntry = pricesById[rID];
    return {
      code: article.anr,
      name: article.articleName,
      brand: article.brand,
      category: article.genericName,
      imageUrl: null,
      price: derivePrice(priceEntry),
      stock: deriveStock(priceEntry),
      // Not conclusively identified during investigation (candidates: raw
      // stoc.tmc/tdd) — left null rather than guessing at their meaning.
      delivery: null,
      // Overwritten by eoriginal-adapter.ts with a real search-results URL.
      sourceUrl: null,
      raw: { ...article, priceEntry: priceEntry ?? null },
    };
  });
}

export { mapEoriginalArticles };
