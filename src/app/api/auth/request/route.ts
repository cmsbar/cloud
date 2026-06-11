import { NextResponse } from "next/server";
import { createMagicLink, isAdminEmail } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { email } = (await req.json().catch(() => ({}))) as { email?: string };
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    return NextResponse.json({ error: "Valid email required" }, { status: 400 });
  }
  // Anti-enumeration: always claim success; only actually send to admins.
  if (isAdminEmail(email)) {
    await createMagicLink(email);
  }
  return NextResponse.json({
    ok: true,
    message: "If that address has access, a sign-in link is on its way.",
    devHint: process.env.RESEND_API_KEY
      ? undefined
      : "RESEND_API_KEY not set - the link was printed to the server console.",
  });
}
