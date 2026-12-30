import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { generateHTML } from "@tiptap/html/server";
import { describe, expect, it } from "vitest";
import { documentExtensions } from "@/lib/editor-schema";
import { importFile } from "@/lib/import";

const file = (content: BlobPart, name: string) => new File([content], name);
/** Compares what a reader would see: the stored document rendered back to HTML. */
async function imported(content: BlobPart, name: string) {
  const result = await importFile(file(content, name));
  return { ...result, html: generateHTML(result.document.content, documentExtensions).replace(/ xmlns="[^"]*"/g, "") };
}

describe("text files", () => {
  it("keeps line breaks and blank lines", async () => {
    const { title, html } = await imported("One\r\n\r\nTwo\n", "Meeting notes.txt");
    expect(title).toBe("Meeting notes");
    expect(html).toBe("<p>One</p><p></p><p>Two</p>");
  });

  it("does not interpret markup", async () => {
    const { document } = await imported("<b>hi</b> **there**", "a.txt");
    expect(document.content.content).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "<b>hi</b> **there**" }] },
    ]);
  });

  it("reads older Windows encodings", async () => {
    expect((await imported(new Uint8Array([0x63, 0x61, 0x66, 0xe9]), "a.txt")).html).toBe("<p>café</p>");
  });
});

describe("markdown files", () => {
  it("keeps headings, emphasis and nested lists", async () => {
    const { html } = await imported("# Plan\n\n**Bold** and *italic*\n\n- one\n  - nested\n\n1. first", "a.md");
    expect(html).toContain("<h1>Plan</h1>");
    expect(html).toContain("<strong>Bold</strong> and <em>italic</em>");
    expect(html).toMatch(/<ul><li><p>one\s*<\/p><ul><li><p>nested<\/p><\/li><\/ul><\/li><\/ul>/);
    expect(html).toContain("<ol><li><p>first</p></li></ol>");
  });

  it("simplifies unsupported content and says so", async () => {
    const { html, warnings } = await imported(
      "#### Deep\n\n![logo](x.png)\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] done",
      "a.md",
    );
    expect(html).toMatch(/^<h3>Deep<\/h3><p>A \| B<\/p><p>1 \| 2<\/p><ul>/);
    expect(html).toContain("☑ done");
    expect(html).not.toContain("<img");
    expect(warnings).toEqual(["Images were left out.", "Tables were converted to plain text."]);
  });

  it("keeps code, quotes, rules and links", async () => {
    const { content } = (await imported(
      "```js\nlet a = 1;\n\nrun()\n```\n\n> quoted\n\n---\n\n[site](https://example.com) and `**raw**`",
      "a.md",
    )).document;
    expect(content.content).toMatchObject([
      { type: "codeBlock", attrs: { language: "js" }, content: [{ text: "let a = 1;\n\nrun()" }] },
      { type: "blockquote", content: [{ type: "paragraph" }] },
      { type: "horizontalRule" },
      {
        type: "paragraph",
        content: [
          { text: "site", marks: [{ type: "link", attrs: { href: "https://example.com" } }] },
          { text: " and " },
          { text: "**raw**", marks: [{ type: "code" }] },
        ],
      },
    ]);
  });

  it.each([
    ["unclosed tags", "<b>one <i>two\n\n<ul><li>three"],
    ["stray items and cells", "<li>one</li><td>two</td></p></ul>"],
    ["a heading inside a list", "- # Title\n- text"],
    ["only an image", "![x](y.png)"],
    ["overlapping code and bold", "**a `b` c**"],
  ])("turns %s into a document the editor accepts", async (_name, text) => {
    await expect(importFile(file(text, "a.md"))).resolves.toBeDefined();
  });

  it("refuses extreme nesting instead of running out of memory", async () => {
    await expect(importFile(file("<b>".repeat(50_000), "a.md"))).rejects.toMatchObject({ status: 422 });
    await expect(importFile(file("> ".repeat(50_000), "a.md"))).rejects.toMatchObject({ status: 422 });
  });

  it("drops scripts and unsafe links", async () => {
    const { html } = await imported(
      "<script>alert(1)</script>\n\n<p onclick=\"alert(2)\">text</p>\n\n[click](javascript:alert(3))",
      "a.md",
    );
    expect(html).not.toMatch(/alert|script/);
    expect(html).toContain("text");
    expect(html).toContain("click");
  });
});

describe("Word files", () => {
  it("keeps headings, bold, italic, underline and lists", async () => {
    const buffer = await Packer.toBuffer(
      new Document({
        sections: [{
          children: [
            new Paragraph({ text: "Report", heading: HeadingLevel.HEADING_1 }),
            new Paragraph({
              children: [
                new TextRun({ text: "bold", bold: true }),
                new TextRun({ text: "italic", italics: true }),
                new TextRun({ text: "underlined", underline: {} }),
              ],
            }),
            new Paragraph({ text: "point", bullet: { level: 0 } }),
          ],
        }],
      }),
    );
    const { html } = await imported(new Uint8Array(buffer), "Report.docx");
    expect(html).toBe(
      "<h1>Report</h1><p><strong>bold</strong><em>italic</em><u>underlined</u></p><ul><li><p>point</p></li></ul>",
    );
  });

  it("reports a damaged file", async () => {
    await expect(importFile(file("not a zip", "a.docx"))).rejects.toMatchObject({ status: 422 });
  });
});

describe("limits", () => {
  it.each([
    ["an unsupported type", file("x", "a.pdf"), 415],
    ["an empty file", file("", "a.txt"), 422],
    ["binary data named .txt", file(new Uint8Array([1, 0, 2, 0]), "a.txt"), 422],
    ["a file over 2 MB", file(new Uint8Array(2 * 1024 * 1024 + 1), "a.txt"), 413],
  ])("rejects %s", async (_name, upload, status) => {
    await expect(importFile(upload)).rejects.toMatchObject({ status });
  });
});
