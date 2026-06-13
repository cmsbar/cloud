import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { all, type Project } from "@/lib/db";
import { projectStatus, type ProjectStatus } from "@/lib/install-status";

export const dynamic = "force-dynamic";

const INSTALL_CHIP: Record<
  ProjectStatus["install"],
  { label: string; cls: string }
> = {
  installed: { label: "installed", cls: "text-[var(--ok)] border-[var(--ok)]" },
  "pr-open": {
    label: "install PR open",
    cls: "text-[var(--accent)] border-[var(--accent)]",
  },
  "not-installed": {
    label: "not installed",
    cls: "text-[var(--dim)] border-[var(--line-2)]",
  },
  unknown: {
    label: "status unknown",
    cls: "text-[var(--dim)] border-[var(--line)]",
  },
};

export default async function Dashboard() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const projects = await all<Project>(
    "SELECT * FROM projects ORDER BY created_at DESC"
  );
  // Computed fresh per load: demo projects from the DB, real ones via the
  // contents API (cms.config.ts + the files `cmsbar init` leaves behind).
  const statuses = await Promise.all(projects.map(projectStatus));

  return (
    <div>
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-semibold">Projects</h1>
          <p className="text-sm text-[var(--dim)]">
            Every connected site, one approval cockpit.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/projects/new" className="btn btn-ghost">
            + Connect project
          </Link>
          <Link href="/setup" className="btn btn-accent">
            ⚙ Set up CMSBar
          </Link>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="panel p-10 text-center text-[var(--dim)]">
          <p className="mb-3">No projects connected yet.</p>
          <p className="text-sm mb-5">
            Connect a repo that already runs CMSBar — or walk the{" "}
            <strong>Set up CMSBar</strong> wizard to install it into a client
            repo from here: config, env, and an install PR, no hand-setup.
          </p>
          <Link href="/setup" className="btn btn-accent">
            Set up CMSBar
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p, i) => {
            const status = statuses[i];
            const chip = INSTALL_CHIP[status.install];
            return (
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
                <div className="flex gap-2 mt-3">
                  <span
                    className={`text-[10px] font-mono border rounded-full px-2 py-0.5 ${chip.cls}`}
                  >
                    {chip.label}
                  </span>
                  {status.mode && (
                    <span className="text-[10px] font-mono border border-[var(--line-2)] text-[var(--dim)] rounded-full px-2 py-0.5">
                      publishing: {status.mode}
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
