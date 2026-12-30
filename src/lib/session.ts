import { createHash, randomBytes } from "node:crypto";
import { getDb } from "./db";
import { AppError } from "./errors";
import type { User } from "./types";

export const SESSION_COOKIE = "session";
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

// Only a hash is stored, so a leaked database does not contain usable sessions.
const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Demo sign-in: picks a seeded account, with no password by design. */
export async function createSession(userId: string): Promise<string> {
  const db = await getDb();
  const { rows } = await db.execute({ sql: "SELECT 1 FROM users WHERE id = ?", args: [userId] });
  if (rows.length === 0) throw new AppError(400, "That account doesn't exist.");

  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  await db.batch(
    [
      { sql: "DELETE FROM sessions WHERE expires_at <= ?", args: [new Date(now).toISOString()] },
      {
        sql: "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
        args: [hash(token), userId, new Date(now + SESSION_SECONDS * 1000).toISOString()],
      },
    ],
    "write",
  );
  return token;
}

export async function getSessionUser(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const db = await getDb();
  const { rows } = await db.execute({
    sql: `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ? AND s.expires_at > ?`,
    args: [hash(token), new Date().toISOString()],
  });
  const row = rows[0];
  return row ? { id: String(row.id), name: String(row.name), email: String(row.email) } : null;
}

export async function deleteSession(token: string | undefined) {
  if (!token) return;
  const db = await getDb();
  await db.execute({ sql: "DELETE FROM sessions WHERE token_hash = ?", args: [hash(token)] });
}

export async function listUsers(): Promise<User[]> {
  const db = await getDb();
  const { rows } = await db.execute("SELECT id, name, email FROM users ORDER BY rowid");
  return rows.map((r) => ({ id: String(r.id), name: String(r.name), email: String(r.email) }));
}
