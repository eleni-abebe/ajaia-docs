import path from "node:path";
import type { JSONContent } from "@tiptap/core";
import mammoth from "mammoth";
import { marked } from "marked";
import { parseDocument, toParsedDocument, type ParsedDocument } from "./editor-schema";
import { AppError } from "./errors";
import { htmlToDocument } from "./html-import";
import { IMPORT_EXTENSIONS, IMPORT_MAX_BYTES } from "./import-limits";
import { MAX_TITLE_LENGTH } from "./limits";

export interface ImportedDocument {
  title: string;
  document: ParsedDocument;
  /** Anything the editor could not keep, so the user is told instead of finding out later. */
  warnings: string[];
}

export async function importFile(file: File): Promise<ImportedDocument> {
  const extension = path.extname(file.name).toLowerCase();
  if (!(IMPORT_EXTENSIONS as readonly string[]).includes(extension)) {
    throw new AppError(415, "That file type isn't supported. Use a .txt, .md or .docx file.");
  }
  if (file.size > IMPORT_MAX_BYTES) throw new AppError(413, "That file is larger than 2 MB.");
  if (file.size === 0) throw new AppError(422, "That file is empty.");

  const bytes = Buffer.from(await file.arrayBuffer());
  const title =
    path.basename(file.name, path.extname(file.name)).trim().slice(0, MAX_TITLE_LENGTH) ||
    "Imported document";

  if (extension === ".txt") {
    return { title, document: parseDocument(textToDocument(decodeText(bytes))), warnings: [] };
  }
  const html = extension === ".md" ? await markdownToHtml(decodeText(bytes)) : await docxToHtml(bytes);
  const { document, warnings } = htmlToDocument(html);
  return { title, document: toParsedDocument(document), warnings };
}

function decodeText(bytes: Buffer): string {
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    text = new TextDecoder("utf-16le").decode(bytes);
  } else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes); // Older Windows text files.
    }
  }
  if (text.includes("\0")) throw new AppError(422, "That file doesn't contain readable text.");
  return text;
}

function textToDocument(text: string): JSONContent {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  return {
    type: "doc",
    content: lines.map((line) => ({
      type: "paragraph",
      ...(line ? { content: [{ type: "text", text: line }] } : {}),
    })),
  };
}

async function markdownToHtml(text: string): Promise<string> {
  try {
    return await marked.parse(text, { gfm: true });
  } catch {
    // The Markdown parser recurses, so extreme nesting can exhaust the call stack.
    throw new AppError(422, "That Markdown file couldn't be read.");
  }
}

async function docxToHtml(bytes: Buffer): Promise<string> {
  try {
    const result = await mammoth.convertToHtml(
      { buffer: bytes },
      {
        // Mammoth drops underline and treats titles as body text unless told otherwise.
        styleMap: ["u => u", "p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"],
        // Images aren't supported, so don't spend memory encoding them.
        convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
      },
    );
    return result.value;
  } catch {
    throw new AppError(422, "That .docx file couldn't be read. It may be damaged or password-protected.");
  }
}
