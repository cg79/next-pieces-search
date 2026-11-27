import { spawn } from "node:child_process";
import type { CliAgent } from "./registry";

const BASE_ENV = ["PATH", "HOME", "USER", "SHELL", "TMPDIR", "LANG", "LC_ALL", "TERM", "SystemRoot", "USERPROFILE", "APPDATA"];

/** The CLI gets a small environment plus only the variables the operator listed for it. */
export function cliEnv(agent: CliAgent, source: Record<string, string | undefined> = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of [...BASE_ENV, ...agent.envNames]) {
    const value = source[key];
    if (value !== undefined) env[key] = value;
  }
  return env;
}

export function cliInvocation(agent: CliAgent, prompt: string) {
  const inline = agent.args.some((arg) => arg.includes("{prompt}"));
  return {
    args: agent.args.map((arg) => arg.split("{prompt}").join(prompt)),
    stdin: inline ? undefined : prompt,
  };
}

export interface CliRunOptions {
  cwd: string;
  signal: AbortSignal;
  timeoutMs: number;
  maxOutput?: number;
}

/** Runs the CLI without a shell and returns its standard output. */
export function runCli(agent: CliAgent, prompt: string, options: CliRunOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    if (options.signal.aborted) return reject(new Error("AGENT_ABORTED"));
    const { args, stdin } = cliInvocation(agent, prompt);
    const limit = options.maxOutput ?? 200_000;
    let output = "";
    let errors = "";
    let finished = false;
    let timedOut = false;
    let killer: ReturnType<typeof setTimeout> | undefined;
    const child = spawn(agent.command, args, { cwd: options.cwd, env: cliEnv(agent) as NodeJS.ProcessEnv, shell: false, stdio: ["pipe", "pipe", "pipe"] });
    const stop = () => {
      child.kill("SIGTERM");
      killer ??= setTimeout(() => child.kill("SIGKILL"), 3000);
    };
    const onAbort = () => stop();
    const timer = setTimeout(() => { timedOut = true; stop(); }, options.timeoutMs);
    const end = (done: () => void) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      clearTimeout(killer);
      options.signal.removeEventListener("abort", onAbort);
      done();
    };
    options.signal.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => { output = (output + chunk.toString("utf8")).slice(-limit); });
    child.stderr.on("data", (chunk: Buffer) => { errors = (errors + chunk.toString("utf8")).slice(-4000); });
    child.stdin.on("error", () => undefined);
    child.stdin.end(stdin ?? "");
    child.on("error", (error: NodeJS.ErrnoException) =>
      end(() => reject(new Error(error.code === "ENOENT" ? "AGENT_COMMAND_NOT_FOUND" : "AGENT_START_FAILED"))));
    child.on("close", (code) =>
      end(() => {
        if (options.signal.aborted) return reject(new Error("AGENT_ABORTED"));
        if (timedOut) return reject(new Error("AGENT_TIMEOUT"));
        if (code !== 0) return reject(new Error(`AGENT_EXIT_${code}: ${errors.trim().slice(-300)}`));
        resolve(output);
      }));
  });
}
