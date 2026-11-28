import { timingSafeEqual } from "node:crypto";
import {
  allowedOrigins,
  enqueue,
  pairingCode,
  workerAlive,
} from "../../../lib/store";
import { readySites } from "../../../lib/accounts";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
export const runtime = "nodejs";
function headers(request: Request) {
  const origin = request.headers.get("origin") ?? "";
  const host = request.headers.get("host");
  if (
    !["localhost:3050", "127.0.0.1:3050"].includes(host ?? "") ||
    !allowedOrigins().includes(origin)
  )
    throw new Error("NOT_AUTHORIZED");
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Parts-Local-Code",
    "Cache-Control": "no-store",
  };
}
export async function OPTIONS(request: Request) {
  try {
    return new Response(null, { status: 204, headers: headers(request) });
  } catch {
    return new Response(null, { status: 403 });
  }
}
export async function POST(request: Request) {
  let cors: Record<string, string> = { "Cache-Control": "no-store" };
  try {
    cors = headers(request);
    const code = request.headers.get("x-parts-local-code") ?? "";
    if (
      !/^[a-f0-9]{64}$/.test(code) ||
      !timingSafeEqual(Buffer.from(code), Buffer.from(await pairingCode()))
    )
      throw new Error("NOT_AUTHORIZED");
    const ready = await workerAlive();
    const body = (await readBoundedJson(request, 4096)) as Record<
      string,
      unknown
    >;
    if (body.action === "health")
      return Response.json(
        { ready, sites: await readySites() },
        { headers: cors },
      );
    if (!ready)
      return Response.json(
        { error: "LOCAL_WORKER_UNAVAILABLE" },
        { status: 503, headers: cors },
      );
    if (
      body.action !== "enqueue" ||
      typeof body.runGuid !== "string" ||
      typeof body.capability !== "string" ||
      !/^[a-f0-9]{64}$/.test(body.capability) ||
      body.appOrigin !== request.headers.get("origin")
    )
      throw new Error("INVALID_REQUEST");
    // Best-effort: show piece details in the UI before the operator starts the search.
    const details = await fetch(
      `${body.appOrigin}/api/cars/parts-search/agent`,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${body.capability}`,
        },
        body: JSON.stringify({ action: "preview", runGuid: body.runGuid }),
      },
    )
      .then((r) => r.json())
      .then((r) => (r as { data?: { tasks?: never[] } }).data?.tasks)
      .catch(() => undefined);
    // FullSD pieces start searching right away (no "Caută" click).
    await enqueue({
      started: true,
      details,
      runGuid: body.runGuid,
      capability: body.capability,
      appOrigin: body.appOrigin as string,
      state: "queued",
      updatedAt: Date.now(),
    });
    return Response.json({ accepted: true }, { headers: cors });
  } catch (error) {
    const code = (error as Error).message;
    return Response.json(
      { error: code === "NOT_AUTHORIZED" ? code : "INVALID_REQUEST" },
      { status: code === "NOT_AUTHORIZED" ? 403 : 400, headers: cors },
    );
  }
}
