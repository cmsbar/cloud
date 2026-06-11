#!/usr/bin/env node
// Seeds a demo project with canned drafts and prints a ready-to-use sign-in
// link for demo@cmsbar.dev, so you can see the dashboard without connecting a
// real repo or configuring email.
//
//   node scripts/seed-demo.mjs
//
// Re-runnable: it resets the demo project's drafts each time.

import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

const DB_PATH =
  process.env.CLOUD_DB_PATH || path.join(process.cwd(), "data", "cloud.db");
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");

// Mirror the schema from src/lib/db.ts so the seed works on a fresh DB.
db.exec(`
  CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner TEXT NOT NULL,
    repo TEXT NOT NULL, base_branch TEXT NOT NULL DEFAULT 'main',
    branch_prefix TEXT NOT NULL DEFAULT 'cms/',
    approved_label TEXT NOT NULL DEFAULT 'cmsbar approved',
    site_url TEXT NOT NULL DEFAULT '', pat_encrypted TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS demo_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL,
    number INTEGER NOT NULL, title TEXT NOT NULL, branch TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0, merged INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS magic_links (
    token TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS editors (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL,
    email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
    UNIQUE(project_id, email));
`);

const DEMO_EMAIL = "demo@cmsbar.dev";
const now = Date.now();

// 1. Demo project (idempotent by name).
let project = db
  .prepare("SELECT id FROM projects WHERE name = ? AND is_demo = 1")
  .get("Crumb & Co. (demo)");
if (!project) {
  const info = db
    .prepare(
      `INSERT INTO projects (name, owner, repo, base_branch, branch_prefix,
        approved_label, site_url, pat_encrypted, is_demo, created_at)
       VALUES (?, ?, ?, 'main', 'cms/', 'cmsbar approved', ?, '', 1, ?)`
    )
    .run("Crumb & Co. (demo)", "crumb-co", "bakery-site", "https://bakery.example.com", now);
  project = { id: Number(info.lastInsertRowid) };
}

// 2. Fresh canned drafts.
db.prepare("DELETE FROM demo_drafts WHERE project_id = ?").run(project.id);
const drafts = [
  { number: 214, title: "Homepage hero refresh", branch: "cms/homepage-3f2a91", author: "ana", approved: 0, ago: 12 },
  { number: 212, title: "New autumn opening hours", branch: "cms/hours-7b10cd", author: "marko", approved: 1, ago: 90 },
  { number: 209, title: "Add gluten-free section", branch: "cms/gluten-free-1c44ab", author: "ana", approved: 0, ago: 1440 },
];
const ins = db.prepare(
  `INSERT INTO demo_drafts (project_id, number, title, branch, author, updated_at, approved, merged)
   VALUES (?, ?, ?, ?, ?, ?, ?, 0)`
);
for (const d of drafts) {
  ins.run(project.id, d.number, d.title, d.branch, d.author,
    new Date(now - d.ago * 60_000).toISOString(), d.approved);
}

// 3. Magic link for the demo user (valid 24h so you can sign in any time).
const token = crypto.randomBytes(32).toString("base64url");
db.prepare("DELETE FROM magic_links WHERE email = ?").run(DEMO_EMAIL);
db.prepare("INSERT INTO magic_links (token, email, expires_at) VALUES (?, ?, ?)")
  .run(token, DEMO_EMAIL, now + 24 * 60 * 60 * 1000);

const base = process.env.CLOUD_BASE_URL || "http://localhost:3100";
console.log(`
✓ Demo seeded.
  Project:  Crumb & Co. (demo) — 3 drafts (1 already approved)
  User:     ${DEMO_EMAIL}

  Sign in (valid 24h, single use):
  ${base}/api/auth/callback?token=${token}
`);
db.close();
