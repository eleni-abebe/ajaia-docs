import { NextResponse } from "next/server";
import { handleAsUser, readJson } from "@/lib/api";
import { shareDocument } from "@/lib/documents";
import { shareBody } from "@/lib/validation";

export const PUT = handleAsUser<{ id: string }>(async (request, user, { id }) => {
  const { email, role } = await readJson(request, shareBody);
  return NextResponse.json({ collaborators: await shareDocument(user.id, id, email, role) });
});
