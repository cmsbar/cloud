"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function NewProjectPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    owner: "",
    repo: "",
    pat: "",
    baseBranch: "main",
    branchPrefix: "cms/",
    approvedLabel: "cmsbar approved",
    siteUrl: "",
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: number;
      error?: string;
    };
    if (!res.ok || !data.id) {
      setError(data.error || `HTTP ${res.status}`);
      setBusy(false);
      return;
    }
    router.push(`/projects/${data.id}`);
  };

  return (
    <div className="max-w-lg">
      <h1 className="text-2xl font-semibold mb-1">Connect a project</h1>
      <p className="text-sm text-[var(--dim)] mb-6">
        A repo with CMSBar installed. The PAT is validated, then stored
        encrypted (AES-256-GCM) — it never leaves the server.
      </p>
      <form onSubmit={submit} className="panel p-6 space-y-4">
        <div>
          <label>Project name</label>
          <input value={form.name} onChange={set("name")} placeholder="Client site" required />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label>GitHub owner</label>
            <input value={form.owner} onChange={set("owner")} placeholder="acme" required />
          </div>
          <div>
            <label>Repository</label>
            <input value={form.repo} onChange={set("repo")} placeholder="client-site" required />
          </div>
        </div>
        <div>
          <label>Fine-grained PAT (Contents + Pull requests, RW)</label>
          <input value={form.pat} onChange={set("pat")} type="password" placeholder="github_pat_…" required />
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label>Base branch</label>
            <input value={form.baseBranch} onChange={set("baseBranch")} />
          </div>
          <div>
            <label>Draft prefix</label>
            <input value={form.branchPrefix} onChange={set("branchPrefix")} />
          </div>
          <div>
            <label>Approved label</label>
            <input value={form.approvedLabel} onChange={set("approvedLabel")} />
          </div>
        </div>
        <div>
          <label>Site URL (optional, for preview links)</label>
          <input value={form.siteUrl} onChange={set("siteUrl")} placeholder="https://client.com" />
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className="btn btn-accent w-full justify-center" disabled={busy}>
          {busy ? "Validating…" : "Connect"}
        </button>
      </form>
    </div>
  );
}
