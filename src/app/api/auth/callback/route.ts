import { NextResponse } from "next/server";
import { consumeMagicLink, createSession, SESSION_COOKIE } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token") || "";
  const email = consumeMagicLink(token);
  if (!email) {
    return NextResponse.redirect(new URL("/login?error=expired", url));
  }
  const session = createSession(email);
  const res = NextResponse.redirect(new URL("/", url));
  res.cookies.set(SESSION_COOKIE, session, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}
