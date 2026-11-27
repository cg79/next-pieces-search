import { authorizeSoftwareRequest } from "../../../lib/software/auth";
import { answerSoftwareQuestion, clearSoftwareConversation, isActive, queueSoftwareRun, saveSoftwareDraft, softwareMutation, softwareRuns, softwareSnapshot, softwareWorkerAlive, stopSoftwareRun } from "../../../lib/software/store";
import { requirementDocument } from "../../../lib/software/document";
import { claudeLoggedIn } from "../../../lib/claude-login";
import { readBoundedJson } from "@/server/parts-scraper/read-json";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    await authorizeSoftwareRequest(request);
    const body = await readBoundedJson(request, 65_536) as Record<string, unknown>;
    if (body.action === "load") return Response.json(await softwareSnapshot(), { headers });
    if (body.action === "checkLogin") return Response.json({ loggedIn: await claudeLoggedIn() }, { headers });
    return await softwareMutation(async () => {
      if (body.action === "save") {
        await saveSoftwareDraft(body.document, body.version);
      } else if (body.action === "start") {
        if ((await softwareRuns()).some(isActive)) throw new Error("IMPLEMENTATION_BUSY");
        if (!requirementDocument(body.document).text.trim()) throw new Error("EMPTY_REQUIREMENTS");
        if (!(await softwareWorkerAlive())) throw new Error("SOFTWARE_WORKER_UNAVAILABLE");
        if (!(await claudeLoggedIn())) throw new Error("CLAUDE_NOT_AUTHENTICATED");
        const { text } = await saveSoftwareDraft(body.document, body.version);
        await queueSoftwareRun(text);
      } else if (body.action === "send") {
        if (typeof body.text !== "string" || body.text.length > 8000) throw new Error("INVALID_REQUEST");
        if (!(await softwareWorkerAlive())) throw new Error("SOFTWARE_WORKER_UNAVAILABLE");
        if (!(await claudeLoggedIn())) throw new Error("CLAUDE_NOT_AUTHENTICATED");
        await queueSoftwareRun(body.text.trim());
      } else if (body.action === "clear") await clearSoftwareConversation();
      else if (body.action === "cancel") await stopSoftwareRun(body.id);
      else if (body.action === "answer") await answerSoftwareQuestion(body.id, body.questionId, body.text);
      else throw new Error("INVALID_REQUEST");
      return Response.json(await softwareSnapshot(), { headers });
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "REQUEST_FAILED";
    const permitted = ["NOT_AUTHORIZED", "DRAFT_CONFLICT", "IMPLEMENTATION_BUSY", "EMPTY_REQUIREMENTS", "SOFTWARE_WORKER_UNAVAILABLE", "CLAUDE_NOT_AUTHENTICATED", "INVALID_DOCUMENT", "DOCUMENT_TOO_LARGE", "INVALID_REQUEST", "RUN_NOT_ACTIVE", "QUESTION_NOT_OPEN"];
    const status = reason === "NOT_AUTHORIZED" ? 403 : ["DRAFT_CONFLICT", "IMPLEMENTATION_BUSY", "RUN_NOT_ACTIVE", "QUESTION_NOT_OPEN"].includes(reason) ? 409 : reason === "SOFTWARE_WORKER_UNAVAILABLE" ? 503 : 400;
    return Response.json({ error: permitted.includes(reason) ? reason : "REQUEST_FAILED" }, { status, headers });
  }
}
