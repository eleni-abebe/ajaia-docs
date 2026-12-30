import type { JSONContent } from "@tiptap/core";

/** Roles that can be granted. Ownership is a property of the document, not a grant. */
export type ShareRole = "viewer" | "editor";
export type AccessRole = "owner" | ShareRole;

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Collaborator extends User {
  role: ShareRole;
}

/** Someone agreed to a decision, worded exactly like `text`. */
export interface Agreement {
  decisionId: string;
  userId: string;
  text: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  role: AccessRole;
  owner: User;
  shareCount: number;
  /** Decisions whose current wording this user has not agreed to. */
  pendingDecisions: number;
  updatedAt: string;
}

export interface DocumentDetail {
  id: string;
  title: string;
  /** Null when the caller said it already has this version. */
  content: JSONContent | null;
  /** Increments on every content save; used to detect conflicting edits. */
  version: number;
  role: AccessRole;
  owner: User;
  updatedAt: string;
  updatedBy: User;
  collaborators: Collaborator[];
  agreements: Agreement[];
}
