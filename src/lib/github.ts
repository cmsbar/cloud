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

// ── contents + git-data helpers (setup wizard / install detection) ─────────

// Branch and file paths contain '/'. Encode each segment individually so the
// slash stays a path separator (encodeURIComponent('/') gives '%2F', which
// GitHub treats as a literal char → 404).
function encodePath(p: string): string {
  return p.split("/").map(encodeURIComponent).join("/");
}

/** Reads a file via the contents API. null = not found (or not a file). */
export async function getFile(
  conn: Gh,
  filePath: string,
  ref?: string
): Promise<{ content: string; sha: string } | null> {
  const res = await gh(
    conn,
    `/contents/${encodePath(filePath)}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GitHub GET contents/${filePath}: ${res.status}`);
  }
  const data = (await res.json()) as {
    type?: string;
    content?: string;
    sha: string;
  };
  if (data.type && data.type !== "file") return null;
  return {
    content: Buffer.from(
      (data.content || "").replace(/\n/g, ""),
      "base64"
    ).toString("utf8"),
    sha: data.sha,
  };
}

export async function pathExists(
  conn: Gh,
  filePath: string,
  ref?: string
): Promise<boolean> {
  const res = await gh(
    conn,
    `/contents/${encodePath(filePath)}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`
  );
  if (res.status === 404) return false;
  if (!res.ok) {
    throw new Error(`GitHub GET contents/${filePath}: ${res.status}`);
  }
  return true;
}

export async function getBranchSha(
  conn: Gh,
  branch: string
): Promise<string | null> {
  const res = await gh(conn, `/git/ref/heads/${encodePath(branch)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub GET ref ${branch}: ${res.status}`);
  const data = (await res.json()) as { object: { sha: string } };
  return data.object.sha;
}

export async function createBranch(
  conn: Gh,
  branch: string,
  fromSha: string
): Promise<void> {
  await ghJson(conn, `/git/refs`, {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: fromSha }),
  });
}

/** Creates or updates one file on a branch (contents API, one commit each). */
export async function putFile(
  conn: Gh,
  opts: { path: string; content: string; message: string; branch: string }
): Promise<void> {
  const existing = await getFile(conn, opts.path, opts.branch);
  await ghJson(conn, `/contents/${encodePath(opts.path)}`, {
    method: "PUT",
    body: JSON.stringify({
      message: opts.message,
      content: Buffer.from(opts.content, "utf8").toString("base64"),
      branch: opts.branch,
      ...(existing ? { sha: existing.sha } : {}),
    }),
  });
}

export async function createPr(
  conn: Gh,
  opts: { title: string; head: string; base: string; body: string }
): Promise<{ number: number; url: string }> {
  const data = await ghJson<{ number: number; html_url: string }>(
    conn,
    `/pulls`,
    { method: "POST", body: JSON.stringify(opts) }
  );
  return { number: data.number, url: data.html_url };
}

export async function findOpenPrByHead(
  conn: Gh,
  headBranch: string
): Promise<{ number: number; url: string } | null> {
  const data = await ghJson<RawPr[]>(
    conn,
    `/pulls?state=open&head=${encodeURIComponent(`${conn.owner}:${headBranch}`)}`
  );
  if (data.length === 0) return null;
  return { number: data[0].number, url: data[0].html_url };
}
