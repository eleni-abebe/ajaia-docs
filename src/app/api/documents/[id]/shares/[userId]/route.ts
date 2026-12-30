import { NextResponse } from "next/server";
import { handleAsUser } from "@/lib/api";
import { revokeShare } from "@/lib/documents";

export const DELETE = handleAsUser<{ id: string; userId: string }>(async (_request, user, params) => {
  return NextResponse.json({ collaborators: await revokeShare(user.id, params.id, params.userId) });
});
