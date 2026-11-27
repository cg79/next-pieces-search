import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { repositoryTools, runProjectCheck } from "../lib/software/repository";
test("implementation tools reject private paths and symlinks, preserve concurrent user edits and record successful edits", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "parts-source-"));
  const outside = await mkdtemp(path.join(tmpdir(), "parts-private-"));
  t.after(async () => { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); });
  await mkdir(path.join(root, "app"));
  await writeFile(path.join(root, "app/page.tsx"), "original");
  await writeFile(path.join(root, ".env.local"), "PRIVATE");
  await writeFile(path.join(root, "package.json"), "{}");
  await writeFile(path.join(outside, "secret.ts"), "private");
  await symlink(outside, path.join(root, "app/external"));
  const backups: [string, string | null][] = [];
  const modified: string[] = [];
  const controller = new AbortController();
  const repo = await repositoryTools(root, controller.signal, async (file, before) => { backups.push([file, before]); }, async (file) => { modified.push(file); });
  const source = await repo.read("app/page.tsx");
  await writeFile(path.join(root, "app/page.tsx"), "user change");
  await assert.rejects(repo.write("app/page.tsx", "overwrite", source.sha256), /FILE_CHANGED/);
  assert.equal(await readFile(path.join(root, "app/page.tsx"), "utf8"), "user change");
  assert.equal(backups.length, 0);
  for (const name of [".env.local", "../secret.ts", "app/external/secret.ts", "node_modules/pkg/a.ts", "/tmp/file.ts"]) await assert.rejects(repo.read(name), /PATH_NOT_ALLOWED/);
  for (const name of ["package.json", "lib/software/agent.ts", "app/api/software/route.ts", "lib/store.ts", "software-worker.ts"]) await assert.rejects(repo.write(name, "bad", null), /PATH_NOT_ALLOWED/);
  const current = await repo.read("app/page.tsx");
  await repo.write("app/page.tsx", "updated", current.sha256);
  await repo.write("app/components/new.tsx", "new component", null);
  assert.deepEqual(backups, [["app/page.tsx", "user change"], ["app/components/new.tsx", null]]);
  assert.deepEqual(modified, ["app/page.tsx", "app/components/new.tsx"]);
  assert.ok(!(await repo.list()).some((name) => name.includes("external") || name.startsWith(".")));
  assert.equal((await repo.search("new component"))[0]!.path, "app/components/new.tsx");
  controller.abort();
  await assert.rejects(repo.write("app/aborted.tsx", "bad", null));
});
test("validation commands use fixed arguments and do not inherit application secrets", async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "parts-check-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "node_modules/typescript/bin"), { recursive: true });
  await writeFile(path.join(root, "node_modules/typescript/bin/tsc"), 'console.log(JSON.stringify(process.argv.slice(2))); console.log(process.env.SOFTWARE_TEST_SECRET ? "leaked" : "clean")');
  const previous = process.env.SOFTWARE_TEST_SECRET; process.env.SOFTWARE_TEST_SECRET = "test-secret";
  try {
    const result = await runProjectCheck(root, "types", new AbortController().signal);
    assert.equal(result.passed, true); assert.match(result.output, /--noEmit/); assert.match(result.output, /clean/); assert.ok(!result.output.includes("leaked"));
  } finally { if (previous === undefined) delete process.env.SOFTWARE_TEST_SECRET; else process.env.SOFTWARE_TEST_SECRET = previous; }
});
