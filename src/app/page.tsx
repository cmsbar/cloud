import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getDb, type Project } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const projects = getDb()
    .prepare("SELECT * FROM projects ORDER BY created_at DESC")
    .all() as Project[];

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold">Projects</h1>
          <p className="text-sm text-[var(--dim)]">
            Every connected site, one approval cockpit.
          </p>
        </div>
        <Link href="/projects/new" className="btn btn-accent">
          + Connect project
        </Link>
      </div>

      {projects.length === 0 ? (
        <div className="panel p-10 text-center text-[var(--dim)]">
          <p className="mb-3">No projects connected yet.</p>
          <p className="text-sm">
            Connect a repo that has CMSBar installed — you&apos;ll get its
            drafts, approvals and merges here, and its PAT is stored encrypted
            so it never lives in the site&apos;s own env again.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <Link
              key={p.id}
              href={`/projects/${p.id}`}
              className="panel p-5 hover:border-[var(--line-2)] transition-colors block"
            >
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold">{p.name}</h2>
                <span className="font-mono text-xs text-[var(--dim)]">
                  {p.owner}/{p.repo}
                </span>
              </div>
              <p className="text-xs text-[var(--dim)] mt-2 font-mono">
                drafts: {p.branch_prefix}* · approve: “{p.approved_label}”
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
