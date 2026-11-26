import { randomUUID } from "node:crypto";
import type { LocalJob } from "./store";
// Searches started from this app. The worker asks `localCall` instead of FullSD, so the
// normal task pipeline (accounts, sessions, scraper, agent, log) is reused unchanged.
type Details = NonNullable<LocalJob["details"]>;
export const localTasks = (details: Details, sites: string[]) =>
  details
    .filter((d) => sites.includes(d.siteId))
    .map((d) => ({
      pieceGuid: randomUUID(),
      pieceName: d.pieceName,
      siteId: d.siteId,
      terms: d.terms,
      serviceGuid: "local",
      connectionRevision: "local",
    }));
export interface LocalPiece {
  pieceName: string;
  code: string;
  brand: string;
  vin: string;
}
/** Code first (most precise), then the full description. */
export const localTerms = (p: LocalPiece) => [
  ...new Set(
    [p.code, [p.pieceName, p.brand, p.code].filter(Boolean).join(" ")].filter(
      Boolean,
    ),
  ),
];
export function newLocalJob(piece: LocalPiece, sites: string[]): LocalJob {
  const details = sites.map((siteId) => ({
    ...piece,
    siteId,
    terms: localTerms(piece),
  }));
  return {
    runGuid: randomUUID(),
    capability: "",
    appOrigin: "local",
    state: "queued",
    local: true,
    started: true,
    sites,
    details,
    pending: localTasks(details, sites),
    updatedAt: Date.now(),
  };
}
/** A local job is one piece searched on several suppliers: the edit applies to all of them. */
export function editLocalJob(job: LocalJob, piece: LocalPiece) {
  const oldName = job.details?.[0]?.pieceName ?? "";
  job.details = (job.details ?? []).map((d) => ({
    ...d,
    ...piece,
    terms: localTerms(piece),
  }));
  // Log lines are matched to a piece by their "<piece> · <site>: " prefix.
  job.log = job.log?.map((e) => {
    const old = job
      .details!.map((d) => `${oldName} · ${d.siteId}: `)
      .find((prefix) => e.message.startsWith(prefix));
    const site = old?.slice(`${oldName} · `.length);
    return old
      ? {
          ...e,
          message: `${piece.pieceName} · ${site}${e.message.slice(old.length)}`,
        }
      : e;
  });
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
    if (head?.pieceGuid === body.pieceGuid && head.siteId === body.siteId)
      pending.shift();
    return {};
  }
  return { owned: true };
}
