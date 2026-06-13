import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { one, run, type Project } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import {
  getBranchSha,
  createBranch,
  putFile,
  createPr,
  findOpenPrByHead,
} from "@/lib/github";
import { detectLayout } from "@/lib/install-status";
import {
  generateInstallFiles,
  INSTALL_BRANCH,
  NAMESPACE_RE,
  type WizardAnswers,
  type WizardPage,
} from "@/lib/install";

export const dynamic = "force-dynamic";

// Files are regenerated server-side from the wizard answers - the client
// preview is informational, never the thing that gets committed.
function parseAnswers(body: unknown): WizardAnswers | string {
  const b = (body ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const siteName = str(b.siteName);
  const domain = str(b.domain);
  const namespace = str(b.namespace);
  if (!siteName || !domain) return "siteName and domain are required";
  if (!NAMESPACE_RE.test(namespace)) {
    return "namespace must be lowercase alphanumeric (e.g. mysite)";
  }
  const mode = b.publishingMode;
  if (mode !== "review" && mode !== "direct") {
    return 'publishingMode must be "review" or "direct"';
  }
  const rawPages = Array.isArray(b.pages) ? b.pages : [];
  const pages: WizardPage[] = [];
  for (const p of rawPages as Record<string, unknown>[]) {
    const key = str(p?.key);
    const path = str(p?.path);
    const label = str(p?.label);
    if (!key || !path || !label) continue;
    pages.push({ key, path, label });
  }
  if (pages.length === 0) {
    return "at least one complete page row (key, path, label) is required";
  }
  const sharedPrefixes = (
    Array.isArray(b.sharedPrefixes) ? b.sharedPrefixes : []
  )
    .map(str)
    .filter(Boolean);
  return { siteName, domain, namespace, pages, sharedPrefixes, publishingMode: mode };
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await ctx.params;
  const project = await one<Project>("SELECT * FROM projects WHERE id = ?", [
    Number(id),
  ]);
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const answers = parseAnswers(await req.json().catch(() => ({})));
  if (typeof answers === "string") {
    return NextResponse.json({ error: answers }, { status: 400 });
  }

  const target = {
    owner: project.owner,
    repo: project.repo,
    baseBranch: project.base_branch,
  };

  // Demo project: simulate the PR. The install record persists (dashboard
  // chip flips to "install PR open") and carries the exact files a real run
  // would have committed - zero GitHub calls. No repo to probe, so default to
  // the src/ layout (KEA-like, the common Next.js shape).
  if (project.is_demo) {
    const layout = "src";
    const files = generateInstallFiles(target, answers, layout);
    await run("DELETE FROM installs WHERE project_id = ?", [project.id]);
    await run(
      `INSERT INTO installs (project_id, branch, pr_number, pr_url, publishing_mode, files_json, status, created_at)
         VALUES (?, ?, 1, '#', ?, ?, 'open', ?)`,
      [project.id, INSTALL_BRANCH, answers.publishingMode, JSON.stringify(files), Date.now()]
    );
    await run("UPDATE projects SET publishing_mode = ? WHERE id = ?", [
      answers.publishingMode,
      project.id,
    ]);
    return NextResponse.json({
      ok: true,
      demo: true,
      branch: INSTALL_BRANCH,
      prNumber: 1,
      prUrl: null,
      layout,
      files,
    });
  }

  try {
    // Decrypt inside the try so a rotated CLOUD_SECRET / corrupt PAT produces
    // the JSON {error} the wizard expects, not a generic 500.
    const conn = {
      token: decrypt(project.pat_encrypted),
      owner: project.owner,
      repo: project.repo,
    };
    // Probe the repo's layout so the committed cms.config.ts lands where the
    // CLI looks - otherwise `cmsbar init` writes a template default over it.
    const layout = await detectLayout(conn, project.base_branch);
    const files = generateInstallFiles(target, answers, layout);
    // Idempotent: reuse the install branch / PR if a previous run left them.
    let sha = await getBranchSha(conn, INSTALL_BRANCH);
    if (!sha) {
      const baseSha = await getBranchSha(conn, project.base_branch);
      if (!baseSha) {
        return NextResponse.json(
          { error: `Base branch "${project.base_branch}" not found in ${project.owner}/${project.repo}` },
          { status: 400 }
        );
      }
      await createBranch(conn, INSTALL_BRANCH, baseSha);
      sha = baseSha;
    }
    for (const f of files) {
      await putFile(conn, {
        path: f.path,
        content: f.content,
        message: `cmsbar install: ${f.path}`,
        branch: INSTALL_BRANCH,
      });
    }
    let pr = await findOpenPrByHead(conn, INSTALL_BRANCH);
    if (!pr) {
      pr = await createPr(conn, {
        title: "Install CMSBar",
        head: INSTALL_BRANCH,
        base: project.base_branch,
        body: `Opened by the CMSBar Cloud Studio setup wizard.

It adds:
- \`cms.config.ts\` — ${answers.siteName} (${answers.domain}), ${answers.pages.length} page(s), publishing mode **${answers.publishingMode}**
- \`.env.example\` — the env keys the site needs
- \`INSTALL-CMSBAR.md\` — the remaining install steps

Merging it does not change site behavior — the CMSBar source itself is pulled
in by \`npx cmsbar init\` (step 1 of the guide).`,
      });
    }
    await run(
      `INSERT INTO installs (project_id, branch, pr_number, pr_url, publishing_mode, files_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`,
      [
        project.id,
        INSTALL_BRANCH,
        pr.number,
        pr.url,
        answers.publishingMode,
        JSON.stringify(files),
        Date.now(),
      ]
    );
    await run("UPDATE projects SET publishing_mode = ? WHERE id = ?", [
      answers.publishingMode,
      project.id,
    ]);
    return NextResponse.json({
      ok: true,
      demo: false,
      branch: INSTALL_BRANCH,
      prNumber: pr.number,
      prUrl: pr.url,
      layout,
      files,
    });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
