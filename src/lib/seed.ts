import type { JSONContent } from "@tiptap/core";
import type { Agreement, ShareRole, User } from "./types";

export const SEED_USERS: User[] = [
  { id: "maya", name: "Maya Chen", email: "maya@example.com" },
  { id: "daniel", name: "Daniel Okafor", email: "daniel@example.com" },
  { id: "priya", name: "Priya Nair", email: "priya@example.com" },
];

interface SeedDocument {
  id: string;
  ownerId: string;
  title: string;
  content: JSONContent;
  shares: { userId: string; role: ShareRole }[];
  agreements: Agreement[];
}

const text = (value: string, ...marks: string[]): JSONContent => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const h = (level: number, value: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});
const list = (type: "bulletList" | "orderedList", ...items: JSONContent[][]): JSONContent => ({
  type,
  content: items.map((item) => ({ type: "listItem", content: [p(...item)] })),
});

/** One document per access level, so sharing is visible from the first sign-in. */
export const SEED_DOCUMENTS: SeedDocument[] = [
  {
    id: "seed-launch-plan",
    ownerId: "maya",
    title: "Spring launch plan",
    shares: [
      { userId: "daniel", role: "editor" },
      { userId: "priya", role: "viewer" },
    ],
    // Maya agreed to today's wording, Daniel to an earlier one, and Priya hasn't answered.
    agreements: [
      { decisionId: "beta", userId: "maya", text: "The beta opens to every internal team on 3 March." },
      { decisionId: "beta", userId: "daniel", text: "The beta opens to the support team on 3 March." },
    ],
    content: {
      type: "doc",
      content: [
        h(1, "Spring launch plan"),
        p(
          text("Maya owns this document. Daniel can "),
          text("edit", "bold"),
          text(" it and Priya can only "),
          text("view", "bold"),
          text(" it. Switch accounts to see each version."),
        ),
        {
          type: "decision",
          attrs: { id: "beta" },
          content: [p(text("The beta opens to every internal team on 3 March."))],
        },
        h(2, "Goals"),
        list(
          "bulletList",
          [text("Find the problems before customers do")],
          [text("Collect feedback in "), text("one", "italic"), text(" place")],
        ),
        h(2, "Order of work"),
        list(
          "orderedList",
          [text("Agree on the scope")],
          [text("Dry run with the support team")],
          [text("Announce it", "underline")],
        ),
      ],
    },
  },
  {
    id: "seed-interview-notes",
    ownerId: "daniel",
    title: "Customer interview notes",
    shares: [{ userId: "maya", role: "viewer" }],
    agreements: [],
    content: {
      type: "doc",
      content: [
        h(1, "Customer interview notes"),
        p(text("Daniel owns this document and Maya can view it.")),
        h(2, "What we heard"),
        list(
          "bulletList",
          [text("People lose track of which draft is current")],
          [text("Sharing should take one step", "bold")],
        ),
      ],
    },
  },
];
