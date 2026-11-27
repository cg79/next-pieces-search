import { runCli } from "./cli-runner";
import type { CliAgent } from "./registry";

const SYSTEM = `Ești agentul de implementare pentru aplicația locală de căutare piese a unui service auto. Comunică în română, clar și concret. Implementează cerințele de mai jos în proiectul din directorul curent, păstrând modificările existente.
Citește AGENTS.md și documentația locală Next.js din node_modules/next/dist/docs înainte de a scrie cod. Nu accesa alte proiecte, credențiale sau fișiere private (.local). Nu accesa conturi de furnizori, nu cumpăra, nu publica, nu instala dependențe și nu executa operațiuni Git. Nu modifica fișierele din lib/software, app/api/software, lib/store.ts, lib/session-store.ts, lib/authentication.ts, lib/accounts.ts, software-worker.ts și app/software-requirements.tsx. Nu rescrie proiectul în întregime. Rulează verificările relevante și spune ce ai verificat și ce nu.`;
const TIMEOUT_MS = 20 * 60_000;

/** Runs an external CLI agent on the requirements; the caller runs the final type check. */
export async function implementWithCli(
  agent: CliAgent,
  requirements: string,
  root: string,
  signal: AbortSignal,
  append: (role: "assistant" | "system", text: string) => Promise<void>,
) {
  await append("system", `${agent.label} rulează ca program local, cu propriile unelte. Limitele agentului Claude (doar uneltele aplicației, copii de siguranță, fișiere protejate) NU se aplică și fișierele modificate nu sunt urmărite aici. Verifică modificările înainte să le păstrezi.`);
  const output = (await runCli(agent, `${SYSTEM}\n\nCerințe:\n${requirements}`, { cwd: root, signal, timeoutMs: TIMEOUT_MS })).trim();
  await append("assistant", output || `${agent.label} s-a încheiat fără mesaj.`);
}
