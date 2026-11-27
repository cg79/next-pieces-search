import { test } from "node:test";
import assert from "node:assert/strict";
import { requirementDocument, emptyDocument } from "../lib/software/document";
test("Tiptap requirements preserve text and lists while excluding executable nodes and links", () => {
  const rich = { type: "doc", content: [{ type: "heading", attrs: { level: 2, onclick: "bad" }, content: [{ type: "text", text: "Cerințe" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Adaugă un filtru", marks: [{ type: "bold" }] }] }] }] }] };
  const result = requirementDocument(rich);
  assert.match(result.text, /Cerințe\nAdaugă un filtru/);
  assert.ok(!JSON.stringify(result.document).includes("onclick"));
  assert.equal(requirementDocument(emptyDocument).text, "");
  for (const value of [{ type: "doc", content: [{ type: "image", attrs: { src: "https://evil.test" } }] }, { type: "doc", content: [{ type: "listItem" }] }, { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "click", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] }] }])
    assert.throws(() => requirementDocument(value), /INVALID_DOCUMENT/);
  assert.throws(() => requirementDocument({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x".repeat(20001) }] }] }), /DOCUMENT_TOO_LARGE/);
});
