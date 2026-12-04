import { authorizeSoftwareRequest } from "../../../lib/software/auth";
import { listSkills, saveSkill } from "../../../lib/skills";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    await authorizeSoftwareRequest(request);
    const body = (await readBoundedJson(request, 150_000)) as Record<string, unknown>;
    if (typeof body.name !== "string" || typeof body.content !== "string") throw new Error("INVALID_REQUEST");
    await saveSkill(body.name, body.content);
    return Response.json(await listSkills(), { headers });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    return Response.json({ error: reason === "NOT_AUTHORIZED" || reason === "INVALID_REQUEST" ? reason : "REQUEST_FAILED" }, { status: reason === "NOT_AUTHORIZED" ? 403 : 400, headers });
  }
}
