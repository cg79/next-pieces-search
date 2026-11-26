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
export function newLocalJob(term: string, sites: string[]): LocalJob {
  const details = sites.map((siteId) => ({
    pieceName: term,
    siteId,
    code: term,
    brand: "",
    vin: "",
    terms: [term],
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
