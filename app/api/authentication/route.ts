import { submitAuthentication } from "../../../lib/authentication";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    await submitAuthentication(request, await readBoundedJson(request, 4096));
    return Response.json({ accepted: true }, { headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "INVALID_REQUEST";
    return Response.json(
      { error: code === "NOT_AUTHORIZED" ? code : "INVALID_AUTHENTICATION" },
      { status: code === "NOT_AUTHORIZED" ? 403 : 409, headers },
    );
  }
}
