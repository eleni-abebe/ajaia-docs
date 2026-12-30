import { NextResponse } from "next/server";
import { handleAsUser, readJson } from "@/lib/api";
import { deleteDocument, getDocument, renameDocument, saveContent } from "@/lib/documents";
import { parseDocument } from "@/lib/editor-schema";
import { updateBody } from "@/lib/validation";

type Params = { id: string };

export const GET = handleAsUser<Params>(async (request, user, { id }) => {
  const known = Number(request.nextUrl.searchParams.get("version")) || 0;
  return NextResponse.json({ document: await getDocument(user.id, id, known) });
});

export const PATCH = handleAsUser<Params>(async (request, user, { id }) => {
  const body = await readJson(request, updateBody);
  if ("title" in body) {
    await renameDocument(user.id, id, body.title);
    return NextResponse.json({ title: body.title });
  }
  const version = await saveContent(user.id, id, parseDocument(body.content), body.baseVersion);
  return NextResponse.json({ version });
});

export const DELETE = handleAsUser<Params>(async (_request, user, { id }) => {
  await deleteDocument(user.id, id);
  return NextResponse.json({ ok: true });
});
