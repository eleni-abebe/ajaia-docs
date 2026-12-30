"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FilePlus2, Trash2, Upload } from "lucide-react";
import { api, messageOf } from "@/lib/client-api";
import { IMPORT_EXTENSIONS, IMPORT_HINT, IMPORT_MAX_BYTES } from "@/lib/import-limits";
import { saveImportNotice } from "@/lib/import-notice";
import { ROLE_LABELS } from "@/lib/labels";
import type { DocumentSummary, User } from "@/lib/types";
import { Account } from "./Account";
import { Avatar } from "./Avatar";

export function Dashboard({ user }: { user: User }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [busy, setBusy] = useState<"create" | "import" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setDocuments((await api<{ documents: DocumentSummary[] }>("GET", "/api/documents")).documents);
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  useEffect(() => {
    void load();
    window.addEventListener("focus", load); // Picks up documents shared while the tab was idle.
    return () => window.removeEventListener("focus", load);
  }, [load]);

  async function create() {
    setBusy("create");
    setError("");
    try {
      const { id } = await api<{ id: string }>("POST", "/api/documents");
      router.push(`/documents/${id}`);
    } catch (e) {
      setError(messageOf(e));
      setBusy(null);
    }
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // So choosing the same file again still fires a change.
    if (!file) return;
    setError("");
    if (file.size > IMPORT_MAX_BYTES) {
      setError("That file is larger than 2 MB.");
      return;
    }
    setBusy("import");
    try {
      const form = new FormData();
      form.set("file", file);
      const result = await api<{ id: string; warnings: string[] }>("POST", "/api/documents/import", form);
      saveImportNotice(result.id, file.name, result.warnings);
      router.push(`/documents/${result.id}`);
    } catch (e) {
      setError(messageOf(e));
      setBusy(null);
    }
  }

  async function remove(doc: DocumentSummary) {
    const shared = doc.shareCount > 0 ? " Everyone it is shared with will lose it too." : "";
    if (!window.confirm(`Delete "${doc.title}"? This can't be undone.${shared}`)) return;
    setError("");
    try {
      await api("DELETE", `/api/documents/${doc.id}`);
      setDocuments((current) => current?.filter((d) => d.id !== doc.id) ?? null);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  const owned = documents?.filter((d) => d.role === "owner");
  const shared = documents?.filter((d) => d.role !== "owner");

  return (
    <>
      <header className="site-header">
        <span className="brand">Ajaia Docs</span>
        <Account user={user} />
      </header>
      <main className="dashboard">
        <div className="dashboard-top">
          <h1>Documents</h1>
          <div className="actions">
            <button className="button" onClick={() => fileInput.current?.click()} disabled={busy !== null}>
              <Upload size={17} aria-hidden="true" />
              {busy === "import" ? "Importing…" : "Import file"}
            </button>
            <button className="button primary" onClick={create} disabled={busy !== null}>
              <FilePlus2 size={17} aria-hidden="true" />
              {busy === "create" ? "Creating…" : "New document"}
            </button>
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label="File to import"
              accept={IMPORT_EXTENSIONS.join(",")}
              onChange={importFile}
            />
            <p className="muted hint">{IMPORT_HINT}</p>
          </div>
        </div>

        {error && <p className="error" role="alert">{error}</p>}
        {!documents && !error && <p className="muted" role="status">Loading documents…</p>}

        {owned && (
          <section aria-labelledby="owned-heading">
            <h2 id="owned-heading">Owned by me</h2>
            {owned.length === 0 ? (
              <p className="empty">You don&apos;t own any documents yet. Create one, or import a file.</p>
            ) : (
              <ul className="documents">
                {owned.map((doc) => (
                  <li key={doc.id}>
                    <Title doc={doc} />
                    <span className="document-access muted">
                      {doc.shareCount === 0
                        ? "Private"
                        : `Shared with ${doc.shareCount} ${doc.shareCount === 1 ? "person" : "people"}`}
                    </span>
                    <EditedAt iso={doc.updatedAt} />
                    <button className="icon-button" onClick={() => remove(doc)} aria-label={`Delete ${doc.title}`}>
                      <Trash2 size={17} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {shared && (
          <section aria-labelledby="shared-heading">
            <h2 id="shared-heading">Shared with me</h2>
            {shared.length === 0 ? (
              <p className="empty">Nothing yet. Documents your teammates share with you appear here.</p>
            ) : (
              <ul className="documents">
                {shared.map((doc) => (
                  <li key={doc.id}>
                    <Title doc={doc} />
                    <span className="document-access">
                      <Avatar user={doc.owner} />
                      <span>{doc.owner.name}</span>
                      <span className={`role ${doc.role}`}>{ROLE_LABELS[doc.role]}</span>
                    </span>
                    <EditedAt iso={doc.updatedAt} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </main>
    </>
  );
}

function Title({ doc }: { doc: DocumentSummary }) {
  const count = doc.pendingDecisions;
  return (
    <span className="document-name">
      {/* Prefetching would send a request for every document in view. */}
      <Link href={`/documents/${doc.id}`} prefetch={false}>{doc.title}</Link>
      {count > 0 && (
        <span className="pending">{count === 1 ? "1 decision needs" : `${count} decisions need`} your answer</span>
      )}
    </span>
  );
}

function EditedAt({ iso }: { iso: string }) {
  const date = new Date(iso);
  const today = date.toDateString() === new Date().toDateString();
  const label = today
    ? date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
  return <time className="muted" dateTime={iso} title={date.toLocaleString()}>Edited {label}</time>;
}
