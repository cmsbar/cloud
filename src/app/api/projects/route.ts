import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { run } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { checkConnection } from "@/lib/github";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    owner?: string;
    repo?: string;
    pat?: string;
    baseBranch?: string;
    branchPrefix?: string;
    approvedLabel?: string;
    siteUrl?: string;
  };
  const { name, owner, repo, pat } = body;
  if (!name || !owner || !repo || !pat) {
    return NextResponse.json(
      { error: "name, owner, repo and pat are required" },
      { status: 400 }
    );
  }

  // Validate the PAT against the repo before storing anything.
  try {
    await checkConnection({ token: pat, owner, repo });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not reach ${owner}/${repo} with that token: ${err}` },
      { status: 400 }
    );
  }

  const info = await run(
    `INSERT INTO projects
        (name, owner, repo, base_branch, branch_prefix, approved_label, site_url, pat_encrypted, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      name,
      owner,
      repo,
      body.baseBranch || "main",
      body.branchPrefix || "cms/",
      body.approvedLabel || "cmsbar approved",
      body.siteUrl || "",
      encrypt(pat),
      Date.now(),
    ]
  );
  return NextResponse.json({ ok: true, id: Number(info.lastInsertRowid) });
}
