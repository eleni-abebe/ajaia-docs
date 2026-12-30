import { randomUUID } from "node:crypto";
import type { Row } from "@libsql/client";
import { getDb } from "./db";
import type { ParsedDocument } from "./editor-schema";
import { AppError, notFound } from "./errors";
import type { AccessRole, Agreement, Collaborator, DocumentDetail, DocumentSummary, ShareRole, User } from "./types";

const RANK: Record<AccessRole, number> = { viewer: 1, editor: 2, owner: 3 };

const DENIED: Record<AccessRole, string> = {
  viewer: "You don't have access to this document.",
  editor: "You have view-only access to this document.",
  owner: "Only the owner can do that.",
};

/**
 * The one definition of access: the role of :user on document `d`, or NULL for none.
 * Frequent operations check it inside their own statement, which saves a round trip to the
 * database and leaves no gap between checking and acting.
 */
const ROLE = `CASE WHEN d.owner_id = :user THEN 'owner'
                   ELSE (SELECT role FROM shares WHERE document_id = d.id AND user_id = :user) END`;

/**
 * Checks access up front. Also used to explain why a combined statement changed nothing.
 * People with no access get a 404, so ids can't be probed.
 */
async function requireRole(userId: string, documentId: string, minimum: AccessRole): Promise<AccessRole> {
  const db = await getDb();
  const { rows } = await db.execute({
    sql: `SELECT ${ROLE} AS role FROM documents d WHERE d.id = :document`,
    args: { user: userId, document: documentId },
  });
  const role = rows[0]?.role as AccessRole | null | undefined;
  if (!role) throw notFound();
  if (RANK[role] < RANK[minimum]) throw new AppError(403, DENIED[minimum]);
  return role;
}

const userFrom = (row: Row, prefix: string): User => ({
  id: String(row[`${prefix}_id`]),
  name: String(row[`${prefix}_name`]),
  email: String(row[`${prefix}_email`]),
});

export async function listDocuments(userId: string): Promise<DocumentSummary[]> {
  const db = await getDb();
  const { rows } = await db.execute({
    // Two index lookups. A single "owned OR shared" condition would scan every document.
    sql: `WITH mine AS (
            SELECT id, 'owner' AS role FROM documents WHERE owner_id = :user
            UNION ALL
            SELECT document_id, role FROM shares WHERE user_id = :user
          )
          SELECT d.id, d.title, d.updated_at, mine.role,
                 o.id AS owner_id, o.name AS owner_name, o.email AS owner_email,
                 (SELECT COUNT(*) FROM shares WHERE document_id = d.id) AS share_count,
                 (SELECT COUNT(*) FROM json_each(d.decisions) x
                  WHERE NOT EXISTS (
                    SELECT 1 FROM agreements a
                    WHERE a.document_id = d.id AND a.user_id = :user
                      AND a.decision_id = x.value ->> 'id' AND a.text = x.value ->> 'text'
                  )) AS pending_decisions
          FROM mine
          JOIN documents d ON d.id = mine.id
          JOIN users o ON o.id = d.owner_id
          ORDER BY d.updated_at DESC`,
    args: { user: userId },
  });
  return rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    role: row.role as AccessRole,
    owner: userFrom(row, "owner"),
    shareCount: Number(row.share_count),
    pendingDecisions: Number(row.pending_decisions),
    updatedAt: String(row.updated_at),
  }));
}

export async function createDocument(userId: string, title: string, document: ParsedDocument): Promise<string> {
  const db = await getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO documents (id, owner_id, title, content, decisions, created_at, updated_at, updated_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [id, userId, title, JSON.stringify(document.content), JSON.stringify(document.decisions), now, now, userId],
  });
  return id;
}

const collaboratorsQuery = (documentId: string) => ({
  sql: `SELECT u.id AS user_id, u.name AS user_name, u.email AS user_email, s.role
        FROM shares s JOIN users u ON u.id = s.user_id
        WHERE s.document_id = ? ORDER BY u.name`,
  args: [documentId],
});
const toCollaborators = (rows: Row[]): Collaborator[] =>
  rows.map((row) => ({ ...userFrom(row, "user"), role: row.role as ShareRole }));

const agreementsQuery = (documentId: string) => ({
  sql: "SELECT decision_id, user_id, text FROM agreements WHERE document_id = ?",
  args: [documentId],
});
const toAgreements = (rows: Row[]): Agreement[] =>
  rows.map((row) => ({
    decisionId: String(row.decision_id),
    userId: String(row.user_id),
    text: String(row.text),
  }));

/** `knownVersion` is the version the caller already has; its content is not sent again. */
export async function getDocument(userId: string, documentId: string, knownVersion = 0): Promise<DocumentDetail> {
  const db = await getDb();
  const [documents, shares, agreements] = await db.batch(
    [
      {
        sql: `SELECT d.id, d.title, d.version, d.updated_at, ${ROLE} AS role,
                     CASE WHEN d.version = :known THEN NULL ELSE d.content END AS content,
                     o.id AS owner_id, o.name AS owner_name, o.email AS owner_email,
                     e.id AS editor_id, e.name AS editor_name, e.email AS editor_email
              FROM documents d
              JOIN users o ON o.id = d.owner_id
              JOIN users e ON e.id = d.updated_by
              WHERE d.id = :document`,
        args: { user: userId, document: documentId, known: knownVersion },
      },
      collaboratorsQuery(documentId),
      agreementsQuery(documentId),
    ],
    "read",
  );
  const row = documents.rows[0];
  if (!row?.role) throw notFound();
  return {
    id: String(row.id),
    title: String(row.title),
    content: row.content === null ? null : JSON.parse(String(row.content)),
    version: Number(row.version),
    role: row.role as AccessRole,
    owner: userFrom(row, "owner"),
    updatedAt: String(row.updated_at),
    updatedBy: userFrom(row, "editor"),
    collaborators: toCollaborators(shares.rows),
    agreements: toAgreements(agreements.rows),
  };
}

export async function renameDocument(userId: string, documentId: string, title: string) {
  await requireRole(userId, documentId, "editor");
  const db = await getDb();
  // Titles are last-write-wins: a rename must not conflict with someone's typing.
  await db.execute({
    sql: "UPDATE documents SET title = ?, updated_at = ?, updated_by = ? WHERE id = ?",
    args: [title, new Date().toISOString(), userId, documentId],
  });
}

/**
 * Saves only if the document is still at `baseVersion` and the user may edit it. Both checks
 * and the write are one statement, so two simultaneous saves can never both succeed.
 */
export async function saveContent(
  userId: string,
  documentId: string,
  document: ParsedDocument,
  baseVersion: number,
): Promise<number> {
  const db = await getDb();
  const result = await db.execute({
    sql: `UPDATE documents AS d
          SET content = :content, decisions = :decisions, version = version + 1,
              updated_at = :now, updated_by = :user
          WHERE d.id = :document AND d.version = :base AND ${ROLE} IN ('owner', 'editor')`,
    args: {
      content: JSON.stringify(document.content),
      decisions: JSON.stringify(document.decisions),
      now: new Date().toISOString(),
      user: userId,
      document: documentId,
      base: baseVersion,
    },
  });
  if (result.rowsAffected > 0) return baseVersion + 1;

  await requireRole(userId, documentId, "editor");
  const { rows } = await db.execute({
    sql: "SELECT d.version, u.id, u.name FROM documents d JOIN users u ON u.id = d.updated_by WHERE d.id = ?",
    args: [documentId],
  });
  const latest = rows[0];
  if (!latest) throw notFound();
  const message =
    latest.id === userId
      ? "You saved a newer version of this document in another tab."
      : `${latest.name} saved a newer version of this document.`;
  throw new AppError(409, message, { version: Number(latest.version) });
}

export async function deleteDocument(userId: string, documentId: string) {
  await requireRole(userId, documentId, "owner");
  const db = await getDb();
  await db.batch(
    [
      { sql: "DELETE FROM agreements WHERE document_id = ?", args: [documentId] },
      { sql: "DELETE FROM shares WHERE document_id = ?", args: [documentId] },
      { sql: "DELETE FROM documents WHERE id = ?", args: [documentId] },
    ],
    "write",
  );
}

/**
 * Records agreement to the wording the person was looking at. The insert reads the saved
 * wording itself, so nobody can agree to text that changed while they were reading it.
 * Viewers may agree: signing off is not editing.
 */
export async function agreeToDecision(
  userId: string,
  documentId: string,
  decisionId: string,
  text: string,
): Promise<Agreement[]> {
  const db = await getDb();
  const [inserted, agreements] = await db.batch(
    [
      {
        sql: `INSERT INTO agreements (document_id, decision_id, user_id, text)
              SELECT d.id, x.value ->> 'id', :user, x.value ->> 'text'
              FROM documents d, json_each(d.decisions) x
              WHERE d.id = :document AND x.value ->> 'id' = :decision AND x.value ->> 'text' = :text
                AND ${ROLE} IS NOT NULL
              ON CONFLICT (document_id, decision_id, user_id) DO UPDATE SET text = excluded.text`,
        args: { user: userId, document: documentId, decision: decisionId, text },
      },
      agreementsQuery(documentId),
    ],
    "write",
  );
  if (inserted.rowsAffected === 0) {
    await requireRole(userId, documentId, "viewer");
    throw new AppError(409, "This decision changed while you were reading. Check the new wording.");
  }
  return toAgreements(agreements.rows);
}

export async function withdrawAgreement(
  userId: string,
  documentId: string,
  decisionId: string,
): Promise<Agreement[]> {
  await requireRole(userId, documentId, "viewer");
  const db = await getDb();
  const [, agreements] = await db.batch(
    [
      {
        sql: "DELETE FROM agreements WHERE document_id = ? AND decision_id = ? AND user_id = ?",
        args: [documentId, decisionId, userId],
      },
      agreementsQuery(documentId),
    ],
    "write",
  );
  return toAgreements(agreements.rows);
}

/** Grants access, or changes the role of someone who already has it. */
export async function shareDocument(
  ownerId: string,
  documentId: string,
  email: string,
  role: ShareRole,
): Promise<Collaborator[]> {
  await requireRole(ownerId, documentId, "owner");
  const db = await getDb();
  const { rows } = await db.execute({
    sql: "SELECT id FROM users WHERE email = ?",
    args: [email],
  });
  const targetId = rows[0] && String(rows[0].id);
  if (!targetId) throw new AppError(404, `No account uses ${email}.`);
  if (targetId === ownerId) throw new AppError(400, "You already own this document.");
  const [, collaborators] = await db.batch(
    [
      {
        sql: `INSERT INTO shares (document_id, user_id, role) VALUES (?, ?, ?)
              ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
        args: [documentId, targetId, role],
      },
      collaboratorsQuery(documentId),
    ],
    "write",
  );
  return toCollaborators(collaborators.rows);
}

export async function revokeShare(ownerId: string, documentId: string, targetId: string): Promise<Collaborator[]> {
  await requireRole(ownerId, documentId, "owner");
  const db = await getDb();
  const [, collaborators] = await db.batch(
    [
      { sql: "DELETE FROM shares WHERE document_id = ? AND user_id = ?", args: [documentId, targetId] },
      collaboratorsQuery(documentId),
    ],
    "write",
  );
  return toCollaborators(collaborators.rows);
}
