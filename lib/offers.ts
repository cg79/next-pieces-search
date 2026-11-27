import type { LoggedSearch } from "./search-log";
import { isCustomSupplierUrl } from "./supplier-site";

export const normalizeCode = (value: string) => value.normalize("NFKC").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const normalizeBrand = (value: string) => value.normalize("NFKC").trim().toUpperCase().replace(/\s+/g, " ");
export type Match = "exact" | "other_brand" | "review";
export function matchOffer(request: { code: string; brand: string }, offer: { code: string; brand: string }): Match {
  if (!normalizeCode(request.code) || normalizeCode(request.code) !== normalizeCode(offer.code)) return "review";
  if (request.brand.trim() && normalizeBrand(request.brand) !== normalizeBrand(offer.brand)) return "other_brand";
  return "exact";
}
export const matchLabel: Record<Match, string> = {
  exact: "Cod exact", other_brand: "Cod exact, marcă de verificat", review: "De verificat",
};
export interface Offer {
  id: string; siteId: string; supplier: string; code: string; name: string; brand: string;
  productKey: string; match: Match; price: number | null; currency: string; vat: boolean | null;
  stock: boolean; qty: number | null; delivery: string | null; checkedAt: number; url: string | null;
}
export function deliveryDays(text: string | null): number | null {
  if (!text) return null;
  const value = text.toLowerCase();
  if (/\b(azi|astăzi|astazi|today)\b/.test(value)) return 0;
  if (/\b(mâine|maine|tomorrow)\b/.test(value)) return 1;
  const days = value.match(/(?:\d+\s*[-–]\s*)?(\d+)\s*(?:zile?|days?)\b/);
  if (days) return Number(days[1]);
  const hours = value.match(/(?:\d+\s*[-–]\s*)?(\d+)\s*(?:ore|hours?|h)\b/);
  return hours ? Math.ceil(Number(hours[1]) / 24) : null;
}
export function collectOffers(searches: LoggedSearch[], piece: { code: string; brand: string }, suppliers: { siteId: string; name: string; url: string }[]): Offer[] {
  const result: Offer[] = [];
  const seen = new Set<string>();
  for (const search of [...searches].sort((a, b) => b.started_at - a.started_at || b.id - a.id)) {
    const supplier = suppliers.find((site) => site.siteId === search.site_id);
    for (const [index, row] of search.results.entries()) {
      const code = String(row.code ?? "");
      const brand = String(row.brand ?? "");
      const name = String(row.name ?? "");
      // Unknown codes are not merged merely because their descriptions look alike.
      const productKey = normalizeCode(code) ? JSON.stringify([normalizeCode(code), normalizeBrand(brand)]) : `unknown:${search.id}:${index}`;
      const key = `${search.site_id}:${productKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const price = typeof row.price_value === "number" && Number.isFinite(row.price_value) && row.price_value > 0 ? row.price_value : null;
      const currency = String(row.price_currency ?? "").trim().toUpperCase().replace(/^LEI$/, "RON");
      const qty = typeof row.stock_qty === "number" && Number.isFinite(row.stock_qty) && row.stock_qty >= 0 ? row.stock_qty : null;
      const url = supplier && typeof row.source_url === "string" && isCustomSupplierUrl(row.source_url, supplier.url) ? row.source_url : null;
      result.push({ id: `${search.id}:${row.id ?? index}`, siteId: search.site_id, supplier: supplier?.name ?? search.site_id,
        code, name, brand, productKey, match: matchOffer(piece, { code, brand }), price, currency,
        vat: row.price_with_vat === 1 ? true : row.price_with_vat === 0 ? false : null,
        stock: row.stock_status === "available" && qty !== 0, qty,
        delivery: typeof row.delivery === "string" && row.delivery.trim() ? row.delivery : null,
        checkedAt: search.started_at, url });
    }
  }
  return result;
}
export const priceBasis = (offer: Offer) => `${offer.currency || "monedă necunoscută"} · ${offer.vat === true ? "cu TVA" : offer.vat === false ? "fără TVA" : "TVA necunoscut"}`;
export function compareOffers(a: Offer, b: Offer): number {
  const rank = { exact: 0, other_brand: 1, review: 2 };
  return rank[a.match] - rank[b.match] || a.productKey.localeCompare(b.productKey) || priceBasis(a).localeCompare(priceBasis(b)) || (a.currency && b.currency && a.vat !== null && b.vat !== null ? (a.price ?? Infinity) - (b.price ?? Infinity) : 0) || a.supplier.localeCompare(b.supplier);
}
