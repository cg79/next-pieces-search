import { timingSafeEqual } from "node:crypto";
import { newLocalJob } from "../../../lib/local-search";
import { PARTS_SITES } from "@/shared/service-auto/parts-search";
import { enqueue, pairingCode } from "../../../lib/store";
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
    const body = (await readBoundedJson(request, 2048)) as {
      term?: unknown;
      sites?: unknown;
    };
    const term = typeof body.term === "string" ? body.term.trim() : "";
    const known = PARTS_SITES.map((site) => site.id as string);
    if (
      !term ||
      term.length > 200 ||
      !Array.isArray(body.sites) ||
      body.sites.length === 0 ||
      !body.sites.every((id) => known.includes(id))
    )
      throw new Error("INVALID_REQUEST");
    await enqueue(newLocalJob(term, body.sites as string[]));
    return Response.json({ started: true }, { headers });
  } catch {
    return Response.json(
      { error: "INVALID_REQUEST" },
      { status: 400, headers },
    );
  }
}
