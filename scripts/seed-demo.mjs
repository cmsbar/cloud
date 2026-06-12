#!/usr/bin/env node
// Seeds a demo project with canned drafts and prints ready-to-use sign-in
// links, so you can see the dashboard without connecting a real repo or
// configuring email.
//
//   node scripts/seed-demo.mjs        # local file ./data/cloud.db
//   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... node scripts/seed-demo.mjs   # Turso
//
// Re-runnable: it resets the demo project's drafts each time.

import { createClient } from "@libsql/client";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";

// Same local-or-Turso URL resolution as src/lib/db.ts.
function makeClient() {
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

const db = makeClient();

// Mirror the schema from src/lib/db.ts so the seed works on a fresh DB.
await db.executeMultiple(`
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

const DEMO_USERS = ["demo@cmsbar.dev", "editor@cmsbar.dev"];
const now = Date.now();

// 1. Demo project (idempotent by name).
const existing = await db.execute({
  sql: "SELECT id FROM projects WHERE name = ? AND is_demo = 1",
  args: ["Crumb & Co. (demo)"],
});
let projectId;
if (existing.rows.length > 0) {
  projectId = Number(existing.rows[0].id);
} else {
  const info = await db.execute({
    sql: `INSERT INTO projects (name, owner, repo, base_branch, branch_prefix,
        approved_label, site_url, pat_encrypted, is_demo, created_at)
       VALUES (?, ?, ?, 'main', 'cms/', 'cmsbar approved', ?, '', 1, ?)`,
    args: [
      "Crumb & Co. (demo)",
      "crumb-co",
      "bakery-site",
      "https://bakery.example.com",
      now,
    ],
  });
  projectId = Number(info.lastInsertRowid);
}

// 2. Fresh canned drafts.
await db.execute({
  sql: "DELETE FROM demo_drafts WHERE project_id = ?",
  args: [projectId],
});
const drafts = [
  { number: 214, title: "Homepage hero refresh", branch: "cms/homepage-3f2a91", author: "ana", approved: 0, ago: 12 },
  { number: 212, title: "New autumn opening hours", branch: "cms/hours-7b10cd", author: "marko", approved: 1, ago: 90 },
  { number: 209, title: "Add gluten-free section", branch: "cms/gluten-free-1c44ab", author: "ana", approved: 0, ago: 1440 },
];
for (const d of drafts) {
  await db.execute({
    sql: `INSERT INTO demo_drafts (project_id, number, title, branch, author, updated_at, approved, merged)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    args: [
      projectId,
      d.number,
      d.title,
      d.branch,
      d.author,
      new Date(now - d.ago * 60_000).toISOString(),
      d.approved,
    ],
  });
}

const base =
  process.env.CLOUD_BASE_URL ||
  (process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3100");

// 3. Magic links for demo users (valid 24h so you can sign in any time).
const signIns = [];
for (const email of DEMO_USERS) {
  const token = crypto.randomBytes(32).toString("base64url");
  await db.execute({
    sql: "DELETE FROM magic_links WHERE email = ?",
    args: [email],
  });
  await db.execute({
    sql: "INSERT INTO magic_links (token, email, expires_at) VALUES (?, ?, ?)",
    args: [token, email, now + 24 * 60 * 60 * 1000],
  });
  signIns.push({ email, url: `${base}/api/auth/callback?token=${token}` });
}

console.log(`
✓ Demo seeded.
  Project:  Crumb & Co. (demo) — 3 drafts (1 already approved)
  Users:    ${DEMO_USERS.join(", ")}

  Sign in links (valid 24h, single use):
${signIns.map(({ email, url }) => `  ${email}: ${url}`).join("\n")}
`);
