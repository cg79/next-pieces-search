import { timingSafeEqual } from "node:crypto";
import { pairingCode } from "../store";
export async function authorizeSoftwareRequest(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin") ?? "";
  const code = request.headers.get("x-parts-local-code") ?? "";
  if (!["127.0.0.1:3050", "localhost:3050"].includes(host) ||
      !["http://127.0.0.1:3050", "http://localhost:3050"].includes(origin) ||
      new URL(origin).host !== host || !/^[a-f0-9]{64}$/.test(code) ||
      !timingSafeEqual(Buffer.from(code), Buffer.from(await pairingCode()))) throw new Error("NOT_AUTHORIZED");
}
