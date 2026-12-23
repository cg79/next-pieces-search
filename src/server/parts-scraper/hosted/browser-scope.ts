import { execFile } from "node:child_process";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { isCustomSupplierUrl } from "../../../../lib/supplier-site";
import type { SavedSession } from "../../../../lib/session-store";
export type BrowserState = Awaited<ReturnType<BrowserContext["storageState"]>>;
interface BrowserScope {
  siteId: string;
  supplierUrl?: string;
  username: string;
  password: string;
  browser?: Browser;
  page?: Page;
  stopped: boolean;
  /** Attached to the operator's own Chrome: never close its tabs, never read its cookies. */
  attached?: boolean;
}
interface BrowserOptions {
  siteId: string;
  supplierUrl?: string;
  username: string;
  password: string;
  savedSession?: SavedSession;
  /** Show browser navigation when the operator requested the AI agent. */
  visible?: boolean;
  onAuthentication: (
    deadline: number,
    signal: AbortSignal,
    invalid: boolean,
  ) => Promise<void>;
  onReady: () => Promise<void>;
  onSession: (session: Omit<SavedSession, "expiresAt">) => Promise<void>;
  /** Optional automatic sign-in with the stored credentials, tried before waiting for the operator. */
  login?: (page: Page) => Promise<void>;
  /** Loopback DevTools URL of the operator's Chrome (e.g. http://127.0.0.1:9222). */
  cdpUrl?: string;
  onNotice?: (message: string) => Promise<void>;
}
const AUTO_LOGIN_COOLDOWN_MS = 10 * 60_000;
const autoLoginAt = new Map<string, number>();
export const AUTHENTICATION_TIMEOUT_MS = 5 * 60_000;
const providers: Record<string, { entry: string; catalog: string }> = {
  eoriginal: {
    entry: "https://www3.eoriginal.ro/#/",
    catalog: 'input[placeholder*="Cauta"]',
  },
  materom: {
    entry: "https://shop.materom.ro",
    catalog: 'input[placeholder*="Cau"]',
  },
  webcat: {
    entry: "https://www.webcat-solutions.com/ro/portal/",
    catalog: "#tp_articlesearch_txt_art_direkt",
  },
};
export function isAllowedSupplierUrl(
  siteId: string,
  value: string,
  supplierUrl?: string,
): boolean {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      (url.port !== "" && url.port !== "443")
    )
      return false;
    if (siteId === "eoriginal") return url.hostname === "www3.eoriginal.ro";
    if (siteId === "materom") return url.hostname === "shop.materom.ro";
    if (siteId !== "webcat")
      return siteId.startsWith("custom-") && !!supplierUrl && isCustomSupplierUrl(value, supplierUrl);
    return (
      url.hostname === "www.webcat-solutions.com" ||
      url.hostname === "carparts-cat.com" ||
      url.hostname.endsWith(".carparts-cat.com")
    );
  } catch {
    return false;
  }
}
export async function catalogReady(
  page: Page,
  siteId: string,
  timeout = 1500,
  supplierUrl?: string,
): Promise<boolean> {
  if (
    page.isClosed() ||
    !isAllowedSupplierUrl(siteId, page.url(), supplierUrl) ||
    /\/(login|signin|sign-in|check-device)(?:[/.?#]|$)/i.test(new URL(page.url()).pathname)
  )
    return false;
  try {
    await page
      .locator(providers[siteId]?.catalog ?? "body")
      .first()
      .waitFor({ state: "visible", timeout });
    return !(await page.locator('input[type="password"]').first().isVisible());
  } catch {
    return false;
  }
}
// Bring the sign-in tab to the front; on macOS also raise the Chrome app itself.
async function raiseWindow(page: Page, attached: boolean) {
  await page.bringToFront?.().catch(() => undefined);
  if (attached && process.platform === "darwin")
    execFile("open", ["-a", "Google Chrome"], () => undefined);
}
const scopes = new AsyncLocalStorage<BrowserScope>();
export const isHostedSearch = () => scopes.getStore() !== undefined;
export function supplierCredentials(siteId: string) {
  const scope = scopes.getStore();
  if (!scope || scope.siteId !== siteId || scope.stopped)
    throw new Error("SEARCH_ABORTED");
  return { username: scope.username, password: scope.password };
}
export async function hostedPage(
  siteId: string,
  _login: (page: Page) => Promise<void>,
): Promise<Page> {
  const scope = scopes.getStore();
  if (
    !scope ||
    scope.siteId !== siteId ||
    scope.stopped ||
    !scope.page ||
    scope.page.isClosed()
  )
    throw new Error("SEARCH_ABORTED");
  // Authentication and search always use this exact page/context. Adapters must not
  // create a separate browser or repeat their login after the operator signed in.
  return scope.page;
}
async function createPage(
  scope: BrowserScope,
  headless: boolean,
  saved: SavedSession | undefined,
  launch: typeof chromium.launch,
) {
  const browser = await launch({ headless, timeout: 30_000 });
  scope.browser = browser;
  if (scope.stopped) {
    await browser.close();
    throw new Error("SEARCH_ABORTED");
  }
  const context = await browser.newContext({
    acceptDownloads: false,
    ...(saved ? { storageState: saved.storageState } : {}),
  });
  context.setDefaultTimeout(15_000);
  if (saved && isAllowedSupplierUrl(scope.siteId, saved.entryUrl, scope.supplierUrl)) {
    await context.addInitScript(
      ({ origin, values }) => {
        if (location.origin === origin)
          for (const [key, value] of Object.entries(values))
            sessionStorage.setItem(key, value);
      },
      { origin: new URL(saved.entryUrl).origin, values: saved.sessionStorage },
    );
  }
  // Block navigations away from the supplier, including frames and popup pages.
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (
      request.isNavigationRequest() &&
      !isAllowedSupplierUrl(scope.siteId, request.url(), scope.supplierUrl) &&
      // Cloudflare's "verify you are not a bot" frame; without it suppliers behind it never load.
      new URL(request.url()).hostname !== "challenges.cloudflare.com"
    )
      await route.abort();
    else await route.continue();
  });
  const page = await context.newPage();
  scope.page = page;
  page.on("popup", (popup) => {
    // Supplier login may open the catalog in a new tab. Navigation policy above
    // still prevents leaving the supplier domains.
    if (!isAllowedSupplierUrl(scope.siteId, popup.url(), scope.supplierUrl) && popup.url() !== "about:blank")
      void popup.close().catch(() => undefined);
  });
  return page;
}
const LOOPBACK = ["127.0.0.1", "localhost", "[::1]"];
/**
 * Attach to the operator's running Chrome and reuse its open supplier tab (or open one in
 * the same profile), so the existing login is used. Returns false when Chrome is not
 * reachable, so the caller falls back to its own browser.
 */
async function attachToOperatorChrome(
  scope: BrowserScope,
  cdpUrl: string,
  connect: typeof chromium.connectOverCDP,
  notice: (message: string) => Promise<void>,
): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(cdpUrl);
  } catch {
    url = new URL("http://invalid.invalid");
  }
  if (url.protocol !== "http:" || !LOOPBACK.includes(url.hostname)) {
    await notice(
      "PARTS_CDP_URL ignorat: doar adrese loopback (127.0.0.1) sunt permise.",
    );
    return false;
  }
  let browser: Browser;
  try {
    browser = await connect(cdpUrl, { timeout: 5_000 });
  } catch {
    await notice(
      "Chrome-ul cu port de debugging nu răspunde; folosesc un browser separat.",
    );
    return false;
  }
  const context = browser.contexts()[0];
  if (!context) {
    await browser.close().catch(() => undefined);
    await notice(
      "Chrome-ul conectat nu are un profil deschis; folosesc un browser separat.",
    );
    return false;
  }
  scope.browser = browser;
  scope.attached = true;
  const candidates = context.pages().filter(
    (page) => isAllowedSupplierUrl(scope.siteId, page.url(), scope.supplierUrl),
  );
  // Prefer the actual catalog over an older login/portal tab.
  let existing: Page | undefined;
  for (const page of candidates) {
    if (await catalogReady(page, scope.siteId, 500, scope.supplierUrl)) {
      existing = page;
      break;
    }
  }
  existing ??= candidates[0];
  scope.page = existing ?? (await context.newPage());
  await notice(
    existing
      ? "Folosesc tab-ul deja deschis al furnizorului din Chrome."
      : "Deschid un tab nou al furnizorului în Chrome-ul tău.",
  );
  return true;
}
async function snapshot(
  scope: BrowserScope,
): Promise<Omit<SavedSession, "expiresAt">> {
  const page = scope.page!;
  return {
    entryUrl: page.url(),
    storageState: await page.context().storageState({ indexedDB: true }),
    sessionStorage: await page.evaluate(() =>
      Object.fromEntries(Object.entries(sessionStorage)),
    ),
  };
}
export async function withHostedBrowser<T>(
  options: BrowserOptions,
  signal: AbortSignal,
  operation: () => Promise<T>,
  launch: typeof chromium.launch = chromium.launch.bind(chromium),
  connect: typeof chromium.connectOverCDP = chromium.connectOverCDP.bind(
    chromium,
  ),
): Promise<T> {
  const scope: BrowserScope = {
    siteId: options.siteId,
    supplierUrl: options.supplierUrl,
    username: options.username,
    password: options.password,
    stopped: false,
  };
  let abortReject: (reason: Error) => void = () => undefined;
  const aborted = new Promise<never>((_, reject) => {
    abortReject = reject;
  });
  const stop = () => {
    scope.stopped = true;
    void scope.browser?.close().catch(() => undefined);
    abortReject(new Error("SEARCH_ABORTED"));
  };
  signal.addEventListener("abort", stop, { once: true });
  let work: Promise<T> | undefined;
  let authenticationTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (signal.aborted) throw new Error("SEARCH_ABORTED");
    work = scopes.run(scope, async () => {
      const saved =
        options.savedSession &&
        options.savedSession.expiresAt > Date.now() &&
        isAllowedSupplierUrl(scope.siteId, options.savedSession.entryUrl, scope.supplierUrl)
          ? options.savedSession
          : undefined;
      let ready = false;
      if (
        options.cdpUrl &&
        (await attachToOperatorChrome(
          scope,
          options.cdpUrl,
          connect,
          options.onNotice ?? (async () => undefined),
        ))
      ) {
        const page = scope.page!;
        try {
          ready = await catalogReady(page, scope.siteId, 500, scope.supplierUrl);
          if (!ready) {
            await page.goto(providers[scope.siteId]?.entry ?? scope.supplierUrl!, {
              waitUntil: "domcontentloaded",
              timeout: 30_000,
            });
            ready = await catalogReady(page, scope.siteId, 15_000, scope.supplierUrl);
          }
        } catch {
          if (scope.stopped) throw new Error("SEARCH_ABORTED");
        }
      } else if (saved) {
        const page = await createPage(scope, options.visible !== true, saved, launch);
        try {
          await page.goto(saved.entryUrl, {
            waitUntil: "domcontentloaded",
            timeout: 30_000,
          });
          ready = await catalogReady(page, scope.siteId, 15_000, scope.supplierUrl);
        } catch {
          if (scope.stopped) throw new Error("SEARCH_ABORTED");
        }
      }
      if (!ready) {
        let page: Page;
        if (scope.attached) {
          // The operator signs in on their own tab; it is already on the supplier entry.
          page = scope.page!;
        } else {
          await scope.browser?.close();
          if (scope.stopped) throw new Error("SEARCH_ABORTED");
          page = await createPage(scope, false, undefined, launch);
          await page.goto(providers[scope.siteId]?.entry ?? scope.supplierUrl!, {
            waitUntil: "domcontentloaded",
            timeout: 30_000,
          });
        }
        ready = await catalogReady(page, scope.siteId, 1500, scope.supplierUrl);
        // One automatic attempt per supplier per 10 minutes: suppliers lock accounts out after
        // repeated sign-ins ("Prea multe încercări"), and a failed attempt would otherwise repeat for every piece.
        const lastAttempt = autoLoginAt.get(scope.siteId) ?? 0;
        if (!ready && !scope.attached && options.login && scope.username && scope.password && Date.now() - lastAttempt > AUTO_LOGIN_COOLDOWN_MS) {
          autoLoginAt.set(scope.siteId, Date.now());
          // Try the stored credentials first; the operator wait below is the fallback
          // (captcha, device check, wrong password, custom suppliers without an adapter).
          try {
            await options.login(page);
            ready = await catalogReady(page, scope.siteId, 15_000, scope.supplierUrl);
            if (ready) await options.onNotice?.("autentificare automată reușită.");
          } catch {
            if (scope.stopped) throw new Error("SEARCH_ABORTED");
          }
        }
        if (!ready) {
          const deadline = Date.now() + AUTHENTICATION_TIMEOUT_MS;
          const authController = new AbortController();
          authenticationTimer = setTimeout(
            () => authController.abort(),
            AUTHENTICATION_TIMEOUT_MS,
          );
          const disconnected = () => authController.abort();
          scope.browser!.once("disconnected", disconnected);
          const authSignal = AbortSignal.any([signal, authController.signal]);
          // Authentication can finish in another tab of this same browser context.
          // Adopt only a verified supplier catalog, so the scraper uses that exact page.
          const findCatalog = async () => {
            const candidates = [...new Set([page, ...page.context().pages()])];
            for (const candidate of candidates) {
              if (await catalogReady(candidate, scope.siteId, 500, scope.supplierUrl)) {
                page = candidate;
                scope.page = candidate;
                return true;
              }
            }
            return false;
          };
          let invalid = false;
          try {
            while (true) {
              if (authSignal.aborted) throw new Error("SEARCH_ABORTED");
              await raiseWindow(page, scope.attached === true);
              // Poll the page: once the catalogue is reachable the operator wait ends by itself.
              const detected = new AbortController();
              let checking = false;
              const poll = setInterval(() => {
                if (checking) return;
                checking = true;
                void findCatalog()
                  .then((ok) => ok && detected.abort())
                  .catch(() => undefined)
                  .finally(() => (checking = false));
              }, 2000);
              try {
                await options.onAuthentication(
                  deadline,
                  AbortSignal.any([authSignal, detected.signal]),
                  invalid,
                );
              } catch (error) {
                if (!detected.signal.aborted || authSignal.aborted) throw error;
                await options.onNotice?.("autentificare detectată automat.");
              } finally {
                clearInterval(poll);
              }
              if (await findCatalog()) break;
              invalid = true;
            }
          } catch (error) {
            if (signal.aborted) throw new Error("SEARCH_ABORTED");
            if (Date.now() >= deadline) throw new Error("AUTH_TIMEOUT");
            if (page.isClosed() || !scope.browser!.isConnected())
              throw new Error("AUTH_CANCELLED");
            throw error;
          } finally {
            clearTimeout(authenticationTimer);
            scope.browser!.removeListener("disconnected", disconnected);
          }
        }
      }
      if (scope.stopped || signal.aborted) throw new Error("SEARCH_ABORTED");
      // Never snapshot an attached Chrome: its context holds the operator's other cookies.
      if (!scope.attached) await options.onSession(await snapshot(scope));
      await options.onReady(); // The 150-second search timeout starts after sign-in.
      const result = await operation();
      if (scope.stopped || signal.aborted) throw new Error("SEARCH_ABORTED");
      if (!scope.attached && (await catalogReady(scope.page!, scope.siteId, 1500, scope.supplierUrl)))
        await options.onSession(await snapshot(scope));
      return result;
    });
    return await Promise.race([work, aborted]);
  } finally {
    clearTimeout(authenticationTimer);
    scope.stopped = true;
    signal.removeEventListener("abort", stop);
    await scope.browser?.close().catch(() => undefined);
    // Finish handoff/session callbacks before the worker writes its result outbox.
    await work?.catch(() => undefined);
  }
}
