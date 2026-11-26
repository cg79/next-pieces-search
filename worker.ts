import nextEnv from "@next/env";
import { writeFile, open, unlink, readFile } from "node:fs/promises";
import path from "node:path";
nextEnv.loadEnvConfig(process.cwd());
// Load configuration before the store reads environment variables.
const { dataDir, jobs, updateJob, pairingCode, allowedOrigins } =
  await import("./lib/store");
const { adaptersById } =
  await import("@/server/parts-scraper/adapters/registry");
const { withHostedBrowser, hostedPage } =
  await import("@/server/parts-scraper/hosted/browser-scope");
const { safeCandidate, classifySearchError } =
  await import("@/server/parts-scraper/search-result");
const { loadSession, saveSession, forgetSession } =
  await import("./lib/session-store");
const { waitForOperator, commandFile } = await import("./lib/authentication");
const { removePrivateFile, addLog } = await import("./lib/store");
const { recordSearch } = await import("./lib/search-log");
const { runAgent } = await import("./lib/agent");
const { localCall } = await import("./lib/local-search");
const { claudeLoggedIn } = await import("./lib/claude-login");
const { getAccount, markAuthRequired } = await import("./lib/accounts");
import type { LocalJob } from "./lib/store";
import type {
  PartsSearchCandidate,
  PartsSiteId,
} from "@/shared/service-auto/parts-search";
interface Assignment {
  stopped?: boolean;
  reason?: string;
  taskErrors?: string[];
  waiting?: boolean;
  task?: {
    pieceGuid: string;
    pieceName?: string;
    siteId: PartsSiteId;
    terms: string[];
    serviceGuid: string;
    connectionRevision: string;
  };
  leaseToken?: string;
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
  if (job.local) return localCall(job, body) as T;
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
  // Only a restarted worker reaches tick with an unfinished interactive request.
  if (job.authentication) {
    await removePrivateFile(
      commandFile(job.runGuid, job.authentication.requestId),
    );
    delete job.authentication;
    job.state = "queued";
    await updateJob(job);
  }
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
    const why: Record<string, string> = {
      completed:
        "rularea este deja finalizată în FullSD (toate căutările au fost procesate)",
      failed: "rularea a eșuat în FullSD",
      cancelled: "rularea a fost anulată din FullSD",
      cancelled_or_lease_lost:
        "rularea a fost anulată sau altă instanță a preluat lucrul",
    };
    await addLog(
      job,
      job.local
        ? "Căutarea locală s-a încheiat."
        : `Oprit de FullSD: ${why[assignment.reason ?? ""] ?? `stare necunoscută (${assignment.reason ?? "fără motiv"})`}.${assignment.taskErrors?.length ? ` Erori: ${assignment.taskErrors.join("; ")}.` : ""}`,
      assignment.reason === "completed" ? "info" : "error",
    );
    return;
  }
  if (!assignment.task || assignment.leaseToken === undefined) return;
  const task = assignment.task;
  if (!Object.hasOwn(adaptersById, task.siteId) || !Array.isArray(task.terms))
    throw new Error("INVALID_ASSIGNMENT");
  if (
    typeof task.serviceGuid !== "string" ||
    typeof task.connectionRevision !== "string" ||
    !task.serviceGuid ||
    !task.connectionRevision
  )
    throw new Error("INVALID_ASSIGNMENT");
  // Supplier accounts live on this computer only.
  const account = await getAccount(task.siteId);
  const sessionScope = {
    // Local jobs have no FullSD origin; the session id needs a valid URL.
    appOrigin: job.local ? "http://localhost:3050" : job.appOrigin,
    serviceGuid: task.serviceGuid,
    siteId: task.siteId,
    connectionRevision: account?.revision ?? "none",
  };
  job.state = "running";
  job.updatedAt = Date.now();
  delete job.error;
  const label = `${task.pieceName || task.pieceGuid} · ${task.siteId}`;
  await addLog(
    job,
    `${label}: pornesc căutarea, termeni: ${task.terms.map((t) => `„${t}”`).join(", ")}.`,
  );
  const controller = new AbortController();
  active = controller;
  if (stopping) controller.abort();
  let timeout: ReturnType<typeof setTimeout> | undefined;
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
    if (job.sites && !job.sites.includes(task.siteId)) {
      // Operator unticked this supplier: report an empty result without searching.
      await addLog(job, `${label}: furnizor debifat, căutarea e sărită.`);
      job.pendingResult = {
        action: "finish",
        ...identity,
        candidates: [],
        queriedTerms: [],
      };
      await updateJob(job);
      await call(job, job.pendingResult);
      delete job.pendingResult;
      await addLog(
        job,
        `${label}: ${job.local ? "rezultatul a fost salvat local." : "rezultatul a fost trimis către FullSD."}`,
      );
      return;
    }
    let candidates: PartsSearchCandidate[] = [];
    const queriedTerms: string[] = [];
    let error: string | undefined;
    try {
      if (!account || !account.enabled || account.authRequired)
        throw new Error("AUTH_REQUIRED");
      candidates = await withHostedBrowser(
        {
          siteId: task.siteId,
          username: account.username,
          password: account.password,
          savedSession: await loadSession(sessionScope),
          onSession: (session) => saveSession(sessionScope, session),
          cdpUrl: process.env.PARTS_CDP_URL || undefined,
          onNotice: (message) => addLog(job, `${label}: ${message}`),
          onAuthentication: async (deadline, signal, invalid) => {
            await addLog(
              job,
              `${label}: ${invalid ? "sesiunea salvată nu mai e valabilă; " : ""}se așteaptă autentificarea în browser (operator).`,
              "error",
            );
            return waitForOperator(job, task.siteId, deadline, signal, invalid);
          },
          onReady: async () => {
            delete job.authentication;
            job.state = "running";
            job.updatedAt = Date.now();
            await addLog(
              job,
              `${label}: autentificare reușită, conectat la catalog; execut căutarea după: ${task.terms.map((t) => `„${t}”`).join(", ")}.`,
              "success",
            );
            timeout = setTimeout(() => controller.abort(), 150_000);
          },
        },
        controller.signal,
        async () => {
          // Fallback agent: only with an API key, and never for auth errors or aborts.
          const useAgent = await claudeLoggedIn();
          let scraperFailure: unknown;
          for (const term of task.terms) {
            if (controller.signal.aborted) throw new Error("SEARCH_ABORTED");
            queriedTerms.push(term);
            const started = Date.now();
            const found = await adaptersById[task.siteId]!.search(term).catch(
              async (failure: unknown) => {
                const reason =
                  failure instanceof Error
                    ? failure.message
                    : "eroare necunoscută";
                recordSearch({
                  runGuid: job.runGuid,
                  pieceGuid: task.pieceGuid,
                  pieceName: task.pieceName,
                  siteId: task.siteId,
                  term,
                  startedAt: started,
                  durationMs: Date.now() - started,
                  results: [],
                  error: reason,
                });
                await addLog(
                  job,
                  `${label}: termenul „${term}” a eșuat după ${Date.now() - started} ms: ${reason}.`,
                  "error",
                );
                // A failed term (e.g. timeout) does not stop the search: the next term is tried.
                if (
                  controller.signal.aborted ||
                  classifySearchError(failure) === "AUTH_REQUIRED"
                )
                  throw failure;
                scraperFailure = failure;
                return null;
              },
            );
            if (found === null) continue;
            recordSearch({
              runGuid: job.runGuid,
              pieceGuid: task.pieceGuid,
              pieceName: task.pieceName,
              siteId: task.siteId,
              term,
              startedAt: started,
              durationMs: Date.now() - started,
              results: found,
            });
            await addLog(
              job,
              `${label}: termenul „${term}” → ${found.length} rezultate în ${Date.now() - started} ms${found.length ? `; păstrez primele ${Math.min(found.length, 10)}` : "; încerc următorul termen"}.`,
            );
            if (found.length)
              return found
                .slice(0, 10)
                .map((value) => safeCandidate(value, task.siteId));
          }
          if (controller.signal.aborted) return [];
          if (!useAgent) {
            if (scraperFailure !== undefined) throw scraperFailure;
            return [];
          }
          await addLog(
            job,
            `${label}: scraperul nu a găsit rezultate; pornesc agentul.`,
          );
          const startedAgent = Date.now();
          const agentTerm = `agent: ${task.terms[0] ?? ""}`;
          try {
            const found = await runAgent({
              page: await hostedPage(task.siteId, async () => undefined),
              siteId: task.siteId,
              terms: task.terms,
              model: process.env.PARTS_AGENT_MODEL || "claude-sonnet-5-5",
              signal: controller.signal,
              onStep: (message) => addLog(job, `${label}: ${message}`),
            });
            recordSearch({
              runGuid: job.runGuid,
              pieceGuid: task.pieceGuid,
              pieceName: task.pieceName,
              siteId: task.siteId,
              term: agentTerm,
              startedAt: startedAgent,
              durationMs: Date.now() - startedAgent,
              results: found,
            });
            await addLog(
              job,
              `${label}: agentul a găsit ${found.length} rezultate în ${Date.now() - startedAgent} ms.`,
            );
            return found
              .slice(0, 10)
              .map((value) => safeCandidate(value, task.siteId));
          } catch (failure) {
            const reason =
              failure instanceof Error ? failure.message : "eroare necunoscută";
            recordSearch({
              runGuid: job.runGuid,
              pieceGuid: task.pieceGuid,
              pieceName: task.pieceName,
              siteId: task.siteId,
              term: agentTerm,
              startedAt: startedAgent,
              durationMs: Date.now() - startedAgent,
              results: [],
              error: reason,
            });
            await addLog(job, `${label}: agentul a eșuat: ${reason}.`, "error");
            if (controller.signal.aborted) throw failure;
            // Keep the scraper's own failure classification when it failed first.
            if (scraperFailure !== undefined) throw scraperFailure;
            return [];
          }
        },
      );
    } catch (failure) {
      await forgetSession(sessionScope);
      const message = failure instanceof Error ? failure.message : "";
      error = ["AUTH_CANCELLED", "AUTH_TIMEOUT", "AUTH_REQUIRED"].includes(
        message,
      )
        ? message
        : controller.signal.aborted
          ? stopping
            ? "WORKER_STOPPED"
            : "SEARCH_TIMEOUT"
          : classifySearchError(failure);
    }
    await addLog(
      job,
      error !== undefined
        ? `${label}: căutare încheiată cu eroarea ${error}.`
        : `${label}: ${candidates.length} oferte găsite (termeni încercați: ${queriedTerms.length}).`,
      error !== undefined ? "error" : "info",
    );
    if (error === "AUTH_REQUIRED" && account)
      await markAuthRequired(task.siteId, account.revision);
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
    for (const c of error === undefined ? candidates : [])
      await addLog(
        job,
        `${label}: ${c.code} · ${c.name} (${c.brand}) · ${c.price ? `${c.price.value} ${c.price.currency}${c.price.withVat ? " cu TVA" : " fără TVA"}` : "preț necunoscut"} · stoc: ${c.stock.status === "available" ? `disponibil${(c.stock.qty ?? "") ? ` (${c.stock.qty})` : ""}` : "întreabă furnizorul"} · livrare: ${c.delivery ?? "—"} · ${c.sourceUrl ?? "fără link"}`,
      );
    await addLog(
      job,
      `${label}: ${job.local ? "rezultatul a fost salvat local." : "rezultatul a fost trimis către FullSD."}`,
    );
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
      // New jobs wait for "Caută"; jobs saved before this field existed keep running.
      if (job.started === false) continue;
      try {
        await tick(job);
      } catch (error) {
        console.error("[parts-local] tick failed:", error);
        job.error =
          (error as Error).message === "INVALID_ASSIGNMENT"
            ? "API-ul FullSD trebuie actualizat pentru autentificarea asistată. Anulează căutarea din FullSD și actualizează API-ul."
            : (error as Error).message === "NOT_AUTHORIZED"
              ? "Acces expirat sau revocat. Pornește o căutare nouă din aplicația principală."
              : "Conexiunea cu aplicația principală este întreruptă. Se reîncearcă automat.";
        if (
          ["NOT_AUTHORIZED", "INVALID_ASSIGNMENT"].includes(
            (error as Error).message,
          )
        )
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
