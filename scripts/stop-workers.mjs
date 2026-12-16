// Runs before dev/start. Do not interrupt a running server, and wait for orphan workers to stop.
import { readFile, rm } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import nextEnv from "@next/env";

export function portInUse(port = 3050) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(1000);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", (error) => {
      socket.destroy();
      if (error.code === "ECONNREFUSED") resolve(false);
      else reject(error);
    });
    socket.once("timeout", () => { socket.destroy(); reject(new Error("Nu se poate verifica portul local.")); });
  });
}

export async function stopWorkers(dir, { timeoutMs = 10_000 } = {}) {
  for (const name of ["worker.pid", "software-worker.pid"]) {
    const file = path.join(dir, name);
    let raw;
    try { raw = await readFile(file, "utf8"); }
    catch (error) { if (error.code === "ENOENT") continue; throw error; }
    const pid = Number(raw);
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) {
      throw new Error(`Fișier PID invalid: ${name}. Workerul nu a fost oprit.`);
    }
    const alive = () => {
      try { process.kill(pid, 0); return true; }
      catch (error) { if (error.code === "ESRCH") return false; throw error; }
    };
    if (alive()) {
      try { process.kill(pid, "SIGTERM"); }
      catch (error) { if (error.code !== "ESRCH") throw error; }
      const deadline = Date.now() + timeoutMs;
      while (alive()) {
        if (Date.now() >= deadline) throw new Error(`${name} nu s-a oprit. Pornirea a fost anulată pentru a evita doi workeri simultan.`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      console.log(`[stop-workers] oprit ${name} (${pid})`);
    }
    // The old worker normally removes its own lock. Never remove a replacement's PID file.
    try { if (await readFile(file, "utf8") === raw) await rm(file); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
}

export async function prepareStart(dir, occupied = portInUse) {
  // Previously stopping a worker made concurrently terminate its Next server too.
  if (await occupied()) throw new Error("Portul 3050 este deja folosit. Dacă aplicația rulează, deschide http://127.0.0.1:3050 sau oprește pornirea veche cu Ctrl+C înainte de repornire. Workerii existenți nu au fost opriți.");
  await stopWorkers(dir);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  nextEnv.loadEnvConfig(process.cwd());
  const dir = path.resolve(process.env.PARTS_LOCAL_DATA_DIR ?? path.join(process.cwd(), ".local"));
  try { await prepareStart(dir); }
  catch (error) { console.error(`[stop-workers] ${error.message}`); process.exitCode = 1; }
}
