import { test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "@playwright/test";
import { agentActions, readPage, toResult } from "../lib/agent";
function fakePage() {
  const calls: string[] = [];
  let url = "https://www3.eoriginal.ro/#/";
  const page = {
    url: () => url,
    goto: async (target: string) => {
      calls.push(`goto:${target}`);
      url = target;
    },
    goBack: async () => calls.push("back"),
    waitForLoadState: async () => undefined,
    waitForTimeout: async () => undefined,
    evaluate: async () => ({
      text: "Rezultate",
      elements: [
        { id: 0, tag: "input", type: "text", label: "Cauta", href: "" },
        { id: 1, tag: "button", type: "", label: "Adaugă în coș", href: "" },
        {
          id: 2,
          tag: "a",
          type: "",
          label: "Evil",
          href: "https://evil.test/x",
        },
      ],
    }),
    keyboard: { press: async (key: string) => calls.push(`key:${key}`) },
    locator: (selector: string) => ({
      first: () => ({
        fill: async (text: string) => calls.push(`fill:${selector}:${text}`),
        click: async () => calls.push(`click:${selector}`),
      }),
    }),
  };
  return { page: page as unknown as Page, calls };
}
const act = (page: Page) => agentActions(page, "eoriginal");
test("agent actions stay in the tab, refuse ordering and off-site moves, and results are validated", async () => {
  const { page, calls } = fakePage();
  const run = act(page);
  assert.match(await run("read_page", {}), /Rezultate/);
  assert.equal(
    await run("type_text", { id: 0, text: "W712", submit: true }),
    "ok",
  );
  assert.match(await run("click", { id: 1 }), /ordering/);
  assert.match(await run("click", { id: 2 }), /leaves the supplier/);
  assert.match(
    await run("goto", { url: "https://evil.test/" }),
    /outside the supplier/,
  );
  assert.ok(
    calls.includes('fill:[data-agent-id="0"]:W712') &&
      calls.includes("key:Enter"),
  );
  assert.ok(
    !calls.some((c) => c.startsWith("click:") || c.includes("evil.test")),
  );
  const r = toResult({
    code: "W712",
    name: "Filtru",
    price: 25,
    in_stock: true,
    url: "https://www3.eoriginal.ro/p",
  });
  assert.deepEqual(
    { code: r.code, price: r.price?.value, stock: r.stock.status, raw: r.raw },
    { code: "W712", price: 25, stock: "available", raw: { source: "agent" } },
  );
});
test("the in-page snapshot has no helper that breaks inside the browser", () => {
  assert.ok(!String(readPage).includes("__name"));
});


test("custom supplier agents refuse to read another website", async () => {
  const { page } = fakePage();
  const run = agentActions(page, "custom-example", "https://shop.example/");
  assert.match(await run("read_page", {}), /REFUSED.*outside/);
});
