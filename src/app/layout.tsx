import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL("https://studio.cmsbar.com"),
  title: "CMSBar Cloud Studio",
  description:
    "The hosted control plane for CMSBar: token custody, approvals, editor identity.",
  // Control plane behind auth — keep it out of search indexes.
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">
        <nav className="flex items-center gap-4 px-6 py-3.5 border-b border-[var(--line)]">
          <Link href="/" className="font-mono font-semibold text-[15px]">
            <span className="text-[var(--accent)]">▮</span> CMSBar{" "}
            <span className="text-[var(--dim)]">Cloud Studio</span>
          </Link>
          <span className="ml-auto" />
          {user ? (
            <>
              <span className="text-xs text-[var(--dim)] font-mono">
                {user.email}
              </span>
              <form action="/api/logout" method="post">
                <button className="btn btn-ghost" type="submit">
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <Link className="btn btn-ghost" href="/login">
              Sign in
            </Link>
          )}
        </nav>
        <main className="max-w-5xl mx-auto px-6 py-10">{children}</main>
      </body>
    </html>
  );
}
