import { timingSafeEqual } from "node:crypto";
import { jobs, pairingCode } from "../../../lib/store";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
export const runtime = "nodejs";
// Sends the operator's chosen offers of one FullSD piece to the car's estimate in FullSD.
// Prices are not sent: FullSD takes them from the stored run.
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
      return Response.json({ error: "NOT_AUTHORIZED" }, { status: 403, headers });
    const body = (await readBoundedJson(request, 8192)) as {
      runGuid?: string;
      pieceGuid?: string;
      offers?: { siteId?: unknown; code?: unknown; quantity?: unknown }[];
    };
    const job = (await jobs()).find((j) => j.runGuid === body.runGuid);
    if (!job || job.local || typeof body.pieceGuid !== "string" || !Array.isArray(body.offers))
      return Response.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
    const response = await fetch(`${job.appOrigin}/api/cars/parts-search/agent`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${job.capability}` },
      body: JSON.stringify({
        action: "addToEstimate",
        runGuid: job.runGuid,
        pieceGuid: body.pieceGuid,
        offers: body.offers.map((o) => ({ siteId: o.siteId, code: o.code, quantity: o.quantity })),
      }),
    }).catch(() => undefined);
    if (!response) return Response.json({ error: "UNAVAILABLE" }, { status: 502, headers });
    const result = (await response.json().catch(() => ({}))) as { data?: unknown; error?: string };
    if (!response.ok) return Response.json({ error: result.error ?? "UNAVAILABLE" }, { status: response.status, headers });
    return Response.json(result.data, { headers });
  } catch {
    return Response.json({ error: "INVALID_REQUEST" }, { status: 400, headers });
  }
}
