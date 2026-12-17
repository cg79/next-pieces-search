import {
  hostedPage,
  isHostedSearch,
  supplierCredentials,
} from "../../hosted/browser-scope";
import type { BrowserContext, Page } from "@playwright/test";
import { chromium } from "@playwright/test";
import fs from "fs";
import path from "path";
import { getPartsScraperDataDir } from "@/server/parts-scraper/data-dir";

const LOGIN_URL = "https://www.webcat-solutions.com/ro/portal/";

function getStorageStatePath(): string {
  return path.join(
    getPartsScraperDataDir(),
    "data",
    "parts-scraper",
    "webcat-storage-state.json",
  );
}

let cachedPage: Page | null = null;

async function isAuthenticated(page: Page): Promise<boolean> {
  return (await page.locator("#tp_articlesearch_txt_art_direkt").count()) > 0;
}

async function login(page: Page): Promise<void> {
  const { username, password } = supplierCredentials("webcat");
  if (!username || !password) {
    throw new Error(
      "Missing WEBCAT_USERNAME/WEBCAT_PASSWORD environment variables",
    );
  }

  // The catalog itself lives on a different domain (carparts-cat.com),
  // reached only via this login page's redirect chain — its URL contains
  // opaque per-session tokens, so it must never be hardcoded/reused.
  await page.goto(LOGIN_URL, { waitUntil: "networkidle", timeout: 30000 });

  const acceptCookiesButton = page.locator(
    "#bs-gdpr-cookies-modal-accept-all-btn",
  );
  if (await acceptCookiesButton.count()) {
    await acceptCookiesButton.click();
  }

  await page.fill('input[name="txtUser"]', username);
  await page.fill('input[name="txtPassword"]', password);
  await page.click('input[name="btnLogin"]');
  await page
    .waitForLoadState("networkidle", { timeout: 30000 })
    .catch(() => undefined);

  // The catalog domain sits behind Cloudflare's check; give it time to finish.
  await page.locator("#tp_articlesearch_txt_art_direkt").waitFor({ state: "attached", timeout: 30000 }).catch(() => undefined);
  if (!(await isAuthenticated(page))) {
    throw new Error(
      `webcat login failed — search form not found after login (url: ${page.url()})`,
    );
  }
}

async function persistStorageState(context: BrowserContext): Promise<void> {
  if (isHostedSearch()) return;
  const storageStatePath = getStorageStatePath();
  fs.mkdirSync(path.dirname(storageStatePath), { recursive: true });
  await context.storageState({ path: storageStatePath });
}

async function createPage(): Promise<Page> {
  const browser = await chromium.launch({ headless: true });
  const storageStatePath = getStorageStatePath();
  const hasStoredSession = fs.existsSync(storageStatePath);
  const context = await browser.newContext(
    hasStoredSession ? { storageState: storageStatePath } : {},
  );
  const page = await context.newPage();

  // Reusing stored cookies does not skip the login form here (confirmed
  // during investigation — this app pre-fills but still requires an
  // explicit submit), so a full login always runs on page creation.
  await login(page);
  await persistStorageState(context);
  return page;
}

async function getAuthenticatedPage(): Promise<Page> {
  if (isHostedSearch()) return hostedPage("webcat", login);
  if (!cachedPage || cachedPage.isClosed()) {
    cachedPage = await createPage();
  }
  return cachedPage;
}

async function ensureAuthenticated(page: Page): Promise<void> {
  if (!(await isAuthenticated(page))) {
    await login(page);
    await persistStorageState(page.context());
  }
}

export { login, getAuthenticatedPage, ensureAuthenticated, LOGIN_URL };
