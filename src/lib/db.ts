import { mkdirSync } from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { parseDocument } from "./editor-schema";
import { AppError } from "./errors";
import { SEED_DOCUMENTS, SEED_USERS } from "./seed";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id    TEXT PRIMARY KEY,
    name  TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL REFERENCES users(id),
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at)`,
  `CREATE TABLE IF NOT EXISTS documents (
    id         TEXT PRIMARY KEY,
    owner_id   TEXT NOT NULL REFERENCES users(id),
    title      TEXT NOT NULL,
    decisions  TEXT NOT NULL, -- JSON [{id, text}], extracted from content on every save
    version    INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    updated_by TEXT NOT NULL REFERENCES users(id),
    content    TEXT NOT NULL  -- Last, because SQLite reads through a large value to reach later columns
  )`,
  `CREATE INDEX IF NOT EXISTS documents_owner ON documents(owner_id)`,
  `CREATE TABLE IF NOT EXISTS shares (
    document_id TEXT NOT NULL REFERENCES documents(id),
    user_id     TEXT NOT NULL REFERENCES users(id),
    role        TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
    PRIMARY KEY (document_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS shares_user ON shares(user_id)`,
  // Stores the wording agreed to. Whether it still holds is always derived, never stored.
  `CREATE TABLE IF NOT EXISTS agreements (
    document_id TEXT NOT NULL REFERENCES documents(id),
    decision_id TEXT NOT NULL,
    user_id     TEXT NOT NULL REFERENCES users(id),
    text        TEXT NOT NULL,
    PRIMARY KEY (document_id, decision_id, user_id)
  )`,
];

function connect(): Client {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });

  // Serverless disks are wiped between runs. Failing loudly beats losing documents quietly.
  if (process.env.VERCEL) {
    throw new AppError(500, "The server has no database configured. Set TURSO_DATABASE_URL.");
  }
  const file = path.join(process.cwd(), "data", "app.db");
  mkdirSync(path.dirname(file), { recursive: true });
  return createClient({ url: `file:${encodeURI(file)}` });
}

/** Creates tables and, only when there are no users yet, the demo accounts and documents. */
async function initialise(client: Client) {
  // One round trip on every start after the first.
  const results = await client.batch([...SCHEMA, "SELECT 1 FROM users LIMIT 1"], "write");
  if (results[results.length - 1].rows.length > 0) return;

  const tx = await client.transaction("write");
  try {
    // Checked again inside the transaction, in case two servers start together.
    const { rows } = await tx.execute("SELECT 1 FROM users LIMIT 1");
    if (rows.length === 0) {
      for (const user of SEED_USERS) {
        await tx.execute({
          sql: "INSERT INTO users (id, name, email) VALUES (?, ?, ?)",
          args: [user.id, user.name, user.email],
        });
      }
      const now = new Date().toISOString();
      for (const doc of SEED_DOCUMENTS) {
        const parsed = parseDocument(doc.content);
        await tx.execute({
          sql: `INSERT INTO documents (id, owner_id, title, content, decisions, created_at, updated_at, updated_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            doc.id,
            doc.ownerId,
            doc.title,
            JSON.stringify(parsed.content),
            JSON.stringify(parsed.decisions),
            now,
            now,
            doc.ownerId,
          ],
        });
        for (const share of doc.shares) {
          await tx.execute({
            sql: "INSERT INTO shares (document_id, user_id, role) VALUES (?, ?, ?)",
            args: [doc.id, share.userId, share.role],
          });
        }
        for (const agreement of doc.agreements) {
          await tx.execute({
            sql: "INSERT INTO agreements (document_id, decision_id, user_id, text) VALUES (?, ?, ?, ?)",
            args: [doc.id, agreement.decisionId, agreement.userId, agreement.text],
          });
        }
      }
    }
    await tx.commit();
  } finally {
    tx.close();
  }
}

// Kept on globalThis so dev-server reloads reuse the connection.
const store = globalThis as unknown as { dbReady?: Promise<Client> };

export function getDb(): Promise<Client> {
  store.dbReady ??= (async () => {
    const client = connect();
    await initialise(client);
    return client;
  })().catch((error) => {
    store.dbReady = undefined; // Let the next request retry instead of caching the failure.
    throw error;
  });
  return store.dbReady;
}
