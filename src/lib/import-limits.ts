/** Shared by the file picker, the interface copy and the server-side checks. */
export const IMPORT_EXTENSIONS = [".txt", ".md", ".docx"] as const;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMPORT_HINT = "Accepts .txt, .md and .docx files up to 2 MB";
