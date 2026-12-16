import type { SoloPart, SoloCondition } from "./solocatalog-types";
export const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const string = (value: unknown, max = 500) => typeof value === "string" || typeof value === "number" ? String(value).slice(0, max) : "";
export function conditions(raw: unknown): SoloCondition[] {
  const rows: SoloCondition[] = [];
  function visit(value: unknown, label: string, depth: number) {
    if (depth > 4 || rows.length >= 30 || value === null || value === undefined) return;
    if (Array.isArray(value)) { value.slice(0, 30).forEach((v, i) => visit(v, `${label} ${i + 1}`, depth + 1)); return; }
    if (typeof value === "object") { Object.entries(record(value)).slice(0, 30).forEach(([k, v]) => visit(v, label ? `${label} / ${k}` : k, depth + 1)); return; }
    const text = typeof value === "boolean" ? String(value) : string(value, 1000);
    if (text) rows.push({ label: label.slice(0, 150), value: text });
  }
  visit(raw, "", 0); return rows;
}
export function catalogueParts(raw: unknown, figure = ""): SoloPart[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 300).flatMap((value) => {
    const p = record(value), code = string(p.partNumber, 150), name = string(p.name, 200);
    if (!code || !name) return [];
    return [{ code, name, figure: string(p.figureNumber ?? p.figure) || figure, callout: string(p.callout, 80),
      quantity: string(p.quantity, 80), remark: [string(p.notes, 2000), string(p.remark, 2000)].filter(Boolean).join("\n"),
      matchType: string(p.matchType), fitment: p.fitmentStatus === "vin-confirmed" || p.fitment === "vin-confirmed" ? "vin-confirmed" as const : "catalogue-candidate" as const,
      productionStart: string(p.productionStart, 80), productionEnd: string(p.productionEnd, 80), conditionCode: string(p.conditionCode, 500),
      conditions: conditions({ conditions: p.conditions, applicability: p.applicability, optionCodes: p.optionCodes, restrictions: p.restrictions }),
    }];
  });
}
