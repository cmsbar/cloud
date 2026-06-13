import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { all, type Project } from "@/lib/db";
import { SetupWizard, type WizardProject } from "./wizard";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const user = await currentUser();
  if (!user) redirect("/login");

  // Strip to a safe client shape - pat_encrypted never leaves the server.
  const projects = (
    await all<Project>("SELECT * FROM projects ORDER BY created_at DESC")
  ).map(
    (p): WizardProject => ({
      id: p.id,
      name: p.name,
      owner: p.owner,
      repo: p.repo,
      baseBranch: p.base_branch,
      siteUrl: p.site_url,
      isDemo: p.is_demo === 1,
    })
  );

  return <SetupWizard initialProjects={projects} />;
}
