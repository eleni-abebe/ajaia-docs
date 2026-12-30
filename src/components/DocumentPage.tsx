"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, messageOf } from "@/lib/client-api";
import type { DocumentDetail, User } from "@/lib/types";
import { DocumentEditor } from "./DocumentEditor";

/**
 * Loads in the browser instead of during server rendering: the router can replay a
 * cached page on Back, and an old copy would conflict with the user's own last save.
 */
export function DocumentPage({ id, user, team }: { id: string; user: User; team: User[] }) {
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<{ document: DocumentDetail }>("GET", `/api/documents/${id}`)
      .then((result) => active && setDocument(result.document))
      .catch((e) => active && setError(messageOf(e)));
    return () => {
      active = false;
    };
  }, [id]);

  if (error) {
    return (
      <main className="message-page">
        <h1>Can&apos;t open this document</h1>
        <p>{error}</p>
        <Link className="button primary" href="/">Back to documents</Link>
      </main>
    );
  }
  if (!document) return <p className="message-page muted" role="status">Opening document…</p>;
  return <DocumentEditor initial={document} user={user} team={team} />;
}
