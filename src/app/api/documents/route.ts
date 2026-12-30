import { NextResponse } from "next/server";
import { handleAsUser } from "@/lib/api";
import { createDocument, listDocuments } from "@/lib/documents";
import { EMPTY_DOCUMENT } from "@/lib/editor-schema";

export const GET = handleAsUser(async (_request, user) =>
  NextResponse.json({ documents: await listDocuments(user.id) }),
);

export const POST = handleAsUser(async (_request, user) => {
  const id = await createDocument(user.id, "Untitled document", EMPTY_DOCUMENT);
  return NextResponse.json({ id }, { status: 201 });
});
