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
    is_demo INTEGER NOT NULL DEFAULT 0,
    publishing_mode TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS demo_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL,
    number INTEGER NOT NULL, title TEXT NOT NULL, branch TEXT NOT NULL,
    author TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 0, merged INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS installs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL,
    branch TEXT NOT NULL DEFAULT 'cmsbar/install',
    pr_number INTEGER NOT NULL DEFAULT 0, pr_url TEXT NOT NULL DEFAULT '',
    publishing_mode TEXT NOT NULL DEFAULT 'review',
    files_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS magic_links (
    token TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, email TEXT NOT NULL, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS editors (
    id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL,
    email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL,
    UNIQUE(project_id, email));
`);

// Same tolerant migration as src/lib/db.ts, for databases seeded before the
// publishing_mode column existed. Only swallow the expected duplicate-column
// error; a transient failure must surface, not pass for "already migrated".
try {
  await db.execute(
    "ALTER TABLE projects ADD COLUMN publishing_mode TEXT NOT NULL DEFAULT ''"
  );
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  if (!/duplicate column/i.test(msg)) throw err;
  /* duplicate column = already applied */
}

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

// Crumb & Co. has open drafts, so it must read as already-installed: give it
// a merged install record and a stored publishing mode (demo projects don't
// hit GitHub, the dashboard reads these).
await db.execute({
  sql: "UPDATE projects SET publishing_mode = 'review' WHERE id = ?",
  args: [projectId],
});
await db.execute({
  sql: "DELETE FROM installs WHERE project_id = ?",
  args: [projectId],
});
await db.execute({
  sql: `INSERT INTO installs (project_id, branch, pr_number, pr_url, publishing_mode, files_json, status, created_at)
     VALUES (?, 'cmsbar/install', 198, '#', 'review', '[]', 'merged', ?)`,
  args: [projectId, now - 30 * 24 * 60 * 60 * 1000],
});

// 1b. A second, untouched demo project so the "Set up CMSBar" wizard is
// demoable end-to-end: not installed, no drafts. Reseeding clears its install
// record, so the wizard can be walked again and again.
const existingFika = await db.execute({
  sql: "SELECT id FROM projects WHERE name = ? AND is_demo = 1",
  args: ["Fika Studio (demo)"],
});
let fikaId;
if (existingFika.rows.length > 0) {
  fikaId = Number(existingFika.rows[0].id);
} else {
  const info = await db.execute({
    sql: `INSERT INTO projects (name, owner, repo, base_branch, branch_prefix,
        approved_label, site_url, pat_encrypted, is_demo, created_at)
       VALUES (?, ?, ?, 'main', 'cms/', 'cmsbar approved', ?, '', 1, ?)`,
    args: [
      "Fika Studio (demo)",
      "fika-studio",
      "fika-site",
      "https://fika.example.com",
      now,
    ],
  });
  fikaId = Number(info.lastInsertRowid);
}
await db.execute({
  sql: "UPDATE projects SET publishing_mode = '' WHERE id = ?",
  args: [fikaId],
});
await db.execute({
  sql: "DELETE FROM installs WHERE project_id = ?",
  args: [fikaId],
});
await db.execute({
  sql: "DELETE FROM demo_drafts WHERE project_id = ?",
  args: [fikaId],
});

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
  Projects: Crumb & Co. (demo)  — installed, 3 drafts (1 already approved)
            Fika Studio (demo) — not installed: walk "Set up CMSBar" with it
  Users:    ${DEMO_USERS.join(", ")}

  Sign in links (valid 24h, single use):
${signIns.map(({ email, url }) => `  ${email}: ${url}`).join("\n")}
`);
