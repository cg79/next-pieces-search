// Runs before `npm run dev/start`: stops workers left over from a previous run (Windows/macOS/Linux).
// ponytail: trusts the pid file; a reused pid could hit an unrelated process. Add a name check if it ever happens.
import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const dir = path.resolve(process.env.PARTS_LOCAL_DATA_DIR ?? path.join(process.cwd(), ".local"));

for (const name of ["worker.pid", "software-worker.pid"]) {
  const file = path.join(dir, name);
  let pid;
  try { pid = Number(readFileSync(file, "utf8")); } catch { continue; }
  try {
    if (pid > 0 && pid !== process.pid) { process.kill(pid); console.log(`[stop-workers] oprit ${name} (${pid})`); }
  } catch { /* already dead */ }
  rmSync(file, { force: true });
}
