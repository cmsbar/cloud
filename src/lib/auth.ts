// Magic-link auth for the dashboard. MVP: links are valid for ADMIN_EMAILS
// only (comma-separated). With RESEND_API_KEY set the link is emailed;
// otherwise it's logged to the server console (dev mode).

import { cookies } from "next/headers";
import { run, one } from "./db";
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

const STUDIO_URL = "https://studio.cmsbar.com";

function baseUrl(): string {
  if (process.env.CLOUD_BASE_URL) return process.env.CLOUD_BASE_URL;
  // On Vercel production, pin the stable custom domain so magic-link emails
  // never point at a per-deploy *.vercel.app URL. Previews use VERCEL_URL.
  if (process.env.VERCEL_ENV === "production") return STUDIO_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3100";
}

export async function createMagicLink(email: string): Promise<string> {
  const token = randomToken();
  await run(
    "INSERT INTO magic_links (token, email, expires_at) VALUES (?, ?, ?)",
    [token, email.toLowerCase(), Date.now() + LINK_TTL_MS]
  );
  const url = `${baseUrl()}/api/auth/callback?token=${token}`;

  if (process.env.RESEND_API_KEY) {
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM || "CMSBar Cloud <login@cmsbar.com>",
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

export async function consumeMagicLink(token: string): Promise<string | null> {
  const row = await one<{ email: string; expires_at: number }>(
    "SELECT email, expires_at FROM magic_links WHERE token = ?",
    [token]
  );
  await run("DELETE FROM magic_links WHERE token = ?", [token]);
  if (!row || row.expires_at < Date.now()) return null;
  return row.email;
}

export async function createSession(email: string): Promise<string> {
  const token = randomToken();
  await run(
    "INSERT INTO sessions (token, email, expires_at) VALUES (?, ?, ?)",
    [token, email.toLowerCase(), Date.now() + SESSION_TTL_MS]
  );
  return token;
}

export async function destroySession(token: string): Promise<void> {
  await run("DELETE FROM sessions WHERE token = ?", [token]);
}

export async function currentUser(): Promise<{ email: string } | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const row = await one<{ email: string; expires_at: number }>(
    "SELECT email, expires_at FROM sessions WHERE token = ?",
    [token]
  );
  if (!row || row.expires_at < Date.now()) return null;
  return { email: row.email };
}
