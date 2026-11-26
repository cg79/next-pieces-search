import nextEnv from "@next/env";
import { writeFile, open, unlink, readFile } from "node:fs/promises";
import path from "node:path";
nextEnv.loadEnvConfig(process.cwd());
// Load configuration before the store reads environment variables.
const { dataDir, jobs, updateJob, pairingCode, allowedOrigins } =
  await import("./lib/store");
const { adaptersById } =
  await import("@/server/parts-scraper/adapters/registry");
const { withHostedBrowser } =
  await import("@/server/parts-scraper/hosted/browser-scope");
const { safeCandidate, classifySearchError } =
  await import("@/server/parts-scraper/search-result");
import type { LocalJob } from "./lib/store";
import type {
  PartsSearchCandidate,
  PartsSiteId,
} from "@/shared/service-auto/parts-search";
interface Assignment {
  stopped?: boolean;
  waiting?: boolean;
  task?: { pieceGuid: string; siteId: PartsSiteId; terms: string[] };
  leaseToken?: string;
  credentials?: { username: string; password: string };
}
let stopping = false;
let active: AbortController | undefined;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    stopping = true;
    active?.abort();
  });
await pairingCode();
const lockPath = path.join(dataDir, "worker.pid");
try {
  const oldPid = Number(await readFile(lockPath, "utf8"));
  try {
    process.kill(oldPid, 0);
    throw new Error("Un worker local rulează deja.");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
  await unlink(lockPath);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}
const lock = await open(lockPath, "wx", 0o600);
await lock.writeFile(String(process.pid));
await lock.close();
const heartbeatPath = path.join(dataDir, "heartbeat");
const beat = async () => writeFile(heartbeatPath, "ready", { mode: 0o600 });
await beat();
const heartbeat = setInterval(
  () => void beat().catch(() => active?.abort()),
  5000,
);
async function call<T>(
  job: LocalJob,
  body: Record<string, unknown>,
): Promise<T> {
  if (!allowedOrigins().includes(job.appOrigin))
    throw new Error("NOT_AUTHORIZED");
  const response = await fetch(`${job.appOrigin}/api/cars/parts-search/agent`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(20_000),
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${job.capability}`,
    },
    body: JSON.stringify({ ...body, runGuid: job.runGuid }),
  });
  if (response.status === 401 || response.status === 403)
    throw new Error("NOT_AUTHORIZED");
  if (response.status === 409) throw new Error("LEASE_LOST");
  if (!response.ok) throw new Error("SYNC_FAILED");
  const result = (await response.json()) as { data: T };
  return result.data;
}
async function tick(job: LocalJob) {
  if (job.pendingResult) {
    try {
      await call(job, job.pendingResult);
    } catch (error) {
      if ((error as Error).message !== "LEASE_LOST") throw error;
    }
    delete job.pendingResult;
    await updateJob(job);
    return;
  }
  const assignment = await call<Assignment>(job, { action: "next" });
  if (assignment.stopped === true) {
    job.state = "finished";
    job.updatedAt = Date.now();
    delete job.error;
    await updateJob(job);
    return;
  }
  if (
    !assignment.task ||
    !assignment.credentials ||
    assignment.leaseToken === undefined
  )
    return;
  const task = assignment.task;
  if (!Object.hasOwn(adaptersById, task.siteId) || !Array.isArray(task.terms))
    throw new Error("INVALID_ASSIGNMENT");
  job.state = "running";
  job.updatedAt = Date.now();
  delete job.error;
  await updateJob(job);
  const controller = new AbortController();
  active = controller;
  if (stopping) controller.abort();
  const timeout = setTimeout(() => controller.abort(), 150_000);
  const identity = {
    leaseToken: assignment.leaseToken,
    pieceGuid: task.pieceGuid,
    siteId: task.siteId,
  };
  let renewing = false;
  const leaseBeat = setInterval(() => {
    if (renewing) return;
    renewing = true;
    void call<{ owned?: boolean; stopped?: boolean }>(job, {
      action: "heartbeat",
      ...identity,
    })
      .then((result) => {
        if (result.owned !== true) controller.abort();
      })
      .catch(() => controller.abort())
      .finally(() => {
        renewing = false;
      });
  }, 30_000);
  try {
    let candidates: PartsSearchCandidate[] = [];
    const queriedTerms: string[] = [];
    let error: string | undefined;
    try {
      candidates = await withHostedBrowser(
        { siteId: task.siteId, ...assignment.credentials },
        controller.signal,
        async () => {
          for (const term of task.terms) {
            if (controller.signal.aborted) throw new Error("SEARCH_ABORTED");
            queriedTerms.push(term);
            const found = await adaptersById[task.siteId]!.search(term);
            if (found.length)
              return found
                .slice(0, 10)
                .map((value) => safeCandidate(value, task.siteId));
          }
          return [];
        },
      );
    } catch (failure) {
      error = controller.signal.aborted
        ? stopping
          ? "WORKER_STOPPED"
          : "SEARCH_TIMEOUT"
        : classifySearchError(failure);
    }
    // Keep the result durable until the server acknowledges it. Never repeat a finished
    // supplier query just because its HTTP acknowledgement was lost.
    job.pendingResult = {
      action: "finish",
      ...identity,
      ...(error !== undefined ? { error } : { candidates, queriedTerms }),
    };
    await updateJob(job);
    await call(job, job.pendingResult);
    delete job.pendingResult;
    await updateJob(job);
  } finally {
    clearTimeout(timeout);
    clearInterval(leaseBeat);
    active = undefined;
  }
}
console.log(
  "[parts-local] Worker local pornit. Interfață: http://localhost:3050",
);
try {
  while (!stopping) {
    for (const job of await jobs()) {
      if (stopping) break;
      if (["finished", "blocked"].includes(job.state)) continue;
      try {
        await tick(job);
      } catch (error) {
        job.error =
          (error as Error).message === "NOT_AUTHORIZED"
            ? "Acces expirat sau revocat. Pornește o căutare nouă din aplicația principală."
            : "Conexiunea cu aplicația principală este întreruptă. Se reîncearcă automat.";
        if ((error as Error).message === "NOT_AUTHORIZED")
          job.state = "blocked";
        await updateJob(job);
      }
    }
    if (!stopping) await new Promise((resolve) => setTimeout(resolve, 2000));
  }
} finally {
  clearInterval(heartbeat);
  await unlink(heartbeatPath).catch(() => undefined);
  await unlink(lockPath);
}
