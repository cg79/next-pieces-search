import { createHash } from "node:crypto";
import { readPrivateJson, writePrivateJson, removePrivateFile } from "./store";
import type { BrowserState } from "../src/server/parts-scraper/hosted/browser-scope";
export interface SessionScope {
  appOrigin: string;
  serviceGuid: string;
  siteId: string;
  connectionRevision: string;
}
export interface SavedSession {
  expiresAt: number;
  storageState: BrowserState;
  entryUrl: string;
  sessionStorage: Record<string, string>;
}
export function sessionId(scope: SessionScope): string {
  return createHash("sha256")
    .update(
      JSON.stringify([
        new URL(scope.appOrigin).origin,
        scope.serviceGuid,
        scope.siteId,
        scope.connectionRevision,
      ]),
    )
    .digest("hex");
}
export async function loadSession(
  scope: SessionScope,
): Promise<SavedSession | undefined> {
  const id = sessionId(scope);
  const record = await readPrivateJson<SavedSession>(
    `${id}.session`,
    `session:${id}`,
  );
  if (
    record &&
    (!Number.isFinite(record.expiresAt) || record.expiresAt <= Date.now())
  ) {
    await forgetSession(scope);
    return undefined;
  }
  return record;
}
export async function saveSession(
  scope: SessionScope,
  session: Omit<SavedSession, "expiresAt">,
) {
  if (Buffer.byteLength(JSON.stringify(session), "utf8") > 1_048_576)
    throw new Error("SESSION_TOO_LARGE");
  const id = sessionId(scope);
  await writePrivateJson(`${id}.session`, `session:${id}`, {
    ...session,
    expiresAt: Date.now() + 7 * 86_400_000,
  });
}
export async function forgetSession(scope: SessionScope) {
  await removePrivateFile(`${sessionId(scope)}.session`);
}
