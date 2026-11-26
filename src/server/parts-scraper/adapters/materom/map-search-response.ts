import type { IPartSearchResult } from "@/server/parts-scraper/facade";

export interface MateromPricingVariant {
  type: string;
  salePrice: string;
  isVatExempt: boolean;
  currency: string;
  stock: number;
  supplierStock: number;
  delivery: string | null;
  moq: number;
  [key: string]: unknown;
}

export interface MateromArticleRaw {
  mfrpn: string;
  name: string;
  manufacturer?: { name: string; [key: string]: unknown } | null;
  thumbnail?: string | null;
  pricingVariants: MateromPricingVariant[];
  [key: string]: unknown;
}

export interface MateromAvailabilityResponse {
  results: MateromArticleRaw[];
}

// Real in-warehouse stock ("stock") is preferred over a special-order
// offer, which is still purchasable but on a longer lead time.
function pickBestVariant(
  variants: MateromPricingVariant[],
): MateromPricingVariant | undefined {
  return variants.find((v) => v.type === "stock" && v.stock > 0) ?? variants[0];
}

function mapMateromArticle(article: MateromArticleRaw): IPartSearchResult {
  const variant = pickBestVariant(article.pricingVariants ?? []);

  return {
    code: article.mfrpn,
    name: article.name,
    brand: article.manufacturer?.name ?? "",
    // materom's search response has no category/group label, unlike eoriginal.
    category: "",
    imageUrl: article.thumbnail || null,
    // Confirmed via the cart API: pricingVariants.salePrice is net —
    // distinct from the separate totalSalePriceWithVat field computed
    // only after an item is added to the cart.
    price: variant
      ? { value: parseFloat(variant.salePrice), currency: variant.currency, withVat: false }
      : null,
    stock: variant
      ? { status: "available", qty: variant.stock }
      : { status: "unknown_ask_supplier", qty: null },
    delivery: variant?.delivery ?? null,
    // Overwritten by materom-adapter.ts with a real search-results URL.
    sourceUrl: null,
    raw: { ...article, selectedVariant: variant ?? null },
  };
}

function mapMateromResults(results: MateromArticleRaw[]): IPartSearchResult[] {
  return results.map(mapMateromArticle);
}

export { mapMateromResults };
