import { getSchema, type Extensions, type JSONContent } from "@tiptap/core";
import { Node } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { Decision, decisionText } from "./decision";
import { AppError } from "./errors";

/**
 * The single definition of what a document may contain. The browser editor, the
 * file importer and the API's validation all use it, so they cannot disagree.
 */
export const documentExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false, defaultProtocol: "https" },
    // Would append a paragraph on open, which autosave would then record as an edit.
    trailingNode: false,
  }),
  Decision,
];

export const documentSchema = getSchema(documentExtensions);

/** Content known to be valid. The database layer accepts nothing else. */
export interface ParsedDocument {
  content: JSONContent;
  decisions: { id: string; text: string }[];
}

/** Checks a document and collects its decisions. The content is parsed once per save. */
export function toParsedDocument(node: Node): ParsedDocument {
  node.check();
  const decisions = new Map<string, string>();
  node.descendants((child) => {
    if (child.type.name === "decision") {
      const text = decisionText(child);
      const id = String(child.attrs.id ?? "");
      if (id && text && !decisions.has(id)) decisions.set(id, text);
      return false;
    }
    return !child.isTextblock; // Decisions are blocks, so text never needs visiting.
  });
  return { content: node.toJSON(), decisions: [...decisions].map(([id, text]) => ({ id, text })) };
}

/** Parses untrusted content, or throws a 400 if the editor could not open it. */
export function parseDocument(value: unknown): ParsedDocument {
  try {
    const node = Node.fromJSON(documentSchema, value as JSONContent);
    if (node.type.name !== "doc") throw new Error("Root node must be a doc");
    return toParsedDocument(node);
  } catch {
    throw new AppError(400, "The document content is not valid.");
  }
}

export const EMPTY_DOCUMENT = parseDocument({ type: "doc", content: [{ type: "paragraph" }] });
