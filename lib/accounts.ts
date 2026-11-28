import { createHash, randomUUID } from "node:crypto";
import { PARTS_SITES } from "@/shared/service-auto/parts-search";
import { normalizeSupplierUrl } from "./supplier-site";
import { readPrivateJson, writePrivateJson } from "./store";
export interface Account {
  username: string;
  password: string;
  enabled: boolean;
  /** Changes on every save; scopes the saved browser session. */
  revision: string;
  /** Set after a failed login; cleared by saving the account again. */
  authRequired?: boolean;
  /** Custom catalog metadata, stored encrypted alongside its optional credentials. */
  site?: { name: string; url: string; category?: "dismantler" };
}
type Accounts = Record<string, Account | undefined>;
// One set of supplier accounts per computer, encrypted with the local queue key.
const load = async () =>
  (await readPrivateJson<Accounts>("accounts", "accounts")) ?? {};
const save = (accounts: Accounts) =>
  writePrivateJson("accounts", "accounts", accounts);
const isSite = (id: unknown): boolean =>
  PARTS_SITES.some((site) => site.id === id);
export async function getAccount(siteId: string) {
  return (await load())[siteId];
}
function sitesFor(accounts: Accounts) {
  return [
    ...PARTS_SITES.map((site) => ({ ...site, custom: false })),
    ...Object.entries(accounts).flatMap(([id, account]) =>
      id.startsWith("custom-") && account?.site ? [{ id, ...account.site, custom: true }] : [],
    ),
  ];
}
export async function supplierSites() {
  return sitesFor(await load());
}
/** Safe view for the UI: never includes the password. */
export async function accountViews() {
  const accounts = await load();
  return sitesFor(accounts).map((site) => {
    const account = accounts[site.id];
    return {
      siteId: site.id, name: site.name, url: site.url, custom: site.custom,
      category: "category" in site ? site.category : undefined,
      username: account?.username ?? "",
      configured: account !== undefined,
      enabled: account?.enabled ?? false,
      authRequired: account?.authRequired === true,
    };
  });
}
export async function readySites() {
  const accounts = await load();
  return sitesFor(accounts).filter((site) => {
    const account = accounts[site.id];
    return account?.enabled === true && account.authRequired !== true;
  }).map((site) => site.id);
}
export async function addSupplier(input: Record<string, unknown>) {
  const url = normalizeSupplierUrl(input.url);
  const username = input.username ?? "";
  const password = input.password ?? "";
  if (typeof username !== "string" || username.length > 250 ||
      typeof password !== "string" || password.length > 1000)
    throw new Error("INVALID_REQUEST");
  const accounts = await load();
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (sitesFor(accounts).some((site) => new URL(site.url).hostname.replace(/^www\./, "") === host))
    throw new Error("SUPPLIER_EXISTS");
  const siteId = `custom-${createHash("sha256").update(host).digest("hex").slice(0, 20)}`;
  accounts[siteId] = {
    username: username.trim(), password, enabled: true, revision: randomUUID(),
    site: { name: host, url, ...(input.category === "dismantler" ? { category: "dismantler" as const } : {}) },
  };
  await save(accounts);
  return siteId;
}
export async function saveAccount(input: Record<string, unknown>) {
  const { siteId, username, password, enabled } = input;
  const accounts = await load();
  const current = typeof siteId === "string" ? accounts[siteId] : undefined;
  const custom = typeof siteId === "string" && siteId.startsWith("custom-") && current?.site !== undefined;
  if (
    (!isSite(siteId) && !custom) ||
    typeof username !== "string" ||
    (!custom && username.trim() === "") ||
    username.length > 250 ||
    typeof password !== "string" ||
    password.length > 1000 ||
    typeof enabled !== "boolean"
  )
    throw new Error("INVALID_REQUEST");
  // Empty password keeps the stored one, but only for the same username.
  if (!custom && password === "" && current?.username !== username.trim())
    throw new Error("INVALID_REQUEST");
  accounts[siteId as string] = {
    ...(custom ? { site: current!.site } : {}),
    username: username.trim(),
    password: password === "" && current?.username === username.trim() ? current.password : password,
    enabled,
    revision: randomUUID(),
  };
  await save(accounts);
}
export async function deleteAccount(siteId: unknown) {
  const accounts = await load();
  if (typeof siteId !== "string" || (!isSite(siteId) && !(siteId.startsWith("custom-") && accounts[siteId]?.site)))
    throw new Error("INVALID_REQUEST");
  delete accounts[siteId];
  await save(accounts);
}
export async function markAuthRequired(siteId: string, revision: string) {
  const accounts = await load();
  const account = accounts[siteId];
  if (account?.revision !== revision) return;
  account.authRequired = true;
  await save(accounts);
}
/** Ids of dismantler (dezmembrări) suppliers. */
export async function dismantlerIds() {
  return (await supplierSites()).filter((s) => "category" in s && s.category === "dismantler").map((s) => s.id);
}
