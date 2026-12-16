import { timingSafeEqual } from "node:crypto";
import { editLocalJob, newLocalJob, parseLocalPieces } from "../../../lib/local-search";
import { renamePiece } from "../../../lib/search-log";
import { dismantlerIds, supplierSites } from "../../../lib/accounts";
import { enqueue, jobs, pairingCode, updateJob } from "../../../lib/store";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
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
    const body = (await readBoundedJson(request, 524288)) as Record<
      string,
      unknown
    >;
    const field = (name: string) => {
      const value = body[name] ?? "";
      if (typeof value !== "string" || value.length > 200)
        throw new Error("INVALID_REQUEST");
      return value.trim();
    };
    const pieces = parseLocalPieces(body);
    const piece = pieces[0]!;
    if (typeof body.runGuid === "string") {
      // Edit: only idle local searches (the worker owns running ones).
      const job = (await jobs()).find((j) => j.runGuid === body.runGuid);
      if (!job?.local || !["finished", "blocked"].includes(job.state))
        return Response.json({ error: "BUSY" }, { status: 409, headers });
      const oldName = editLocalJob(job, piece, typeof body.pieceGuid === "string" ? body.pieceGuid : undefined);
      renamePiece(job.runGuid, oldName, piece.pieceName, typeof body.pieceGuid === "string" ? body.pieceGuid : undefined);
      await updateJob(job);
      return Response.json({ saved: true }, { headers });
    }
    const suppliers = await supplierSites();
    const known = suppliers.map((site) => site.id);
    if (
      !Array.isArray(body.sites) ||
      body.sites.length === 0 ||
      !body.sites.every((id) => known.includes(id))
    )
      throw new Error("INVALID_REQUEST");
    if (body.useAiAgent !== true && suppliers.some((site) => site.custom && (body.sites as string[]).includes(site.id)))
      return Response.json({ error: "AI_REQUIRED" }, { status: 400, headers });
    if (body.useAiAgent !== undefined && typeof body.useAiAgent !== "boolean")
      throw new Error("INVALID_REQUEST");
    const job = newLocalJob(pieces, body.sites as string[], body.useAiAgent === true, { vehicleLabel: field("vehicleLabel"), workOrder: field("workOrder") });
    if (body.dismantlersFirst === true) {
      // The worker runs `pending` in order: dismantlers first (stable sort keeps the rest as is).
      const first = new Set(await dismantlerIds());
      job.pending?.sort((a, b) => Number(first.has(b.siteId)) - Number(first.has(a.siteId)));
    }
    await enqueue(job);
    return Response.json({ started: true }, { headers });
  } catch {
    return Response.json(
      { error: "INVALID_REQUEST" },
      { status: 400, headers },
    );
  }
}
