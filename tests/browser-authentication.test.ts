import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  withHostedBrowser,
  hostedPage,
  isAllowedSupplierUrl,
} from "../src/server/parts-scraper/hosted/browser-scope";
import type { Browser, Page, chromium } from "@playwright/test";
import type { SavedSession } from "../lib/session-store";
function fixture(authenticated = false) {
  const browsers: FakeBrowser[] = [];
  class FakeBrowser extends EventEmitter {
    connected = true;
    ready = authenticated;
    location = "https://www3.eoriginal.ro/#/";
    headless = true;
    page = {
      isClosed: () => !this.connected,
      url: () => this.location,
      goto: async (url: string) => {
        this.location = url;
      },
      on: () => undefined,
      evaluate: async () => ({ sessionToken: "private-session-storage" }),
      context: () => this.context,
      locator: (selector: string) => ({
        first: () => ({
          waitFor: async () => {
            if (!this.ready) throw new Error("not visible");
          },
          isVisible: async () =>
            selector.includes('type="password"') && !this.ready,
        }),
      }),
    };
    context = {
      pages: () => [this.page],
      setDefaultTimeout: () => undefined,
      addInitScript: async () => undefined,
      route: async () => undefined,
      newPage: async () => this.page,
      storageState: async () => ({ cookies: [], origins: [] }),
    };
    newContext = async () => this.context;
    isConnected = () => this.connected;
    close = async () => {
      if (this.connected) {
        this.connected = false;
        this.emit("disconnected");
      }
    };
  }
  const launch = (async (options: { headless: boolean }) => {
    const browser = new FakeBrowser();
    browser.headless = options.headless;
    browsers.push(browser);
    return browser as unknown as Browser;
  }) as typeof chromium.launch;
  return { browsers, launch };
}
const saved: SavedSession = {
  expiresAt: Date.now() + 60_000,
  entryUrl: "https://www3.eoriginal.ro/#/",
  storageState: { cookies: [], origins: [] },
  sessionStorage: { token: "fixture-token" },
};
test("visible sign-in and search share the exact page; unconfirmed catalog is rejected", async () => {
  const fake = fixture();
  const attempts: boolean[] = [];
  const timeline: string[] = [];
  const result = await withHostedBrowser(
    {
      siteId: "eoriginal",
      username: "user",
      password: "private-password",
      onAuthentication: async (_deadline, _signal, invalid) => {
        attempts.push(invalid);
        timeline.push("authentication");
        if (invalid) fake.browsers.at(-1)!.ready = true;
      },
      onReady: async () => {
        timeline.push("search-ready");
      },
      onSession: async (session) => {
        assert.equal(
          session.sessionStorage.sessionToken,
          "private-session-storage",
        );
        timeline.push("saved");
      },
    },
    new AbortController().signal,
    async () => {
      assert.equal(
        await hostedPage("eoriginal", async () => {
          throw new Error("must not repeat login");
        }),
        fake.browsers[0]!.page as unknown as Page,
      );
      timeline.push("search");
      return "results";
    },
    fake.launch,
  );
  assert.equal(result, "results");
  assert.deepEqual(attempts, [false, true]);
  assert.equal(fake.browsers[0]!.headless, false);
  assert.ok(
    timeline.indexOf("search-ready") > timeline.lastIndexOf("authentication"),
  );
  assert.ok(timeline.indexOf("search") > timeline.indexOf("search-ready"));
  assert.ok(fake.browsers.every((browser) => !browser.connected));
});
test("valid encrypted session can run headless without requesting interactive authentication", async () => {
  const fake = fixture(true);
  let ready = 0;
  await withHostedBrowser(
    {
      siteId: "eoriginal",
      username: "user",
      password: "password",
      savedSession: saved,
      onAuthentication: async () => {
        throw new Error("must reuse session");
      },
      onReady: async () => {
        ready++;
      },
      onSession: async () => undefined,
    },
    new AbortController().signal,
    async () => "ok",
    fake.launch,
  );
  assert.equal(ready, 1);
  assert.equal(fake.browsers.length, 1);
  assert.equal(fake.browsers[0]!.headless, true);
});
test("expired provider session falls back to a new visible context before searching", async () => {
  const fake = fixture();
  await withHostedBrowser(
    {
      siteId: "eoriginal",
      username: "user",
      password: "password",
      savedSession: saved,
      onAuthentication: async () => {
        fake.browsers.at(-1)!.ready = true;
      },
      onReady: async () => undefined,
      onSession: async () => undefined,
    },
    new AbortController().signal,
    async () => {
      assert.equal(fake.browsers.length, 2);
    },
    fake.launch,
  );
  assert.deepEqual(
    fake.browsers.map((browser) => browser.headless),
    [true, false],
  );
  assert.ok(fake.browsers.every((browser) => !browser.connected));
});
for (const error of ["AUTH_CANCELLED", "AUTH_TIMEOUT"])
  test(`${error} never starts a search and closes the browser`, async () => {
    const fake = fixture();
    await assert.rejects(
      withHostedBrowser(
        {
          siteId: "eoriginal",
          username: "user",
          password: "password",
          onAuthentication: async () => {
            throw new Error(error);
          },
          onReady: async () => {
            throw new Error("must not start search");
          },
          onSession: async () => {
            throw new Error("must not save failed authentication");
          },
        },
        new AbortController().signal,
        async () => {
          throw new Error("must not search");
        },
        fake.launch,
      ),
      new RegExp(error),
    );
    assert.ok(fake.browsers.every((browser) => !browser.connected));
  });
test("cancellation during operator handoff closes the browser immediately", async () => {
  const fake = fixture();
  const controller = new AbortController();
  await assert.rejects(
    withHostedBrowser(
      {
        siteId: "eoriginal",
        username: "user",
        password: "password",
        onAuthentication: async (_deadline, signal) => {
          const cancelled = new Promise<void>((_resolve, reject) =>
            signal.addEventListener(
              "abort",
              () => reject(new Error("SEARCH_ABORTED")),
              { once: true },
            ),
          );
          controller.abort();
          await cancelled;
        },
        onReady: async () => assert.fail("must not search"),
        onSession: async () => undefined,
      },
      controller.signal,
      async () => assert.fail("must not search"),
      fake.launch,
    ),
    /SEARCH_ABORTED/,
  );
  assert.ok(fake.browsers.every((browser) => !browser.connected));
});
test("supplier URL policy rejects foreign domains, credentials and non-HTTPS navigation", () => {
  for (const url of [
    "https://evil.test",
    "https://www3.eoriginal.ro.evil.test",
    "http://www3.eoriginal.ro",
    "https://user:password@www3.eoriginal.ro",
    "https://www3.eoriginal.ro:9443",
  ])
    assert.equal(isAllowedSupplierUrl("eoriginal", url), false);
  assert.equal(
    isAllowedSupplierUrl("webcat", "https://web4.carparts-cat.com/catalog"),
    true,
  );
  assert.equal(
    isAllowedSupplierUrl("webcat", "https://evilcarparts-cat.com"),
    false,
  );
});
test("attached Chrome: reuses the open supplier tab, never snapshots cookies or closes the tab, and rejects non-loopback URLs", async () => {
  const calls: string[] = [];
  const page = {
    isClosed: () => false,
    url: () => "https://www3.eoriginal.ro/#/orders",
    goto: async () => assert.fail("must not navigate away from an authenticated tab"),
    on: () => undefined,
    close: async () => calls.push("page-closed"),
    context: () => ({
      storageState: async () => {
        calls.push("storage-read");
        return { cookies: [], origins: [] };
      },
    }),
    locator: () => ({
      first: () => ({
        waitFor: async () => undefined,
        isVisible: async () => false,
      }),
    }),
  };
  const browser = {
    contexts: () => [
      {
        pages: () => [page],
        newPage: async () => assert.fail("must reuse the tab"),
      },
    ],
    close: async () => calls.push("disconnected"),
    isConnected: () => true,
    once: () => undefined,
    removeListener: () => undefined,
  };
  const connect = (async (url: string) => {
    calls.push(`connect:${url}`);
    return browser;
  }) as unknown as typeof chromium.connectOverCDP;
  const launch = (async () =>
    assert.fail(
      "must not launch own browser",
    )) as unknown as typeof chromium.launch;
  const base = {
    siteId: "eoriginal" as const,
    username: "u",
    password: "p",
    onAuthentication: async () => assert.fail("already signed in"),
    onReady: async () => undefined,
    onSession: async () =>
      assert.fail("attached Chrome must not be snapshotted"),
  };
  const result = await withHostedBrowser(
    { ...base, cdpUrl: "http://127.0.0.1:9222" },
    new AbortController().signal,
    async () => {
      assert.equal(await hostedPage("eoriginal", async () => undefined), page);
      return "ok";
    },
    launch,
    connect,
  );
  assert.equal(result, "ok");
  assert.deepEqual(calls, ["connect:http://127.0.0.1:9222", "disconnected"]);
  // A remote DevTools URL is ignored and the normal own-browser path is used.
  const fake = fixture(true);
  const notices: string[] = [];
  await withHostedBrowser(
    {
      ...base,
      onAuthentication: async () => undefined,
      onSession: async () => undefined,
      cdpUrl: "http://192.168.1.5:9222",
      onNotice: async (message) => void notices.push(message),
    },
    new AbortController().signal,
    async () => "ok",
    fake.launch,
    (async () =>
      assert.fail(
        "must not connect to a remote host",
      )) as unknown as typeof chromium.connectOverCDP,
  );
  assert.match(notices[0]!, /loopback/);
});


test("WebCat authentication in a new catalog tab resumes automatically on that exact tab", async () => {
  const fake = fixture();
  const notices: string[] = [];
  let catalog: Page | undefined;
  const result = await withHostedBrowser(
    {
      siteId: "webcat",
      username: "u",
      password: "p",
      onAuthentication: async (_deadline, signal) => {
        const browser = fake.browsers.at(-1)!;
        const catalogPage = {
          ...browser.page,
          url: () => "https://web4.carparts-cat.com/catalog",
          locator: (selector: string) => ({
            first: () => ({
              waitFor: async () => {
                assert.equal(selector, "#tp_articlesearch_txt_art_direkt");
              },
              isVisible: async () => false,
            }),
          }),
        };
        catalog = catalogPage as unknown as Page;
        browser.context.pages = () => [browser.page, catalogPage];
        // No manual confirmation: the automatic detector must end this wait.
        await new Promise<void>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(new Error("SEARCH_ABORTED")), { once: true });
        });
      },
      onNotice: async (message) => { notices.push(message); },
      onReady: async () => undefined,
      onSession: async () => undefined,
    },
    AbortSignal.timeout(10_000),
    async () => {
      assert.equal(await hostedPage("webcat", async () => undefined), catalog);
      return "searched";
    },
    fake.launch,
  );
  assert.equal(result, "searched");
  assert.ok(notices.some((message) => message.includes("detectată automat")));
});


test("AI mode reuses a saved supplier session in a visible browser", async () => {
  const fake = fixture(true);
  await withHostedBrowser({
    siteId: "eoriginal", username: "u", password: "p", savedSession: saved, visible: true,
    onAuthentication: async () => assert.fail("must reuse the authenticated session"),
    onReady: async () => undefined, onSession: async () => undefined,
  }, new AbortController().signal, async () => {
    assert.equal(fake.browsers[0]!.headless, false);
    return "ok";
  }, fake.launch);
});


test("a public custom catalog opens without credentials or an operator login prompt", async () => {
  const fake = fixture(true);
  await withHostedBrowser({
    siteId: "custom-example", supplierUrl: "https://shop.example/", username: "", password: "", visible: true,
    onAuthentication: async () => assert.fail("public catalogs must not require a login confirmation"),
    onReady: async () => undefined,
    onSession: async () => undefined,
  }, new AbortController().signal, async () => {
    const page = await hostedPage("custom-example", async () => undefined);
    assert.equal(page.url(), "https://shop.example/");
    assert.equal(fake.browsers[0]!.headless, false);
  }, fake.launch);
});
