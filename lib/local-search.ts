import type { SoloSelection } from "./solocatalog-types";
import { randomUUID } from "node:crypto";
import type { LocalJob } from "./store";
// Searches started from this app. The worker asks `localCall` instead of FullSD, so the
// normal task pipeline (accounts, sessions, scraper, agent, log) is reused unchanged.
type Details = NonNullable<LocalJob["details"]>;
export const taskKey = (pieceGuid: string, siteId: string) => `${pieceGuid}:${siteId}`;
export const pieceLabel = (piece: { pieceName: string; code: string }) =>
  `${piece.pieceName || piece.code}${piece.pieceName && piece.code ? ` [${piece.code}]` : ""}`;
export const localTasks = (details: Details, sites: string[]) => {
  const identities = new Map<string, string>();
  const tasks = details.filter((d) => sites.includes(d.siteId)).map((d) => {
    const identity = JSON.stringify([d.pieceName, d.code, d.brand, d.vin]);
    const pieceGuid = d.pieceGuid ?? identities.get(identity) ?? randomUUID();
    identities.set(identity, pieceGuid);
    d.pieceGuid = pieceGuid;
    return { pieceGuid, pieceName: d.pieceName, code: d.code, brand: d.brand, vin: d.vin,
      pieceLabel: pieceLabel(d), siteId: d.siteId, terms: localTerms(d), serviceGuid: "local", connectionRevision: "local" };
  });
  const seen = new Set<string>();
  return tasks.filter((task) => {
    const key = taskKey(task.pieceGuid, task.siteId);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};
export interface LocalPiece { pieceName: string; code: string; brand: string; vin: string; identification?: SoloSelection; }
function identification(value: unknown, piece: LocalPiece): SoloSelection | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value) || JSON.stringify(value).length > 16000) throw new Error("INVALID_REQUEST");
  const data = value as Record<string, unknown>;
  const field = (name: string, limit = 500) => { const val = data[name] ?? ""; if (typeof val !== "string" || val.length > limit) throw new Error("INVALID_REQUEST"); return val; };
  if (data.source !== "solocatalog" || field("vin").toUpperCase() !== piece.vin.toUpperCase() || field("code") !== piece.code) return undefined;
  if (!["vin-confirmed", "catalogue-candidate"].includes(String(data.fitment)) || !Array.isArray(data.conditions) || data.conditions.length > 30) throw new Error("INVALID_REQUEST");
  const capturedAt = field("capturedAt", 40); if (!Number.isFinite(Date.parse(capturedAt))) throw new Error("INVALID_REQUEST");
  return { source: "solocatalog", vin: field("vin", 17), code: field("code", 150), nameOriginal: field("nameOriginal", 200), nameRo: field("nameRo", 200),
    figure: field("figure", 100), callout: field("callout", 80), quantity: field("quantity", 80), notes: field("notes", 4000), notesRo: field("notesRo", 4000),
    productionStart: field("productionStart", 80), productionEnd: field("productionEnd", 80), conditionCode: field("conditionCode", 500), release: field("release", 100), capturedAt,
    fitment: data.fitment as SoloSelection["fitment"], conditions: data.conditions.map((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_REQUEST");
      const c = value as Record<string, unknown>; if (typeof c.label !== "string" || c.label.length > 150 || typeof c.value !== "string" || c.value.length > 1000) throw new Error("INVALID_REQUEST");
      return { label: c.label, value: c.value };
    }),
  };
}
/** Exact code first; brand qualifies name searches without changing the requested code. */
export const localTerms = (p: LocalPiece) => [
  ...new Set([p.code.trim(), [p.pieceName.trim(), p.brand.trim()].filter(Boolean).join(" ")].filter(Boolean)),
];
export function prepareLocalTasks(job: LocalJob, tasks: NonNullable<LocalJob["pending"]>) {
  const now = Date.now();
  job.pending = tasks;
  job.state = "queued";
  job.started = true;
  job.updatedAt = now;
  job.taskProgress ??= {};
  job.resultSince ??= {};
  for (const task of tasks) {
    const key = taskKey(task.pieceGuid, task.siteId);
    job.taskProgress[key] = { status: "pending" };
    job.resultSince[key] = now;
  }
  delete job.error;
}
export function newLocalJob(piece: LocalPiece | LocalPiece[], sites: string[], useAiAgent = false,
  context: { vehicleLabel?: string; workOrder?: string } = {}): LocalJob {
  sites = [...new Set(sites)];
  const pieces = Array.isArray(piece) ? piece : [piece];
  const details = pieces.flatMap((item) => {
    const pieceGuid = randomUUID();
    return sites.map((siteId) => ({ ...item, pieceGuid, siteId, terms: localTerms(item) }));
  });
  const now = Date.now();
  const job: LocalJob = { runGuid: randomUUID(), capability: "", appOrigin: "local", state: "queued",
    local: true, useAiAgent, started: true, sites, details, updatedAt: now, createdAt: now,
    searchStartedAt: now, ...context };
  prepareLocalTasks(job, localTasks(details, sites));
  return job;
}
export function parseLocalPieces(body: Record<string, unknown>): LocalPiece[] {
  const values = body.pieces === undefined ? [body] : body.pieces;
  if (!Array.isArray(values) || !values.length || values.length > 20) throw new Error("INVALID_REQUEST");
  return values.map((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INVALID_REQUEST");
    const row = value as Record<string, unknown>;
    const field = (key: string) => {
      const val = row[key] ?? (key === "vin" ? body.vin : "") ?? "";
      if (typeof val !== "string" || val.length > 200) throw new Error("INVALID_REQUEST");
      return val.trim();
    };
    const item = { pieceName: field("pieceName"), code: field("code"), brand: field("brand"), vin: field("vin") };
    if (!item.pieceName && !item.code) throw new Error("INVALID_REQUEST");
    const evidence = identification(row.identification, item);
    return evidence ? { ...item, identification: evidence } : item;
  });
}
/** Edit only one stable piece identity; old single-piece jobs keep their original API. */
export function editLocalJob(job: LocalJob, piece: LocalPiece, pieceGuid?: string) {
  const original = job.details?.find((d) => !pieceGuid || d.pieceGuid === pieceGuid);
  const identities = new Set(job.details?.map((d) => d.pieceGuid ?? JSON.stringify([d.pieceName, d.code, d.brand, d.vin])));
  if (!original || (!pieceGuid && identities.size > 1)) throw new Error("INVALID_REQUEST");
  const oldName = original.pieceName;
  const oldLabel = pieceLabel(original);
  const affected = job.details!.filter((d) => !pieceGuid || d.pieceGuid === pieceGuid);
  job.details = job.details!.map((d) => pieceGuid && d.pieceGuid !== pieceGuid ? d : { ...d, ...piece, identification: piece.identification ?? (d.code === piece.code && d.vin === piece.vin ? d.identification : undefined), terms: localTerms(piece) });
  job.log = job.log?.map((entry) => {
    for (const detail of affected) {
      const prefix = `${oldLabel} · ${detail.siteId}: `;
      if (entry.message.startsWith(prefix)) return { ...entry, message: `${pieceLabel(piece)} · ${detail.siteId}: ${entry.message.slice(prefix.length)}` };
      const legacy = `${oldName} · ${detail.siteId}: `;
      if (identities.size === 1 && entry.message.startsWith(legacy)) return { ...entry, message: `${piece.pieceName} · ${detail.siteId}: ${entry.message.slice(legacy.length)}` };
    }
    return entry;
  });
  for (const detail of affected) if (detail.pieceGuid) (job.resultSince ??= {})[taskKey(detail.pieceGuid, detail.siteId)] = Date.now();
  job.updatedAt = Date.now();
  return oldName;
}
/** Stands in for FullSD's agent API for local jobs. Mutates the job; the caller saves it. */
export function localCall(job: LocalJob, body: Record<string, unknown>) {
  const pending = (job.pending ??= []);
  if (body.action === "next") {
    const task = pending[0];
    return task
      ? { task, leaseToken: "local" }
      : { stopped: true, reason: "completed" };
  }
  if (body.action === "finish") {
    // Idempotent: a retried finish after a crash must not drop the next task.
    const [head] = pending;
    if (head?.pieceGuid === body.pieceGuid && head.siteId === body.siteId) {
      pending.shift();
      const key = taskKey(head.pieceGuid, head.siteId);
      const previous = job.taskProgress?.[key];
      (job.taskProgress ??= {})[key] = { ...previous, status: body.error === "CANCELLED" ? "cancelled" : body.error ? "failed" : "done",
        error: typeof body.error === "string" ? body.error : undefined, finishedAt: Date.now() };
    }
    return {};
  }
  return { owned: true };
}
