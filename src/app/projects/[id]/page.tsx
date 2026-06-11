import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getDb, type Project } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { listDraftPrs, type DraftPr } from "@/lib/github";
import { listDemoDrafts } from "@/lib/demo";
import { DraftsTable } from "./drafts-table";

export const dynamic = "force-dynamic";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");

  const { id } = await params;
  const project = getDb()
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(Number(id)) as Project | undefined;
  if (!project) notFound();

  let drafts: DraftPr[] = [];
  let loadError: string | null = null;
  if (project.is_demo) {
    drafts = listDemoDrafts(project.id);
  } else {
    try {
      drafts = await listDraftPrs(
        {
          token: decrypt(project.pat_encrypted),
          owner: project.owner,
          repo: project.repo,
        },
        project.branch_prefix,
        project.approved_label
      );
    } catch (err) {
      loadError = String(err);
    }
  }

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold">{project.name}</h1>
        {project.is_demo === 1 && (
          <span className="inline-block mb-2 text-xs font-mono text-[var(--accent)] border border-[var(--accent)] rounded-full px-2.5 py-0.5">
            demo project · canned data, no GitHub calls
          </span>
        )}
        <p className="text-sm text-[var(--dim)] font-mono mt-1">
          {project.owner}/{project.repo} · drafts {project.branch_prefix}* ·
          label “{project.approved_label}”
          {project.site_url && (
            <>
              {" · "}
              <a className="underline" href={project.site_url} target="_blank">
                site ↗
              </a>
            </>
          )}
        </p>
      </div>

      {loadError ? (
        <div className="panel p-6 text-sm text-red-400">
          Could not load drafts: {loadError}
        </div>
      ) : (
        <DraftsTable
          projectId={project.id}
          drafts={drafts}
          approvedLabel={project.approved_label}
        />
      )}
    </div>
  );
}
