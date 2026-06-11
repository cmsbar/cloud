"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { DraftPr } from "@/lib/github";

export function DraftsTable({
  projectId,
  drafts,
  approvedLabel,
}: {
  projectId: number;
  drafts: DraftPr[];
  approvedLabel: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (number: number, action: string, body?: object) => {
    setBusy(number);
    setError(null);
    const res = await fetch(
      `/api/projects/${projectId}/drafts/${number}/${action}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
      }
    );
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error || `HTTP ${res.status}`);
    }
    setBusy(null);
    router.refresh();
  };

  if (drafts.length === 0) {
    return (
      <div className="panel p-10 text-center text-[var(--dim)] text-sm">
        No open drafts. When an editor starts one on the site, it shows up
        here.
      </div>
    );
  }

  return (
    <div className="panel overflow-hidden">
      {error && (
        <p className="text-sm text-red-400 px-5 pt-4">{error}</p>
      )}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider text-[var(--dim)] border-b border-[var(--line)]">
            <th className="px-5 py-3 font-medium">Draft</th>
            <th className="px-5 py-3 font-medium">Author</th>
            <th className="px-5 py-3 font-medium">Updated</th>
            <th className="px-5 py-3 font-medium">Status</th>
            <th className="px-5 py-3 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {drafts.map((d) => (
            <tr key={d.number} className="border-b border-[var(--line)] last:border-0">
              <td className="px-5 py-3.5">
                <a href={d.url} target="_blank" className="font-medium hover:underline">
                  {d.title}
                </a>
                <div className="font-mono text-xs text-[var(--dim)] mt-0.5">
                  {d.branch} · #{d.number}
                </div>
              </td>
              <td className="px-5 py-3.5 font-mono text-xs text-[var(--dim)]">
                {d.author ?? "—"}
              </td>
              <td className="px-5 py-3.5 text-xs text-[var(--dim)]">
                {new Date(d.updatedAt).toLocaleString()}
              </td>
              <td className="px-5 py-3.5">
                {d.approved ? (
                  <span className="font-mono text-xs text-[var(--ok)]">
                    approved · locked
                  </span>
                ) : (
                  <span className="font-mono text-xs text-[var(--accent)]">
                    in progress
                  </span>
                )}
              </td>
              <td className="px-5 py-3.5 text-right whitespace-nowrap">
                <button
                  className="btn btn-ghost mr-2"
                  disabled={busy === d.number}
                  onClick={() =>
                    act(d.number, "approve", { approved: !d.approved })
                  }
                  title={
                    d.approved
                      ? `Remove the "${approvedLabel}" label (unlock editing)`
                      : `Add the "${approvedLabel}" label (lock editing)`
                  }
                >
                  {d.approved ? "Unapprove" : "Approve"}
                </button>
                <button
                  className="btn btn-merge"
                  disabled={busy === d.number}
                  onClick={() => {
                    if (confirm(`Merge "${d.title}" into production?`)) {
                      void act(d.number, "merge");
                    }
                  }}
                >
                  Merge
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
