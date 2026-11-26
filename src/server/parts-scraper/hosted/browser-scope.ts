import { AsyncLocalStorage } from "node:async_hooks";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

export type BrowserState = Awaited<ReturnType<BrowserContext["storageState"]>>;

interface BrowserScope {
  siteId: string;
  username: string;
  password: string;
  storageState?: BrowserState;
  onStorageState?: (state: BrowserState) => Promise<void>;
  browser?: Browser;
  page?: Page;
  stopped: boolean;
}
const scopes = new AsyncLocalStorage<BrowserScope>();
export const isHostedSearch = () => scopes.getStore() !== undefined;

export function supplierCredentials(siteId: string): {
  username: string;
  password: string;
} {
  const scope = scopes.getStore();
  if (scope) {
    if (scope.siteId !== siteId || scope.stopped)
      throw new Error("SEARCH_ABORTED");
    return { username: scope.username, password: scope.password };
  }
  return {
    username: process.env[`${siteId.toUpperCase()}_USERNAME`] ?? "",
    password: process.env[`${siteId.toUpperCase()}_PASSWORD`] ?? "",
  };
}

export async function hostedPage(
  siteId: string,
  login: (page: Page) => Promise<void>,
): Promise<Page> {
  const scope = scopes.getStore();
  if (!scope || scope.siteId !== siteId || scope.stopped)
    throw new Error("SEARCH_ABORTED");
  if (scope.page && !scope.page.isClosed()) return scope.page;
  const browser = await chromium.launch({ headless: true, timeout: 30_000 });
  scope.browser = browser;
  if (scope.stopped) {
    await browser.close();
    throw new Error("SEARCH_ABORTED");
  }
  const context = await browser.newContext({
    acceptDownloads: false,
    ...(scope.storageState ? { storageState: scope.storageState } : {}),
  });
  context.setDefaultTimeout(15_000);
  scope.page = await context.newPage();
  await login(scope.page);
  return scope.page;
}

export async function withHostedBrowser<T>(
  credentials: {
    siteId: string;
    username: string;
    password: string;
    storageState?: BrowserState;
    onStorageState?: (state: BrowserState) => Promise<void>;
  },
  signal: AbortSignal,
  operation: () => Promise<T>,
): Promise<T> {
  const scope: BrowserScope = { ...credentials, stopped: false };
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
  try {
    if (signal.aborted) throw new Error("SEARCH_ABORTED");
    return await Promise.race([
      scopes.run(scope, async () => {
        const result = await operation();
        if (scope.stopped) throw new Error("SEARCH_ABORTED");
        if (scope.onStorageState && scope.page)
          await scope.onStorageState(await scope.page.context().storageState());
        return result;
      }),
      aborted,
    ]);
  } finally {
    signal.removeEventListener("abort", stop);
    scope.stopped = true;
    await scope.browser?.close().catch(() => undefined);
  }
}
