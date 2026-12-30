"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { decisionText } from "@/lib/decision";
import type { Agreement, User } from "@/lib/types";
import { diffWords } from "@/lib/word-diff";

/** decision id -> user id -> the wording that user agreed to */
type AgreementIndex = Map<string, Map<string, string>>;

/** Built once per change, so each decision looks up its own answers instead of scanning them all. */
export function indexAgreements(agreements: Agreement[]): AgreementIndex {
  const index: AgreementIndex = new Map();
  for (const { decisionId, userId, text } of agreements) {
    const answers = index.get(decisionId) ?? new Map<string, string>();
    index.set(decisionId, answers.set(userId, text));
  }
  return index;
}

interface DecisionContextValue {
  user: User;
  people: User[];
  agreements: AgreementIndex;
  agree: (decisionId: string, text: string) => Promise<void>;
  withdraw: (decisionId: string) => Promise<void>;
}

export const DecisionContext = createContext<DecisionContextValue | null>(null);

const names = (people: User[]) => new Intl.ListFormat("en").format(people.map((p) => p.name));

/** Compares each agreement with the text on screen, so an edit shows its effect as it is typed. */
export function DecisionView({ node }: NodeViewProps) {
  const context = useContext(DecisionContext);
  const [busy, setBusy] = useState(false);
  const id = String(node.attrs.id);
  const text = decisionText(node);
  const answers = context?.agreements.get(id);
  const mine = context ? answers?.get(context.user.id) : undefined;
  const changes = useMemo(
    () => (text && mine !== undefined && mine !== text ? diffWords(mine, text) : null),
    [mine, text],
  );
  if (!context) return null;

  const { people } = context;
  const agreedText = (person: User) => answers?.get(person.id);

  const agreed = people.filter((p) => agreedText(p) === text);
  const outdated = people.filter((p) => agreedText(p) !== undefined && agreedText(p) !== text);
  const waiting = people.filter((p) => agreedText(p) === undefined);
  const settled = text !== "" && agreed.length === people.length;

  const status = !text
    ? "Write the decision here"
    : settled
      ? people.length === 1 ? "You agreed" : "Everyone agreed"
      : outdated.length > 0
        ? "Changed since it was agreed"
        : `${agreed.length} of ${people.length} agreed`;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    await action();
    setBusy(false);
  }

  return (
    <NodeViewWrapper
      className={`decision ${settled ? "settled" : outdated.length > 0 ? "changed" : ""}`}
      role="group"
      aria-label="Decision"
    >
      <NodeViewContent className="decision-text" />
      <div className="decision-status" contentEditable={false}>
        <div className="decision-row">
          <strong>{status}</strong>
          {text && mine !== text && (
            <button className="button primary" disabled={busy} onClick={() => run(() => context.agree(id, text))}>
              {mine === undefined ? "Agree" : "Agree to new wording"}
            </button>
          )}
          {text && mine === text && (
            <button className="link-button" disabled={busy} onClick={() => run(() => context.withdraw(id))}>
              Withdraw
            </button>
          )}
        </div>
        {text && !settled && (
          <>
            {agreed.length > 0 && <p>Agreed: {names(agreed)}</p>}
            {outdated.length > 0 && <p>Agreed to earlier wording: {names(outdated)}</p>}
            {waiting.length > 0 && <p>No answer yet: {names(waiting)}</p>}
          </>
        )}
        {changes && (
          <p className="reworded">
            Since you agreed:{" "}
            {changes.map((part, index) =>
              part.kind === "removed" ? <del key={index}>{part.text}</del>
              : part.kind === "added" ? <ins key={index}>{part.text}</ins>
              : <span key={index}>{part.text}</span>,
            )}
          </p>
        )}
      </div>
    </NodeViewWrapper>
  );
}
