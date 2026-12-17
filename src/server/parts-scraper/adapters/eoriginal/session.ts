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

const BASE_URL = "https://www3.eoriginal.ro";
const DEVICE_NAME = "Automodus Scraper Bot";

function getStorageStatePath(): string {
  return path.join(
    getPartsScraperDataDir(),
    "data",
    "parts-scraper",
    "eoriginal-storage-state.json",
  );
}

let cachedPage: Page | null = null;

async function login(page: Page): Promise<void> {
  const { username, password } = supplierCredentials("eoriginal");
  if (!username || !password) {
    throw new Error(
      "Missing EORIGINAL_USERNAME/EORIGINAL_PASSWORD environment variables",
    );
  }

  await page.goto(`${BASE_URL}/login`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  // reCAPTCHA cannot be solved automatically: fail fast so the operator signs in instead.
  const captcha = await page.locator('iframe[src*="recaptcha"]').first()
    .waitFor({ state: "attached", timeout: 5000 }).then(() => true, () => false);
  if (captcha)
    throw new Error("eoriginal login needs a reCAPTCHA — operator sign-in required");
  await page.fill('input[name="username"]', username);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  // The login is an SPA: networkidle fires while the spinner is still on /login.
  await page
    .waitForURL((url) => !url.href.includes("login"), { timeout: 20000 })
    .catch(() => undefined);
  await page
    .waitForLoadState("networkidle", { timeout: 30000 })
    .catch(() => undefined);

  if (page.url().includes("check-device")) {
    await page.waitForSelector('input[name="deviceName"]', { timeout: 15000 });
    await page.fill('input[name="deviceName"]', DEVICE_NAME);
    await page.click('button:has-text("SALVARE")');
    await page
      .waitForLoadState("networkidle", { timeout: 30000 })
      .catch(() => undefined);
  }

  if (page.url().includes("login")) {
    throw new Error(
      `eoriginal login failed — still on login page after submit (url: ${page.url()})`,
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

  await page.goto(`${BASE_URL}/#/`, {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });

  if (page.url().includes("login") || page.url().includes("check-device")) {
    await login(page);
  }

  await persistStorageState(context);
  return page;
}

async function getAuthenticatedPage(): Promise<Page> {
  if (isHostedSearch())
    return hostedPage("eoriginal", async (page) => {
      await page.goto(`${BASE_URL}/#/`, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
      await ensureAuthenticated(page);
    });
  if (!cachedPage || cachedPage.isClosed()) {
    cachedPage = await createPage();
  }
  return cachedPage;
}

async function ensureAuthenticated(page: Page): Promise<void> {
  if (page.url().includes("login") || page.url().includes("check-device")) {
    await login(page);
    await persistStorageState(page.context());
  }
}

export { login, getAuthenticatedPage, ensureAuthenticated, BASE_URL };
