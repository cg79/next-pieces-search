import { test } from "node:test";
import assert from "node:assert/strict";
import { toCatalogTerm, romanianTexts } from "../lib/part-terms";
const never = async () => { throw new Error("should not call"); };
test("dictionary hit ignores diacritics/case and skips Claude", async () => {
  assert.equal(await toCatalogTerm("Plăcuțe  FRÂNĂ", never), "brake pads");
});
test("miss uses fallback once (cached), sanitises output; failure returns original", async () => {
  let calls = 0;
  const t = async () => { calls++; return " Wiper Linkage.\n"; };
  assert.equal(await toCatalogTerm("timonerie stergator", t), "wiper linkage");
  assert.equal(await toCatalogTerm("timonerie stergator", t), "wiper linkage");
  assert.equal(calls, 1);
  assert.equal(await toCatalogTerm("piesa necunoscuta", never), "piesa necunoscuta");
});

test("OE numbers are byte-for-byte unchanged and corrected Romanian names use the dictionary", async () => {
  for (const code of ["34 32 6762823", "1K0-615-301", "03L115562", "1234.56"]) assert.equal(await toCatalogTerm(code, never), code);
  assert.equal(await toCatalogTerm("haion", never), "tailgate");
  assert.equal(await toCatalogTerm("cardan", never), "propeller shaft");
  assert.equal(await toCatalogTerm("conductă de frână", never), "brake pipe");
});
test("Romanian display translation preserves date restrictions and falls back without inventing notes", async () => {
  const note = "Production: up to 2015-07. Native model/VIN-scoped BMW ETK application.";
  const texts = await romanianTexts(["Pipe", "Brake pipe rear", note], async () => { throw new Error("must not need AI"); });
  assert.equal(texts.get("Pipe"), "conductă"); assert.match(texts.get(note)!, /până la 2015-07/);
  assert.match(texts.get(note)!, /declarată de furnizor/);
  const failed = await romanianTexts(["untranslated unique technical note"], async () => { throw new Error("offline"); });
  assert.equal(failed.size, 0);
});
test("missing Romanian translations are batched and cached with original strings as keys", async () => {
  let calls = 0;
  const translate = async (texts: string[]) => { calls++; assert.deepEqual(texts, ["Unique front mechanism", "Unique rear mechanism"]); return ["mecanism față", "mecanism spate"]; };
  const input = ["Unique front mechanism", "Unique rear mechanism", "Unique front mechanism"];
  assert.equal((await romanianTexts(input, translate)).get(input[0]), "mecanism față");
  await romanianTexts(input, translate); assert.equal(calls, 1);
});
