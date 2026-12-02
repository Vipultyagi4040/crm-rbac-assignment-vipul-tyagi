# CRM Roles & Permission Management

A multi-tenant CRM where every organisation designs its **own** roles. Owners build reusable
**permission templates** (what a member can *do*, which leads they can *see*, and which fields are
*masked*), assign them to team members, and every change applies on the member's very next request.
All rules are enforced by the API and backed by database constraints, not just by hiding buttons.

**Stack:** React 18 + Vite · Node.js + Express 5 · PostgreSQL · TypeScript end to end · Vitest + Supertest

![Permission template matrix](docs/screenshots/templates-matrix.png)

---

## Contents

1. [Run it locally](#1-run-it-locally)
2. [Demo accounts](#2-demo-accounts)
3. [Things to try](#3-things-to-try)
4. [What's implemented](#4-whats-implemented)
5. [How the permission system works](#5-how-the-permission-system-works)
6. [Database design](#6-database-design)
7. [API overview](#7-api-overview)
8. [Research and how it shaped the design](#8-research-and-how-it-shaped-the-design)
9. [Decisions, challenges and iterations](#9-decisions-challenges-and-iterations)
10. [Tests](#10-tests)
11. [Project structure](#11-project-structure)
12. [Troubleshooting](#12-troubleshooting)
13. [What I'd build next](#13-what-id-build-next)

---

## 1. Run it locally

### Prerequisites

| Tool | Version | Check with |
|---|---|---|
| Node.js | 18.18 or newer (20 / 22 LTS recommended) | `node -v` |
| npm | 9+ (comes with Node) | `npm -v` |
| PostgreSQL | 13+ — **either** via Docker **or** installed locally | `docker -v` or `psql --version` |

### Option A — with Docker (easiest)

```bash
# 1. install dependencies for both frontend and backend (npm workspaces)
npm install

# 2. start PostgreSQL in a container (exposed on localhost:5433)
npm run db:up

# 3. create server/.env, run the migrations and load the demo data
npm run setup

# 4. start the API (port 4000) and the React app (port 5173) together
npm run dev
```

Open **http://localhost:5173** and click any demo account on the login screen.

> The first `db:up` downloads the Postgres image and may take a minute. If `npm run setup` says it can't
> reach Postgres, wait a few seconds for the container to finish starting and run it again.

### Option B — with a PostgreSQL you already have installed

1. Create two databases (one for the app, one that the tests are allowed to wipe):

   ```bash
   psql -U postgres -c "CREATE DATABASE crm_rbac;" -c "CREATE DATABASE crm_rbac_test;"
   ```

2. Install dependencies and create the env file:

   ```bash
   npm install
   cp server/.env.example server/.env        # Windows PowerShell: copy server\.env.example server\.env
   ```

3. Edit `server/.env` and point both URLs at your server (default local port is **5432**, use your own password):

   ```env
   DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/crm_rbac
   TEST_DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/crm_rbac_test
   ```

4. Migrate, seed and start:

   ```bash
   npm run setup
   npm run dev
   ```

Open **http://localhost:5173**.

### Useful scripts (run from the project root)

| Command | What it does |
|---|---|
| `npm run dev` | API on :4000 with auto-reload + React on :5173 (proxies `/api` to the API) |
| `npm run setup` | Creates `server/.env` if missing, runs migrations, seeds demo data |
| `npm run db:reset` | Drops everything and rebuilds a clean demo database |
| `npm test` | Runs the API integration tests against `TEST_DATABASE_URL` |
| `npm run typecheck` | TypeScript check for server and client |
| `npm run build` then `npm start` | Production build; the API serves the built React app on http://localhost:4000 |
| `npm run db:up` / `npm run db:down` | Start / stop the Docker Postgres |

---

## 2. Demo accounts

Every account uses the password **`Password@123`**. The login screen also has one-click buttons for each of them.

**Workspace `acme` — Acme Realty**

| User | Email | Template | Team | What it shows |
|---|---|---|---|---|
| Kavya Mehta | kavya@acme.test | **Owner** | — | Manages templates, team, activity log |
| Arjun Rao | arjun@acme.test | Manager | — | Everything, all leads |
| Vikram Shah | vikram@acme.test | Team Lead | North Zone | Team visibility + unassigned pool, can assign |
| Priya Nair | priya@acme.test | Senior Caller | North Zone | Can create, only own leads |
| Rohan Verma | rohan@acme.test | Junior Caller | North Zone | View/edit own leads only |
| Sneha Kulkarni | sneha@acme.test | Junior Caller | South Zone | Same template as Rohan, different leads |
| Ananya Das | ananya@acme.test | Auditor | — | All leads, read-only, phone/email **masked** |
| Neha Joshi | neha@acme.test | *none* | South Zone | New joiner with no access yet |

**Workspace `globex` — Globex Solar** (a second, fully isolated tenant)

| User | Email | Template |
|---|---|---|
| Meera Iyer | meera@globex.test | **Owner** |
| Isha Reddy | isha@globex.test | Sales Head |
| Kabir Singh | kabir@globex.test | Sales Executive |

The first three Acme templates mirror the example table from the brief. **Nothing about them is
hardcoded** — they are ordinary rows in the database that the owner can rename, change or delete.

---

## 3. Things to try

1. **Different users, different access.** Log in as Rohan (7 leads, no Delete / Export / New), then Arjun (every lead),
   then Vikram (North Zone leads + unassigned pool).
2. **Change a template live.** Open two browsers (or one normal + one incognito window). Log in as Kavya in one and
   Rohan in the other. On *Permission templates*, click the **Delete leads** cell for *Junior Caller*. Refresh
   Rohan's window — the delete buttons appear without him logging out. Change *Lead visibility* to *Entire organisation*
   and his list grows from 7 leads to all of them.
3. **Watch the backend block things.** As Rohan, tick **"Show restricted actions"** at the bottom of the sidebar. Buttons
   he isn't allowed to use now appear with a dashed red outline. Clicking them sends the real request and the API
   answers `403`; the attempt also shows up in Kavya's *Activity log → Blocked attempts*.
4. **Field-level security.** Log in as Ananya (Auditor). Phone numbers and emails are masked by the server. Search for
   digits of a phone number — no results, because search ignores fields you can't see. Export the CSV — still masked.
5. **Reassign a member.** As Kavya, on *Team*, switch Neha from *No access* to *Senior Caller*. Her next request works.
   Deactivate someone and their open session is rejected on the next click.
6. **Tenant isolation.** Log in as Meera (Globex) — none of Acme's leads, members or templates exist for her.

![Junior caller blocked by the API](docs/screenshots/junior-blocked.png)

---

## 4. What's implemented

**Core requirements**

- Multi-tenant organisations, each with an owner and members; login is per workspace (`acme`, `globex`).
- Permission templates: create, edit, duplicate, delete, assign to members. Organisation-defined, nothing hardcoded.
- Template changes apply on the user's **next request** (no re-login).
- Lead management: list, search, filter, sort, paginate, create, edit, delete, assign/reassign, CSV export.
- Record-level access: *only assigned to me* and *all leads in the organisation*.
- Backend enforcement for every operation, tenant isolation, protection against self-granted permissions.
- Schema migrations, deterministic seed data, `.env.example`.

**Extras (from the "additional advantages" list and from research)**

- **Field-level permissions** — phone and email masking applied server-side in lists, details, search and exports.
- **More visibility options** — *their team* and an optional *include unassigned pool* switch.
- **Permission matrix UI** — compare all templates side by side and toggle any cell in one click.
- **Prerequisite-aware permissions** — e.g. *Delete leads* requires *View leads* (enforced in API and UI).
- **Audit log** — template changes (with a readable diff), access changes, deletions, exports and denied API attempts.
- **"Show restricted actions" mode** — demo switch that proves enforcement is on the server.
- **"My access" panel** — every user can see exactly what their template allows.
- **33 automated integration tests** that try to break each rule against a real Postgres.
- Rate-limited login, httpOnly cookie sessions, helmet headers, CSV-injection protection.

![Auditor with masked contact details](docs/screenshots/auditor-masked.png)

---

## 5. How the permission system works

```
Browser ──cookie(JWT: user id only)──▶ requireAuth
                                          │  loads user + org + template + permissions
                                          │  from Postgres on EVERY request
                                          ▼
                                     req.ctx (AccessContext)
                                          │
              ┌───────────────────────────┼──────────────────────────────┐
              ▼                           ▼                              ▼
     requirePermission('leads.delete')  leadScope(ctx)              toLeadDto(ctx)
     action allowed?  else 403 + audit  WHERE org_id = $org          masks phone/email the
                                        AND (assigned_to = $me |     template can't see
                                             team | unassigned)
```

**Three building blocks**

| Concept | Where | Notes |
|---|---|---|
| **Permission catalogue** | `server/src/permissions/catalog.ts` → `permissions` table | Fixed list of capabilities the code understands (`leads.view`, `leads.delete`, `fields.phone.view`…). Synced to the DB on migrate so templates have a real foreign key. Adding a capability = one entry + one `requirePermission` call. |
| **Permission template** | `permission_templates` + `template_permissions` | Organisation-owned bundle of catalogue keys **plus** a lead visibility rule. Any name, any combination. |
| **Assignment** | `users.template_id` | One template per member. No template = no access (deny by default). Owner = full access, can't be given a template. |

**Why changes apply immediately:** the session token only contains the user id. Permissions, visibility,
organisation and "is this account still active" are read from the database on every request, in a single query.
I considered caching permissions in the JWT, but then a revoked permission would keep working until the token
expired — which defeats the purpose of the feature.

**Record-level access** is built in one function, `leadScope(ctx)`, used by *every* lead query (list, read,
update, delete, assign, export). A lead outside your scope gets **404, not 403**, so users can't even confirm
that a record exists.

**Field-level security** happens in `toLeadDto` before anything is serialised. A masked field is also:
excluded from search (otherwise you could find a hidden phone number digit by digit), masked in CSV exports,
and not writable (you can't overwrite a value you aren't allowed to read).

**Tenant isolation is enforced twice:**
1. The API always takes `org_id` from the server-side session — never from the URL or request body — and every query filters by it.
2. The database refuses cross-tenant references even if a query were buggy: composite foreign keys such as
   `users (template_id, org_id) → permission_templates (id, org_id)` and `leads (assigned_to, org_id) → users (id, org_id)`
   make it impossible to point a user at another organisation's template or assign a lead to another organisation's member.

**Users cannot grant themselves permissions because:**
- Only the owner can create/edit templates or change anyone's template, team or status (`requireOwner`). A Manager
  with every lead permission still gets 403 on `/api/templates`.
- The owner flag is not writable by any endpoint; request schemas are `.strict()`, so unknown fields like `isOwner`,
  `org_id` or `assigned_to` are rejected instead of silently ignored (mass-assignment protection).
- The owner's own access can't be changed (prevents locking the organisation out).

---

## 6. Database design

Plain SQL migrations live in `server/src/db/migrations` and are applied by a small runner (`schema_migrations` table
tracks what ran). I chose raw SQL over an ORM here so that the constraints doing the security work are visible.

```mermaid
erDiagram
  organizations ||--o{ users : has
  organizations ||--o{ teams : has
  organizations ||--o{ permission_templates : defines
  organizations ||--o{ leads : owns
  organizations ||--o{ audit_logs : records
  permission_templates ||--o{ template_permissions : grants
  permissions ||--o{ template_permissions : "is granted by"
  permission_templates |o--o{ users : "assigned to"
  teams |o--o{ users : groups
  users |o--o{ leads : "assigned / created"

  organizations {
    uuid id PK
    text name
    text slug UK
  }
  permissions {
    text key PK
    text label
    text category
  }
  permission_templates {
    uuid id PK
    uuid org_id FK
    text name
    text lead_visibility
    bool include_unassigned
  }
  template_permissions {
    uuid template_id PK
    text permission_key PK
  }
  users {
    uuid id PK
    uuid org_id FK
    text email
    bool is_owner
    uuid template_id FK
    uuid team_id FK
    bool is_active
  }
  teams {
    uuid id PK
    uuid org_id FK
    text name
  }
  leads {
    uuid id PK
    uuid org_id FK
    text name
    text email
    text phone
    text status
    uuid assigned_to FK
    uuid created_by FK
  }
  audit_logs {
    bigint id PK
    uuid org_id FK
    uuid actor_id FK
    text action
    jsonb details
  }
```

Notable constraints:
- UUID primary keys — ids can't be guessed or enumerated across tenants.
- `UNIQUE (org_id, lower(email))` on users — the same email may exist in two organisations.
- `UNIQUE (org_id, lower(name))` on templates and teams.
- Partial unique index `users (org_id) WHERE is_owner` — exactly one owner per organisation.
- `CHECK (NOT (is_owner AND template_id IS NOT NULL))`.
- Composite foreign keys for tenant safety (see above).
- Indexes on `leads (org_id, assigned_to)` and `leads (org_id, created_at DESC)` — the two access paths the app uses.

---

## 7. API overview

All endpoints except login are under an authenticated session (httpOnly cookie).

| Method & path | Who | Purpose |
|---|---|---|
| `POST /api/auth/login` | anyone | `{ workspace, email, password }` (rate limited) |
| `POST /api/auth/logout` | user | Clears the session |
| `GET /api/auth/me` | user | Effective permissions, visibility, template, team |
| `GET /api/meta/catalog` | user | Permission catalogue + visibility options (UI renders from this) |
| `GET /api/leads` | `leads.view` | `?search&status&assignedTo&sort&page&pageSize`, scoped + masked |
| `GET /api/leads/:id` | `leads.view` | 404 if outside scope |
| `POST /api/leads` | `leads.create` | Assigning to someone else also needs `leads.assign` |
| `PATCH /api/leads/:id` | `leads.edit` | Hidden fields can't be written |
| `POST /api/leads/:id/assign` | `leads.assign` | `{ assignedTo: userId \| null }`, same-org active users only |
| `DELETE /api/leads/:id` | `leads.delete` | |
| `GET /api/leads/export` | `leads.view` + `leads.export` | CSV with the same scope, filters and masking |
| `GET /api/users/assignable` | `leads.view` | id + name list for "assign to" dropdowns |
| `GET/POST /api/users`, `PATCH /api/users/:id` | owner | Members, template/team assignment, (de)activation |
| `GET/POST /api/teams` | owner | Teams for "team" visibility |
| `GET/POST /api/templates`, `PUT/DELETE /api/templates/:id`, `POST /api/templates/:id/duplicate` | owner | Template management |
| `GET /api/meta/audit` | owner | Activity log |

Error format is always `{ "error": "human readable message", "code": "..." }`.

---

## 8. Research and how it shaped the design

Before writing code I looked at how established CRMs structure access control. The common thread is that they
separate **what you can do** from **which records you can see**, and add **field-level** rules on top.

| Platform | What I found | How it influenced this project |
|---|---|---|
| **Salesforce** | Three layers: object permissions (profiles / permission sets), field-level security, and record-level sharing (org-wide defaults, role hierarchy, sharing rules). Recommends least-privilege defaults and adding access on top. Hidden fields are unavailable through every entry point, not just the UI. | Templates = action permissions + record visibility + field access. **Deny by default** (no template → no access). Masked fields are masked in API, search and export, not just the table. |
| **HubSpot** | Per-object permissions with view/edit scopes of *All*, *Their team's* and *Their own* records, plus an optional checkbox to include *unassigned* records. Export is its own permission. | Added *Their team* visibility and the *include unassigned* switch beyond the two required options. Export is a separate permission. |
| **Zoho CRM** | "Profiles control actions, roles control visibility." Profiles can block delete/export; field-level security hides sensitive fields. The Administrator profile always sees everything. | Delete and export are independent permissions. The owner works like Zoho's admin profile: full access, not editable. |
| **Pipedrive** | Explicitly splits *permission sets* (what users can do) from *visibility groups* (what they can see). Admin sets are fixed; regular sets are customisable. A user belongs to one visibility group. | Confirmed the do/see split. I kept both in one template on purpose (simpler for small teams to reason about), but they are separate columns and code paths, so they could be split later. |
| **Calling-focused CRMs** (the TeleCRM use case) | Telecalling teams care a lot about callers not walking away with customer numbers. Tools like Vtiger and SalesRender let admins hide or mask phone fields per role, and Zoho users do it with field-level security, often keeping the last few digits visible. | Phone masking that keeps the **last 3 digits** so callers can still tell leads apart, and the *Auditor* demo template. |

**Concepts I had to learn properly:**
- **RBAC vs fixed roles** — the brief's point is that roles must be data, not code. So the code only knows
  *capabilities*; roles are rows organisations create.
- **Multi-tenancy** — I used a shared database with an `org_id` on every row (the common choice for SaaS at this
  size) and made the database enforce tenant boundaries with composite foreign keys.
- **Record-level access** — implemented as a single scope builder so it can't be forgotten on one endpoint.

Sources: [Salesforce data security model](https://developer.salesforce.com/blogs/developer-relations/2017/04/salesforce-data-security-model-explained-visually) ·
[Salesforce Trailhead – Data security](https://trailhead.salesforce.com/en/content/learn/modules/data_security/data_security_overview) ·
[HubSpot user permissions guide](https://knowledge.hubspot.com/user-management/hubspot-user-permissions-guide) ·
[Zoho CRM security](https://www.zoho.com/crm/help/security/) ·
[Pipedrive visibility & permissions overview](https://support.pipedrive.com/en/article/visibility-and-permissions-overview) ·
[Pipedrive permission sets](https://support.pipedrive.com/en/article/permission-sets) ·
[Vtiger – hiding phone fields](https://help.vtiger.com/faq/164705811-Can-I-hide-phone-numbers-or-sensitive-fields-from-certain-employees) ·
[SalesRender – customer data protection](https://salesrender.com/en/articles/anti-theft)

---

## 9. Decisions, challenges and iterations

**Key decisions and the alternatives I rejected**

- **Permissions are loaded per request, not stored in the JWT.** Putting permissions in the token is the obvious
  first idea, but then a revoked permission keeps working until the token expires. One indexed query per request
  is cheap and is what makes "changes apply on the next request" true.
- **404 instead of 403 for records outside your scope.** A 403 on someone else's lead confirms that it exists.
  Out-of-scope and cross-tenant leads look exactly like leads that don't exist.
- **Search only looks at fields you're allowed to see.** If search matched on phone/email for everyone, an Auditor
  could find a masked number by searching for digits even though the table hides it. There is a test for exactly this.
- **App checks *and* database checks for tenant isolation.** A single forgotten `AND org_id = ...` in one query
  shouldn't be enough to leak data, so composite foreign keys make Postgres refuse cross-tenant references too.
  A test writes bad data directly to the database and expects it to be rejected.
- **Permission prerequisites.** "Delete leads" without "View leads" is meaningless, so the catalogue declares
  prerequisites; the API rejects inconsistent templates and the editor auto-ticks / unticks dependants.
- **Templates in use can't be deleted** (409 with a clear message) instead of silently leaving members with no access.

**Bugs caught while testing**

- A test helper counted unassigned leads across *both* organisations, so the "team + unassigned" test failed —
  the app was right, the test was wrong. Fixed by scoping the helper to one organisation.
- Templates seeded in one transaction all got the same `created_at` (Postgres `now()` is fixed per transaction),
  so the matrix showed them alphabetically. Switched the default to `clock_timestamp()`.
- The matrix's sticky first column had the wrong background, and long visibility labels were cut off in the
  inline dropdowns — fixed after reviewing screenshots of every page.

**Trade-offs I made on purpose**

- **One template per user** (not stackable permission sets like Salesforce). Easier to understand and to audit;
  stacking is listed under next steps.
- **Only the owner manages templates.** Letting a "manager" edit templates opens the door to editing your own
  template. A safe version needs rules like "can only grant permissions you already have" — next steps.
- **Shared schema multi-tenancy** rather than schema-per-tenant: simpler migrations and fine at this scale.
  Postgres Row-Level Security would be the next layer of defence.

**How I used AI**

I used Claude as a pair programmer throughout: summarising how Salesforce, HubSpot, Zoho and Pipedrive model
access, discussing schema options, scaffolding code and reviewing it for security holes. I didn't take its output
at face value — the integration tests are written as attacks (cross-tenant ids, self-escalation, mass assignment,
search oracles, stale sessions), and several of the iterations above came from those tests or from questioning
the first suggestion.

---

## 10. Tests

```bash
npm test
```

33 integration tests (Vitest + Supertest) run against a real PostgreSQL database (`TEST_DATABASE_URL`, wiped and
re-seeded for every test). They cover:

- **Authentication** — no session, wrong workspace, forged token, deactivated member's open session.
- **Tenant isolation** — cross-org reads/updates/deletes/assignments return 404/400, templates of other orgs can't be
  used, and the database itself rejects cross-org foreign keys.
- **Record-level visibility** — assigned / team + unassigned / all, and no-template users.
- **Action permissions** — junior caller blocked from create/delete/export/assign; denied attempts are audited;
  creators without *Assign* can only create leads for themselves; mass-assignment rejected.
- **Field-level security** — masking, search can't reveal hidden numbers, export stays masked.
- **Templates** — CRUD, validation, prerequisites, unique names per org, in-use protection, and changes applying to
  an already logged-in user on the next request.
- **Privilege escalation** — a Manager can't touch templates; users can't change their own template; the owner flag
  can't be set via the API.

---

## 11. Project structure

```
├── client/                     React + Vite + TypeScript
│   └── src/
│       ├── pages/              Leads, Permission templates (matrix), Team, Activity log, Login
│       ├── components/         Layout, modals, template editor, lead form, "My access" panel
│       └── lib/                API client, auth context, permission helpers, formatting
├── server/                     Express 5 + TypeScript
│   ├── src/
│   │   ├── permissions/        catalog.ts (capabilities), access.ts (context, scope builder)
│   │   ├── middleware/         requireAuth / requirePermission / requireOwner
│   │   ├── routes/             auth, leads, templates, users, teams, meta (catalog + audit)
│   │   ├── db/                 migrations/*.sql, migration runner, seed, CLI
│   │   └── utils/              errors, audit, CSV, field masking, validation
│   └── tests/                  integration tests
├── docker/                     creates the test database inside the Docker Postgres
├── docker-compose.yml          PostgreSQL 16 for local development
└── scripts/setup-env.mjs       creates server/.env on first setup
```

---

## 12. Troubleshooting

| Problem | Fix |
|---|---|
| `Could not reach Postgres` during `npm run setup` | Docker: run `npm run db:up` and wait ~5 s. Local Postgres: check `DATABASE_URL` in `server/.env` (port **5432** for a local install, **5433** for the Docker one). |
| `password authentication failed` | The username/password in `DATABASE_URL` don't match your Postgres. |
| `port is already allocated` on `db:up` | Something already uses 5433. Change the left side of `"5433:5432"` in `docker-compose.yml` and the port in `server/.env`. |
| `Database is not reachable or not migrated yet` when starting the API | Run `npm run setup` first. |
| Tests fail with `database "crm_rbac_test" does not exist` | Create it (`CREATE DATABASE crm_rbac_test;`) or point `TEST_DATABASE_URL` to an empty database. With Docker it's created automatically the first time the container starts; if you created the container before, run `npm run db:down -- -v` and `npm run db:up` again. |
| Login says "Too many login attempts" | Login is rate limited to 20 attempts / 15 min per IP. Restart the API to reset it in development. |
| I want the demo data back | `npm run db:reset` |

---

## 13. What I'd build next

- **Stackable permission sets** (Salesforce-style) on top of a base template.
- **Delegated administration** with a "can only grant what you have" rule.
- **Export approval flow** like HubSpot's, and per-template export limits.
- **Sharing rules** (e.g. share leads with `source = 'Website'` to a team) and manual sharing of single records.
- **Postgres Row-Level Security** as defence in depth for tenant isolation.
- Invitations, password reset and SSO instead of owner-created accounts.
- Push permission changes to open browsers (WebSocket) instead of refreshing on navigation/focus.
