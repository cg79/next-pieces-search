import type { LocalJob } from "./store";
import type { LoggedSearch } from "./search-log";
import { collectOffers } from "./offers";
import { taskKey } from "./local-search";

type Detail = NonNullable<LocalJob["details"]>[number];
export function jobViews(job: LocalJob, all: LoggedSearch[], suppliers: { siteId: string; name: string; url: string }[]) {
  const groups = new Map<string, { piece: Detail; rows: Detail[] }>();
  for (const row of job.details ?? []) {
    const id = row.pieceGuid ?? JSON.stringify([row.pieceName, row.code, row.brand, row.vin]);
    const group = groups.get(id) ?? { piece: row, rows: [] };
    group.rows.push(row);
    groups.set(id, group);
  }
  return [...groups.values()].map((group) => {
    const searches = all.filter((search) => group.rows.some((row) => {
      const samePiece = row.pieceGuid ? search.piece_guid === row.pieceGuid : search.piece_name === row.pieceName;
      const since = row.pieceGuid ? job.resultSince?.[taskKey(row.pieceGuid, row.siteId)] : undefined;
      return samePiece && search.site_id === row.siteId && (since === undefined || search.started_at >= since);
    }));
    return { ...group, searches, offers: collectOffers(searches, group.piece, suppliers) };
  });
}
export function matchesHistory(job: LocalJob, query: string): boolean {
  const fold = (text: string) => text.toLocaleLowerCase("ro").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const fields = [job.vehicleLabel, job.workOrder, ...(job.details ?? []).flatMap((d) => [d.pieceName, d.code, d.brand, d.vin])].filter((value): value is string => typeof value === "string");
  const text = fold(fields.join(" "));
  const packed = fields.map((value) => fold(value).replace(/[^a-z0-9]/g, ""));
  return fold(query.trim()).split(/\s+/).every((term) => {
    const compact = term.replace(/[^a-z0-9]/g, "");
    return text.includes(term) || (compact.length > 0 && packed.some((value) => value.includes(compact)));
  });
}
