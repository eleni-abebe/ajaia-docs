"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { api, messageOf } from "@/lib/client-api";
import type { Collaborator, DocumentDetail, ShareRole, User } from "@/lib/types";
import { Avatar } from "./Avatar";

interface Props {
  doc: DocumentDetail;
  team: User[];
  onChange: (collaborators: Collaborator[]) => void;
  onClose: () => void;
}

export function ShareDialog({ doc, team, onChange, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/documents/${doc.id}/shares`;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function update(method: string, target: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      onChange((await api<{ collaborators: Collaborator[] }>(method, target, body)).collaborators);
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    if (await update("PUT", url, { email, role })) setEmail("");
  }

  const suggestions = team.filter(
    (u) => u.id !== doc.owner.id && !doc.collaborators.some((c) => c.id === u.id),
  );

  return (
    <dialog ref={dialog} className="share" aria-labelledby="share-heading" onClose={onClose}>
      <div className="share-top">
        <h2 id="share-heading">Share &quot;{doc.title}&quot;</h2>
        <button className="icon-button" onClick={() => dialog.current?.close()} aria-label="Close">
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={add} noValidate>
        <label htmlFor="share-email">Email</label>
        <div className="share-form">
          <input
            id="share-email"
            type="email"
            list="teammates"
            autoComplete="off"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <datalist id="teammates">
            {suggestions.map((u) => <option key={u.id} value={u.email}>{u.name}</option>)}
          </datalist>
          <RoleSelect label="Access for new person" value={role} onChange={setRole} />
          <button className="button primary" disabled={busy || !email.trim()}>Share</button>
        </div>
      </form>
      {error && <p className="error" role="alert">{error}</p>}

      <h3>People with access</h3>
      <ul className="people">
        <li>
          <Avatar user={doc.owner} />
          <span className="person"><strong>{doc.owner.name} (you)</strong><span className="muted">{doc.owner.email}</span></span>
          <span className="muted">Owner</span>
        </li>
        {doc.collaborators.map((person) => (
          <li key={person.id}>
            <Avatar user={person} />
            <span className="person"><strong>{person.name}</strong><span className="muted">{person.email}</span></span>
            <RoleSelect
              label={`Access for ${person.name}`}
              value={person.role}
              disabled={busy}
              onChange={(next) => void update("PUT", url, { email: person.email, role: next })}
            />
            <button
              className="icon-button"
              disabled={busy}
              onClick={() => void update("DELETE", `${url}/${person.id}`)}
              aria-label={`Remove ${person.name}`}
            >
              <X size={17} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {doc.collaborators.length === 0 && <p className="muted">Only you can open this document.</p>}
    </dialog>
  );
}

function RoleSelect(props: {
  label: string;
  value: ShareRole;
  disabled?: boolean;
  onChange: (role: ShareRole) => void;
}) {
  return (
    <select
      aria-label={props.label}
      value={props.value}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value as ShareRole)}
    >
      <option value="editor">Can edit</option>
      <option value="viewer">Can view</option>
    </select>
  );
}
