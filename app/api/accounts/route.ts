import { timingSafeEqual } from "node:crypto";
import { addSupplier, deleteAccount, saveAccount } from "../../../lib/accounts";
import { pairingCode } from "../../../lib/store";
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
    if (body.action === "add") await addSupplier(body);
    else if (body.action === "delete") await deleteAccount(body.siteId);
    else if (body.action === "save") await saveAccount(body);
    else throw new Error("INVALID_REQUEST");
    return Response.json({ saved: true }, { headers });
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : "";
    return Response.json(
      { error: ["INVALID_SITE", "SUPPLIER_EXISTS"].includes(reason) ? reason : "INVALID_REQUEST" },
      { status: 400, headers },
    );
  }
}
