import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const dir = path.join(process.cwd(), "skills");
export const skillName = /^[a-z0-9][a-z0-9-]{0,63}$/;
export async function listSkills() {
  await mkdir(dir, { recursive: true });
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  return Promise.all(files.map(async (f) => ({ name: f.slice(0, -3), content: await readFile(path.join(dir, f), "utf8") })));
}
export async function saveSkill(name: string, content: string) {
  if (!skillName.test(name) || content.length > 100_000) throw new Error("INVALID_REQUEST");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${name}.md`), content);
}
