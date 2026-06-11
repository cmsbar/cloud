// Demo-project support: canned draft PRs stored in the DB so the approval
// dashboard is fully interactive (approve / merge persist across refreshes)
// without a real GitHub repo. A demo project has is_demo = 1 and an empty PAT.

import { all, run } from "./db";
import type { DraftPr } from "./github";

type DemoRow = {
  number: number;
  title: string;
  branch: string;
  author: string;
  updated_at: string;
  approved: number;
  merged: number;
};

export async function listDemoDrafts(projectId: number): Promise<DraftPr[]> {
  const rows = await all<DemoRow>(
    "SELECT number, title, branch, author, updated_at, approved, merged FROM demo_drafts WHERE project_id = ? AND merged = 0 ORDER BY number DESC",
    [projectId]
  );
  return rows.map((r) => ({
    number: r.number,
    title: r.title,
    branch: r.branch,
    author: r.author || null,
    updatedAt: r.updated_at,
    url: "#",
    approved: !!r.approved,
    labels: r.approved ? ["cmsbar approved"] : [],
    mergeable: true,
  }));
}

export async function setDemoApproval(
  projectId: number,
  number: number,
  approved: boolean
): Promise<void> {
  await run(
    "UPDATE demo_drafts SET approved = ?, updated_at = ? WHERE project_id = ? AND number = ?",
    [approved ? 1 : 0, new Date().toISOString(), projectId, number]
  );
}

export async function mergeDemoDraft(
  projectId: number,
  number: number
): Promise<void> {
  await run(
    "UPDATE demo_drafts SET merged = 1, updated_at = ? WHERE project_id = ? AND number = ?",
    [new Date().toISOString(), projectId, number]
  );
}
