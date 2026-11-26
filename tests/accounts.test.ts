import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
test("accounts are encrypted locally, hide the password and drop out of readySites after a failed login", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "parts-accounts-"));
  process.env.PARTS_LOCAL_DATA_DIR = directory;
  const accounts = await import("../lib/accounts");
  await assert.rejects(
    accounts.saveAccount({
      siteId: "eoriginal",
      username: "u",
      password: "",
      enabled: true,
    }),
    /INVALID_REQUEST/,
  );
  await accounts.saveAccount({
    siteId: "eoriginal",
    username: "u",
    password: "supplier-secret",
    enabled: true,
  });
  assert.deepEqual(await accounts.readySites(), ["eoriginal"]);
  assert.ok(
    !JSON.stringify(await accounts.accountViews()).includes("supplier-secret"),
  );
  assert.ok(
    !(await readFile(path.join(directory, "accounts"))).includes(
      "supplier-secret",
    ),
  );
  assert.ok((await readdir(directory)).includes("accounts"));
  // Empty password keeps the stored one for the same username only.
  await accounts.saveAccount({
    siteId: "eoriginal",
    username: "u",
    password: "",
    enabled: true,
  });
  assert.equal(
    (await accounts.getAccount("eoriginal"))?.password,
    "supplier-secret",
  );
  await assert.rejects(
    accounts.saveAccount({
      siteId: "eoriginal",
      username: "other",
      password: "",
      enabled: true,
    }),
    /INVALID_REQUEST/,
  );
  const account = (await accounts.getAccount("eoriginal"))!;
  await accounts.markAuthRequired("eoriginal", account.revision);
  assert.deepEqual(await accounts.readySites(), []);
  await accounts.saveAccount({
    siteId: "eoriginal",
    username: "u",
    password: "",
    enabled: true,
  });
  assert.deepEqual(await accounts.readySites(), ["eoriginal"]);
});
