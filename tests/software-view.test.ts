import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeSoftwareSnapshot, type SoftwareSnapshot } from "../lib/software/view";
const state = (version: number, updatedAt: number, text: string): SoftwareSnapshot => ({
  draft: { document: { type: "doc", content: [{ type: "paragraph" }] }, version, updatedAt }, workerAlive: true,
  runs: [{ id: "run", prompt: "cerință", status: "running", createdAt: 1, updatedAt, modifiedFiles: [], messages: [{ id: updatedAt, at: updatedAt, role: "assistant", text }] }],
});
test("out-of-order HTTP and SSE responses cannot erase newer requirements or Claude messages", () => {
  const current = state(3, 30, "Mesaj nou");
  const old = state(2, 20, "Mesaj vechi");
  const merged = mergeSoftwareSnapshot(current, old);
  assert.equal(merged.draft.version, 3);
  assert.equal(merged.runs[0]!.messages[0]!.text, "Mesaj nou");
  assert.equal(mergeSoftwareSnapshot(merged, state(4, 40, "Final")).runs[0]!.messages[0]!.text, "Final");
});
