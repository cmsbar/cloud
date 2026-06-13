// Data layer on libSQL (@libsql/client). The SAME code path runs against a
// local SQLite file in dev and Turso (serverless SQLite) in production:
//   - TURSO_DATABASE_URL set  -> remote Turso (with TURSO_AUTH_TOKEN)
//   - otherwise               -> local file (CLOUD_DB_PATH or ./data/cloud.db)
// This keeps zero-ops in dev while staying compatible with Vercel's
// serverless filesystem (which cannot host a writable better-sqlite3 WAL file).

import { createClient, type Client, type InValue } from "@libsql/client";
import path from "node:path";
import fs from "node:fs";

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS projects (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    owner         TEXT NOT NULL,
    repo          TEXT NOT NULL,
    base_branch   TEXT NOT NULL DEFAULT 'main',
    branch_prefix TEXT NOT NULL DEFAULT 'cms/',
    approved_label TEXT NOT NULL DEFAULT 'cmsbar approved',
    site_url      TEXT NOT NULL DEFAULT '',
    pat_encrypted TEXT NOT NULL,
    is_demo       INTEGER NOT NULL DEFAULT 0,
    publishing_mode TEXT NOT NULL DEFAULT '',
    created_at    INTEGER NOT NULL
  );
  -- One row per setup-wizard install run. For real projects it records the
  -- "cmsbar/install" PR that was opened; for demo projects it IS the install
  -- (status flips the dashboard chip), including the exact files that would
  -- have been committed (files_json) so the wizard is demoable end-to-end.
  CREATE TABLE IF NOT EXISTS installs (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id      INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    branch          TEXT NOT NULL DEFAULT 'cmsbar/install',
    pr_number       INTEGER NOT NULL DEFAULT 0,
    pr_url          TEXT NOT NULL DEFAULT '',
    publishing_mode TEXT NOT NULL DEFAULT 'review',
    files_json      TEXT NOT NULL DEFAULT '[]',
    status          TEXT NOT NULL DEFAULT 'open',
    created_at      INTEGER NOT NULL
  );
  -- Canned drafts for demo projects, so the approval dashboard is fully
  -- interactive (approve / merge persist) without a real GitHub repo.
  CREATE TABLE IF NOT EXISTS demo_drafts (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number     INTEGER NOT NULL,
    title      TEXT NOT NULL,
    branch     TEXT NOT NULL,
    author     TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    approved   INTEGER NOT NULL DEFAULT 0,
    merged     INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS magic_links (
    token      TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  -- Editor seats (clients who edit connected sites). Identity issuing to
  -- CMSBar instances is the next milestone; the model ships now so seat
  -- counts exist from day one.
  CREATE TABLE IF NOT EXISTS editors (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    email      TEXT NOT NULL,
    name       TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    UNIQUE(project_id, email)
  );
`;

// Databases created before a column existed get it via ALTER TABLE; the
// duplicate-column error on already-migrated databases is swallowed. Append
// only - never edit an entry that has shipped.
const MIGRATIONS = [
  "ALTER TABLE projects ADD COLUMN publishing_mode TEXT NOT NULL DEFAULT ''",
];

let client: Client | null = null;
let schemaReady: Promise<void> | null = null;

function makeClient(): Client {
  const tursoUrl = process.env.TURSO_DATABASE_URL;
  if (tursoUrl) {
    return createClient({
      url: tursoUrl,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  }
  const dbPath =
    process.env.CLOUD_DB_PATH || path.join(process.cwd(), "data", "cloud.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  return createClient({ url: "file:" + dbPath });
}

// The only error an already-applied ADD COLUMN throws ("duplicate column
// name"). Anything else (a transient Turso failure, a broken statement) must
// surface, not be mistaken for "already migrated" and leave prod unmigrated.
function isDuplicateColumn(err: unknown): boolean {
  return /duplicate column/i.test(err instanceof Error ? err.message : String(err));
}

async function ensureSchema(c: Client): Promise<void> {
  await c.executeMultiple(SCHEMA);
  for (const sql of MIGRATIONS) {
    try {
      await c.execute(sql);
    } catch (err) {
      if (!isDuplicateColumn(err)) throw err;
      /* duplicate column = already applied */
    }
  }
}

// Lazily creates the singleton client and ensures the schema exists on first
// use. libSQL has no WAL pragma to set — durability is handled by the engine.
export async function getDb(): Promise<Client> {
  if (!client) client = makeClient();
  if (!schemaReady) schemaReady = ensureSchema(client);
  await schemaReady;
  return client;
}

// ── small helpers ──────────────────────────────────────────────────────────
// libSQL returns rows as plain objects keyed by column name; we cast to the
// existing app types at the call sites.

export async function all<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = []
): Promise<T[]> {
  const db = await getDb();
  const res = await db.execute({ sql, args });
  return res.rows as unknown as T[];
}

export async function one<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = []
): Promise<T | undefined> {
  const rows = await all<T>(sql, args);
  return rows[0];
}

export async function run(sql: string, args: InValue[] = []) {
  const db = await getDb();
  return db.execute({ sql, args });
}

export type Project = {
  id: number;
  name: string;
  owner: string;
  repo: string;
  base_branch: string;
  branch_prefix: string;
  approved_label: string;
  site_url: string;
  pat_encrypted: string;
  is_demo: number;
  publishing_mode: string;
  created_at: number;
};

export type Install = {
  id: number;
  project_id: number;
  branch: string;
  pr_number: number;
  pr_url: string;
  publishing_mode: string;
  files_json: string;
  status: string; // 'open' | 'merged'
  created_at: number;
};
