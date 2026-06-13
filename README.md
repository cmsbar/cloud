# CMSBar Cloud Studio

The hosted control plane for [CMSBar](../CMSBar) — what an agency pays for so
they never have to operate it themselves. This is the **Phase 9 MVP** from the
productization plan.

## What works today (v0.2)

- **Magic-link sign-in** for configured admins (`ADMIN_EMAILS`). With
  `RESEND_API_KEY` set, links are emailed; without it they print to the
  server console (dev mode).
- **Token custody** — connect a project with its fine-grained PAT; the PAT is
  validated against the repo, then stored encrypted (AES-256-GCM with
  `CLOUD_SECRET`) in SQLite. It never reaches the browser.
- **Approval dashboard across projects** — for every connected repo: all open
  CMS drafts (`cms/*` PRs), who's editing, last activity, approved/locked
  state. One-click **Approve / Unapprove** (toggles the approval label the
  CMSBar instance honors) and **Merge** (squash → site redeploys). Each
  project row also shows an **install status** chip (installed / install PR
  open / not installed — detected live via the contents API) and the site's
  **publishing mode** (parsed from its `cms.config.ts`, no code evaluation).
- **"Set up CMSBar" wizard** (`/setup`) — guided onboarding for repos that
  don't run CMSBar yet: pick/connect the repo, enter site basics (name,
  domain, pages), choose the publishing mode (`review` = PRs + approval here,
  `direct` = straight to the base branch), get a generated
  `CMS_SESSION_SECRET` + the exact `.env` block to copy, then the wizard
  pushes a `cmsbar/install` branch and opens a PR containing `cms.config.ts`,
  `.env.example` and `INSTALL-CMSBAR.md` (the remaining steps:
  `npx cmsbar init`, CSS import, layout wiring, first `<RichText>` field,
  `/cmsbar/login`). The preview pane shows byte-for-byte what gets committed.
  Honest limitation: the site still needs its own `GITHUB_TOKEN` in its env —
  Studio custody doesn't yet hand tokens to CMSBar instances.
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
npm run seed:demo    # in another — prints 24h sign-in links
```

`seed:demo` creates **demo@cmsbar.dev** and **editor@cmsbar.dev** sign-in links
plus two demo projects, both flagged `is_demo` so **no GitHub calls and no real
PAT** are ever made:

- **Crumb & Co.** — already installed, three canned drafts (one approved).
  The approval dashboard is fully interactive: Approve / Unapprove / Merge all
  persist.
- **Fika Studio** — not installed. Walk the **Set up CMSBar** wizard with it
  end-to-end: the install PR is simulated, the generated files show in the
  preview pane, and the dashboard chip flips to “install PR open”.

Open either printed link to sign in and explore. Re-run `seed:demo` any time
to reset (the wizard can be walked again after each reseed).

## Stack

Next.js App Router · libSQL ([@libsql/client](https://github.com/tursodatabase/libsql-client-ts)).
The **same code path** runs against a local SQLite file in dev and
[Turso](https://turso.tech) (serverless SQLite) in production:

- **No Turso vars** → local file at `./data/cloud.db` (zero ops, dev default).
- **`TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` set** → remote Turso. Required on
  Vercel, whose serverless filesystem can't host a writable SQLite file.

## Deploy on Vercel (no custom domain — uses `VERCEL_URL`)

1. **Create a free Turso DB:**

   ```bash
   turso db create cmsbar-cloud
   turso db show --url cmsbar-cloud        # → TURSO_DATABASE_URL
   turso db tokens create cmsbar-cloud     # → TURSO_AUTH_TOKEN
   ```

   (Or install Turso via the Vercel Marketplace integration, which sets the
   env vars for you.)

2. **Push** to GitHub and **import** the repo in Vercel.

3. **Set env vars** in Vercel (Project → Settings → Environment Variables):
   `CLOUD_SECRET` (32+ char random), `ADMIN_EMAILS`, `TURSO_DATABASE_URL`,
   `TURSO_AUTH_TOKEN`, and optionally `RESEND_API_KEY` / `MAIL_FROM`. Magic-link
   URLs use `https://$VERCEL_URL` automatically — no hardcoded domain.

4. **Seed the production DB** by running the seed locally pointed at Turso:

   ```bash
   TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… \
   CLOUD_BASE_URL=https://your-app.vercel.app npm run seed:demo
   ```
