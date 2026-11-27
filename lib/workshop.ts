import { normalizeBrand, priceBasis, type Offer } from "./offers";
export const PREFERENCES_KEY = "parts-workshop-preferences-v1";
export interface Preferences { brands: string[]; suppliers: string[]; inStock: boolean; maxDays: number | null; }
export const defaultPreferences: Preferences = { brands: [], suppliers: [], inStock: false, maxDays: null };
export function parsePreferences(value: unknown): Preferences {
  if (!value || typeof value !== "object") return { ...defaultPreferences };
  const row = value as Record<string, unknown>;
  const strings = (v: unknown) => Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s.length < 200).slice(0, 100) : [];
  return { brands: strings(row.brands).map(normalizeBrand), suppliers: strings(row.suppliers), inStock: row.inStock === true,
    maxDays: typeof row.maxDays === "number" && Number.isInteger(row.maxDays) && row.maxDays >= 0 && row.maxDays <= 365 ? row.maxDays : null };
}
export type Selection = Record<string, number>;
export function parseSelection(value: unknown): Selection {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([id, qty]) => /^[0-9]+:[0-9]+$/.test(id) && typeof qty === "number" && Number.isInteger(qty) && qty > 0 && qty <= 9999).slice(0, 2000));
}
export function quoteTotals(offers: Offer[], selection: Selection) {
  const groups = new Map<string, { basis: string; total: number; unknown: number; count: number }>();
  for (const offer of offers) {
    const qty = selection[offer.id];
    if (!qty) continue;
    const basis = priceBasis(offer);
    const group = groups.get(basis) ?? { basis, total: 0, unknown: 0, count: 0 };
    group.count += qty;
    if (offer.price === null || !offer.currency || offer.vat === null) group.unknown += qty;
    else group.total += Math.round(offer.price * qty * 100) / 100;
    groups.set(basis, group);
  }
  return [...groups.values()].map((group) => ({ ...group, total: Math.round(group.total * 100) / 100 }));
}
const csvCell = (value: unknown) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(text) || /^[\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
export function quoteCsv(offers: Offer[], selection: Selection): string {
  const rows: unknown[][] = [["Piesă", "Cod", "Marcă", "Furnizor", "Cantitate", "Preț afișat", "Monedă", "TVA", "Livrare", "Verificat la", "Link"]];
  for (const offer of offers.filter((o) => selection[o.id])) rows.push([offer.name, offer.code, offer.brand, offer.supplier, selection[offer.id], offer.price,
    offer.currency, offer.vat === true ? "cu TVA" : offer.vat === false ? "fără TVA" : "necunoscut", offer.delivery,
    new Date(offer.checkedAt).toISOString(), offer.url]);
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(";")).join("\r\n");
}
