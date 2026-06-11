// Minimal GitHub client for the control plane. Unlike the CMSBar template's
// env-driven client, every call here takes the project's decrypted token -
// one dashboard serves many repos.

type Gh = { token: string; owner: string; repo: string };

async function gh(
  { token, owner, repo }: Gh,
  pathname: string,
  init: RequestInit = {}
): Promise<Response> {
  return fetch(`https://api.github.com/repos/${owner}/${repo}${pathname}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "cmsbar-cloud",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });
}

async function ghJson<T>(
  conn: Gh,
  pathname: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await gh(conn, pathname, init);
  if (!res.ok) {
    throw new Error(
      `GitHub ${init.method || "GET"} ${pathname}: ${res.status} ${await res.text()}`
    );
  }
  return (await res.json()) as T;
}

export type DraftPr = {
  number: number;
  title: string;
  branch: string;
  author: string | null;
  updatedAt: string;
  url: string;
  approved: boolean;
  labels: string[];
  mergeable: boolean | null;
};

type RawPr = {
  number: number;
  title: string;
  html_url: string;
  head: { ref: string };
  user: { login: string } | null;
  labels: { name: string }[];
  updated_at: string;
};

export async function listDraftPrs(
  conn: Gh,
  branchPrefix: string,
  approvedLabel: string
): Promise<DraftPr[]> {
  const all = await ghJson<RawPr[]>(
    conn,
    `/pulls?state=open&per_page=100&sort=updated&direction=desc`
  );
  const target = approvedLabel.toLowerCase();
  return all
    .filter((p) => p.head.ref.startsWith(branchPrefix))
    .map((p) => ({
      number: p.number,
      title: p.title.replace(/^\[CMS draft\]\s*/, ""),
      branch: p.head.ref,
      author: p.user?.login ?? null,
      updatedAt: p.updated_at,
      url: p.html_url,
      approved: p.labels.some((l) => l.name.toLowerCase() === target),
      labels: p.labels.map((l) => l.name),
      mergeable: null,
    }));
}

export async function setApproval(
  conn: Gh,
  prNumber: number,
  approvedLabel: string,
  approved: boolean
): Promise<void> {
  if (approved) {
    await ghJson(conn, `/issues/${prNumber}/labels`, {
      method: "POST",
      body: JSON.stringify({ labels: [approvedLabel] }),
    });
  } else {
    const res = await gh(
      conn,
      `/issues/${prNumber}/labels/${encodeURIComponent(approvedLabel)}`,
      { method: "DELETE" }
    );
    if (!res.ok && res.status !== 404) {
      throw new Error(`remove label failed: ${res.status}`);
    }
  }
}

export async function mergePr(conn: Gh, prNumber: number): Promise<void> {
  await ghJson(conn, `/pulls/${prNumber}/merge`, {
    method: "PUT",
    body: JSON.stringify({ merge_method: "squash" }),
  });
}

/** Validates a connection by reading repo metadata. Throws on bad PAT/repo. */
export async function checkConnection(conn: Gh): Promise<{ fullName: string }> {
  const data = await ghJson<{ full_name: string }>(conn, "");
  return { fullName: data.full_name };
}
