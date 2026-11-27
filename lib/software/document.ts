import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
export interface RichNode { type: string; text?: string; attrs?: { level?: number }; marks?: { type: string }[]; content?: RichNode[]; }
export const emptyDocument: RichNode = { type: "doc", content: [{ type: "paragraph" }] };
const schema = getSchema([StarterKit.configure({ link: false })]);
export function requirementDocument(value: unknown): { document: RichNode; text: string } {
  if (Buffer.byteLength(JSON.stringify(value ?? null), "utf8") > 60_000) throw new Error("DOCUMENT_TOO_LARGE");
  let count = 0;
  const nodes = new Set(["doc", "paragraph", "text", "heading", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock", "hardBreak", "horizontalRule"]);
  const marks = new Set(["bold", "italic", "strike", "code", "underline"]);
  const visit = (input: unknown, depth: number): RichNode => {
    if (!input || typeof input !== "object" || Array.isArray(input) || depth > 12 || ++count > 2000) throw new Error("INVALID_DOCUMENT");
    const row = input as Record<string, unknown>;
    if (typeof row.type !== "string" || !nodes.has(row.type)) throw new Error("INVALID_DOCUMENT");
    const result: RichNode = { type: row.type };
    if (row.type === "text") {
      if (typeof row.text !== "string" || !row.text) throw new Error("INVALID_DOCUMENT");
      result.text = row.text;
    }
    if (row.type === "heading") {
      const level = (row.attrs as { level?: unknown })?.level;
      if (![1, 2, 3].includes(Number(level))) throw new Error("INVALID_DOCUMENT");
      result.attrs = { level: Number(level) };
    }
    if (row.content !== undefined) {
      if (!Array.isArray(row.content)) throw new Error("INVALID_DOCUMENT");
      result.content = row.content.map((child) => visit(child, depth + 1));
    }
    if (row.marks !== undefined) {
      if (!Array.isArray(row.marks)) throw new Error("INVALID_DOCUMENT");
      result.marks = row.marks.map((mark) => {
        if (!mark || typeof mark !== "object" || !marks.has(mark.type)) throw new Error("INVALID_DOCUMENT");
        return { type: mark.type as string };
      });
    }
    return result;
  };
  const document = visit(value, 0);
  if (document.type !== "doc") throw new Error("INVALID_DOCUMENT");
  try {
    const node = schema.nodeFromJSON(document);
    node.check();
    const text = node.textBetween(0, node.content.size, "\n");
    if (text.length > 20_000) throw new Error("DOCUMENT_TOO_LARGE");
    return { document, text };
  } catch (error) {
    if (error instanceof Error && error.message === "DOCUMENT_TOO_LARGE") throw error;
    throw new Error("INVALID_DOCUMENT");
  }
}
