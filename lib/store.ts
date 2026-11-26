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
  state: "queued" | "running" | "finished" | "blocked";
  updatedAt: number;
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
async function encrypt(job: LocalJob) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    Buffer.from(await secret("queue-key"), "hex"),
    iv,
  );
  cipher.setAAD(Buffer.from(job.runGuid));
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(job)),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
}
export function jobPath(guid: string) {
  if (!/^[a-f0-9-]{36}$/.test(guid)) throw new Error("INVALID_REQUEST");
  return path.join(dataDir, `${guid}.job`);
}
export async function enqueue(job: LocalJob) {
  const encrypted = await encrypt(job);
  await createOnce(jobPath(job.runGuid), encrypted);
}
export async function updateJob(job: LocalJob) {
  const file = jobPath(job.runGuid);
  const temporary = `${file}.tmp`;
  await writeFile(temporary, await encrypt(job), { mode: 0o600 });
  await rename(temporary, file);
}
export async function jobs(): Promise<LocalJob[]> {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const result: LocalJob[] = [];
  for (const file of await readdir(dataDir)) {
    if (!/^[a-f0-9-]{36}\.job$/.test(file)) continue;
    const encrypted = await readFile(path.join(dataDir, file));
    const decipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(await secret("queue-key"), "hex"),
      encrypted.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(file.slice(0, -4)));
    decipher.setAuthTag(encrypted.subarray(12, 28));
    result.push(
      JSON.parse(
        Buffer.concat([
          decipher.update(encrypted.subarray(28)),
          decipher.final(),
        ]).toString("utf8"),
      ) as LocalJob,
    );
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
