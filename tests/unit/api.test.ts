import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { createClient, type InStatement } from "@libsql/client";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Real route handlers against a real, temporary database. Set before the first query opens it.
process.env.TURSO_DATABASE_URL = `file:${path.join(mkdtempSync(path.join(tmpdir(), "ajaia-docs-")), "test.db")}`;

import { DELETE as signOut, POST as signIn } from "@/app/api/session/route";
import { GET as list, POST as create } from "@/app/api/documents/route";
import { POST as importDocument } from "@/app/api/documents/import/route";
import { DELETE as remove, GET as read, PATCH as update } from "@/app/api/documents/[id]/route";
import { PUT as share } from "@/app/api/documents/[id]/shares/route";
import { DELETE as withdraw, PUT as agree } from "@/app/api/documents/[id]/decisions/[decisionId]/agreement/route";
import { getDb } from "@/lib/db";
import { DELETE as revoke } from "@/app/api/documents/[id]/shares/[userId]/route";

type Handler = (request: NextRequest, context: { params: Promise<never> }) => Promise<Response>;

async function call(handler: unknown, cookie: string, params: object = {}, body?: unknown, query = "") {
  const request = new NextRequest(`http://localhost/api${query}`, {
    method: "POST", // Handlers are called directly, so the method only has to allow a body.
    headers: cookie ? { cookie } : {},
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await (handler as Handler)(request, { params: Promise.resolve(params as never) });
  return { status: response.status, data: await response.json(), response };
}

async function session(userId: string) {
  const { response } = await call(signIn, "", {}, { userId });
  return response.headers.get("set-cookie")!.split(";")[0];
}

const body = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text }] }],
});

let maya: string, daniel: string, priya: string;
beforeAll(async () => {
  [maya, daniel, priya] = [await session("maya"), await session("daniel"), await session("priya")];
});

async function newDocument() {
  const { status, data } = await call(create, maya);
  expect(status).toBe(201);
  return { id: data.id as string };
}
const shareWith = (id: string, email: string, role: string, as = maya) => call(share, as, { id }, { email, role });

describe("sessions", () => {
  it("rejects requests without a valid session", async () => {
    expect((await call(list, "")).status).toBe(401);
    expect((await call(list, "session=made-up")).status).toBe(401);
    expect((await call(signIn, "", {}, { userId: "nobody" })).status).toBe(400);
  });

  it("ends the session on the server when signing out", async () => {
    const cookie = await session("maya");
    expect((await call(list, cookie)).status).toBe(200);
    await call(signOut, cookie);
    expect((await call(list, cookie)).status).toBe(401);
  });
});

describe("access", () => {
  it("hides a document from everyone but its owner until it is shared", async () => {
    const doc = await newDocument();
    const content = { content: body("x"), baseVersion: 1 };
    expect((await call(read, daniel, doc)).status).toBe(404);
    expect((await call(update, daniel, doc, content)).status).toBe(404);
    expect((await call(remove, daniel, doc)).status).toBe(404);
    expect((await shareWith(doc.id, "daniel@example.com", "editor", daniel)).status).toBe(404);
    expect((await call(list, daniel)).data.documents.some((d: { id: string }) => d.id === doc.id)).toBe(false);
  });

  it("lets viewers read but not change anything", async () => {
    const doc = await newDocument();
    await shareWith(doc.id, "priya@example.com", "viewer");
    const opened = await call(read, priya, doc);
    expect(opened.data.document).toMatchObject({ role: "viewer", owner: { id: "maya" } });
    expect((await call(update, priya, doc, { content: body("x"), baseVersion: 1 })).status).toBe(403);
    expect((await call(update, priya, doc, { title: "Mine now" })).status).toBe(403);
    expect((await call(remove, priya, doc)).status).toBe(403);
  });

  it("lets editors write and rename, but not share, revoke or delete", async () => {
    const doc = await newDocument();
    await shareWith(doc.id, " Daniel@Example.com ", "editor");
    expect((await call(update, daniel, doc, { content: body("From Daniel"), baseVersion: 1 })).status).toBe(200);
    expect((await call(update, daniel, doc, { title: "Renamed" })).status).toBe(200);
    expect((await shareWith(doc.id, "priya@example.com", "viewer", daniel)).status).toBe(403);
    expect((await call(revoke, daniel, { ...doc, userId: "daniel" })).status).toBe(403);
    expect((await call(remove, daniel, doc)).status).toBe(403);

    const { document } = (await call(read, maya, doc)).data;
    expect(document).toMatchObject({ title: "Renamed", content: body("From Daniel"), updatedBy: { id: "daniel" } });
  });

  it("applies role changes and removals immediately", async () => {
    const doc = await newDocument();
    await shareWith(doc.id, "daniel@example.com", "editor");
    const changed = await shareWith(doc.id, "daniel@example.com", "viewer");
    expect(changed.data.collaborators).toMatchObject([{ id: "daniel", role: "viewer" }]);
    expect((await call(update, daniel, doc, { title: "No" })).status).toBe(403);
    await call(revoke, maya, { ...doc, userId: "daniel" });
    expect((await call(read, daniel, doc)).status).toBe(404);
  });

  it("explains invalid shares", async () => {
    const { id } = await newDocument();
    expect(await shareWith(id, "stranger@example.com", "viewer")).toMatchObject({
      status: 404,
      data: { error: "No account uses stranger@example.com." },
    });
    expect((await shareWith(id, "maya@example.com", "viewer")).status).toBe(400);
    expect((await shareWith(id, "not-an-email", "viewer")).data.error).toBe("Enter a valid email address.");
    expect((await shareWith(id, "daniel@example.com", "owner")).status).toBe(400);
  });

  it("removes a deleted document for everyone", async () => {
    const doc = await newDocument();
    await shareWith(doc.id, "daniel@example.com", "editor");
    expect((await call(remove, maya, doc)).status).toBe(200);
    expect((await call(read, maya, doc)).status).toBe(404);
    expect((await call(read, daniel, doc)).status).toBe(404);
  });
});

describe("saving", () => {
  it("refuses to overwrite a newer version", async () => {
    const doc = await newDocument();
    await shareWith(doc.id, "daniel@example.com", "editor");
    await call(update, daniel, doc, { content: body("Daniel's edit"), baseVersion: 1 });

    const stale = await call(update, maya, doc, { content: body("Maya's edit"), baseVersion: 1 });
    expect(stale).toMatchObject({
      status: 409,
      data: { error: "Daniel Okafor saved a newer version of this document.", version: 2 },
    });
    expect((await call(read, maya, doc)).data.document.content).toEqual(body("Daniel's edit"));
  });

  it("lets only one of several simultaneous saves succeed", async () => {
    const doc = await newDocument();
    const results = await Promise.all(
      ["a", "b", "c", "d"].map((t) => call(update, maya, doc, { content: body(t), baseVersion: 1 })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
  });

  it("rejects content the editor could not open", async () => {
    const doc = await newDocument();
    const save = (content: unknown) => call(update, maya, doc, { content, baseVersion: 1 });
    expect((await save({ type: "doc", content: [{ type: "iframe" }] })).status).toBe(400);
    expect((await save({ type: "paragraph" })).status).toBe(400);
    expect((await save({ type: "doc", content: [{ type: "text", text: "loose" }] })).status).toBe(400);
  });

  it("validates titles", async () => {
    const doc = await newDocument();
    const blank = await call(update, maya, doc, { title: "   " });
    expect(blank).toMatchObject({ status: 400, data: { error: "Give the document a title." } });
    expect((await call(update, maya, doc, { title: "x".repeat(201) })).status).toBe(400);
  });
});

describe("decisions", () => {
  const decision = (text: string, ...marks: string[]) => ({
    type: "doc",
    content: [{
      type: "decision",
      attrs: { id: "d1" },
      content: [{
        type: "paragraph",
        content: [{ type: "text", text, ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}) }],
      }],
    }],
  });
  const pending = async (cookie: string, id: string) =>
    (await call(list, cookie)).data.documents.find((d: { id: string }) => d.id === id).pendingDecisions;

  async function withDecision(text: string) {
    const doc = await newDocument();
    await shareWith(doc.id, "priya@example.com", "viewer");
    await call(update, maya, doc, { content: decision(text), baseVersion: 1 });
    return { ...doc, decisionId: "d1" };
  }

  it("lets a viewer agree, and reopens the question only when the wording changes", async () => {
    const doc = await withDecision("Ship on Monday");
    expect(await pending(priya, doc.id)).toBe(1);
    expect((await call(agree, priya, doc, { text: "Ship on Monday" })).data.agreements).toEqual([
      { decisionId: "d1", userId: "priya", text: "Ship on Monday" },
    ]);
    expect(await pending(priya, doc.id)).toBe(0);
    expect(await pending(maya, doc.id)).toBe(1);

    await call(update, maya, doc, { content: decision("Ship on Monday", "bold"), baseVersion: 2 });
    expect(await pending(priya, doc.id)).toBe(0); // Formatting is not a change of wording.
    await call(update, maya, doc, { content: decision("Ship on Friday"), baseVersion: 3 });
    expect(await pending(priya, doc.id)).toBe(1);
    await call(update, maya, doc, { content: decision("Ship on Monday"), baseVersion: 4 });
    expect(await pending(priya, doc.id)).toBe(0); // Restoring the wording restores the agreement.
  });

  it("refuses agreement to wording that is no longer current", async () => {
    const doc = await withDecision("Budget is 10k");
    await call(update, maya, doc, { content: decision("Budget is 50k"), baseVersion: 2 });
    expect((await call(agree, priya, doc, { text: "Budget is 10k" })).status).toBe(409);
    expect((await call(read, priya, doc)).data.document.agreements).toEqual([]);
  });

  it("can be withdrawn, and is closed to people without access", async () => {
    const doc = await withDecision("Hire two people");
    await call(agree, priya, doc, { text: "Hire two people" });
    expect((await call(withdraw, priya, doc)).data.agreements).toEqual([]);
    expect((await call(agree, daniel, doc, { text: "Hire two people" })).status).toBe(404);
    expect((await call(agree, "", doc, { text: "Hire two people" })).status).toBe(401);
  });

  it("does not stand in the way of deleting the document", async () => {
    const doc = await withDecision("Temporary");
    await call(agree, priya, doc, { text: "Temporary" });
    expect((await call(remove, maya, doc)).status).toBe(200);
  });
});

describe("efficiency", () => {
  it("does not resend content the browser already has", async () => {
    const doc = await newDocument();
    const same = await call(read, maya, doc, undefined, "?version=1");
    expect(same.data.document).toMatchObject({ version: 1, content: null, role: "owner" });
    await call(update, maya, doc, { content: body("new"), baseVersion: 1 });
    const newer = await call(read, maya, doc, undefined, "?version=1");
    expect(newer.data.document).toMatchObject({ version: 2, content: body("new") });
    expect((await call(read, maya, doc, undefined, "?version=abc")).status).toBe(200);
  });

  it("never reads a whole table to answer a request", async () => {
    const db = await getDb();
    const doc = await newDocument();
    const statements: InStatement[] = [];
    const execute = vi.spyOn(db, "execute");
    const batch = vi.spyOn(db, "batch");
    await call(list, maya);
    await call(read, maya, doc);
    await call(update, maya, doc, { content: body("x"), baseVersion: 1 });
    await shareWith(doc.id, "daniel@example.com", "editor");
    for (const [statement] of execute.mock.calls) statements.push(statement as InStatement);
    for (const [group] of batch.mock.calls) statements.push(...(group as InStatement[]));
    execute.mockRestore();
    batch.mockRestore();

    expect(statements.length).toBeGreaterThan(8);
    // Its own connection, because the local driver leaves an explained write open.
    const inspector = createClient({ url: process.env.TURSO_DATABASE_URL! });
    for (const statement of statements) {
      const { sql, args } = statement as { sql: string; args: [] };
      const { rows } = await inspector.execute({ sql: `EXPLAIN QUERY PLAN ${sql}`, args });
      const scans = rows.map((row) => String(row.detail)).filter((d) => /^SCAN (?!mine|x\b|json_each|\(|CONSTANT)/.test(d));
      expect(scans, sql).toEqual([]);
    }
    inspector.close();
  });
});

describe("importing", () => {
  it("creates a document owned by the person who uploaded the file", async () => {
    const form = new FormData();
    form.set("file", new File(["# Hello"], "Greeting.md"));
    const { status, data } = await call(importDocument, priya, {}, form);
    expect(status).toBe(201);
    const { document } = (await call(read, priya, { id: data.id })).data;
    expect(document).toMatchObject({ title: "Greeting", role: "owner" });
    expect(document.content.content[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
  });

  it("requires a file", async () => {
    expect((await call(importDocument, priya, {}, new FormData())).status).toBe(400);
  });
});
