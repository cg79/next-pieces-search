import { randomUUID } from "node:crypto";
import {
  pairingCode,
  jobs,
  workerAlive,
  readPrivateJson,
  writePrivateOnce,
  removePrivateFile,
  updateJob,
  type LocalJob,
} from "./store";
import { timingSafeEqual } from "node:crypto";
export function commandFile(runGuid: string, requestId: string) {
  if (![runGuid, requestId].every((value) => /^[a-f0-9-]{36}$/.test(value)))
    throw new Error("INVALID_REQUEST");
  return `${runGuid}.${requestId}.auth`;
}
export async function submitAuthentication(request: Request, input: unknown) {
  const origin = request.headers.get("origin") ?? "";
  const host = request.headers.get("host") ?? "";
  if (
    !["127.0.0.1:3050", "localhost:3050"].includes(host) ||
    !["http://127.0.0.1:3050", "http://localhost:3050"].includes(origin) ||
    new URL(origin).host !== host
  )
    throw new Error("NOT_AUTHORIZED");
  const code = request.headers.get("x-parts-local-code") ?? "";
  if (
    !/^[a-f0-9]{64}$/.test(code) ||
    !timingSafeEqual(Buffer.from(code), Buffer.from(await pairingCode()))
  )
    throw new Error("NOT_AUTHORIZED");
  if (input === null || typeof input !== "object" || Array.isArray(input))
    throw new Error("INVALID_REQUEST");
  const body = input as Record<string, unknown>;
  if (
    typeof body.runGuid !== "string" ||
    typeof body.requestId !== "string" ||
    !["confirm", "cancel"].includes(String(body.action))
  )
    throw new Error("INVALID_REQUEST");
  if (!(await workerAlive())) throw new Error("STALE_AUTHENTICATION");
  const file = commandFile(body.runGuid, body.requestId);
  const job = (await jobs()).find((item) => item.runGuid === body.runGuid);
  if (
    job?.state !== "awaiting_auth" ||
    job.authentication?.requestId !== body.requestId ||
    job.authentication.deadline <= Date.now()
  )
    throw new Error("STALE_AUTHENTICATION");
  await writePrivateOnce(file, `auth:${body.requestId}`, {
    action: body.action,
  });
}
function delay(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("SEARCH_ABORTED"));
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolve();
    };
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new Error("SEARCH_ABORTED"));
    };
    const timer = setTimeout(finish, 500);
    signal.addEventListener("abort", abort, { once: true });
  });
}
export async function waitForOperator(
  job: LocalJob,
  siteId: string,
  deadline: number,
  signal: AbortSignal,
  invalid = false,
): Promise<void> {
  const requestId = randomUUID();
  const file = commandFile(job.runGuid, requestId);
  job.state = "awaiting_auth";
  job.authentication = {
    requestId,
    siteId,
    deadline,
    message: invalid
      ? "Catalogul nu este încă accesibil. Termină autentificarea în browser, apoi confirmă din nou."
      : "Autentifică-te în fereastra furnizorului (CAPTCHA/2FA le completezi tu). Căutarea continuă singură după autentificare; poți și confirma aici.",
  };
  job.updatedAt = Date.now();
  await updateJob(job);
  try {
    while (Date.now() < deadline) {
      if (signal.aborted) throw new Error("SEARCH_ABORTED");
      const command = await readPrivateJson<{ action: string }>(
        file,
        `auth:${requestId}`,
      );
      if (command?.action === "cancel") throw new Error("AUTH_CANCELLED");
      if (command?.action === "confirm") return;
      await delay(signal);
    }
    throw new Error("AUTH_TIMEOUT");
  } finally {
    await removePrivateFile(file);
    delete job.authentication;
    if (job.state === "awaiting_auth") job.state = "running";
    await updateJob(job);
  }
}
