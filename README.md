# CMSBar Cloud Studio

The hosted control plane for [CMSBar](../CMSBar) — what an agency pays for so
they never have to operate it themselves. This is the **Phase 9 MVP** from the
productization plan.

## What works today (v0.1)

- **Magic-link sign-in** for configured admins (`ADMIN_EMAILS`). With
  `RESEND_API_KEY` set, links are emailed; without it they print to the
  server console (dev mode).
- **Token custody** — connect a project with its fine-grained PAT; the PAT is
  validated against the repo, then stored encrypted (AES-256-GCM with
  `CLOUD_SECRET`) in SQLite. It never reaches the browser.
- **Approval dashboard across projects** — for every connected repo: all open
  CMS drafts (`cms/*` PRs), who's editing, last activity, approved/locked
  state. One-click **Approve / Unapprove** (toggles the approval label the
  CMSBar instance honors) and **Merge** (squash → site redeploys).
- **Editor-seat data model** — `editors` table exists per project so seat
  counting works from day one (identity issuing is next, see below).

## Deliberately not built yet

Per the plan ("never build billing infra ahead of adoption signal"):

- **Billing / Stripe** — nothing to meter until there are paying users. When
  it lands: projects × editor seats subscription + AI credits as usage.
- **Editor identity for site visitors** — magic-link login for *clients* on
  the CMSBar sites themselves (so they need no GitHub and no site-local
  password). Requires a trust handshake between this control plane and the
  CMSBar instance; design sketch in `docs/PLAN.md` Phase 9 of the CMSBar repo.
- **GitHub App** — replaces per-project PATs with installation tokens
  (better rate limits, revocation, org policies). The `lib/github.ts` client
  already takes a token per call, so this slots in without refactoring.
- **Preview deploys + media CDN, AI auto-wrap service.**

## Run it

```bash
npm install
cp .env.example .env.local   # fill CLOUD_SECRET + ADMIN_EMAILS
npm run dev                  # http://localhost:3100
```

Sign in with an admin email (link appears in the console if Resend isn't
configured), then **Connect project** with a repo that has CMSBar installed.

### Try it without a repo (demo)

```bash
npm run dev          # in one terminal
npm run seed:demo    # in another — prints a 24h sign-in link
```

`seed:demo` creates **demo@cmsbar.dev** and a demo project (“Crumb & Co.”) with
three canned drafts — one already approved. The project is flagged `is_demo`,
so the approval dashboard is fully interactive (Approve / Unapprove / Merge all
persist) **without any GitHub calls or a real PAT**. Open the printed link to
sign in and explore. Re-run `seed:demo` any time to reset.

## Stack

Next.js App Router · SQLite (better-sqlite3, WAL) · no other services.
Single container, one volume for `data/`.
