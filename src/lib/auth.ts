// Magic-link auth for the dashboard. MVP: links are valid for ADMIN_EMAILS
// only (comma-separated). With RESEND_API_KEY set the link is emailed;
// otherwise it's logged to the server console (dev mode).

import { cookies } from "next/headers";
import { getDb } from "./db";
import { randomToken } from "./crypto";

export const SESSION_COOKIE = "cmsbar_cloud";
const LINK_TTL_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}

export async function createMagicLink(email: string): Promise<string> {
  const db = getDb();
  const token = randomToken();
  db.prepare(
    "INSERT INTO magic_links (token, email, expires_at) VALUES (?, ?, ?)"
  ).run(token, email.toLowerCase(), Date.now() + LINK_TTL_MS);
  const base = process.env.CLOUD_BASE_URL || "http://localhost:3100";
  const url = `${base}/api/auth/callback?token=${token}`;

  if (process.env.RESEND_API_KEY) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "CMSBar Cloud <login@cmsbar.dev>",
        to: [email],
        subject: "Your CMSBar Cloud sign-in link",
        text: `Sign in to CMSBar Cloud:\n\n${url}\n\nThis link expires in 15 minutes.`,
      }),
    });
  } else {
    console.log(`\n[cmsbar-cloud] magic link for ${email}:\n  ${url}\n`);
  }
  return url;
}

export function consumeMagicLink(token: string): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT email, expires_at FROM magic_links WHERE token = ?")
    .get(token) as { email: string; expires_at: number } | undefined;
  db.prepare("DELETE FROM magic_links WHERE token = ?").run(token);
  if (!row || row.expires_at < Date.now()) return null;
  return row.email;
}

export function createSession(email: string): string {
  const db = getDb();
  const token = randomToken();
  db.prepare(
    "INSERT INTO sessions (token, email, expires_at) VALUES (?, ?, ?)"
  ).run(token, email.toLowerCase(), Date.now() + SESSION_TTL_MS);
  return token;
}

export function destroySession(token: string): void {
  getDb().prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export async function currentUser(): Promise<{ email: string } | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = getDb()
    .prepare("SELECT email, expires_at FROM sessions WHERE token = ?")
    .get(token) as { email: string; expires_at: number } | undefined;
  if (!row || row.expires_at < Date.now()) return null;
  return { email: row.email };
}
