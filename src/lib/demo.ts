// Demo-project support: canned draft PRs stored in the DB so the approval
// dashboard is fully interactive (approve / merge persist across refreshes)
// without a real GitHub repo. A demo project has is_demo = 1 and an empty PAT.

import { getDb } from "./db";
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

export function listDemoDrafts(projectId: number): DraftPr[] {
  const rows = getDb()
    .prepare(
      "SELECT number, title, branch, author, updated_at, approved, merged FROM demo_drafts WHERE project_id = ? AND merged = 0 ORDER BY number DESC"
    )
    .all(projectId) as DemoRow[];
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

export function setDemoApproval(
  projectId: number,
  number: number,
  approved: boolean
): void {
  getDb()
    .prepare(
      "UPDATE demo_drafts SET approved = ?, updated_at = ? WHERE project_id = ? AND number = ?"
    )
    .run(approved ? 1 : 0, new Date().toISOString(), projectId, number);
}

export function mergeDemoDraft(projectId: number, number: number): void {
  getDb()
    .prepare(
      "UPDATE demo_drafts SET merged = 1, updated_at = ? WHERE project_id = ? AND number = ?"
    )
    .run(new Date().toISOString(), projectId, number);
}
