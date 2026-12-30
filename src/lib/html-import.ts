import { Parser } from "htmlparser2";
import type { Mark, Node } from "@tiptap/pm/model";
import { documentSchema as schema } from "./editor-schema";
import { AppError } from "./errors";

/** Far deeper than any real document. Bounds the work a hostile file can cause. */
const MAX_DEPTH = 200;
const SAFE_LINK = /^(https?:|mailto:|tel:)/i;
const SPACES = /[ \t\r\n\f]+/g;

const MARKS: Record<string, string> = {
  strong: "bold", b: "bold", em: "italic", i: "italic", u: "underline", ins: "underline",
  s: "strike", del: "strike", strike: "strike", code: "code",
};
const CONTAINERS: Record<string, string> = {
  ul: "bulletList", ol: "orderedList", li: "listItem", blockquote: "blockquote",
};
const HEADINGS: Record<string, number> = { h1: 1, h2: 2, h3: 3, h4: 3, h5: 3, h6: 3 };
const BREAKS = new Set(["p", "div", "section", "article", "table", "tr", "dl", "dt", "dd"]);
const IGNORED = new Set(["script", "style", "title", "template"]);

interface Container {
  type: string;
  children: Node[];
}

/**
 * Converts HTML to an editor document in one pass, without building a DOM: O(n) time.
 * The parser reports a close for every tag it opens, even in malformed HTML, so each
 * opening can push what its closing needs to undo.
 */
export function htmlToDocument(html: string): { document: Node; warnings: string[] } {
  const root: Container = { type: "doc", children: [] };
  const containers = [root];
  const undo: ((() => void) | undefined)[] = [];
  const found = { image: false, table: false };

  let block: { type: string; attrs?: Record<string, unknown>; inline: Node[] } | null = null;
  let marks: readonly Mark[] = [];
  let ignored = 0;
  let cells = -1; // Cells seen in the current table row, or -1 outside one.
  let endsWithSpace = true; // Collapses runs of spaces that span several tags.

  const parent = () => containers[containers.length - 1];
  const isList = (type: string) => type === "bulletList" || type === "orderedList";

  function append(node: Node) {
    const { type, children } = parent();
    const needsItem = isList(type) && node.type.name !== "listItem";
    children.push(needsItem ? listItem([node]) : node);
  }

  function listItem(children: Node[]) {
    // The editor requires a paragraph at the start of every item.
    const valid = children[0]?.type.name === "paragraph";
    return schema.node("listItem", null, valid ? children : [schema.node("paragraph"), ...children]);
  }

  function openBlock(type: string, attrs?: Record<string, unknown>) {
    closeBlock();
    block = { type, attrs, inline: [] };
    endsWithSpace = true;
  }

  function closeBlock() {
    if (!block) return;
    const { type, attrs, inline } = block;
    block = null;
    const last = inline.at(-1);
    if (last?.isText) {
      const trimmed = type === "codeBlock" ? last.text!.replace(/\n$/, "") : last.text!.trimEnd();
      if (trimmed) inline[inline.length - 1] = schema.text(trimmed, last.marks);
      else inline.pop();
    }
    if (inline.length > 0) append(schema.node(type, attrs, inline));
  }

  function addText(raw: string) {
    if (block?.type === "codeBlock") {
      if (raw) block.inline.push(schema.text(raw));
      return;
    }
    let text = raw.replace(SPACES, " ");
    if (endsWithSpace && text.startsWith(" ")) text = text.slice(1);
    if (!text) return;
    if (!block) openBlock("paragraph");
    block!.inline.push(schema.text(text, marks));
    endsWithSpace = text.endsWith(" ");
  }

  function openContainer(type: string) {
    closeBlock();
    if (type === "listItem" && !isList(parent().type)) return closeBlock;
    const container: Container = { type, children: [] };
    containers.push(container);
    return () => {
      closeBlock();
      containers.pop();
      if (type === "listItem") append(listItem(container.children));
      else if (container.children.length > 0) append(schema.node(type, null, container.children));
    };
  }

  function addMark(mark: Mark) {
    const before = marks;
    marks = mark.addToSet(before);
    return () => {
      marks = before;
    };
  }

  /** Returns what to do when the tag closes. */
  function open(name: string, attributes: Record<string, string>): (() => void) | undefined {
    if (IGNORED.has(name)) {
      ignored++;
      return () => void ignored--;
    }
    if (ignored) return;

    if (name === "img") found.image = true;
    else if (name === "table") found.table = true;

    if (name === "input" && attributes.type === "checkbox") {
      addText("checked" in attributes ? "☑ " : "☐ ");
      return;
    }
    if (name === "a") {
      return SAFE_LINK.test(attributes.href ?? "")
        ? addMark(schema.mark("link", { href: attributes.href }))
        : undefined;
    }
    if (block?.type === "codeBlock") {
      const language = /\blanguage-(\S+)/.exec(attributes.class ?? "")?.[1];
      if (name === "code" && language) block.attrs = { language };
      if (name === "br") addText("\n");
      return;
    }
    if (MARKS[name]) return addMark(schema.mark(MARKS[name]));
    if (name === "br") {
      if (block) block.inline.push(schema.node("hardBreak"));
      endsWithSpace = true;
      return;
    }

    if (name === "tr") {
      openBlock("paragraph");
      cells = 0;
      return () => {
        cells = -1;
        closeBlock();
      };
    }
    if (cells >= 0) {
      // A row becomes one line, so blocks inside its cells only separate words.
      addText((name === "td" || name === "th") && cells++ > 0 ? " | " : BREAKS.has(name) ? " " : "");
      return;
    }

    if (name === "hr") {
      closeBlock();
      append(schema.node("horizontalRule"));
      return;
    }
    if (name === "pre") openBlock("codeBlock");
    else if (HEADINGS[name]) openBlock("heading", { level: HEADINGS[name] });
    else if (CONTAINERS[name]) return openContainer(CONTAINERS[name]);
    else if (BREAKS.has(name)) closeBlock();
    else return;
    return closeBlock;
  }

  const parser = new Parser({
    onopentag(name, attributes) {
      if (undo.length >= MAX_DEPTH) throw new AppError(422, "That file is nested too deeply to import.");
      undo.push(open(name, attributes));
    },
    onclosetag: () => undo.pop()?.(),
    ontext(text) {
      if (!ignored) addText(text);
    },
  });
  parser.end(html);
  closeBlock();

  const warnings: string[] = [];
  if (found.image) warnings.push("Images were left out.");
  if (found.table) warnings.push("Tables were converted to plain text.");
  const children = root.children.length > 0 ? root.children : [schema.node("paragraph")];
  return { document: schema.node("doc", null, children), warnings };
}
