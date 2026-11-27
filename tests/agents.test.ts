import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

test("agent registry validates commands, persists selection and falls back to Claude", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-agents-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  t.after(() => rm(directory, { recursive: true, force: true }));
  const registry = await import("../lib/agents/registry");
  const store = await import("../lib/store");
  const route = await import("../app/api/agents/route");

  assert.deepEqual((await registry.agentSettings()).selected, { implementation: "claude", browser: "claude" });
  for (const bad of [
    { label: "", command: "codex" },
    { label: "X", command: "codex exec; rm -rf /" },
    { label: "X", command: "../codex" },
    { label: "X", command: "codex", args: [1] },
    { label: "X", command: "codex", envNames: ["lower"] },
  ]) await assert.rejects(registry.addAgent(bad), /INVALID_AGENT/);

  const codex = await registry.addAgent({ label: "Codex", command: "codex", args: ["exec", "{prompt}"], envNames: ["OPENAI_API_KEY", "OPENAI_API_KEY"] });
  assert.match(codex.id, /^codex-[a-f0-9]{6}$/);
  assert.deepEqual(codex.envNames, ["OPENAI_API_KEY"]);
  await registry.selectAgent("implementation", codex.id);
  await assert.rejects(registry.selectAgent("browser", "missing"), /INVALID_AGENT/);
  await assert.rejects(registry.selectAgent("other", "claude"), /INVALID_AGENT/);
  assert.equal((await registry.selectedAgent("implementation")).kind, "cli");
  assert.equal((await registry.selectedAgent("browser")).kind, "claude");
  await registry.removeAgent(codex.id);
  assert.equal((await registry.selectedAgent("implementation")).kind, "claude");

  const request = async (body: unknown, authorised = true) => new Request("http://127.0.0.1:3050/api/agents", { method: "POST", headers: { host: "127.0.0.1:3050", origin: "http://127.0.0.1:3050", "content-type": "application/json", "x-parts-local-code": authorised ? await store.pairingCode() : "0".repeat(64) }, body: JSON.stringify(body) });
  assert.equal((await route.POST(await request({ action: "load" }, false))).status, 403);
  assert.equal((await route.POST(await request({ action: "add", label: "Kiro", command: "kiro-cli" }))).status, 200);
  assert.equal((await route.POST(await request({ action: "add", label: "Kiro", command: "a b" }))).status, 400);
  assert.equal((await route.POST(await request({ action: "nope" }))).status, 400);
});

test("CLI runner uses no shell, a reduced environment and reports failures", async () => {
  const { cliEnv, cliInvocation, runCli } = await import("../lib/agents/cli-runner");
  const agent = { id: "x", label: "Eco", command: process.execPath, args: ["-e", "process.stdin.pipe(process.stdout)"], envNames: ["EXTRA_KEY"] };
  const env = cliEnv(agent, { PATH: "/bin", SECRET: "no", EXTRA_KEY: "yes" });
  assert.deepEqual(env, { PATH: "/bin", EXTRA_KEY: "yes" });
  assert.deepEqual(cliInvocation({ ...agent, args: ["run", "--p={prompt}"] }, "hi"), { args: ["run", "--p=hi"], stdin: undefined });
  const options = { cwd: process.cwd(), signal: new AbortController().signal, timeoutMs: 5000 };
  assert.equal(await runCli(agent, "salut; echo injectat", options), "salut; echo injectat");
  await assert.rejects(runCli({ ...agent, command: "nu-exista-acest-program" }, "x", options), /AGENT_COMMAND_NOT_FOUND/);
  await assert.rejects(runCli({ ...agent, args: ["-e", "process.exit(3)"] }, "x", options), /AGENT_EXIT_3/);
  await assert.rejects(runCli({ ...agent, args: ["-e", "setTimeout(()=>{},10000)"] }, "x", { ...options, timeoutMs: 200 }), /AGENT_TIMEOUT/);
  const stopped = new AbortController(); stopped.abort();
  await assert.rejects(runCli(agent, "x", { ...options, signal: stopped.signal }), /AGENT_ABORTED/);
});

test("browser reply parser finds the JSON action in surrounding text", async () => {
  const { parseAction } = await import("../lib/agents/cli-browser");
  assert.deepEqual(parseAction('Sigur.\n{"action":"click","id":3}\nGata'), { action: "click", id: 3 });
  assert.deepEqual(parseAction('{"action":"type_text","id":1,"text":"a}b{c","submit":true}'), { action: "type_text", id: 1, text: "a}b{c", submit: true });
  assert.equal(parseAction("niciun JSON {incomplet"), undefined);
  assert.equal(parseAction('{"fara":"actiune"}'), undefined);
  assert.deepEqual(parseAction('{"action":"click","id":1} apoi {"action":"finish","results":[]}'), { action: "finish", results: [] });
});
