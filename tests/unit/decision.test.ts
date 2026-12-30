import { EditorState } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { uniqueDecisionIds } from "@/lib/decision";
import { documentSchema as schema, toParsedDocument } from "@/lib/editor-schema";
import { diffWords } from "@/lib/word-diff";

describe("decision ids", () => {
  it("treats a copied decision as a new one, without the original's agreements", () => {
    const original = schema.nodeFromJSON({
      type: "decision",
      attrs: { id: "original" },
      content: [{ type: "paragraph", content: [{ type: "text", text: "Ship it" }] }],
    });
    const state = EditorState.create({ doc: schema.node("doc", null, [original]), plugins: [uniqueDecisionIds()] });
    const after = state.apply(state.tr.insert(state.doc.content.size, original));
    const [first, second] = toParsedDocument(after.doc).decisions;
    expect(first).toEqual({ id: "original", text: "Ship it" });
    expect(second.text).toBe("Ship it");
    expect(second.id).not.toBe("original");
  });
});

describe("diffWords", () => {
  it("marks only the words that changed", () => {
    expect(diffWords("Ship on Monday at noon", "Ship on Friday at noon")).toEqual([
      { kind: "same", text: "Ship on " },
      { kind: "removed", text: "Monday" },
      { kind: "added", text: "Friday" },
      { kind: "same", text: " at noon" },
    ]);
  });

  it("groups neighbouring changes into one phrase", () => {
    expect(diffWords("Open to the support team", "Open to every internal team")).toEqual([
      { kind: "same", text: "Open to " },
      { kind: "removed", text: "the support" },
      { kind: "added", text: "every internal" },
      { kind: "same", text: " team" },
    ]);
  });

  it.each([
    ["The beta opens to the support team", "The beta opens to every internal team"],
    ["", "new"],
    ["old", ""],
    ["same", "same"],
  ])("loses nothing between %j and %j", (before, after) => {
    const parts = diffWords(before, after);
    const join = (skip: string) => parts.filter((p) => p.kind !== skip).map((p) => p.text).join("");
    expect(join("added")).toBe(before);
    expect(join("removed")).toBe(after);
  });
});
