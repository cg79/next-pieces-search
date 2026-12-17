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

const BASE_URL = "https://shop.materom.ro";

function getStorageStatePath(): string {
  return path.join(
    getPartsScraperDataDir(),
    "data",
    "parts-scraper",
    "materom-storage-state.json",
  );
}

let cachedPage: Page | null = null;

async function isLoggedOut(page: Page): Promise<boolean> {
  return (await page.locator('input[name="username"]').count()) > 0;
}

async function login(page: Page): Promise<void> {
  const { username, password } = supplierCredentials("materom");
  if (!username || !password) {
    throw new Error(
      "Missing MATEROM_USERNAME/MATEROM_PASSWORD environment variables",
    );
  }

  // Re-navigating restarts Cloudflare's check, so only load the page if the form is not there yet.
  if (!(await page.locator('input[name="username"]').count()))
    await page.goto(BASE_URL, { waitUntil: "networkidle", timeout: 30000 });
  await page.locator('input[name="username"]').first().waitFor({ timeout: 30000 });
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);

  // Ground truth on whether login actually succeeded, rather than
  // inferring it from generic network-idle timing (unreliable — this app
  // keeps a persistent Pusher/broadcasting WebSocket open, which can
  // make "networkidle" resolve inconsistently around the login redirect).
  const loginResponsePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/login") && res.request().method() === "POST",
    { timeout: 30000 },
  );
  loginResponsePromise.catch(() => undefined);

  await page.click('button[type="submit"]');
  const loginResponse = await loginResponsePromise;
  const loginJson = (await loginResponse.json().catch(() => null)) as {
    success?: boolean;
  } | null;

  if (loginJson?.success !== true) {
    throw new Error(
      `materom login failed — /api/login responded: ${JSON.stringify(loginJson)}`,
    );
  }

  // Give the SPA a moment to redirect away from the login form.
  await page
    .locator('input[name="username"]')
    .first()
    .waitFor({ state: "detached", timeout: 15000 })
    .catch(() => undefined);

  if (await isLoggedOut(page)) {
    throw new Error(
      `materom login failed — login form still visible after submit (url: ${page.url()})`,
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

  await page.goto(BASE_URL, {
    waitUntil: "networkidle",
    timeout: 30000,
  });

  if (await isLoggedOut(page)) {
    await login(page);
  }

  await persistStorageState(context);
  return page;
}

async function getAuthenticatedPage(): Promise<Page> {
  if (isHostedSearch())
    return hostedPage("materom", async (page) => {
      await page.goto(BASE_URL, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
      await page
        .locator('input[name="username"], input[placeholder*="Cau"]')
        .first()
        .waitFor({ state: "visible", timeout: 30000 });
      await ensureAuthenticated(page);
    });
  if (!cachedPage || cachedPage.isClosed()) {
    cachedPage = await createPage();
  }
  return cachedPage;
}

async function ensureAuthenticated(page: Page): Promise<void> {
  if (await isLoggedOut(page)) {
    await login(page);
    await persistStorageState(page.context());
  }
}

export { login, getAuthenticatedPage, ensureAuthenticated, BASE_URL };
