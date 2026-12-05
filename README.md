# Support Ticket Tracker

A small full-stack app that lets a support team log, triage and close tickets.

**ASP.NET Core 10 Web API · Entity Framework Core · SQL Server · React 19 + TypeScript**

![Support queue (light theme)](docs/screenshots/queue-light.png)

| Editing a ticket | Dark theme, filtered by the summary bar | Mobile |
|---|---|---|
| ![Edit drawer](docs/screenshots/edit-drawer.png) | ![Dark theme](docs/screenshots/queue-dark-filtered.png) | ![Mobile](docs/screenshots/mobile.png) |

**Live demo:** not hosted. Deploying to Azure needs a subscription, which I didn't have for this assessment. The deployment itself is complete and ready to run (infrastructure as code plus a CI/CD workflow); see [Deploying to Azure](#deploying-to-azure). To try the app, use the [Quick start](#quick-start), where Option C needs only Node.js.

**Other parts of the challenge:** [Part 2 code review → `REVIEW.md`](REVIEW.md) · [Bonus LLM design → `BONUS.md`](BONUS.md)

---

## Contents

1. [Quick start](#quick-start)
2. [Requirements checklist](#requirements-checklist)
3. [Technology choices and why](#technology-choices-and-why)
4. [Architecture](#architecture)
5. [API reference](#api-reference)
6. [Security](#security)
7. [Testing](#testing)
8. [Configuration](#configuration)
9. [Deploying to Azure](#deploying-to-azure)
10. [Project structure](#project-structure)
11. [Assumptions](#assumptions)
12. [What I would improve with more time](#what-i-would-improve-with-more-time)

---

## Quick start

Commands are shown for **Windows (PowerShell)**. They work the same in a macOS/Linux shell; use the `.sh`
script variant where one is mentioned.

### Option A: everything in Docker (recommended)

Needs only [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```powershell
git clone <this-repo-url> ticket-tracker
cd ticket-tracker
powershell -ExecutionPolicy Bypass -File .\scripts\new-env.ps1   # writes .env with random secrets (git-ignored)
docker compose up --build
```

Then open:

- **App:** <http://localhost:8080>. Choose **Sign in → Create an account** to start editing.
- **Swagger UI:** <http://localhost:8080/swagger>
- **Health check:** <http://localhost:8080/health>

What starts:

1. **SQL Server 2022.**
2. A one-off **migration job** (EF Core migration bundle, admin login).
3. A one-off job that creates the API's **least-privileged SQL login**.
4. The **API**.
5. **nginx**, which serves the React build and proxies `/api` to the API.

Stop with `Ctrl+C`. To remove the data volume as well, run `docker compose down -v`.

### Option B: run the API and the web app locally (for development)

**Prerequisites:**

- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0)
- [Node.js 22 LTS](https://nodejs.org/)
- A SQL Server. **LocalDB** comes with Visual Studio, or install
  [SQL Server Express LocalDB](https://learn.microsoft.com/sql/database-engine/configure-windows/sql-server-express-localdb).
  You can also use the database from Option A.

```powershell
# 1) API: http://localhost:5080 (Swagger at /swagger). Applies migrations to LocalDB automatically in Development.
powershell -ExecutionPolicy Bypass -File .\scripts\set-dev-secret.ps1   # stores a JWT signing key in user-secrets
cd backend
dotnet run --project src/TicketTracker.Api

# 2) Web app: http://localhost:5173 (in a second terminal). /api is proxied to :5080.
cd frontend
npm install
npm run dev
```

Not using LocalDB? Point the API at another server with
`dotnet user-secrets set "ConnectionStrings:Default" "<connection string>" --project src/TicketTracker.Api`.

### Option C: frontend only (no .NET, no database)

```powershell
cd frontend
npm install
npm run dev:demo
```

This serves the UI with an in-browser mock of the API (Mock Service Worker) that follows the real contract,
including validation errors, 401 and 409. Data resets on reload. The mock is never part of a production build.

### Run the tests

```powershell
cd backend;  dotnet test   # needs Docker Desktop running (starts a throw-away SQL Server)
cd frontend; npm test
```

To run the backend tests against **LocalDB instead of Docker**:

```powershell
$env:TICKETTRACKER_TEST_SQLSERVER = "Server=(localdb)\MSSQLLocalDB;Integrated Security=true;TrustServerCertificate=true"
dotnet test
```

---

## Requirements checklist

| Requirement from the brief | Where / how |
|---|---|
| ASP.NET Core Web API (.NET 8+) | .NET 10 (current LTS; .NET 8 left support on 10 Nov 2026), [`backend/src/TicketTracker.Api`](backend/src/TicketTracker.Api) |
| EF Core + SQL Server, migrations included | [`Data/`](backend/src/TicketTracker.Api/Data), [`Data/Migrations`](backend/src/TicketTracker.Api/Data/Migrations) |
| Ticket model (title required ≤120, status, priority, timestamps) | [`Domain/Ticket.cs`](backend/src/TicketTracker.Api/Domain/Ticket.cs), plus DB `CHECK` constraints |
| Create, list, view, update, delete | [`TicketsController`](backend/src/TicketTracker.Api/Tickets/TicketsController.cs) → [`TicketService`](backend/src/TicketTracker.Api/Tickets/TicketService.cs) |
| List: status filter, title search, pagination | `GET /api/tickets?status=&search=&page=&page_size=` (plus a `priority` filter) |
| Validation + sensible status codes, 400 ProblemDetails, 404 | `[ApiController]` validation → `ValidationProblemDetails`; 401/404/409/429/500 are all RFC 9457 ProblemDetails |
| async/await + dependency injection | Everywhere; cancellation tokens flow from the request down to EF Core |
| Summary endpoint computed in the database | `GET /api/tickets/summary`: a single `GROUP BY` returning ≤ 9 aggregate rows |
| ≥ 3 automated tests | **30+ xUnit tests** against a real SQL Server, plus **16 Vitest tests** for the frontend |
| Swagger / OpenAPI | `/openapi/v1.json` + Swagger UI at `/swagger` (XML doc comments included) |
| React + TS list with status filter and search | [`TicketToolbar`](frontend/src/components/TicketToolbar.tsx), [`TicketList`](frontend/src/components/TicketList.tsx) |
| Create form with client-side validation | [`TicketForm`](frontend/src/components/TicketForm.tsx) (zod rules mirror the server's) |
| Change status, delete | Inline status menu (optimistic update with rollback), delete with confirmation |
| Loading and error states | Skeleton rows, background-refresh bar, error banners with **Try again**, empty states |
| Chart / summary panel | [`QueueMeter`](frontend/src/components/QueueMeter.tsx): animated stacked bar; segments double as filters |
| Desktop + mobile layout | Table on desktop, cards below 760 px |
| Typed API models, no `any` | zod schemas → inferred types, validated at runtime; lint rule `no-explicit-any` is an error |
| *Nice to have:* Docker / docker-compose | [`docker-compose.yml`](docker-compose.yml) |
| *Nice to have:* JWT login | Cookie-carried JWT; only signed-in users can create, edit or delete |
| *Nice to have:* CI pipeline | [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| *Nice to have:* Azure deployment | Ready to deploy, not hosted (no subscription available): Bicep + OIDC workflow, [`infra/azure`](infra/azure), [`deploy-azure.yml`](.github/workflows/deploy-azure.yml), [guide](docs/azure-deployment.md) |
| Meaningful commit history | One commit per step: domain → API → auth → tests → web → Docker → CI → Azure → docs |

---

## Technology choices and why

| Choice | Why |
|---|---|
| **.NET 10 (LTS)** | The brief allows ".NET 8 or later". .NET 10 is the supported LTS release; .NET 8 reached end of support on 10 November 2026. |
| **Controllers + a service layer, one API project** | The brief doesn't ask for Clean Architecture, and for one aggregate a single project organised **by feature** (`Tickets/`, `Auth/`) is easier to read and explain. Controllers only handle HTTP; `TicketService` holds the logic and is tested directly against SQL Server. |
| **EF Core with explicit configuration** | Mapping, snake_case column names, `CHECK` constraints and indexes are declared in `IEntityTypeConfiguration` classes, so the database enforces the same rules as the API. |
| **Enums stored as strings** (`'in_progress'`) | The data is readable in SQL, and the database and JSON use the same spelling as the brief's data model. |
| **`rowversion` optimistic concurrency** | Two agents editing the same ticket can't silently overwrite each other; the second save gets `409 Conflict` and the UI offers to load the latest version. |
| **snake_case JSON** (`created_at`) | Matches the field names in the brief. Validation error keys use the same names (`errors.title`, `errors.page_size`). |
| **Built-in OpenAPI + Swashbuckle Swagger UI** | .NET 10 generates the OpenAPI document itself; Swashbuckle provides the familiar Swagger UI. |
| **JWT in an HttpOnly cookie** | Satisfies "JWT-based login" without exposing the token to JavaScript. See [Security](#security). |
| **Testcontainers + real SQL Server in tests** | The stack is fixed to SQL Server, so tests run against SQL Server, including the real migrations. A fake provider would miss translation, collation and constraint behaviour. |
| **React 19 + Vite + strict TypeScript** | Fast builds, strict typing (`noUncheckedIndexedAccess`). |
| **TanStack Query** | Caching, request cancellation, background refresh and optimistic updates without hand-written state machines. |
| **zod** | One definition gives both the TypeScript types and the runtime validation of API responses; the form rules mirror the server's. |
| **React Hook Form** | Accessible forms with little re-rendering; server field errors are mapped straight onto inputs. |
| **Radix UI primitives** | Accessible dialogs, menus and focus management, styled entirely by our own CSS. |
| **Plain CSS with design tokens** | Light and dark themes from one set of variables, and no runtime styling library. |
| **MSW (Mock Service Worker)** | The same fake API powers the frontend tests and the no-backend demo mode. |
| **nginx-unprivileged, single origin** | The browser only ever talks to one origin, so cookies are first-party and **no CORS** is configured at all. |

### UI design

The visual idea comes from support desks' old fan-fold **"greenbar" printer paper**: alternating pale green
rows, ballpoint-blue ink, and a perforated "stub" holding the ticket number. The one bold element is the
**queue meter**. It grows in on load, animates whenever a ticket changes status, and every segment is also a
filter. Everything else stays quiet so agents can scan quickly.

The typeface is [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/), designed for legibility
in a tool people read all day. All status and priority colours pass WCAG AA contrast in both themes, and
priority is also shown as 1–3 bars plus a label, so it never relies on colour alone.

Interaction details:

- **Keyboard:** `/` focuses search, `N` creates a ticket.
- **Filters live in the URL,** so views can be bookmarked and the Back button works.
- **Motion:** `prefers-reduced-motion` is respected.
- **Focus:** focus states are visible everywhere.

---

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        UI["React app<br/>TanStack Query · zod models"]
    end
    subgraph "One origin (nginx in Docker · App Service in Azure)"
        Static["Static React build"]
        API["ASP.NET Core API<br/>Controllers → TicketService → EF Core"]
    end
    DB[("SQL Server<br/>tickets · users")]

    UI -- "GET /" --> Static
    UI -- "/api/* (JSON, HttpOnly session cookie)" --> API
    API -- "parameterised SQL<br/>least-privileged login" --> DB
```

A request flows through:

1. **Security headers.**
2. **Rate limiter** (login and register only).
3. **JWT authentication** (from the cookie, or an `Authorization` header for tools).
4. **Authorization:** reads are public; writes need `[Authorize]`.
5. **Model validation** (automatic 400).
6. **Controller** → `ITicketService` → `AppDbContext`.
7. **Errors:** unhandled exceptions and empty error responses become ProblemDetails.

---

## API reference

Interactive docs are at `/swagger`. All bodies are JSON with snake_case names.

| Method | Route | Auth | Success | Errors |
|---|---|---|---|---|
| `GET` | `/api/tickets?status=&priority=&search=&page=1&page_size=10` | – | 200 page of tickets | 400 |
| `GET` | `/api/tickets/{id}` | – | 200 ticket | 404 |
| `GET` | `/api/tickets/summary` | – | 200 counts | – |
| `POST` | `/api/tickets` | ✔ | **201** + `Location` | 400, 401 |
| `PUT` | `/api/tickets/{id}` | ✔ | 200 ticket | 400, 401, 404, **409** |
| `PATCH` | `/api/tickets/{id}/status` | ✔ | 200 ticket | 400, 401, 404, **409** |
| `DELETE` | `/api/tickets/{id}` | ✔ | **204** | 401, 404 |
| `POST` | `/api/auth/register` | – | 201 user + session cookie | 400, 403, 409, 429 |
| `POST` | `/api/auth/login` | – | 200 user + session cookie | 400, 401, 429 |
| `POST` | `/api/auth/logout` | – | 204 (cookie cleared) | – |
| `GET` | `/api/auth/me` | ✔ | 200 user | 401 |
| `GET` | `/health` | – | 200 `Healthy` (includes a database check) | 503 |

<details>
<summary>Example requests and responses</summary>

```http
POST /api/tickets
Content-Type: application/json

{ "title": "Printer on floor 3 jams", "description": "Tray 2, error J-204", "priority": "high" }
```

```http
HTTP/1.1 201 Created
Location: /api/tickets/42

{
  "id": 42,
  "title": "Printer on floor 3 jams",
  "description": "Tray 2, error J-204",
  "status": "open",
  "priority": "high",
  "created_at": "2026-12-04T10:15:00.1234567+00:00",
  "updated_at": "2026-12-04T10:15:00.1234567+00:00",
  "version": "AAAAAAAAB9E="
}
```

```http
PATCH /api/tickets/42/status
Content-Type: application/json

{ "status": "in_progress", "version": "AAAAAAAAB9E=" }
```

Validation failure (400):

```json
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.1",
  "title": "One or more validation errors occurred.",
  "status": 400,
  "errors": { "title": ["Title must be at most 120 characters."] },
  "trace_id": "00-…"
}
```

Paged list:

```json
{ "items": [ … ], "page": 1, "page_size": 10, "total_count": 42, "total_pages": 5 }
```

Summary:

```json
{
  "total": 12,
  "by_status":   { "open": 6, "in_progress": 3, "closed": 3 },
  "by_priority": { "low": 3, "medium": 5, "high": 4 }
}
```

</details>

---

## Security

Security was treated as a requirement throughout, not as an add-on:

- **Injection.** All data access goes through EF Core, so every value is a SQL parameter and no SQL is built
  from strings. Search terms with `%` or `_` match literally, and a test proves it. The frontend never uses
  `dangerouslySetInnerHTML`; React escapes all output.
- **Secrets.** Nothing secret is in the repository:
  - Local development uses **user-secrets**.
  - Docker uses a git-ignored `.env`, generated with random values by `scripts/new-env.*`.
  - Azure uses an App Service setting for the JWT key and a **managed identity** (no password at all) for SQL.
  - The API **refuses to start** if the JWT key is missing, shorter than 32 characters, or still a placeholder.
- **Least privilege.**
  - **Docker:** the API's SQL login can only read and write data; schema changes run as a separate one-off migration job.
  - **Azure:** the web app's identity has `db_datareader` and `db_datawriter` only, and the GitHub deploy identity is scoped to one web app and one SQL server.
  - **Containers:** non-root, read-only file system, all Linux capabilities dropped, `no-new-privileges`. SQL Server's port is bound to `127.0.0.1` only.
- **Authentication.**
  - **Passwords:** hashed with ASP.NET Core Identity's `PasswordHasher` (PBKDF2, salted, upgraded on login when parameters change). An 8–128 character length policy applies, and the upper bound prevents hash-flooding.
  - **Tokens:** JWTs are short-lived (60 min) and validated strictly: issuer, audience, lifetime and **HS256 only**, so `alg: none` is rejected (tested).
  - **Cookie:** the session cookie is **HttpOnly**, so scripts can't steal it, and **SameSite=Strict**, so it is never sent cross-site (blocks CSRF). It is **Secure**, and in production uses the `__Host-` prefix. Endpoints that take a body also require `Content-Type: application/json`, which cross-site forms can't send.
  - **Login responses:** unknown e-mail and wrong password produce the same message and do the same hashing work (no account enumeration).
  - **Rate limiting:** login and register are limited per IP address (429).
- **Input handling.**
  - Validation runs on the server and mirrors the client.
  - Unknown JSON fields are **rejected**, so `id` or `created_at` can't be mass-assigned.
  - Enum values must use the documented names, never numbers.
  - The request body limit is 1 MB.
  - Serializer error messages aren't echoed back to clients.
- **Concurrency.** `rowversion` checks prevent lost updates (409).
- **HTTP hardening.**
  - Content-Security-Policy with no inline scripts, `X-Frame-Options: DENY` and `nosniff`.
  - `Referrer-Policy`, `Permissions-Policy` and COOP.
  - `Cache-Control: no-store` on API responses.
  - HSTS outside Development.
  - No CORS: the app is single-origin.
  - Generic 500 responses, so no stack traces leak.
- **Supply chain.**
  - Central package versions, with NuGet audit (including transitive packages) on every restore.
  - CI fails on vulnerable NuGet packages and on high/critical `npm audit` findings.
  - Dependabot covers NuGet, npm, Actions and Docker.
  - GitHub → Azure uses OIDC, so no long-lived cloud secrets are stored.

---

## Testing

| Suite | Tool | What it covers |
|---|---|---|
| `TicketServiceTests` | xUnit + real SQL Server | Create (trimming, timestamps), status filter, search (case-insensitive; `%` and `_` treated literally), newest-first paging metadata, optimistic concurrency, summary with empty buckets, delete |
| `TicketsApiTests` | xUnit + `WebApplicationFactory` | 401 without a session, 400 ProblemDetails (empty, whitespace, null and over-long titles; bad query parameters), 201 + `Location` + snake_case body, 404, 409, PUT, DELETE, summary, unknown-field rejection, security headers |
| `AuthApiTests` | xUnit + `WebApplicationFactory` | Cookie flags (HttpOnly, Secure, SameSite=Strict, `__Host-`), login/logout/me, the same 401 for a wrong password and an unknown user, duplicate e-mail, rejection of `alg: none` tokens, rate limiting |
| `client.test.ts` | Vitest + MSW | Typed response validation, ProblemDetails parsing, network errors |
| `TicketForm.test.tsx` | Vitest + Testing Library | Client-side validation (required, whitespace, 120-character limit), trimmed submit, server field errors |
| `App.test.tsx` | Vitest + Testing Library + MSW | Loading → data, status filter and URL, debounced search and empty state, error + retry, sign-in gate, create flow updating the list and summary |

Every backend test gets its **own freshly migrated database** on a throw-away SQL Server 2022 container,
so tests are isolated and also prove that the migrations apply. CI additionally runs
`dotnet ef migrations has-pending-model-changes`, so a model change without a migration fails the build.

---

## Configuration

| Setting | Default | Notes |
|---|---|---|
| `ConnectionStrings:Default` | LocalDB in Development | SQL Server connection string (env var `ConnectionStrings__Default`) |
| `Jwt:SigningKey` | *(none, required)* | 32+ random characters. Store it in user-secrets, `.env` or an App Service setting. |
| `Jwt:Issuer` / `Jwt:Audience` | `ticket-tracker-api` / `ticket-tracker-web` | |
| `Jwt:LifetimeMinutes` | `60` | |
| `Auth:CookieName` | `__Host-tt_session` | `tt_session` in Development/Docker, because the `__Host-` prefix needs HTTPS |
| `Auth:AllowRegistration` | `true` | Set `false` to allow sign-in for existing accounts only |
| `Auth:AuthRequestsPerMinute` | `10` | Login/register attempts per IP address per minute |
| `Database:MigrateOnStartup` | `false` (`true` in Development) | Docker and Azure run migrations as a separate step instead |
| `Swagger:Enabled` | `false` (`true` in Development, Docker and the demo deployment) | |

---

## Deploying to Azure

Everything needed for a free-tier deployment is in the repository. It isn't live only because it needs an
Azure subscription. Running it is a one-time setup of about 20 minutes; after that, **every push to `main`
deploys automatically**.

| Piece | Azure service (free tier) |
|---|---|
| API + React app on one origin | App Service, Linux **F1** plan |
| Database | Azure SQL Database serverless, **free offer** (auto-pauses instead of billing) |
| CI/CD | GitHub Actions → Azure with **OIDC** (no stored passwords) |

**Steps** (full commands in [docs/azure-deployment.md](docs/azure-deployment.md)):

1. **Sign in and create a resource group:** `az login`, then `az group create`.
2. **Provision the infrastructure:** `az deployment group create --template-file infra/azure/main.bicep` with
   your Entra object ID and a random JWT key. This creates the web app (with a managed identity), the SQL
   server (Entra-only auth, no SQL passwords) and the free database.
3. **Create the GitHub deploy identity:** an Entra app registration with a federated credential for this
   repository's `production` environment, allowed to deploy only this web app and SQL server.
4. **Grant database access:** run [`infra/azure/grant-database-access.sql`](infra/azure/grant-database-access.sql)
   once in the portal's Query editor. The web app gets read/write on data; the deploy identity can also apply migrations.
5. **Configure GitHub:**
   - create a `production` environment;
   - add the secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID`;
   - add the variables `AZURE_WEBAPP_NAME`, `AZURE_SQL_SERVER` and `AZURE_RESOURCE_GROUP`.
6. **Deploy:** push to `main`, or run **Actions → Deploy to Azure**. The
   [workflow](.github/workflows/deploy-azure.yml) builds the React app into the API's `wwwroot`, applies EF Core
   migrations through a temporary firewall rule, deploys, and smoke-tests `/health`.

Until the `AZURE_WEBAPP_NAME` variable exists, the deploy workflow is skipped, so CI stays green on forks too.

## Project structure

```
ticket-tracker/
├─ backend/
│  ├─ src/TicketTracker.Api/
│  │  ├─ Auth/              register/login/logout/me, JWT issuing, options, rate-limit policy
│  │  ├─ Data/              AppDbContext, entity configurations, migrations, design-time factory
│  │  ├─ Domain/            Ticket, User, enums (+ their wire/DB spelling)
│  │  ├─ Infrastructure/    JSON contract, security headers, service registration
│  │  ├─ Tickets/           controller, service, request/response contracts
│  │  └─ Program.cs         HTTP pipeline
│  ├─ tests/TicketTracker.Api.Tests/   xUnit: service, HTTP and auth tests (+ SQL Server fixture)
│  └─ Dockerfile            build → migration bundle → non-root runtime
├─ frontend/
│  ├─ src/api/              zod models, fetch client, endpoint functions
│  ├─ src/hooks/            TanStack Query hooks (optimistic updates), URL filters, theme, hotkeys
│  ├─ src/components/       QueueMeter, TicketList/Row, TicketForm, dialogs, drawer, …
│  ├─ src/mocks/            in-memory API for tests and demo mode
│  ├─ nginx/                site config + security headers
│  └─ Dockerfile
├─ infra/
│  ├─ docker/               least-privileged SQL login script for compose
│  └─ azure/                Bicep template + one-time SQL grant script
├─ docs/                    Azure guide, screenshots
├─ scripts/                 secret generators (PowerShell + bash)
├─ .github/                 CI, Azure deploy, Dependabot
├─ docker-compose.yml
├─ REVIEW.md                Part 2: code review
└─ BONUS.md                 Bonus: LLM design
```

---

## Assumptions

- **Description** is optional and limited to 2000 characters. Blank descriptions are stored as `null`, and
  titles are trimmed.
- **Defaults:** new tickets default to `open` and `medium`. The create form asks for title, description and
  priority; status is changed afterwards.
- **Who can do what:** anyone can **read** the queue; creating, editing and deleting require sign-in (the
  "only signed-in users can edit" nice-to-have). Anyone can register an account, which is handy for
  reviewers; turn it off with `Auth:AllowRegistration=false`.
- **Field names** in JSON and in the database follow the brief's snake_case names (`created_at`, `updated_at`).
- **Search** is a case-insensitive "contains" match on the title only.
- **Pagination:** pages are 1-based, 10 items by default, at most 100, and sorted newest first.
- **Summary** counts all tickets, ignoring the list's filters (it describes the whole queue).
- **Updates** must send the `version` they read (lost-update protection). Clients get it in every ticket response.
- **Delete** is a hard delete; there is no undo.
- **Timestamps** are stored as UTC `datetimeoffset` and shown in the viewer's local time.

---

## What I would improve with more time

- **Product:** ticket assignment, comments and an activity history (who changed what, when); soft delete
  with restore; sorting options; bulk status changes; live updates with SignalR.
- **Search:** SQL Server full-text search (or Azure AI Search) instead of `LIKE '%term%'`, which can't use
  an index at scale.
- **Auth:**
  - Roles (agent/admin).
  - Refresh tokens or server-side session revocation (a `jti` deny-list).
  - Account lockout after repeated failures, e-mail verification.
  - Or simply Microsoft Entra ID sign-in for an internal team.
- **HTTP semantics:** `ETag`/`If-Match` headers instead of a `version` field in the body.
- **Testing:**
  - Playwright end-to-end tests against the docker-compose stack in CI.
  - An automated accessibility audit (axe).
  - Contract tests generated from the OpenAPI document.
- **Operations:** OpenTelemetry tracing/metrics to Application Insights; structured logging; JWT key in Key
  Vault with rotation; a paid App Service tier (always on, deployment slots) behind Front Door + WAF.
- **The bonus feature:** implement the LLM triage design from [`BONUS.md`](BONUS.md).
