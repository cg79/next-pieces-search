import { timingSafeEqual } from "node:crypto";
import { editLocalJob, newLocalJob } from "../../../lib/local-search";
import { renamePiece } from "../../../lib/search-log";
import { PARTS_SITES } from "@/shared/service-auto/parts-search";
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
    const body = (await readBoundedJson(request, 4096)) as Record<
      string,
      unknown
    >;
    const field = (name: string) => {
      const value = body[name] ?? "";
      if (typeof value !== "string" || value.length > 200)
        throw new Error("INVALID_REQUEST");
      return value.trim();
    };
    const piece = {
      pieceName: field("pieceName"),
      code: field("code"),
      brand: field("brand"),
      vin: field("vin"),
    };
    if (!piece.pieceName && !piece.code) throw new Error("INVALID_REQUEST");
    if (typeof body.runGuid === "string") {
      // Edit: only idle local searches (the worker owns running ones).
      const job = (await jobs()).find((j) => j.runGuid === body.runGuid);
      if (!job?.local || !["finished", "blocked"].includes(job.state))
        return Response.json({ error: "BUSY" }, { status: 409, headers });
      const oldName = editLocalJob(job, piece);
      renamePiece(job.runGuid, oldName, piece.pieceName);
      await updateJob(job);
      return Response.json({ saved: true }, { headers });
    }
    const known = PARTS_SITES.map((site) => site.id as string);
    if (
      !Array.isArray(body.sites) ||
      body.sites.length === 0 ||
      !body.sites.every((id) => known.includes(id))
    )
      throw new Error("INVALID_REQUEST");
    await enqueue(newLocalJob(piece, body.sites as string[]));
    return Response.json({ started: true }, { headers });
  } catch {
    return Response.json(
      { error: "INVALID_REQUEST" },
      { status: 400, headers },
    );
  }
}
