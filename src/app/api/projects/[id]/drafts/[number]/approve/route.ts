import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { one, type Project } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { setApproval } from "@/lib/github";
import { setDemoApproval } from "@/lib/demo";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string; number: string }> }
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, number } = await ctx.params;
  const { approved } = (await req.json().catch(() => ({}))) as {
    approved?: boolean;
  };
  const project = await one<Project>(
    "SELECT * FROM projects WHERE id = ?",
    [Number(id)]
  );
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  if (project.is_demo) {
    await setDemoApproval(project.id, Number(number), !!approved);
    return NextResponse.json({ ok: true });
  }
  try {
    await setApproval(
      {
        token: decrypt(project.pat_encrypted),
        owner: project.owner,
        repo: project.repo,
      },
      Number(number),
      project.approved_label,
      !!approved
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
