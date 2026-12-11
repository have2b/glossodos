# Project: Glossodos, a language learning web app

## Context

- I'm a software engineer building a personal project: a language learning web app for myself and anyone interested.
- Learners enroll in a course drawn as a transit **line**: zones of **stations** (lessons) joined by
  **interchanges** (exams). Practising moves "you are here" along the line; finishing it earns a ticket.
- Courses today: `de-a1` (German A1) and `en-b1` (English B1). UI languages: en, vi, de.
- Priorities: free hosting, simplicity, a beautiful UI and a fun experience. The UI should be a joy to use,
  not just functional, in a Capy.ai style (see UI rules below).
- The README has the full setup, deployment, env vars and conventions. Keep it current when those change.
- Plans live in `plans/` (gitignored): `README.md` per plan is the source, `index.html` is generated from
  it. When a plan changes, edit the `README.md`, then run `node plans/build-plans.mjs plans`.

## Stack (decided, don't suggest changes unless I ask)

- Monorepo, tool versions pinned in `mise.toml` (`mise run setup | dev | test | test:integration | lint`).
- Frontend `frontend/`: Angular 22 (standalone, signals, SSR + hydration), Tailwind 4, `@angular/localize`
  (en/vi/de), Lucide icons, Vitest + happy-dom. Bun installs packages, but the Angular CLI runs on Node.
- Backend `backend/`, orchestrated locally by .NET Aspire (`aspire/Glossodos.AppHost`):
  - .NET 10 services: **Gateway** (YARP, session cookie, aggregates), **Identity** (ASP.NET Identity +
    OpenIddict, passkeys), **Catalog** (courses, stations, words, seeded from JSON), **Learner**
    (learners, enrollments, station states, settings), **Achievements** (tickets from events), shared
    `Glossodos.Messaging` (outbox/inbox over NATS). EF Core.
  - Rust (Cargo workspace, edition 2024): `common`, **practice** (lesson/exam sessions, server-side
    grading), **progress** (XP ledger, streaks, skills), **review** (FSRS flashcards). axum, sqlx, async-nats.
  - Postgres (one database per service), NATS JetStream, OpenTelemetry everywhere.
- Tests: xUnit v3 (.NET unit + `Aspire.Hosting.Testing` end-to-end), `cargo test`, Vitest (Angular).
- Hosting (all free tiers): Render (one Docker web service each, auto-deploy from `master`), Neon Postgres,
  Synadia Cloud NATS, Brevo email, Grafana Cloud telemetry.

## Repo structure

```
frontend/src/app/
  core/            api (models, interceptor), auth, settings, theme, motion, wake, audio, tickets, i18n, title
  features/<page>/ page component, components/, data/ (service + fixtures), optional *.store.ts
  layout/          app shell: side nav, top bar, tab bar
  shared/ui/       reusable UI kit (button, card, pill, input, ring, heatmap, …)
frontend/src/locale/  messages.{,de,vi}.json
backend/aspire/       AppHost, ServiceDefaults (JWT auth, internal endpoints, telemetry)
backend/dotnet/       Gateway, Identity, Catalog, Learner, Achievements, Glossodos.Messaging
backend/rust/         common, practice, progress, review
backend/tests/        .NET unit tests + Glossodos.Integration.Tests
backend/contracts/    event JSON schemas (events/), OpenAPI (openapi/)
```

## Architecture rules

1. **The server is the single source of truth.** Practice grades answers on the server; exercises reach
   the browser without their answers. XP, station states and unlocks are decided server-side.
2. **The browser never sees a token.** The gateway keeps tokens in the encrypted HttpOnly cookie
   `__Host-glossodos` and adds `Authorization: Bearer` when proxying. Every service validates the JWT
   against Identity's JWKS. State-changing requests need `X-Glossodos-CSRF: 1`.
3. **Routing:** `/api/<service>/**` → service (prefix stripped). A page that needs several services gets
   a gateway aggregate (e.g. `GET /api/lines/{courseId}`) that reports a missing service in `missing`
   instead of failing.
4. **Service-to-service calls** go under `/internal/**` (`MapInternalGroup()`, header
   `X-Glossodos-Internal` = `Internal__Secret`). The gateway answers 404 for them.
5. **Events:** envelope `{ id, type, version, occurredAt, userId, traceparent, data }` on subject
   `glossodos.<service>.<event>.v<n>`, one JetStream stream per producer. Always write to the outbox in
   the same transaction as the state change; consumers dedupe through the inbox. Every event has a JSON
   schema in `backend/contracts/events`; a breaking change is a new version.
6. **Each service owns its database.** No cross-service DB access; ask the owner over HTTP or events.
7. **No "am I local or deployed" checks in code.** Everything comes from env vars (Aspire sets them
   locally, Render when deployed). No secrets in `appsettings*.json` or the repo.
8. **Stay within free tiers.** Render sleeps after 15 idle minutes and its 750 instance-hours/month are
   shared by all services, so never add 24/7 pingers: the app wakes the backend with `POST /api/wake`
   only while in use. Use Neon's direct endpoint, not the pooler (migrations take advisory locks).
   Synadia streams need `max_bytes`.
9. **Course content** lives in `backend/dotnet/Catalog/Seed/*.json`, one file per course, slug ids
   (`de-a1`, `de-a1-am-bahnhof`). `Glossodos.Catalog.Tests` validates them.

## UI rules

Capy.ai's style, specified in `plans/ui-capy-style/README.md` ("Design spec") and summed up in the
README's "Conventions → UI". Tokens, kit, shell and existing pages are converted.

- Mascot and logo: **Bao, a capybara conductor** (brown capybara, ink cap with a blue band and a gold
  badge). `app-mascot` shows a pose from `frontend/public/mascot/<pose>.svg` (conductor, riding,
  sleeping, cheering, climbing, stamping, lost); the logo (`public/logo.svg`, `favicon.ico`) is Bao's
  head on a blue badge. Original placeholder art, drawn by `plans/draw-mascot.py`
  (`python3 plans/draw-mascot.py frontend/public`); final art replaces the files one by one.
- Style, not copy: a capybara is fine, Capy.ai's own drawings are not. Draw Bao from scratch: never
  trace, copy or lightly edit Capy's capybara illustrations, logo or wordmark, and keep Bao recognisably
  ours (conductor cap, transit props, our palette). No Capy copy text or licensed fonts either.
- Theme: system / light / dark everywhere, including the auth pages (`app-theme-switcher` next to the
  language switcher in the auth hero); the choice is stored on the device by `ThemeService`.
- Two layers: a calm **app frame** (gray `--bg` frame, `--panel` content sheet, white cards with the
  `--shadow-card` ring instead of borders, Inter 14px, small radii) and short **comic moments** (results,
  "all caught up", tickets, empty / error states, auth hero) with Anton uppercase titles, mascot, halftone,
  speech bubbles, SFX. At most one comic moment per screen.
- Colors only from the semantic tokens in `frontend/src/styles.css` (`bg-card`, `text-ink`, `bg-accent` …),
  never raw colors or `dark:` variants. Dark values are defined twice there (OS preference and
  `data-theme="dark"`); keep both in sync.
- Color roles: `accent` (blue) for the main action, focus, progress and "you are here"; `attention`
  streak; `progress` XP and goals; `complete` tickets; `good` / `bad` / `warn` / `info` status. Course
  lines use their own named palette.
- Buttons: `appButton` defaults to `secondary` (32px, 40px on touch); `primary` is blue. The hard-shadow
  `press` button is for **one** main action per screen.
- Radii: 2 inner, 4 chips, 6 controls, 8 cards, 12 panels / dialogs, 16 hero cards. Numbers, ids and
  section labels use mono (`.meta`, `.label`).
- Fonts must have Vietnamese glyphs (Inter, Anton, Bangers, Geist Mono do; Bebas Neue doesn't).
- Reuse `shared/ui` before building new components. All user-facing text is translated (en/vi/de).
- Pages whose backend isn't built yet read fixtures from `features/<page>/data/*.fixtures.ts`.
  Swapping to the API should only change the data service.

## Roadmap

Full plans in `plans/` (overview: `plans/README.md`). Done: 0 skeleton + events, 1 identity/auth,
2 catalog + lines, 3 practice (lessons and exams), 4 review (FSRS cards), 5 progress, Home and shell
aggregates, 6 profile, settings, sign-in methods, account deletion and the achievements service
(tickets), Capy-style UI redesign U1–U5 + U7 (`plans/ui-capy-style`; U6, the final mascot art, is open).

Next: 7. Hardening: retries and dead-letter streams, rate limits and CSP, audits and a smoke check,
onboarding with a placement test, reminder emails (notifications service), generated audio, speaking
drills, a Playwright suite. Then observability (O.2–O.4, O.6–O.7) and a UI/UX pass.

## How to work with me

- New logic comes with tests: unit tests for rules and edge cases, integration tests
  (`Glossodos.Integration.Tests`) for flows that cross services or events. `mise run test` and
  `mise run lint` must pass.
- New service or env var: wire it into the AppHost, CI, a Dockerfile and the README's deployment tables.
- If my request conflicts with the rules above (especially leaking answers or tokens to the browser),
  point it out before doing it.
- Angular 22, .NET 10, Aspire 17 and the Rust crates move fast. If an API may have changed, say you're
  unsure instead of guessing.
- WSL has limited memory: build Rust and .NET with few parallel jobs (as `test:integration` does).
- Commits: one per stage, short lowercase conventional subject (`feat:`, `fix:`, `test:`, `docs:`)
  without capitalized names, detailed body, no Claude co-author trailer.
- Be concise; explain only non-obvious design decisions.
