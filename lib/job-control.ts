import { readPrivateJson, writePrivateJson, type LocalJob } from "./store";
import { taskKey } from "./local-search";
interface Control { cancelAll?: boolean; cancelled?: string[]; }
const file = (guid: string) => {
  if (!/^[a-f0-9-]{36}$/.test(guid)) throw new Error("INVALID_REQUEST");
  return `${guid}.control`;
};
const load = async (guid: string) => (await readPrivateJson<Control>(file(guid), `control:${guid}`)) ?? {};
// Serialise UI commands in the server process. The worker only reads this file.
const writes = new Map<string, Promise<void>>();
async function write(guid: string, change: (value: Control) => Control) {
  const previous = writes.get(guid) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => writePrivateJson(file(guid), `control:${guid}`, change(await load(guid))));
  writes.set(guid, next);
  try { await next; } finally { if (writes.get(guid) === next) writes.delete(guid); }
}
export const requestCancellation = (guid: string, key?: string) => write(guid, (value) => key ? { ...value, cancelled: [...new Set([...(value.cancelled ?? []), key])] } : { ...value, cancelAll: true });
export const resetCancellation = (guid: string, keys?: string[]) => write(guid, (value) => keys ? { cancelAll: false, cancelled: value.cancelled?.filter((key) => !keys.includes(key)) } : {});
export async function cancellationRequested(guid: string, key: string) {
  const value = await load(guid);
  return value.cancelAll === true || value.cancelled?.includes(key) === true;
}
export async function cancelQueuedTasks(job: LocalJob): Promise<number> {
  const control = await load(job.runGuid);
  const cancelled = (job.pending ?? []).filter((task) => control.cancelAll || control.cancelled?.includes(taskKey(task.pieceGuid, task.siteId)));
  for (const task of cancelled) (job.taskProgress ??= {})[taskKey(task.pieceGuid, task.siteId)] = { ...job.taskProgress?.[taskKey(task.pieceGuid, task.siteId)], status: "cancelled", error: "CANCELLED", finishedAt: Date.now() };
  const keys = new Set(cancelled.map((task) => taskKey(task.pieceGuid, task.siteId)));
  job.pending = job.pending?.filter((task) => !keys.has(taskKey(task.pieceGuid, task.siteId)));
  return cancelled.length;
}
