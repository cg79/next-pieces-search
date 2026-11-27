import { createHash, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, mkdir, readFile, readdir, realpath, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const digest = (text: string) => createHash("sha256").update(text).digest("hex");
const blocked = new Set([".git", ".local", ".next", ".claude", ".codex", ".agents", "node_modules", "coverage"]);
const protectedFiles = new Set(["lib/store.ts", "lib/accounts.ts", "lib/session-store.ts", "lib/authentication.ts", "software-worker.ts", "app/software-requirements.tsx"]);
function sourceName(name: string, writing: boolean) {
  if (!name || path.isAbsolute(name) || name.includes("\\") || name.split("/").some((part) => part === ".." || part.startsWith(".") || blocked.has(part))) return false;
  if (!/\.(tsx?|jsx?|css|md|json)$/.test(name)) return false;
  if (!writing) return /^(app|lib|src|tests|skills)\//.test(name) || ["README.md", "AGENTS.md", "package.json", "tsconfig.json", "next.config.mjs", "implementation-plan.md"].includes(name);
  if (protectedFiles.has(name) || name.startsWith("lib/software/") || name.startsWith("app/api/software/")) return false;
  return /^(app|lib|src|tests)\/.+\.(tsx?|jsx?|css|md)$/.test(name) || /^skills\/[\w-]+\.md$/.test(name) || ["worker.ts", "README.md", "implementation-plan.md"].includes(name);
}
async function withinRoot(root: string, candidate: string) {
  let existing = candidate;
  while (true) {
    try {
      const actual = await realpath(existing);
      if (actual !== root && !actual.startsWith(root + path.sep)) throw new Error("PATH_NOT_ALLOWED");
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const parent = path.dirname(existing);
      if (parent === existing) throw new Error("PATH_NOT_ALLOWED");
      existing = parent;
    }
  }
}
export async function repositoryTools(rootPath: string, signal: AbortSignal,
  beforeWrite: (name: string, original: string | null) => Promise<void>,
  afterWrite: (name: string) => Promise<void>) {
  const root = await realpath(rootPath);
  const target = async (name: string, writing = false) => {
    if (!sourceName(name, writing)) throw new Error("PATH_NOT_ALLOWED");
    const resolved = path.join(root, name);
    await withinRoot(root, resolved);
    if ((await lstat(resolved).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; }))?.isSymbolicLink()) throw new Error("PATH_NOT_ALLOWED");
    return resolved;
  };
  const read = async (name: string) => {
    const file = await target(name);
    const info = await lstat(file);
    if (!info.isFile() || info.size > 512_000) throw new Error("FILE_TOO_LARGE");
    const content = await readFile(file, "utf8");
    return { path: name, content, sha256: digest(content) };
  };
  const list = async () => {
    const files: string[] = [];
    const visit = async (dir: string) => {
      for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
        if (entry.isSymbolicLink() || entry.name.startsWith(".") || blocked.has(entry.name)) continue;
        const name = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory() && (dir || ["app", "lib", "src", "tests"].includes(name))) await visit(name);
        else if (entry.isFile() && sourceName(name, false)) files.push(name);
        if (files.length >= 600) return;
      }
    };
    await visit("");
    return files.sort();
  };
  let writes = Promise.resolve();
  const write = (name: string, content: string, expectedHash: string | null) => {
    const next = writes.catch(() => undefined).then(async () => {
      signal.throwIfAborted();
      if (Buffer.byteLength(content, "utf8") > 512_000) throw new Error("FILE_TOO_LARGE");
      const file = await target(name, true);
      const original = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; return null; });
      if ((original === null ? null : digest(original)) !== expectedHash) throw new Error("FILE_CHANGED_READ_AGAIN");
      await beforeWrite(name, original);
      await mkdir(path.dirname(file), { recursive: true });
      await withinRoot(root, file);
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, content, { flag: "wx", mode: 0o644 });
        signal.throwIfAborted();
        const current = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; return null; });
        if ((current === null ? null : digest(current)) !== expectedHash) throw new Error("FILE_CHANGED_READ_AGAIN");
        await rename(temporary, file);
      } finally { await unlink(temporary).catch(() => undefined); }
      await afterWrite(name);
    });
    writes = next;
    return next;
  };
  const frameworkGuide = async (name: string) => {
    if (!name || path.isAbsolute(name) || name.includes("..") || name.includes("\\") || !name.endsWith(".md")) throw new Error("PATH_NOT_ALLOWED");
    const docs = await realpath(path.join(root, "node_modules/next/dist/docs"));
    const file = path.join(docs, name);
    await withinRoot(docs, file);
    const info = await lstat(file);
    if (!info.isFile() || info.size > 512_000) throw new Error("FILE_TOO_LARGE");
    return { path: name, content: await readFile(file, "utf8") };
  };
  const search = async (term: string) => {
    if (!term || term.length > 200) throw new Error("INVALID_SEARCH");
    const found: { path: string; line: number; text: string }[] = [];
    for (const file of await list()) {
      signal.throwIfAborted();
      const source = await read(file).catch(() => null);
      if (!source) continue;
      for (const [line, text] of source.content.split("\n").entries()) if (text.toLowerCase().includes(term.toLowerCase())) {
        found.push({ path: file, line: line + 1, text: text.slice(0, 400) });
        if (found.length >= 100) return found;
      }
    }
    return found;
  };
  return { list, read, write, search, frameworkGuide };
}

export async function runProjectCheck(root: string, check: "types" | "tests", signal: AbortSignal) {
  const args = check === "types" ? [path.join(root, "node_modules/typescript/bin/tsc"), "--noEmit", "--incremental", "false"]
    : ["--import", "tsx", "--test", ...(await readdir(path.join(root, "tests"))).filter((name) => name.endsWith(".test.ts")).map((name) => path.join(root, "tests", name))];
  const env: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV ?? "test", ...Object.fromEntries(["PATH", "HOME", "USER", "SHELL", "TMPDIR", "LANG", "LC_ALL", "NODE_ENV"].flatMap((key) => process.env[key] ? [[key, process.env[key]!]] : [])) };
  try {
    const result = await promisify(execFile)(process.execPath, args, { cwd: root, env, signal, timeout: 120_000, maxBuffer: 512_000 });
    return { passed: true, output: `${result.stdout}\n${result.stderr}`.slice(-20000) };
  } catch (error) {
    if (signal.aborted) throw error;
    const failure = error as { stdout?: string; stderr?: string; code?: string | number; message?: string };
    return { passed: false, output: `${failure.stdout ?? ""}\n${failure.stderr ?? ""}\n${failure.code ?? failure.message ?? "CHECK_FAILED"}`.slice(-20000) };
  }
}