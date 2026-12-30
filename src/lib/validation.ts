import { z } from "zod";
import { MAX_TITLE_LENGTH } from "./limits";


const title = z
  .string()
  .trim()
  .min(1, "Give the document a title.")
  .max(MAX_TITLE_LENGTH, `Titles can be up to ${MAX_TITLE_LENGTH} characters.`);

export const signInBody = z.object({ userId: z.string() });

/** A rename or a content save. They are separate because only saves can conflict. */
export const updateBody = z.union([
  z.strictObject({ title }),
  z.strictObject({ content: z.looseObject({ type: z.literal("doc") }), baseVersion: z.int().positive() }),
]);

export const agreementBody = z.object({ text: z.string().min(1) });

export const shareBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")),
  role: z.enum(["viewer", "editor"]),
});
