import { randomUUID } from "node:crypto";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { dataDir, pairingCode, readPrivateJson, removePrivateFile, writePrivateJson, writePrivateOnce } from "../store";
import { pendingQuestion } from "./view";
import { emptyDocument, requirementDocument, type RichNode } from "./document";
export interface SoftwareDraft { document: RichNode; version: number; updatedAt: number; }
export interface SoftwareMessage { id: number; at: number; role: "assistant" | "tool" | "system" | "question" | "user"; text: string; options?: string[]; }
export interface SoftwareRun {
  id: string; status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  prompt: string; createdAt: number; updatedAt: number; messages: SoftwareMessage[];
  modifiedFiles: string[]; error?: string;
}
export const isActive = (run: SoftwareRun) => run.status === "queued" || run.status === "running";
export function validRunId(id: unknown): asserts id is string {
  if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) throw new Error("INVALID_REQUEST");
}
export async function softwareDraft(): Promise<SoftwareDraft> {
  return (await readPrivateJson<SoftwareDraft>("software-requirements", "software-requirements")) ?? { document: emptyDocument, version: 0, updatedAt: 0 };
}
export async function saveSoftwareDraft(document: unknown, expectedVersion: unknown) {
  if (!Number.isInteger(expectedVersion) || (expectedVersion as number) < 0) throw new Error("INVALID_REQUEST");
  const validated = requirementDocument(document);
  const current = await softwareDraft();
  if (current.version !== expectedVersion) throw new Error("DRAFT_CONFLICT");
  const next = { document: validated.document, version: current.version + 1, updatedAt: Date.now() };
  await writePrivateJson("software-requirements", "software-requirements", next);
  return { draft: next, text: validated.text };
}
export async function softwareRuns(): Promise<SoftwareRun[]> {
  await pairingCode();
  const names = (await readdir(dataDir)).filter((name) => /^[a-f0-9-]{36}\.software$/.test(name));
  const runs = await Promise.all(names.map((name) => readPrivateJson<SoftwareRun>(name, `software:${name.slice(0, -9)}`)));
  return runs.filter((run): run is SoftwareRun => !!run).sort((a, b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id));
}
export const saveSoftwareRun = (run: SoftwareRun) => {
  validRunId(run.id);
  run.updatedAt = Date.now();
  return writePrivateJson(`${run.id}.software`, `software:${run.id}`, run);
};
export async function queueSoftwareRun(prompt: string) {
  if (!prompt.trim()) throw new Error("EMPTY_REQUIREMENTS");
  if ((await softwareRuns()).some(isActive)) throw new Error("IMPLEMENTATION_BUSY");
  const now = Date.now();
  const run: SoftwareRun = { id: randomUUID(), status: "queued", prompt, createdAt: now, updatedAt: now,
    messages: [{ id: 1, at: now, role: "system", text: "Cerințele au fost puse în coada agentului de implementare." }], modifiedFiles: [] };
  await writePrivateOnce(`${run.id}.software`, `software:${run.id}`, run);
  return run;
}
export async function stopSoftwareRun(id: unknown) {
  validRunId(id);
  const run = (await softwareRuns()).find((r) => r.id === id);
  if (!run || !isActive(run)) throw new Error("RUN_NOT_ACTIVE");
  await writePrivateOnce(`${id}.software-stop`, `software-stop:${id}`, { stop: true });
}
export async function answerSoftwareQuestion(id: unknown, questionId: unknown, text: unknown) {
  validRunId(id);
  const run = (await softwareRuns()).find((r) => r.id === id);
  if (!run || !isActive(run)) throw new Error("RUN_NOT_ACTIVE");
  if (typeof text !== "string" || !text.trim() || text.length > 4000) throw new Error("INVALID_REQUEST");
  if (pendingQuestion(run)?.id !== questionId || await softwareAnswer(id, questionId as number)) throw new Error("QUESTION_NOT_OPEN");
  await writePrivateOnce(`${id}-${questionId}.software-answer`, `software-answer:${id}:${questionId}`, { text: text.trim() });
}
export async function softwareAnswer(id: string, questionId: number) {
  validRunId(id);
  return (await readPrivateJson<{ text: string }>(`${id}-${questionId}.software-answer`, `software-answer:${id}:${questionId}`))?.text;
}
/** "Clear": forget the discussion and Claude's context (runs, answers, stop flags). Source backups stay. */
export async function clearSoftwareConversation() {
  if ((await softwareRuns()).some(isActive)) throw new Error("IMPLEMENTATION_BUSY");
  const names = (await readdir(dataDir)).filter((name) => /^[a-f0-9-]{36}(-\d+)?\.software(-answer|-stop)?$/.test(name));
  await Promise.all(names.map(removePrivateFile));
}
/** What Claude remembers: earlier runs (newest first) as a short transcript. Clearing the runs clears this. */
export const conversationContext = (older: SoftwareRun[]) => older.slice(0, 6).reverse().map((r) => [
  `Utilizator: ${r.prompt}`,
  ...r.messages.filter((m) => m.role === "assistant" || m.role === "question" || m.role === "user").map((m) => `${m.role === "user" ? "Utilizator" : "Claude"}: ${m.text}`),
  ...(r.modifiedFiles.length ? [`Fișiere modificate: ${r.modifiedFiles.join(", ")}`] : []),
].join("\n")).join("\n\n").slice(-12000);
export async function softwareStopRequested(id: string) {
  validRunId(id);
  return (await readPrivateJson<{ stop?: boolean }>(`${id}.software-stop`, `software-stop:${id}`))?.stop === true;
}
export async function softwareWorkerAlive() {
  try { return Date.now() - (await stat(path.join(dataDir, "software-heartbeat"))).mtimeMs < 15_000; } catch { return false; }
}
export async function softwareSnapshot() {
  return { draft: await softwareDraft(), runs: (await softwareRuns()).slice(0, 5), workerAlive: await softwareWorkerAlive() };
}
// Shared across route hot reloads: draft versions and start requests are one transaction.
const globalStore = globalThis as typeof globalThis & { softwareMutation?: Promise<unknown> };
export function softwareMutation<T>(work: () => Promise<T>): Promise<T> {
  const next = (globalStore.softwareMutation ?? Promise.resolve()).catch(() => undefined).then(work);
  globalStore.softwareMutation = next;
  return next;
}
