"use client";

// "Set up CMSBar" wizard: pick a repo → site basics → publishing mode → env
// block → install PR. Demo projects simulate the PR (the install record
// persists, GitHub is never called) so the whole flow is demoable.

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_SHARED_PREFIXES,
  generateEnvBlock,
  generateInstallFiles,
  NAMESPACE_RE,
  suggestNamespace,
  type InstallFile,
  type PublishingMode,
  type WizardPage,
} from "@/lib/install";

export type WizardProject = {
  id: number;
  name: string;
  owner: string;
  repo: string;
  baseBranch: string;
  siteUrl: string;
  isDemo: boolean;
};

const STEPS = ["Repo", "Site", "Publishing", "Environment", "Install"];

type InstallResult = {
  demo: boolean;
  branch: string;
  prNumber: number;
  prUrl: string | null;
  layout: "src" | "root";
};

function randomHexSecret(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function SetupWizard({
  initialProjects,
}: {
  initialProjects: WizardProject[];
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [step, setStep] = useState(0);
  const [projectId, setProjectId] = useState<number | null>(
    initialProjects.length === 1 ? initialProjects[0].id : null
  );
  const project = projects.find((p) => p.id === projectId) ?? null;

  // Step b state - prefilled when a project gets selected.
  const [siteName, setSiteName] = useState("");
  const [domain, setDomain] = useState("");
  const [namespace, setNamespace] = useState("");
  const [nsTouched, setNsTouched] = useState(false);
  const [pages, setPages] = useState<WizardPage[]>([
    { key: "home", path: "/", label: "Home" },
  ]);
  const [sharedPrefixes, setSharedPrefixes] = useState(
    DEFAULT_SHARED_PREFIXES.join(", ")
  );
  const [mode, setMode] = useState<PublishingMode>("review");

  // Generated once per wizard visit; shown in the env block, never stored.
  const [sessionSecret] = useState(randomHexSecret);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InstallResult | null>(null);

  const selectProject = (p: WizardProject) => {
    setProjectId(p.id);
    const cleanName = p.name.replace(/\s*\(demo\)\s*/i, "").trim() || p.name;
    setSiteName(cleanName);
    setDomain(p.siteUrl.replace(/^https?:\/\//, "").replace(/\/.*$/, ""));
    if (!nsTouched) setNamespace(suggestNamespace(cleanName));
  };

  const answers = useMemo(
    () => ({
      siteName: siteName.trim(),
      domain: domain.trim(),
      namespace: namespace.trim(),
      pages: pages
        .map((p) => ({
          key: p.key.trim(),
          path: p.path.trim(),
          label: p.label.trim(),
        }))
        .filter((p) => p.key && p.path && p.label),
      sharedPrefixes: sharedPrefixes
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      publishingMode: mode,
    }),
    [siteName, domain, namespace, pages, sharedPrefixes, mode]
  );

  // The preview assumes the src/ layout (the common Next.js shape); the install
  // route probes the real repo and may place cms.config.ts at the root instead.
  // The committed files come from that server-side detection, never from here.
  const files: InstallFile[] = useMemo(() => {
    if (!project || answers.pages.length === 0 || !answers.siteName) return [];
    return generateInstallFiles(
      { owner: project.owner, repo: project.repo, baseBranch: project.baseBranch },
      answers,
      "src"
    );
  }, [project, answers]);

  const basicsValid =
    answers.siteName.length > 0 &&
    answers.domain.length > 0 &&
    NAMESPACE_RE.test(answers.namespace) &&
    answers.pages.length > 0;

  const canNext = [
    project !== null,
    basicsValid,
    true, // a mode is always selected
    true, // env block is informational
    false, // last step has its own action
  ][step];

  const install = async () => {
    if (!project) return;
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/projects/${project.id}/install`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(answers),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<
      InstallResult & { error: string }
    >;
    setBusy(false);
    if (!res.ok) {
      setError(data.error || `HTTP ${res.status}`);
      return;
    }
    setResult({
      demo: !!data.demo,
      branch: data.branch || "cmsbar/install",
      prNumber: data.prNumber || 0,
      prUrl: data.prUrl ?? null,
      layout: data.layout === "root" ? "root" : "src",
    });
  };

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold mb-1">Set up CMSBar</h1>
      <p className="text-sm text-[var(--dim)] mb-6">
        Answer five steps; the wizard opens an install PR in the client&apos;s
        repo with the generated <code>cms.config.ts</code> and a step-by-step
        guide. Nothing changes on the site until that PR is merged.
      </p>

      <ol className="flex gap-1 mb-8 text-xs font-mono">
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={`px-3 py-1.5 rounded-full border ${
              i === step
                ? "border-[var(--accent)] text-[var(--accent)]"
                : i < step
                  ? "border-[var(--line-2)] text-[var(--ok)]"
                  : "border-[var(--line)] text-[var(--dim)]"
            }`}
          >
            {i < step ? "✓ " : `${i + 1}. `}
            {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <StepRepo
          projects={projects}
          selectedId={projectId}
          onSelect={selectProject}
          onConnected={(p) => {
            setProjects((list) => [p, ...list]);
            selectProject(p);
          }}
        />
      )}

      {step === 1 && project && (
        <div className="panel p-6 space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label>Site name</label>
              <input
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="Crumb & Co."
              />
            </div>
            <div>
              <label>Domain (no protocol — used in the SEO preview)</label>
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="example.com"
              />
            </div>
          </div>
          <div>
            <label>
              Namespace (short id; prefixes the cookie + local storage)
            </label>
            <input
              value={namespace}
              onChange={(e) => {
                setNsTouched(true);
                setNamespace(e.target.value);
              }}
              placeholder="mysite"
            />
            {namespace && !NAMESPACE_RE.test(namespace.trim()) && (
              <p className="text-xs text-red-400 mt-1">
                Lowercase letters/digits/dashes, starting with a letter.
              </p>
            )}
          </div>
          <div>
            <label>
              Pages (drafts are named per page; each gets an SEO drawer)
            </label>
            <div className="space-y-2">
              {pages.map((p, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                  <input
                    value={p.key}
                    onChange={(e) =>
                      setPages((ps) =>
                        ps.map((x, j) => (j === i ? { ...x, key: e.target.value } : x))
                      )
                    }
                    placeholder="key (home)"
                  />
                  <input
                    value={p.path}
                    onChange={(e) =>
                      setPages((ps) =>
                        ps.map((x, j) => (j === i ? { ...x, path: e.target.value } : x))
                      )
                    }
                    placeholder="path (/)"
                  />
                  <input
                    value={p.label}
                    onChange={(e) =>
                      setPages((ps) =>
                        ps.map((x, j) => (j === i ? { ...x, label: e.target.value } : x))
                      )
                    }
                    placeholder="label (Home)"
                  />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={pages.length === 1}
                    onClick={() => setPages((ps) => ps.filter((_, j) => j !== i))}
                    title="Remove page"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-ghost mt-2"
              onClick={() =>
                setPages((ps) => [...ps, { key: "", path: "", label: "" }])
              }
            >
              + Add page
            </button>
          </div>
          <div>
            <label>
              Shared content prefixes (rendered on more than one page — editors
              see them highlighted as a warning)
            </label>
            <input
              value={sharedPrefixes}
              onChange={(e) => setSharedPrefixes(e.target.value)}
              placeholder="site., nav., header., footer., contact."
            />
          </div>
        </div>
      )}

      {step === 2 && project && (
        <div className="grid gap-4 sm:grid-cols-2">
          <ModeCard
            selected={mode === "review"}
            onSelect={() => setMode("review")}
            title="Reviewed (PRs + approval)"
            tag="recommended for client sites"
          >
            Every Save lands on a <code>cms/*</code> draft branch and opens a
            pull request. Someone — you, here in Studio — approves and merges
            before the site redeploys. Editors can&apos;t break production;
            there is always a review step and a revert path.
          </ModeCard>
          <ModeCard
            selected={mode === "direct"}
            onSelect={() => setMode("direct")}
            title="Direct publishing"
            tag="fastest loop, no safety net"
          >
            Every Save commits straight to{" "}
            <code>{project.baseBranch}</code> and the live site redeploys
            immediately. No PRs, no approval step — right for solo owners or
            fully trusted editors. Studio&apos;s approval dashboard will have
            nothing to review for this site.
          </ModeCard>
          <p className="sm:col-span-2 text-xs text-[var(--dim)]">
            This maps to <code>publishing: {"{ mode: "}&quot;{mode}&quot;{" }"}</code>{" "}
            in the generated <code>cms.config.ts</code> — editable later, it&apos;s
            the client&apos;s file.
          </p>
        </div>
      )}

      {step === 3 && project && (
        <div className="panel p-6">
          <p className="text-sm text-[var(--dim)] mb-1">
            Set this in the site&apos;s <code>.env.local</code> and the
            host&apos;s environment panel. The{" "}
            <code>CMS_SESSION_SECRET</code> below was generated for you, in
            this browser — Studio does not store it.
          </p>
          <p className="text-sm text-[var(--dim)] mb-4">
            Honest note on <code>GITHUB_TOKEN</code>: Studio already keeps an
            encrypted copy of this repo&apos;s token for the approval
            dashboard, and long-term token custody will live here entirely —
            but today the site still needs its own token in its own env to
            commit edits.
          </p>
          <EnvBlock
            text={generateEnvBlock(
              {
                owner: project.owner,
                repo: project.repo,
                baseBranch: project.baseBranch,
              },
              answers,
              sessionSecret
            )}
          />
        </div>
      )}

      {step === 4 && project && (
        <div className="space-y-4">
          {result ? (
            <div className="panel p-6">
              {result.demo ? (
                <>
                  <p className="font-semibold text-[var(--ok)] mb-1">
                    ✓ Install PR simulated (demo project)
                  </p>
                  <p className="text-sm text-[var(--dim)]">
                    No GitHub call was made. A real run would have pushed
                    branch <code>{result.branch}</code> with the three files
                    below and opened a PR against{" "}
                    <code>{project.baseBranch}</code>. Assuming a{" "}
                    <code>src/</code> layout, the config goes to{" "}
                    <code>src/cms.config.ts</code> (a real repo is probed for
                    its layout). The install record is persisted — the
                    dashboard now shows <em>install PR open</em> for this
                    project.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[var(--ok)] mb-1">
                    ✓ Install PR #{result.prNumber} opened
                  </p>
                  <p className="text-sm text-[var(--dim)]">
                    Branch <code>{result.branch}</code> →{" "}
                    <code>{project.baseBranch}</code>. Detected a{" "}
                    <code>{result.layout === "src" ? "src/" : "root"}</code>{" "}
                    layout, so the config was committed to{" "}
                    <code>
                      {result.layout === "src"
                        ? "src/cms.config.ts"
                        : "cms.config.ts"}
                    </code>
                    .{" "}
                    {result.prUrl && (
                      <a
                        className="underline"
                        href={result.prUrl}
                        target="_blank"
                      >
                        Open it on GitHub ↗
                      </a>
                    )}{" "}
                    Merge it, then follow <code>INSTALL-CMSBAR.md</code> in the
                    repo.
                  </p>
                </>
              )}
              <Link href="/" className="btn btn-ghost mt-4">
                ← Back to dashboard
              </Link>
            </div>
          ) : (
            <p className="text-sm text-[var(--dim)]">
              These three files will be committed to a{" "}
              <code>cmsbar/install</code> branch and opened as a PR against{" "}
              <code>{project.baseBranch}</code>
              {project.isDemo && (
                <>
                  {" "}
                  — <strong>simulated</strong> for this demo project, no GitHub
                  involved
                </>
              )}
              .
            </p>
          )}
          <FilePreview files={files} />
        </div>
      )}

      {error && <p className="text-sm text-red-400 mt-4">{error}</p>}

      <div className="flex items-center gap-3 mt-8">
        {step > 0 && !result && (
          <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>
            ← Back
          </button>
        )}
        {step < STEPS.length - 1 && (
          <button
            className="btn btn-accent"
            disabled={!canNext}
            onClick={() => setStep(step + 1)}
          >
            Continue →
          </button>
        )}
        {step === STEPS.length - 1 && !result && (
          <button className="btn btn-accent" disabled={busy} onClick={install}>
            {busy
              ? "Working…"
              : project?.isDemo
                ? "Simulate install PR"
                : "Open install PR"}
          </button>
        )}
      </div>
    </div>
  );
}

// ── step a: pick / connect a repo ───────────────────────────────────────────

function StepRepo({
  projects,
  selectedId,
  onSelect,
  onConnected,
}: {
  projects: WizardProject[];
  selectedId: number | null;
  onSelect: (p: WizardProject) => void;
  onConnected: (p: WizardProject) => void;
}) {
  const [showConnect, setShowConnect] = useState(projects.length === 0);

  return (
    <div className="space-y-4">
      {projects.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p)}
              className={`panel p-4 text-left transition-colors ${
                selectedId === p.id
                  ? "border-[var(--accent)]"
                  : "hover:border-[var(--line-2)]"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{p.name}</span>
                {p.isDemo && (
                  <span className="text-[10px] font-mono text-[var(--accent)]">
                    demo
                  </span>
                )}
              </div>
              <div className="font-mono text-xs text-[var(--dim)] mt-1">
                {p.owner}/{p.repo} · base {p.baseBranch}
              </div>
            </button>
          ))}
        </div>
      )}

      {showConnect ? (
        <ConnectForm onConnected={onConnected} />
      ) : (
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => setShowConnect(true)}
        >
          + Connect a new repo instead
        </button>
      )}
    </div>
  );
}

// Same fields + endpoint as /projects/new - the PAT is validated against the
// repo and stored encrypted before the wizard continues.
function ConnectForm({
  onConnected,
}: {
  onConnected: (p: WizardProject) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    owner: "",
    repo: "",
    pat: "",
    baseBranch: "main",
    siteUrl: "",
  });
  const set =
    (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: number;
      error?: string;
    };
    setBusy(false);
    if (!res.ok || !data.id) {
      setError(data.error || `HTTP ${res.status}`);
      return;
    }
    onConnected({
      id: data.id,
      name: form.name,
      owner: form.owner,
      repo: form.repo,
      baseBranch: form.baseBranch || "main",
      siteUrl: form.siteUrl,
      isDemo: false,
    });
  };

  return (
    <form onSubmit={submit} className="panel p-5 space-y-3">
      <p className="text-xs text-[var(--dim)]">
        The PAT (fine-grained, Contents + Pull requests RW) is validated, then
        stored encrypted — it never leaves the server.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label>Project name</label>
          <input value={form.name} onChange={set("name")} placeholder="Client site" required />
        </div>
        <div>
          <label>Site URL (optional)</label>
          <input value={form.siteUrl} onChange={set("siteUrl")} placeholder="https://client.com" />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label>GitHub owner</label>
          <input value={form.owner} onChange={set("owner")} placeholder="acme" required />
        </div>
        <div>
          <label>Repository</label>
          <input value={form.repo} onChange={set("repo")} placeholder="client-site" required />
        </div>
        <div>
          <label>Base branch</label>
          <input value={form.baseBranch} onChange={set("baseBranch")} />
        </div>
      </div>
      <div>
        <label>Fine-grained PAT</label>
        <input value={form.pat} onChange={set("pat")} type="password" placeholder="github_pat_…" required />
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      <button className="btn btn-accent" disabled={busy}>
        {busy ? "Validating…" : "Connect repo"}
      </button>
    </form>
  );
}

// ── shared bits ─────────────────────────────────────────────────────────────

function ModeCard({
  selected,
  onSelect,
  title,
  tag,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  tag: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`panel p-5 text-left transition-colors ${
        selected ? "border-[var(--accent)]" : "hover:border-[var(--line-2)]"
      }`}
    >
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <span className="font-semibold">{title}</span>
        <span className="text-[10px] font-mono text-[var(--dim)]">{tag}</span>
      </div>
      <p className="text-sm text-[var(--dim)] leading-relaxed">{children}</p>
    </button>
  );
}

function EnvBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        className="btn btn-ghost absolute right-3 top-3"
        onClick={async () => {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
      >
        {copied ? "✓ Copied" : "Copy"}
      </button>
      <pre className="bg-[var(--bg)] border border-[var(--line-2)] rounded-lg p-4 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
        {text}
      </pre>
    </div>
  );
}

function FilePreview({ files }: { files: InstallFile[] }) {
  const [active, setActive] = useState(0);
  if (files.length === 0) return null;
  const file = files[Math.min(active, files.length - 1)];
  return (
    <div className="panel overflow-hidden">
      <div className="flex border-b border-[var(--line)]">
        {files.map((f, i) => (
          <button
            key={f.path}
            type="button"
            onClick={() => setActive(i)}
            className={`px-4 py-2.5 text-xs font-mono border-b-2 -mb-px transition-colors ${
              i === active
                ? "border-[var(--accent)] text-[var(--ink)]"
                : "border-transparent text-[var(--dim)] hover:text-[var(--ink)]"
            }`}
          >
            {f.path}
          </button>
        ))}
      </div>
      <pre className="p-4 text-xs font-mono overflow-x-auto max-h-96 overflow-y-auto">
        {file.content}
      </pre>
    </div>
  );
}
