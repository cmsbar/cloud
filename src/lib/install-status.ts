// Dashboard status per project: publishing mode + install state. Real
// projects are inspected live via the contents API (no schema dependency,
// computed fresh per dashboard load); demo projects read the values the seed
// / wizard persisted. Server-only - decrypts the project PAT.

import { one, type Project } from "./db";
import { decrypt } from "./crypto";
import { getFile, pathExists, findOpenPrByHead } from "./github";
import {
  parsePublishingMode,
  INSTALL_BRANCH,
  type Layout,
  type PublishingMode,
} from "./install";

type Conn = { token: string; owner: string; repo: string };

// Which layout the target repo uses, decided the same way the CLI decides it:
// a src/app (or src/) tree means the src/ layout, otherwise root. Probed on the
// base branch the project is configured against, so the committed cms.config.ts
// lands exactly where `cmsbar init` would look - and so won't be overwritten.
export async function detectLayout(
  conn: Conn,
  baseBranch: string
): Promise<Layout> {
  if (await pathExists(conn, "src/app", baseBranch)) return "src";
  if (await pathExists(conn, "src", baseBranch)) return "src";
  return "root";
}

export type InstallState =
  | "installed"
  | "pr-open"
  | "not-installed"
  | "unknown";

export type ProjectStatus = {
  install: InstallState;
  mode: PublishingMode | null; // null = no cms.config.ts found / demo not set up
};

// Where `cmsbar init` puts the giveaway files, for root and src/ layouts.
// cms.config.ts alone isn't proof of an install - the wizard PR adds it
// before the CLI has run.
const INSTALLED_MARKERS = [
  "lib/cmsbar/config.ts",
  "src/lib/cmsbar/config.ts",
  "components/cmsbar/CmsBar.tsx",
  "src/components/cmsbar/CmsBar.tsx",
];

// "Has the install PR merged" is the only thing this computes, and it moves on
// the order of minutes; a short per-project cache keeps the dashboard from
// firing ~7 serial GitHub calls per card on every load. Keyed by project +
// base branch so a base-branch change invalidates naturally.
const STATUS_TTL_MS = 60_000;
const statusCache = new Map<string, { at: number; status: ProjectStatus }>();

export async function projectStatus(project: Project): Promise<ProjectStatus> {
  if (project.is_demo) {
    const row = await one<{ status: string }>(
      "SELECT status FROM installs WHERE project_id = ? ORDER BY id DESC LIMIT 1",
      [project.id]
    );
    const mode =
      project.publishing_mode === "review" ||
      project.publishing_mode === "direct"
        ? project.publishing_mode
        : null;
    return {
      install: row
        ? row.status === "merged"
          ? "installed"
          : "pr-open"
        : "not-installed",
      mode,
    };
  }

  const cacheKey = `${project.id}:${project.base_branch}`;
  const cached = statusCache.get(cacheKey);
  if (cached && Date.now() - cached.at < STATUS_TTL_MS) return cached.status;

  const status = await computeRealStatus(project);
  statusCache.set(cacheKey, { at: Date.now(), status });
  return status;
}

async function computeRealStatus(project: Project): Promise<ProjectStatus> {
  try {
    // Decrypt inside the try: a rotated CLOUD_SECRET, a restored DB, or an
    // empty/corrupt pat_encrypted throws here, and that must read as the
    // "unknown" chip - not reject the dashboard's Promise.all into a 500.
    const conn = {
      token: decrypt(project.pat_encrypted),
      owner: project.owner,
      repo: project.repo,
    };
    const ref = project.base_branch;
    const cfg =
      (await getFile(conn, "cms.config.ts", ref)) ??
      (await getFile(conn, "src/cms.config.ts", ref));
    const mode = cfg ? parsePublishingMode(cfg.content) : null;

    // The marker probes are independent; run them together so the slowest
    // single round-trip - not their sum - bounds this card.
    const found = await Promise.all(
      INSTALLED_MARKERS.map((marker) => pathExists(conn, marker, ref))
    );
    if (found.some(Boolean)) return { install: "installed", mode };

    const pr = await findOpenPrByHead(conn, INSTALL_BRANCH);
    return { install: pr ? "pr-open" : "not-installed", mode };
  } catch {
    return { install: "unknown", mode: null };
  }
}
