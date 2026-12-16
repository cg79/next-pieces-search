import { authorizeSoftwareRequest } from "../../../lib/software/auth";
import { readBoundedJson } from "../../../src/server/parts-scraper/read-json";
import { toCatalogTerm, romanianTexts } from "../../../lib/part-terms";
import { SoloCatalogError, normalizeSoloVin, soloCatalogClient, soloCatalogStatus, saveSoloCatalogKey, removeSoloCatalogKey } from "../../../lib/solocatalog";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    await authorizeSoftwareRequest(request);
    const raw = await readBoundedJson(request, 4096);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("INVALID_REQUEST");
    const body = raw as Record<string, unknown>;
    if (body.action === "status") return Response.json(await soloCatalogStatus(), { headers });
    if (body.action === "configure") return Response.json(await saveSoloCatalogKey(body.apiKey), { headers });
    if (body.action === "disconnect") return Response.json(await removeSoloCatalogKey(), { headers });
    if (!["decode", "search", "diagrams", "diagram", "image"].includes(String(body.action))) throw new Error("INVALID_REQUEST");
    const client = await soloCatalogClient();
    const vin = normalizeSoloVin(body.vin);
    if (body.action === "image") {
      const image = await client.image(vin, body.figure, request.signal);
      return new Response(new Uint8Array(image.bytes), { headers: { ...headers, "Content-Type": image.type, "X-Content-Type-Options": "nosniff", ...Object.fromEntries(Object.entries({ "X-Search-Plan": image.usage.plan, "X-Search-Remaining": image.usage.remaining, "X-Search-Limit": image.usage.limit, "X-Search-Charged": image.usage.charged }).filter(([, v]) => v !== null).map(([k, v]) => [k, String(v)])) } });
    }
    if (body.action === "decode") return Response.json(await client.decode(vin, request.signal), { headers });
    if (body.action === "diagram") {
      const result = await client.diagram(vin, body.figure, request.signal);
      const ro = await romanianTexts([result.name, ...result.parts.flatMap((p) => [p.name, p.remark])]);
      if (request.signal.aborted) throw new SoloCatalogError("SOLO_CANCELLED", 499);
      return Response.json({ ...result, nameRo: ro.get(result.name), parts: result.parts.map((p) => ({ ...p, nameRo: ro.get(p.name)?.slice(0, 200), notesRo: ro.get(p.remark) })) }, { headers });
    }
    const original = typeof body.query === "string" ? body.query.trim() : "";
    if (typeof body.query !== "string" || original.length > 80 || (body.action === "search" && !original)) throw new SoloCatalogError("INVALID_PART_QUERY");
    const translated = original ? await toCatalogTerm(original) : original;
    request.signal.throwIfAborted();
    if (body.action === "diagrams") {
      const result = await client.diagrams(vin, translated, request.signal);
      const ro = await romanianTexts(result.diagrams.map((d) => d.name));
      return Response.json({ ...result, query: original, translatedQuery: translated, diagrams: result.diagrams.map((d) => ({ ...d, nameRo: ro.get(d.name) })) }, { headers });
    }
    const result = await client.search(vin, translated, request.signal);
    const ro = await romanianTexts(result.parts.flatMap((p) => [p.name, p.remark]));
    return Response.json({ ...result, query: original, translatedQuery: translated, parts: result.parts.map((p) => ({ ...p, nameRo: ro.get(p.name)?.slice(0, 200), notesRo: ro.get(p.remark) })) }, { headers });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message === "NOT_AUTHORIZED";
    const code = error instanceof SoloCatalogError ? error.code : unauthorized ? "NOT_AUTHORIZED" : "INVALID_REQUEST";
    return Response.json({ error: code }, { status: error instanceof SoloCatalogError ? error.status : unauthorized ? 403 : 400, headers });
  }
}
