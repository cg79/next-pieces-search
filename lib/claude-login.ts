import { execFile } from "node:child_process";
import { promisify } from "node:util";
// True when the `claude` CLI is signed in (`claude auth login`). Never reads the credentials.
export async function claudeLoggedIn() {
  try {
    const { stdout } = await promisify(execFile)("claude", ["auth", "status"], {
      timeout: 10_000,
    });
    return (JSON.parse(stdout) as { loggedIn?: boolean }).loggedIn === true;
  } catch {
    return false;
  }
}
