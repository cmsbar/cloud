import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getDb, type Project } from "@/lib/db";
import { decrypt } from "@/lib/crypto";
import { mergePr } from "@/lib/github";
import { mergeDemoDraft } from "@/lib/demo";

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string; number: string }> }
) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id, number } = await ctx.params;
  const project = getDb()
    .prepare("SELECT * FROM projects WHERE id = ?")
    .get(Number(id)) as Project | undefined;
  if (!project) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }
  if (project.is_demo) {
    mergeDemoDraft(project.id, Number(number));
    return NextResponse.json({ ok: true });
  }
  try {
    await mergePr(
      {
        token: decrypt(project.pat_encrypted),
        owner: project.owner,
        repo: project.repo,
      },
      Number(number)
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
