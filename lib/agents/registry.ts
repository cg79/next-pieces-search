import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "../store";

// Registry of the agents the operator can use. Claude is built in (Agent SDK, restricted tools).
// Other agents are local CLIs started WITHOUT a shell, with a command the operator configured.
export type AgentPurpose = "implementation" | "browser";
export const PURPOSES: AgentPurpose[] = ["implementation", "browser"];
export const CLAUDE_ID = "claude";
export const MAX_AGENTS = 8;
export interface CliAgent {
  id: string;
  label: string;
  command: string;
  /** Arguments passed as-is. `{prompt}` is replaced by the prompt; without it the prompt goes to stdin. */
  args: string[];
  /** Names of environment variables forwarded to the CLI (for example its own API key). */
  envNames: string[];
}
export interface AgentSettings {
  agents: CliAgent[];
  selected: Record<AgentPurpose, string>;
}
export type ResolvedAgent = { kind: "claude" } | { kind: "cli"; agent: CliAgent };

const COMMAND = /^(?:[A-Za-z0-9._-]{1,64}|\/[^\0\r\n]{1,300}|[A-Za-z]:\\[^\0\r\n"<>|?*]{1,300})$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]{0,63}$/;
const ID = /^[a-z0-9-]{1,48}$/;
const fail = () => new Error("INVALID_AGENT");

export function cliAgent(input: unknown, id: string): CliAgent {
  if (!input || typeof input !== "object" || !ID.test(id) || id === CLAUDE_ID) throw fail();
  const value = input as Record<string, unknown>;
  const label = typeof value.label === "string" ? value.label.trim() : "";
  const command = typeof value.command === "string" ? value.command.trim() : "";
  if (!label || label.length > 40 || /[\0\r\n]/.test(label)) throw fail();
  if (!COMMAND.test(command) || command.split(/[\\/]/).includes("..")) throw fail();
  const args = value.args ?? [];
  if (!Array.isArray(args) || args.length > 24 || args.some((a) => typeof a !== "string" || a.length > 500 || a.includes("\0"))) throw fail();
  const envNames = value.envNames ?? [];
  if (!Array.isArray(envNames) || envNames.length > 12 || envNames.some((n) => typeof n !== "string" || !ENV_NAME.test(n))) throw fail();
  return { id, label, command, args: args as string[], envNames: [...new Set(envNames as string[])] };
}

const file = () => path.join(dataDir, "agents.json");
const defaults = (): AgentSettings => ({ agents: [], selected: { implementation: CLAUDE_ID, browser: CLAUDE_ID } });

function normalize(raw: unknown): AgentSettings {
  const result = defaults();
  if (!raw || typeof raw !== "object") return result;
  const value = raw as { agents?: unknown; selected?: Record<string, unknown> };
  for (const item of Array.isArray(value.agents) ? value.agents.slice(0, MAX_AGENTS) : []) {
    try {
      const agent = cliAgent(item, String((item as { id?: unknown })?.id));
      if (!result.agents.some((a) => a.id === agent.id)) result.agents.push(agent);
    } catch { /* Ignore invalid entries instead of running them. */ }
  }
  for (const purpose of PURPOSES) {
    const id = value.selected?.[purpose];
    if (typeof id === "string" && result.agents.some((a) => a.id === id)) result.selected[purpose] = id;
  }
  return result;
}

export async function agentSettings(): Promise<AgentSettings> {
  try { return normalize(JSON.parse(await readFile(file(), "utf8"))); }
  catch { return defaults(); }
}

async function save(settings: AgentSettings) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const temporary = `${file()}.${randomBytes(8).toString("hex")}.tmp`;
  await writeFile(temporary, JSON.stringify(settings, null, 2), { flag: "wx", mode: 0o600 });
  await rename(temporary, file());
}

// One change at a time, so two quick requests cannot overwrite each other.
let queue: Promise<unknown> = Promise.resolve();
function change<T>(work: (settings: AgentSettings) => T | Promise<T>): Promise<T> {
  const next = queue.catch(() => undefined).then(async () => {
    const settings = await agentSettings();
    const result = await work(settings);
    await save(settings);
    return result;
  });
  queue = next;
  return next;
}

const slug = (label: string) => label.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "agent";

export const addAgent = (input: unknown) => change((settings) => {
  if (settings.agents.length >= MAX_AGENTS) throw new Error("AGENT_LIMIT");
  const label = typeof (input as { label?: unknown })?.label === "string" ? (input as { label: string }).label : "";
  const agent = cliAgent(input, `${slug(label)}-${randomBytes(3).toString("hex")}`);
  settings.agents.push(agent);
  return agent;
});

export const removeAgent = (id: unknown) => change((settings) => {
  if (typeof id !== "string" || !settings.agents.some((a) => a.id === id)) throw fail();
  settings.agents = settings.agents.filter((a) => a.id !== id);
  for (const purpose of PURPOSES) if (settings.selected[purpose] === id) settings.selected[purpose] = CLAUDE_ID;
});

export const selectAgent = (purpose: unknown, id: unknown) => change((settings) => {
  if (!PURPOSES.includes(purpose as AgentPurpose) || typeof id !== "string") throw fail();
  if (id !== CLAUDE_ID && !settings.agents.some((a) => a.id === id)) throw fail();
  settings.selected[purpose as AgentPurpose] = id;
});

export function resolveAgent(settings: AgentSettings, purpose: AgentPurpose): ResolvedAgent {
  const agent = settings.agents.find((a) => a.id === settings.selected[purpose]);
  return agent ? { kind: "cli", agent } : { kind: "claude" };
}
export async function selectedAgent(purpose: AgentPurpose): Promise<ResolvedAgent> {
  return resolveAgent(await agentSettings(), purpose);
}
