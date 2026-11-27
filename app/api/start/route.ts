import { timingSafeEqual } from "node:crypto";
import {
  addLog,
  jobs,
  pairingCode,
  removeJob,
  updateJob,
} from "../../../lib/store";
import { clearPieceSearches, clearSearches } from "../../../lib/search-log";
import { localTasks, localTerms, prepareLocalTasks, taskKey, pieceLabel } from "../../../lib/local-search";
import { supplierSites } from "../../../lib/accounts";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
import { requestCancellation, resetCancellation } from "../../../lib/job-control";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const origin = request.headers.get("origin") ?? "";
    const host = request.headers.get("host") ?? "";
    const code = request.headers.get("x-parts-local-code") ?? "";
    if (
      !["127.0.0.1:3050", "localhost:3050"].includes(host) ||
      new URL(origin).host !== host ||
      !/^[a-f0-9]{64}$/.test(code) ||
      !timingSafeEqual(Buffer.from(code), Buffer.from(await pairingCode()))
    )
      return Response.json(
        { error: "NOT_AUTHORIZED" },
        { status: 403, headers },
      );
    const body = (await readBoundedJson(request, 4096)) as {
      runGuid?: string;
      action?: string;
      pieceName?: string;
      pieceGuid?: string;
      siteId?: string;
      sites?: unknown;
      useAiAgent?: unknown;
    };
    const job = (await jobs()).find((j) => j.runGuid === body.runGuid);
    if (!job)
      return Response.json({ error: "NOT_FOUND" }, { status: 404, headers });
    if (body.action === "clearLog") {
      // The worker rewrites running jobs; clearing then would be lost or race with it.
      if (["running", "awaiting_auth"].includes(job.state))
        return Response.json({ error: "BUSY" }, { status: 409, headers });
      if (typeof body.pieceName !== "string" || typeof body.siteId !== "string")
        throw new Error("INVALID_REQUEST");
      // Clears one piece's log lines (they start with "<piece> · <site>: ") and its results.
      const detail = body.pieceGuid ? job.details?.find((d) => d.pieceGuid === body.pieceGuid && d.siteId === body.siteId) : undefined;
      if (body.pieceGuid && !detail) throw new Error("INVALID_REQUEST");
      const prefix = `${detail ? pieceLabel(detail) : body.pieceName} · ${body.siteId}: `;
      job.log = job.log?.filter((e) => !e.message.startsWith(prefix));
      clearPieceSearches(job.runGuid, body.pieceName, body.siteId, body.pieceGuid);
      await updateJob(job);
      return Response.json({ cleared: true }, { headers });
    }
    if (body.action === "delete") {
      // Only idle searches: the worker owns running and already-started queued jobs.
      if (!(
        ["finished", "blocked"].includes(job.state) ||
        (job.state === "queued" && job.started === false)
      ))
        return Response.json({ error: "BUSY" }, { status: 409, headers });
      clearSearches(job.runGuid);
      await removeJob(job.runGuid);
      return Response.json({ deleted: true }, { headers });
    }
    if (body.action === "cancelRun" || body.action === "cancelTask") {
      if (!job.local || ["finished", "blocked"].includes(job.state))
        return Response.json({ error: "BUSY" }, { status: 409, headers });
      let key: string | undefined;
      if (body.action === "cancelTask") {
        if (typeof body.pieceGuid !== "string" || typeof body.siteId !== "string") throw new Error("INVALID_REQUEST");
        key = taskKey(body.pieceGuid, body.siteId);
        if (!job.pending?.some((t) => taskKey(t.pieceGuid, t.siteId) === key)) throw new Error("INVALID_REQUEST");
      }
      await requestCancellation(job.runGuid, key);
      return Response.json({ stopping: true }, { headers });
    }
    if (body.action === "retryTask" || body.action === "retryFailed") {
      if (!job.local || job.state !== "finished") return Response.json({ error: "BUSY" }, { status: 409, headers });
      const tasks = localTasks(job.details ?? [], job.sites ?? []);
      const chosen = tasks.filter((t) => body.action === "retryTask"
        ? t.pieceGuid === body.pieceGuid && t.siteId === body.siteId
        : ["failed", "cancelled"].includes(job.taskProgress?.[taskKey(t.pieceGuid, t.siteId)]?.status ?? ""));
      if (!chosen.length) return Response.json({ error: "NOTHING_TO_RETRY" }, { status: 409, headers });
      const available = await supplierSites();
      if (chosen.some((t) => !available.some((s) => s.id === t.siteId))) throw new Error("INVALID_REQUEST");
      await resetCancellation(job.runGuid, chosen.map((t) => taskKey(t.pieceGuid, t.siteId)));
      prepareLocalTasks(job, chosen);
      await addLog(job, `Reiau ${chosen.length} verificări selectate de operator.`);
      return Response.json({ started: true }, { headers });
    }
    const suppliers = await supplierSites();
    const known = suppliers.map((site) => site.id);
    if (
      !Array.isArray(body.sites) ||
      body.sites.length === 0 ||
      !body.sites.every((id) => known.includes(id))
    )
      throw new Error("INVALID_REQUEST");
    if ((body.useAiAgent ?? job.useAiAgent) !== true && suppliers.some((site) => site.custom && (body.sites as string[]).includes(site.id)))
      return Response.json({ error: "AI_REQUIRED" }, { status: 400, headers });
    if (body.useAiAgent !== undefined && typeof body.useAiAgent !== "boolean")
      throw new Error("INVALID_REQUEST");
    // Never change the execution mode while the worker owns the job.
    if (!["finished"].includes(job.state) && !(job.state === "queued" && job.started === false))
      return Response.json({ error: "BUSY" }, { status: 409, headers });
    // Set before requeueing: addLog below also saves the job atomically.
    const useAiAgent = body.useAiAgent === undefined ? job.useAiAgent === true : body.useAiAgent;
    job.useAiAgent = useAiAgent;
    job.sites = body.sites as string[];
    if (job.state === "finished" && job.local) {
      // Ticked suppliers the run did not plan yet are added for every piece (same piece, new site).
      const identity = (d: { pieceName: string; code: string; brand: string; vin: string }) => JSON.stringify([d.pieceName, d.code, d.brand, d.vin]);
      const have = new Set((job.details ?? []).map((d) => `${identity(d)}|${d.siteId}`));
      const firstPerPiece = new Map((job.details ?? []).map((d) => [identity(d), d]));
      for (const d of firstPerPiece.values())
        for (const siteId of body.sites as string[])
          if (!have.has(`${identity(d)}|${siteId}`)) job.details!.push({ ...d, siteId });
      // Recompute terms so a search saved before a term-order change picks up the current order.
      job.details = job.details?.map((d) => ({ ...d, terms: localTerms(d) }));
      await resetCancellation(job.runGuid);
      job.taskProgress = {};
      for (const detail of job.details ?? []) if (detail.pieceGuid) (job.resultSince ??= {})[taskKey(detail.pieceGuid, detail.siteId)] = Date.now();
      prepareLocalTasks(job, localTasks(job.details ?? [], body.sites as string[]));
      job.searchStartedAt = Date.now();
      await addLog(job, "Căutare repornită de operator.");
    } else if (job.state === "finished") {
      // Search again: ask FullSD to reopen the finished run, then queue it locally.
      const response = await fetch(
        `${job.appOrigin}/api/cars/parts-search/agent`,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${job.capability}`,
          },
          body: JSON.stringify({ action: "restart", runGuid: job.runGuid }),
        },
      ).catch(() => undefined);
      if (!response?.ok) {
        const reason = (await response
          ?.json()
          .catch(() => ({}))
          .then((r) => (r as { error?: string }).error)) as string | undefined;
        await addLog(
          job,
          `Căutarea nu a putut fi repornită (${reason ?? "FullSD indisponibil"}).`,
          "error",
        );
        return Response.json(
          { error: reason ?? "UNAVAILABLE" },
          { status: 409, headers },
        );
      }
      job.state = "queued";
      delete job.error;
      await addLog(job, "Căutare repornită de operator.");
    }
    job.sites = body.sites as string[];
    job.started = true;
    job.updatedAt = Date.now();
    await updateJob(job);
    return Response.json({ started: true }, { headers });
  } catch {
    return Response.json(
      { error: "INVALID_REQUEST" },
      { status: 400, headers },
    );
  }
}
