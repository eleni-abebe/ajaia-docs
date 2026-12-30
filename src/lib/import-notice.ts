/** Carries the outcome of an import from the document list to the document it created. */
const key = (documentId: string) => `import-notice:${documentId}`;

export function saveImportNotice(documentId: string, fileName: string, warnings: string[]) {
  sessionStorage.setItem(key(documentId), [`Imported from ${fileName}.`, ...warnings].join(" "));
}

export function takeImportNotice(documentId: string): string | null {
  const notice = sessionStorage.getItem(key(documentId));
  sessionStorage.removeItem(key(documentId));
  return notice;
}
