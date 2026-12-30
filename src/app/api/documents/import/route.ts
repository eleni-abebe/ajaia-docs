import { NextResponse } from "next/server";
import { assertSize, handleAsUser } from "@/lib/api";
import { createDocument } from "@/lib/documents";
import { AppError } from "@/lib/errors";
import { importFile } from "@/lib/import";
import { IMPORT_MAX_BYTES } from "@/lib/import-limits";

export const POST = handleAsUser(async (request, user) => {
  // Allows a little extra for the form around the file; importFile checks the file itself.
  assertSize(request, IMPORT_MAX_BYTES + 64 * 1024, "That file is larger than 2 MB.");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new AppError(400, "Choose a file to import.");
  const { title, document, warnings } = await importFile(file);
  const id = await createDocument(user.id, title, document);
  return NextResponse.json({ id, warnings }, { status: 201 });
});
