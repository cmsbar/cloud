// SQLite store. One file, zero ops - matches the CMSBar ethos. The DB path
// is configurable so a Docker volume can hold it in production.

import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

const DB_PATH =
  process.env.CLOUD_DB_PATH || path.join(process.cwd(), "data", "cloud.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.exec(`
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
      created_at    INTEGER NOT NULL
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
  `);
  return db;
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
  created_at: number;
};
