import { randomUUID } from "node:crypto";
import {
  PARTS_SITES,
  type PartsSiteId,
} from "@/shared/service-auto/parts-search";
import { readPrivateJson, writePrivateJson } from "./store";
export interface Account {
  username: string;
  password: string;
  enabled: boolean;
  /** Changes on every save; scopes the saved browser session. */
  revision: string;
  /** Set after a failed login; cleared by saving the account again. */
  authRequired?: boolean;
}
type Accounts = Partial<Record<PartsSiteId, Account>>;
// One set of supplier accounts per computer, encrypted with the local queue key.
const load = async () =>
  (await readPrivateJson<Accounts>("accounts", "accounts")) ?? {};
const save = (accounts: Accounts) =>
  writePrivateJson("accounts", "accounts", accounts);
const isSite = (id: unknown): id is PartsSiteId =>
  PARTS_SITES.some((site) => site.id === id);
export async function getAccount(siteId: PartsSiteId) {
  return (await load())[siteId];
}
/** Safe view for the UI: never includes the password. */
export async function accountViews() {
  const accounts = await load();
  return PARTS_SITES.map((site) => {
    const account = accounts[site.id];
    return {
      siteId: site.id,
      name: site.name,
      username: account?.username ?? "",
      configured: account !== undefined,
      enabled: account?.enabled ?? false,
      authRequired: account?.authRequired === true,
    };
  });
}
export async function readySites() {
  const accounts = await load();
  return PARTS_SITES.map((site) => site.id).filter((id) => {
    const account = accounts[id];
    return account?.enabled === true && account.authRequired !== true;
  });
}
export async function saveAccount(input: Record<string, unknown>) {
  const { siteId, username, password, enabled } = input;
  if (
    !isSite(siteId) ||
    typeof username !== "string" ||
    username.trim() === "" ||
    username.length > 250 ||
    typeof password !== "string" ||
    password.length > 1000 ||
    typeof enabled !== "boolean"
  )
    throw new Error("INVALID_REQUEST");
  const accounts = await load();
  const current = accounts[siteId];
  // Empty password keeps the stored one, but only for the same username.
  if (password === "" && current?.username !== username.trim())
    throw new Error("INVALID_REQUEST");
  accounts[siteId] = {
    username: username.trim(),
    password: password === "" ? current!.password : password,
    enabled,
    revision: randomUUID(),
  };
  await save(accounts);
}
export async function deleteAccount(siteId: unknown) {
  if (!isSite(siteId)) throw new Error("INVALID_REQUEST");
  const accounts = await load();
  delete accounts[siteId];
  await save(accounts);
}
export async function markAuthRequired(siteId: PartsSiteId, revision: string) {
  const accounts = await load();
  const account = accounts[siteId];
  if (account?.revision !== revision) return;
  account.authRequired = true;
  await save(accounts);
}
