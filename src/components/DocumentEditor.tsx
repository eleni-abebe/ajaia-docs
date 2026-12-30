"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EditorContent, ReactNodeViewRenderer, useEditor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import { ArrowLeft, UserPlus } from "lucide-react";
import { api, ApiError, messageOf } from "@/lib/client-api";
import { Decision } from "@/lib/decision";
import { documentExtensions } from "@/lib/editor-schema";
import { takeImportNotice } from "@/lib/import-notice";
import { ROLE_LABELS } from "@/lib/labels";
import { SaveQueue, type SaveState } from "@/lib/save-queue";
import type { Agreement, DocumentDetail, User } from "@/lib/types";
import { Account } from "./Account";
import { DecisionContext, DecisionView, indexAgreements } from "./DecisionView";
import { DocumentTitle } from "./DocumentTitle";
import { ShareDialog } from "./ShareDialog";
import { Toolbar } from "./Toolbar";

const STATUS: Record<SaveState["kind"], string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  retrying: "Not saved. Retrying…",
  conflict: "Not saved",
  blocked: "Not saved",
};

const extensions = [
  ...documentExtensions.filter((extension) => extension !== Decision),
  // Same schema as the server, plus an interactive view.
  Decision.extend({ addNodeView: () => ReactNodeViewRenderer(DecisionView) }),
  Placeholder.configure({ placeholder: "Start writing…" }),
];

interface Props {
  initial: DocumentDetail;
  user: User;
  team: User[];
}

export function DocumentEditor({ initial, user, team }: Props) {
  const router = useRouter();
  const url = `/api/documents/${initial.id}`;
  const [doc, setDoc] = useState(initial);
  const [save, setSave] = useState<SaveState>({ kind: "saved" });
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState("");
  const queue = useRef<SaveQueue | null>(null);
  const canEdit = doc.role !== "viewer";

  const editor = useEditor({
    extensions,
    content: initial.content,
    editable: canEdit,
    immediatelyRender: false,
    editorProps: { attributes: { class: "prose", "aria-label": "Document content" } },
    onUpdate: () => queue.current?.changed(),
  });

  useEffect(() => {
    if (!editor) return;
    const q = new SaveQueue({
      version: initial.version,
      read: () => editor.getJSON(),
      send: async (content, baseVersion) =>
        (await api<{ version: number }>("PATCH", url, { content, baseVersion })).version,
      onState: setSave,
    });
    queue.current = q;
    return () => q.dispose();
  }, [editor, initial.version, url]);

  useEffect(() => {
    const message = takeImportNotice(initial.id);
    if (message) setNotice(message);
  }, [initial.id]);

  /** Replaces the editor's text with the server's copy. */
  const applyServerCopy = useCallback(
    (latest: DocumentDetail) => {
      if (latest.content && latest.version !== queue.current?.currentVersion) {
        editor?.commands.setContent(latest.content, { emitUpdate: false });
      }
      editor?.setEditable(latest.role !== "viewer", false);
      queue.current?.reset(latest.version);
      setDoc(latest);
    },
    [editor],
  );

  const loadTheirs = useCallback(async () => {
    try {
      applyServerCopy((await api<{ document: DocumentDetail }>("GET", url)).document);
    } catch {
      setNotice("The latest version couldn't be loaded. Try again.");
    }
  }, [applyServerCopy, url]);

  const answer = useCallback(
    async (method: "PUT" | "DELETE", decisionId: string, text?: string) => {
      await queue.current?.flush();
      if (queue.current?.hasUnsavedChanges) {
        setNotice("Your changes have to be saved before you can answer.");
        return;
      }
      try {
        const target = `${url}/decisions/${encodeURIComponent(decisionId)}/agreement`;
        const { agreements } = await api<{ agreements: Agreement[] }>(method, target, text ? { text } : undefined);
        setDoc((current) => ({ ...current, agreements }));
        setNotice("");
      } catch (e) {
        // Show the new wording first, then the message that refers to it.
        if (e instanceof ApiError && e.status === 409) await loadTheirs();
        setNotice(messageOf(e));
      }
    },
    [loadTheirs, url],
  );

  // Kept stable, so decisions re-render when agreements change and not on every status update.
  const decisions = useMemo(
    () => ({
      user,
      people: [doc.owner, ...doc.collaborators],
      agreements: indexAgreements(doc.agreements),
      agree: (id: string, text: string) => answer("PUT", id, text),
      withdraw: (id: string) => answer("DELETE", id),
    }),
    [user, doc.owner, doc.collaborators, doc.agreements, answer],
  );

  // Returning to an idle tab picks up other people's changes, so edits start from the latest text.
  useEffect(() => {
    async function refresh() {
      if (!queue.current || queue.current.hasUnsavedChanges) return;
      try {
        const { document: latest } = await api<{ document: DocumentDetail }>("GET", `${url}?version=${queue.current.currentVersion}`);
        if (!queue.current.hasUnsavedChanges) applyServerCopy(latest);
      } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
          editor?.setEditable(false, false);
          setSave({ kind: "blocked", message: e.message });
        }
      }
    }
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [applyServerCopy, editor, url]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (!queue.current?.hasUnsavedChanges) return;
      void queue.current.flush();
      event.preventDefault();
    }
    function saveShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void queue.current?.flush();
      }
    }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", saveShortcut);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", saveShortcut);
    };
  }, []);

  /** Finishes saving before leaving; asks first if that wasn't possible. */
  async function readyToLeave() {
    await queue.current?.flush();
    return (
      !queue.current?.hasUnsavedChanges ||
      window.confirm("Your latest changes aren't saved. Leave and lose them?")
    );
  }

  async function goBack() {
    if (await readyToLeave()) router.push("/");
  }

  return (
    <div className="document-page">
      <header className="document-header">
        <button className="icon-button" onClick={goBack} aria-label="Back to documents">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        <div className="document-heading">
          <DocumentTitle
            title={doc.title}
            canEdit={canEdit}
            onRename={async (title) => {
              await api("PATCH", url, { title });
              setDoc((current) => ({ ...current, title }));
            }}
          />
          <p className="document-meta">
            <span className={`role ${doc.role}`}>{ROLE_LABELS[doc.role]}</span>
            {doc.role !== "owner" && <span>Owned by {doc.owner.name}</span>}
            {canEdit && (
              <span className={`save-state ${save.kind}`} role="status">{STATUS[save.kind]}</span>
            )}
          </p>
        </div>
        {doc.role === "owner" && (
          <button className="button primary" onClick={() => setSharing(true)}>
            <UserPlus size={17} aria-hidden="true" />
            Share
          </button>
        )}
        <Account user={user} beforeSwitch={readyToLeave} />
      </header>

      {canEdit && editor && <Toolbar editor={editor} />}

      {save.kind === "conflict" && (
        <div className="banner warning" role="alert">
          <p>
            <strong>{save.message}</strong> Your changes are still here but aren&apos;t saved. Choose which
            version to keep; the other one will be lost.
          </p>
          <div className="banner-actions">
            <button className="button" onClick={loadTheirs}>Load the newer version</button>
            <button className="button" onClick={() => void queue.current?.keepMine()}>Keep my version</button>
          </div>
        </div>
      )}
      {save.kind === "blocked" && (
        <div className="banner warning" role="alert">
          <p><strong>{save.message}</strong> Copy anything you need before leaving this page.</p>
        </div>
      )}
      {notice && (
        <div className="banner" role="status">
          <p>{notice}</p>
          <button className="link-button" onClick={() => setNotice("")}>Dismiss</button>
        </div>
      )}

      <main className="desk">
        <DecisionContext value={decisions}>
          <EditorContent editor={editor} className="page" />
        </DecisionContext>
      </main>

      {sharing && (
        <ShareDialog
          doc={doc}
          team={team}
          onChange={(collaborators) => setDoc((current) => ({ ...current, collaborators }))}
          onClose={() => setSharing(false)}
        />
      )}
    </div>
  );
}
