import nextEnv from "@next/env";
import path from "node:path";
import { open, readFile, unlink, writeFile } from "node:fs/promises";
nextEnv.loadEnvConfig(process.cwd());
const { dataDir, pairingCode } = await import("./lib/store");
const { softwareRuns, saveSoftwareRun, softwareStopRequested, conversationContext } = await import("./lib/software/store");
const { implementRequirements } = await import("./lib/software/agent");
const { claudeLoggedIn } = await import("./lib/claude-login");
await pairingCode();
const lockPath = path.join(dataDir, "software-worker.pid");
try {
  const pid = Number(await readFile(lockPath, "utf8"));
  if (!Number.isInteger(pid) || pid <= 0) throw Object.assign(new Error("stale pid"), { code: "ESRCH" });
  try { process.kill(pid, 0); throw new Error("Workerul pentru cerințe software rulează deja."); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; }
  await unlink(lockPath);
} catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
  if ((error as NodeJS.ErrnoException).code === "ESRCH") await unlink(lockPath).catch(() => undefined);
  else throw error;
} }
const lock = await open(lockPath, "wx", 0o600);
await lock.writeFile(String(process.pid)); await lock.close();
let stopping = false;
let active: AbortController | undefined;
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => { stopping = true; active?.abort(); });
const heartbeatPath = path.join(dataDir, "software-heartbeat");
const beat = () => writeFile(heartbeatPath, "ready", { mode: 0o600 });
await beat();
const heartbeat = setInterval(() => { void beat().catch(() => { stopping = true; active?.abort(); }); }, 5000);
try {
  // A process restart must not silently repeat partially applied source edits.
  for (const run of await softwareRuns()) if (run.status === "running") {
    run.status = "failed"; run.error = "WORKER_RESTARTED";
    run.messages.push({ id: (run.messages.at(-1)?.id ?? 0) + 1, role: "system", at: Date.now(), text: "Workerul a fost repornit. Verifică modificările deja aplicate înainte de a începe o nouă implementare." });
    await saveSoftwareRun(run);
  }
  console.log("[software] Worker pentru cerințe software pornit.");
  while (!stopping) {
    const run = (await softwareRuns()).filter((r) => r.status === "queued").at(-1);
    if (!run) { await new Promise((resolve) => setTimeout(resolve, 500)); continue; }
    if (await softwareStopRequested(run.id)) {
      run.status = "cancelled";
      run.messages.push({ id: (run.messages.at(-1)?.id ?? 0) + 1, role: "system", at: Date.now(), text: "Rularea a fost oprită înainte de începerea implementării." });
      await saveSoftwareRun(run); continue;
    }
    const controller = new AbortController(); active = controller;
    const timeout = setTimeout(() => controller.abort(), 20 * 60_000);
    let checking = false;
    const stopCheck = setInterval(() => {
      if (checking) return; checking = true;
      void softwareStopRequested(run.id).then((stop) => { if (stop) controller.abort(); }).catch(() => controller.abort()).finally(() => { checking = false; });
    }, 500);
    try {
      if (!(await claudeLoggedIn())) {
        run.status = "failed"; run.error = "CLAUDE_NOT_AUTHENTICATED";
        run.messages.push({ id: (run.messages.at(-1)?.id ?? 0) + 1, role: "system", at: Date.now(), text: "Autentifică-te în Claude Code, apoi pornește o nouă rulare." });
        await saveSoftwareRun(run);
      } else await implementRequirements(run, process.cwd(), controller, undefined, conversationContext((await softwareRuns()).filter((r) => r.createdAt < run.createdAt)));
    } catch (error) {
      run.status = controller.signal.aborted ? "cancelled" : "failed";
      run.error = error instanceof Error ? error.message.slice(0, 500) : "WORKER_FAILED";
      run.messages.push({ id: (run.messages.at(-1)?.id ?? 0) + 1, role: "system", at: Date.now(), text: `Rularea s-a încheiat: ${run.error}` });
      await saveSoftwareRun(run);
    } finally { clearTimeout(timeout); clearInterval(stopCheck); active = undefined; }
  }
} finally {
  clearInterval(heartbeat);
  await unlink(heartbeatPath).catch(() => undefined);
  await unlink(lockPath).catch(() => undefined);
}
