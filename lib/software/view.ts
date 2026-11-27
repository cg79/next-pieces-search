import type { SoftwareDraft, SoftwareRun } from "./store";
/** The agent's open question: the last message, when it is a question nobody answered yet. */
export const pendingQuestion = (run: SoftwareRun) => { const last = run.messages.at(-1); return last?.role === "question" ? last : undefined; };
export interface SoftwareSnapshot { draft: SoftwareDraft; runs: SoftwareRun[]; workerAlive: boolean; }
/** HTTP responses and stream frames can cross; never roll a transcript back to an older save. */
export function mergeSoftwareSnapshot(previous: SoftwareSnapshot | null, next: SoftwareSnapshot): SoftwareSnapshot {
  if (!previous || !next.runs.length) return previous ? { ...next, draft: next.draft.version >= previous.draft.version ? next.draft : previous.draft } : next; // no runs = cleared
  const runs = new Map(previous.runs.map((run) => [run.id, run]));
  for (const run of next.runs) {
    const current = runs.get(run.id);
    if (!current || run.updatedAt > current.updatedAt || (run.updatedAt === current.updatedAt && (run.messages.at(-1)?.id ?? 0) >= (current.messages.at(-1)?.id ?? 0))) runs.set(run.id, run);
  }
  return { ...next, draft: next.draft.version >= previous.draft.version ? next.draft : previous.draft,
    runs: [...runs.values()].sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id)).slice(0, 5) };
}
