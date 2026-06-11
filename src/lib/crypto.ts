// Token custody: project PATs are encrypted at rest with AES-256-GCM using
// CLOUD_SECRET. A PAT is decrypted only transiently inside a request that
// talks to GitHub, and is never sent to the browser.

import crypto from "node:crypto";

function key(): Buffer {
  const s = process.env.CLOUD_SECRET;
  if (!s || s.length < 32) {
    throw new Error("CLOUD_SECRET must be set (>=32 chars).");
  }
  return crypto.createHash("sha256").update(s).digest();
}

export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, enc].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(token: string): string {
  const [ivB, tagB, encB] = token.split(".");
  const iv = Buffer.from(ivB, "base64url");
  const tag = Buffer.from(tagB, "base64url");
  const enc = Buffer.from(encB, "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString(
    "utf8"
  );
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}
