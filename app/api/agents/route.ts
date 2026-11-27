import { authorizeSoftwareRequest } from "../../../lib/software/auth";
import { addAgent, agentSettings, removeAgent, selectAgent } from "../../../lib/agents/registry";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    await authorizeSoftwareRequest(request);
    const body = (await readBoundedJson(request, 8192)) as Record<string, unknown>;
    if (body.action === "add") await addAgent(body);
    else if (body.action === "remove") await removeAgent(body.id);
    else if (body.action === "select") await selectAgent(body.purpose, body.id);
    else if (body.action !== "load") throw new Error("INVALID_REQUEST");
    return Response.json(await agentSettings(), { headers });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "REQUEST_FAILED";
    const permitted = ["NOT_AUTHORIZED", "INVALID_AGENT", "AGENT_LIMIT", "INVALID_REQUEST"];
    return Response.json(
      { error: permitted.includes(reason) ? reason : "REQUEST_FAILED" },
      { status: reason === "NOT_AUTHORIZED" ? 403 : reason === "AGENT_LIMIT" ? 409 : 400, headers },
    );
  }
}
