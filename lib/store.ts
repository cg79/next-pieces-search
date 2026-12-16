import type { SoloSelection } from "./solocatalog-types";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  readdir,
  stat,
  link,
  unlink,
} from "node:fs/promises";
import path from "node:path";

export const dataDir = path.resolve(
  process.env.PARTS_LOCAL_DATA_DIR ?? path.join(process.cwd(), ".local"),
);
export const allowedOrigins = () =>
  (
    process.env.PARTS_LOCAL_ALLOWED_ORIGINS ??
    "https://fullsd.com,http://localhost:3000"
  )
    .split(",")
    .map((v) => new URL(v.trim()).origin);
export interface LocalJob {
  runGuid: string;
  capability: string;
  appOrigin: string;
  state: "queued" | "running" | "awaiting_auth" | "finished" | "blocked";
  authentication?: {
    requestId: string;
    siteId: string;
    deadline: number;
    message: string;
  };
  updatedAt: number;
  createdAt?: number;
  searchStartedAt?: number;
  vehicleLabel?: string;
  workOrder?: string;
  taskProgress?: Record<string, { status: "pending" | "running" | "awaiting_auth" | "done" | "failed" | "cancelled"; startedAt?: number; finishedAt?: number; error?: string }>;
  resultSince?: Record<string, number>;
  /** Search runs only after the operator presses "Caută". */
  started?: boolean;
  /** Started from this app (no FullSD): tasks come from `pending`, results stay local. */
  local?: boolean;
  /** Operator explicitly selected direct browser navigation by the AI agent. */
  useAiAgent?: boolean;
  pending?: {
    pieceGuid: string;
    code?: string;
    brand?: string;
    vin?: string;
    pieceLabel?: string;
    pieceName: string;
    siteId: string;
    terms: string[];
    serviceGuid: string;
    connectionRevision: string;
  }[];
  /** Suppliers the operator ticked for this run; other suppliers' tasks are skipped. Unset = all. */
  sites?: string[];
  details?: {
    identification?: SoloSelection;
    pieceGuid?: string;
    pieceName: string;
    siteId: string;
    code: string;
    brand: string;
    vin: string;
    terms: string[];
  }[];
  /** What the worker did for this search, newest last (capped). Never holds credentials. */
  log?: { at: number; level: "info" | "error" | "success"; message: string }[];
  error?: string;
  pendingResult?: Record<string, unknown>;
}
async function createOnce(file: string, value: string | Buffer) {
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, value, { flag: "wx", mode: 0o600 });
  try {
    await link(temporary, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  } finally {
    await unlink(temporary);
  }
}
async function secret(name: string) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, name);
  try {
    return (await readFile(file, "utf8")).trim();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await createOnce(file, randomBytes(32).toString("hex"));
  return (await readFile(file, "utf8")).trim();
}
export const pairingCode = () => secret("pairing-code");
async function encryptValue(value: unknown, scope: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(await secret("queue-key"), "hex"),
    iv,
  );
  cipher.setAAD(Buffer.from(scope));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(value)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
export function jobPath(guid: string) {
  if (!/^[a-f0-9-]{36}$/.test(guid)) throw new Error("INVALID_REQUEST");
  return path.join(dataDir, `${guid}.job`);
}
export async function enqueue(job: LocalJob) {
  const encrypted = await encryptValue(job, job.runGuid);
  await createOnce(jobPath(job.runGuid), encrypted);
}
export async function updateJob(job: LocalJob) {
  const file = jobPath(job.runGuid);
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, await encryptValue(job, job.runGuid), {
    mode: 0o600,
  });
  await rename(temporary, file);
}
export const removeJob = (guid: string) =>
  unlink(jobPath(guid)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
export async function addLog(
  job: LocalJob,
  message: string,
  level: "info" | "error" | "success" = "info",
) {
  job.log = [
    ...(job.log ?? []),
    { at: Date.now(), level, message: message.slice(0, 400) },
  ].slice(-300);
  await updateJob(job);
}
export async function jobs(): Promise<LocalJob[]> {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const result: LocalJob[] = [];
  for (const file of await readdir(dataDir)) {
    if (!/^[a-f0-9-]{36}\.job$/.test(file)) continue;
    const encrypted = await readFile(path.join(dataDir, file));
    result.push(await decryptValue<LocalJob>(encrypted, file.slice(0, -4)));
  }
  return result;
}
export async function workerAlive() {
  try {
    return (
      Date.now() - (await stat(path.join(dataDir, "heartbeat"))).mtimeMs <
      15_000
    );
  } catch {
    return false;
  }
}

async function decryptValue<T>(encrypted: Buffer, scope: string): Promise<T> {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(await secret("queue-key"), "hex"),
    encrypted.subarray(0, 12),
  );
  decipher.setAAD(Buffer.from(scope));
  decipher.setAuthTag(encrypted.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([
      decipher.update(encrypted.subarray(28)),
      decipher.final(),
    ]).toString("utf8"),
  ) as T;
}
function privatePath(name: string) {
  if (!/^(accounts|software-requirements|solocatalog-settings|[a-f0-9.-]+\.(session|auth|control|software|software-stop|software-backup|software-answer))$/.test(name))
    throw new Error("INVALID_REQUEST");
  return path.join(dataDir, name);
}
export async function readPrivateJson<T>(
  name: string,
  scope: string,
): Promise<T | undefined> {
  try {
    return await decryptValue<T>(await readFile(privatePath(name)), scope);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
export async function writePrivateJson(
  name: string,
  scope: string,
  value: unknown,
) {
  const file = privatePath(name);
  const temporary = `${file}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, await encryptValue(value, scope), {
    flag: "wx",
    mode: 0o600,
  });
  await rename(temporary, file);
}
export async function writePrivateOnce(
  name: string,
  scope: string,
  value: unknown,
) {
  await createOnce(privatePath(name), await encryptValue(value, scope));
}
export async function removePrivateFile(name: string) {
  await unlink(privatePath(name)).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}
