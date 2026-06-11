"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/auth/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      devHint?: string;
      error?: string;
    };
    setSent(data.message || data.error || "Done.");
    setHint(data.devHint ?? null);
    setBusy(false);
  };

  return (
    <div className="max-w-sm mx-auto mt-20">
      <h1 className="text-2xl font-semibold mb-1">Sign in</h1>
      <p className="text-sm text-[var(--dim)] mb-6">
        Magic link — no password. Access is limited to configured admins.
      </p>
      {params.get("error") === "expired" && (
        <p className="text-sm text-red-400 mb-4">
          That link expired or was already used. Request a new one.
        </p>
      )}
      {sent ? (
        <div className="panel p-5 text-sm">
          <p>{sent}</p>
          {hint && <p className="mt-2 text-[var(--dim)]">{hint}</p>}
        </div>
      ) : (
        <form onSubmit={submit} className="panel p-5 space-y-4">
          <div>
            <label>Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@agency.com"
              required
            />
          </div>
          <button className="btn btn-accent w-full justify-center" disabled={busy}>
            {busy ? "Sending…" : "Send sign-in link"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
