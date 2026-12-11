# Glossodos

Monorepo with an Angular frontend and a .NET + Rust backend orchestrated by Aspire.

```
frontend/              Angular 22 app (SSR, Tailwind 4, i18n en/vi/de)
backend/
  aspire/              Glossodos.AppHost (orchestration), Glossodos.ServiceDefaults
  dotnet/              Gateway (YARP, session cookie, aggregates for pages), Identity (accounts, tokens),
                       Catalog (courses, stations, words; seeded from JSON), Learner,
                       Achievements (tickets), Notifications (reminder emails), Glossodos.Messaging
  rust/                Cargo workspace: common, progress (XP, streaks, skills), practice (lessons and exams,
                       graded on the server), review (flashcards scheduled with FSRS)
  tests/               .NET unit tests and end-to-end integration tests (Aspire.Hosting.Testing)
  contracts/           OpenAPI documents and event JSON schemas
  audio/               generated course audio (MP3 clips with opaque names)
tools/audio/           Piper TTS generator for backend/audio, run in Docker
```

## Quick start

```sh
mise install          # bun, node, .NET 10 SDK, Rust (+clippy, rustfmt), sqlx-cli, Aspire CLI, dotnet-ef
mise run dev          # everything, with the Aspire dashboard
```

`mise run dev` runs `aspire run`. It starts Postgres (with pgAdmin), NATS JetStream, Mailpit, the identity,
catalog, learner, achievements and notifications (.NET) and progress, practice and review (Rust) services, the gateway, and the Angular app, and prints the
dashboard login URL. The first run installs the frontend packages and compiles the Rust services, so it
takes a while.

- App: http://localhost:3000 (`/api/*` is proxied to the gateway). Create an account on `/auth`.
- Dashboard: resources, console logs, structured logs and traces for every service
- Mailpit (link in the dashboard): catches the password reset emails

You need Docker (or Podman) running. On first use, trust the HTTPS development certificate with
`dotnet dev-certs https --trust`. On WSL this also opens a Windows prompt; accept it.

## Tasks

| Command | What it does |
|---|---|
| `mise run setup` | Install frontend packages, restore .NET and Rust dependencies |
| `mise run dev` | Start everything (Aspire) |
| `mise run dev:web` | Only the Angular dev server (expects a running gateway) |
| `mise run test` | Angular, .NET and Rust unit tests (`test:web`, `test:dotnet`, `test:rust`) |
| `mise run test:integration` | Starts the backend from the AppHost in Docker and runs the end-to-end tests (auth, lines, practice, review) |
| `mise run e2e` | Playwright tests in Chromium against a running app (`mise run dev` first) |
| `mise run lint` | `cargo fmt` / `clippy -D warnings`, `dotnet format` |
| `mise run audio` | Generate missing course audio in Docker (`--prune` deletes unused clips, `--upload` sends new ones to the bucket) |

Rust tests that need Postgres are skipped unless `DATABASE_URL` is set; CI runs them.

### Browser tests

`frontend/e2e/` holds the Playwright suite. It runs against the app at `BASE_URL`, which defaults
to `http://localhost:3000` (`mise run dev`). Install Chromium once with
`cd frontend && bunx playwright install --with-deps chromium`.

- **journey**: a new learner, end to end. It signs up, goes through onboarding, and finishes the
  first lesson, including a speaking drill. It then rates a review card, checks XP on Progress and
  Home, and turns on the daily reminder until "Next email" shows. Last, it deletes the account and
  checks that signing in again fails. Headless Chromium has no working speech recognizer, so the
  test stands in one that "hears" the sentence on screen. The server still does the grading.
- **screens**: screenshots of every page at 390, 834 and 1280 px, light and dark, saved in
  `frontend/test-results/` and attached to the HTML report. They are for looking at, not compared
  pixel by pixel. Between pages the test pauses, because the gateway's per-user rate limit is
  meant for people, not a screenshot loop.

To shoot Vietnamese and German too, serve them next to the default app
(`GATEWAY_URL=<gateway> bunx ng serve --configuration=vi --port 3001`, the same for `de` on 3002),
then set `SCREEN_LOCALES="vi=http://localhost:3001,de=http://localhost:3002"`. Run one project with
`mise run e2e -- --project journey`. Every run signs up new
`e2e-…@example.com` accounts. The journey deletes its own; the screens test leaves one behind
in the local database. CI's `e2e` job starts the AppHost and waits for `/api/status` to answer
200. It then runs both projects and uploads the screenshots, the report and the AppHost log.

## Sign-in and sessions

The browser never sees a token. The gateway signs users in against identity (OpenIddict), keeps the
access and refresh tokens in an encrypted HttpOnly cookie (`__Host-glossodos`), refreshes them, and adds
`Authorization: Bearer …` when it proxies `/api/**`. Every service validates that JWT against identity's
JWKS, so `/api/**` outside `/api/auth` needs a session. Requests that change state need the header
`X-Glossodos-CSRF: 1`; the Angular interceptor adds it. Signing up publishes `identity.user-registered`,
from which learner creates the learner row and pass number.

Limits and headers:

- Rate limits (gateway, `Gateway/Auth/RateLimits.cs`): every `/api` request takes a token from a bucket
  per signed-in user (bursts of 120, then 4 a second) or, when anonymous, per client IP (bursts of 60,
  then 1 a second). The auth endpoints also allow 10 requests a minute per IP. Over the limit the answer
  is 429 with `Retry-After` and code `rate-limited`. Identity locks an account after 5 wrong passwords.
- Request bodies over 256 KiB get 413. Gateway responses carry `nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer` and a `default-src 'none'` CSP.
- The web server (`frontend/src/security-headers.ts`) sends HSTS, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy` (microphone for this origin only) and, on pages, a CSP that allows scripts from
  the same origin plus the page's own inline scripts by hash. Hashing each page, rather than a nonce,
  also covers prerendered pages; Angular's `autoCsp` can't be used together with SSR.

## Trying the event flow

With `mise run dev` running, sign up first (curl keeps the session cookie in a jar):

```sh
H='X-Glossodos-CSRF: 1'
curl -c jar -b jar -X POST http://localhost:3000/api/auth/register -H "$H" -H 'content-type: application/json' \
  -d '{"displayName":"Dev","email":"dev@example.com","password":"password1","uiLanguage":"en","nativeLanguage":"en"}'
curl -b jar -X POST http://localhost:3000/api/learner/dev/ping -H "$H" -H 'content-type: application/json' -d '{"message":"hi"}'
curl -b jar http://localhost:3000/api/progress/pings/count
```

(Use `/api/auth/login` with `{"email":…,"password":…}` the next time.)

Learner writes a `learner.ping` event to its outbox, the relay publishes it to NATS, and progress
consumes it (once, thanks to its inbox). In the dashboard's **Traces**, the whole path is one trace:
gateway → learner → publish → progress.

## First run and placement

A new learner lands on `/welcome` (the shell's `onboardedGuard` sends them there while
`GET /api/learner/me` says `onboarded: false`, or the learner row isn't there yet). Bao asks four
questions, one per step: the learner's language (`PATCH /api/learner/me/profile`), the line
(`POST /api/learner/me/enrollments`), a daily goal (`PATCH /api/learner/me/settings`, with the browser's
time zone), and where to start. `POST /api/learner/me/onboarding` then marks the flow done; "Skip for
now" only does that. Learners from before the flow existed were marked done by the migration.

Starting from the beginning ends on the "ALL ABOARD!" moment. The placement test opens in Practice
(`/practice?placement=de-a1`): `POST /api/practice/placements` starts a session of three questions per
zone, easiest zone first, graded like any other. It is only open while the learner is still at the
line's first station. Finishing it places them at the first zone where they got fewer than 2 of 3
right (the last zone if they passed every one, so its interchange still counts) and publishes
`practice.placement-finished`. Learner moves "you are here" to that zone's first station, never
backwards. A placement test earns no XP and adds no flashcards.

## Taking a lesson

Open a station on **Lines** and press *Start lesson*, or open **Practice** to start "you are here". The
practice service:

1. asks learner whether the user may start the station (`/internal/users/{id}/stations/{id}/access`:
   enrolled, and the station isn't locked) and catalog for its exercises with their answers
   (`/internal/stations/{id}/exercises`, or the zone's pool for an interchange exam). Both calls carry
   `X-Glossodos-Internal`; the gateway never routes `/internal/**`.
2. stores the questions as a snapshot (options shuffled per session) and sends them without answers.
   Starting the same station again resumes the running session, so a reload continues where it was.
3. grades each answer (`POST /api/practice/sessions/{id}/items/{n}/answer` or `…/skip`), in order.
4. on `…/finish`, writes `practice.lesson-completed` or `practice.exam-finished` to its outbox in the same
   transaction. Learner consumes it, records the attempt and moves "you are here"; a passed interchange
   opens the next zone, and the last station publishes `learner.course-completed`.

**Speaking drills** (`speak`, one per lesson) show a sentence to say, with its clip as a model. The app
starts a session with `speechRecognition: true` when the browser has the Web Speech API
(`SpeechRecognition` or `webkitSpeechRecognition`); otherwise, or with listening exercises off,
practice leaves the drills out. The app records the answer with the browser's recognizer in the course
language and sends `{ "transcript": "…" }`. Practice grades it: lowercase, punctuation dropped and
`ß` read as `ss`, then the drill passes at a similarity of at least 0.8 (1 − edit distance / length).
Speaking sentences spell numbers out, because recognizers write digits; catalog refuses digits in
them.

A lesson earns the station's XP; an exam (20 questions drawn across skills) only when the share of right
answers reaches its pass mark. In the dashboard's **Traces** a lesson is one trace: gateway → practice →
learner and catalog, then practice → NATS → learner.

## Reviewing words

Each lesson's new words become flashcards. The review service consumes `practice.lesson-completed` and
creates one card per new word (one per learner and word, so a redelivered event adds nothing). Word content
stays in catalog: review fetches it with `POST /internal/words/batch` and caches it in memory.

- `GET /api/review/queue` gives due cards first, then new cards up to the daily limit (10 by default),
  each with the four next intervals. Cards are scheduled with FSRS (`rs-fsrs`, fuzz off, so the interval
  on a button is exactly what that rating schedules).
- `POST /api/review/cards/{id}/review` takes the rating (1 Again … 4 Easy) and a client `reviewId`, so a
  retried request is applied once, and writes `review.card-reviewed` to the outbox.
- `GET /api/review/summary` feeds the nav badge (due + new still allowed today) and the side panel.
- The daily new-card limit resets at the learner's local midnight: queue and summary send the browser's
  time zone, which review remembers.

## XP, streaks and Home

The progress service keeps the numbers that Home, Progress and the shell show. It consumes
`practice.lesson-completed`, `practice.exam-finished` and `review.card-reviewed` (1 XP per review) and
writes each into an XP ledger whose unique source event id makes a redelivered event count once. Days
are the learner's local days: an event's `localTime` offset, or the time zone the app last sent. From
the ledger it keeps per day XP, answers and time; the streak (a day counts once it has a finished
lesson, exam or review, a missed day breaks it); skill scores (moving average per skill and course);
and time per course. It publishes `progress.daily-xp-changed`, `progress.daily-goal-reached` and
`progress.streak-changed`.

`/api/progress/me/summary`, `me/xp?range=week|month`, `me/heatmap`, `me/accuracy`, `me/skills` and
`me/courses/{id}/time` take `?timezone=`. Pages don't call them one by one: the gateway composes

- `GET /api/shell`: name, streak, review cards due, the next-level ticket and tickets earned but not
  shown yet (learner, progress, review, catalog, achievements);
- `GET /api/home`: greeting, "you are here", daily goal, reviews due, word of the day (and whether it
  is in the deck), the lines and this week's XP;
- `GET /api/progress?range=`: tiles, XP chart, level line, heatmap, skills and an insight code;
- `GET /api/profile`: the pass, stats, tickets, settings, sign-in methods and when the next reminder
  email goes (learner, catalog, progress, achievements, notifications, identity);

with calls in parallel rounds, each part limited to 20 s. A part whose service fails is `null` and named
in `missing`, so the page shows the rest; only a refused token fails the whole answer. The app reads
the shell on every navigation and after a lesson or a review, never on a timer.

## Profile, settings and tickets

**Settings** live in learner (`GET` / `PATCH /api/learner/me/settings`): daily goal (10, 30, 50 or 80
XP), daily reminder and its time, time zone, new cards a day (5, 10 or 20), UI language, sound
effects, show IPA and listening exercises. Learner validates them, and a PATCH that changes something
publishes `learner.settings-changed` with only the changed fields. Progress takes the goal and time
zone, review the new-card limit and time zone, and practice leaves out listening questions when they
are off. The app's `SettingsStore` loads them once signed in, applies changes at once (rolling back
with a toast if the save fails) and sends the browser's time zone and the build's language when they
differ. Theme stays on the device. The build in use is remembered in the `glossodos.lang` cookie, and
the SSR server redirects `/` to it.

**Tickets** come from the achievements service, which follows practice, review, progress, learner
and identity events. Each event updates a learner's counters, and a ticket whose rule is met is
awarded in the same transaction, once (key: user and ticket), with
`achievements.ticket-earned` in the outbox. There are twelve tickets, from `first-station` to
`comeback`. Achievements sends codes only; names and descriptions are UI text. `GET
/api/achievements/me/tickets` lists them all. New ones reach the app through `/api/shell`, which shows
each once as a toast and marks it seen (`POST /api/achievements/me/tickets/seen`).

**Reminders** come from the notifications service. It follows `learner.settings-changed` (reminder
on or off, time, time zone, language), `progress.daily-xp-changed` (a day with XP needs no reminder) and
`identity.user-registered` / `account-deleted`. Nothing runs at reminder time, because Render may be
asleep then. Instead, while the service is awake, it schedules the emails for the next 3 days with the
provider: Brevo's `scheduledAt`, with the delivery id as `batchId`. When the plan changes, it cancels
the old emails (`DELETE /v3/smtp/email/{batchId}`). Handlers only mark a learner's schedule as changed.
A background loop then reconciles it within about 5 s, and tops every schedule up once an hour while
awake. A local time that DST skips moves forward; a time that happens twice goes at its first
occurrence. The address is read from identity (`GET /internal/users/{id}/contact`) when an email is
scheduled; notifications never stores it. Locally the emails go to Mailpit, held in memory until
their time. `GET /api/notifications/me/reminders` lists what is scheduled. If notifications is asleep
for more than 3 days, the reminders run out until someone opens the app.

**Sign-in methods** are managed in identity under `/api/auth/methods/**`: rename or remove a passkey,
change, set or remove the password. Removing the last way in is refused (`last-method`). Access tokens
carry `auth_time`, the last password or passkey sign-in, which a refresh keeps. Removing a method,
setting a first password and deleting the account need a sign-in in the last 5 minutes
(`reauth-required`); the app then asks the user to confirm it's them and retries.

**Deleting the account** (`DELETE /api/auth/account`) removes the identity user, their tokens and
authorizations, and publishes `identity.account-deleted`. Learner, progress, practice, review,
achievements and notifications delete every row about the user when it arrives; notifications also
cancels the emails it scheduled. `ProfileFlowTests` checks that no table
in any service database still mentions the user.

## Audio

Words, their example sentences and the sentences of listening exercises are spoken by recorded clips,
generated offline with [Piper](https://github.com/OHF-Voice/piper1-gpl). The voices are
`de_DE-thorsten-medium` (CC0 data) and `en_US-ljspeech-medium` (public domain data).
`mise run audio` builds `tools/audio/Dockerfile` (Piper and ffmpeg, so nothing is installed on the
machine). It then synthesizes what is missing into `backend/audio/` as mono 40 kbps MP3, which every
browser plays, and rewrites `backend/dotnet/Catalog/Seed/audio/<course>.json`. Each clip is named by
a salted hash of voice and text, so a listening question's URL doesn't give the sentence away. The
salt stays in the manifest, so only new or changed sentences are synthesized again. The clips are
committed (about 3 MB). `Glossodos.Catalog.Tests` fails when content has no clip, which means
`mise run audio` needs to run.

Catalog embeds the manifests and builds `audioUrl` for words, examples and listening exercises from
`Audio__BaseUrl`; without it no response carries audio. Locally the AppHost serves `backend/audio`
from an nginx container (`audio`). Deployed, the clips live in a public Cloudflare R2 bucket: run
`mise run audio --upload` with `S3_ENDPOINT_URL=https://<account id>.r2.cloudflarestorage.com`,
`S3_BUCKET`, and an R2 API token's `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`. It uploads the
clips the bucket lacks, cached for a year: a clip never changes, because its name changes with its
text. The web server allows `AUDIO_URL` in its CSP (`media-src`).

A listening question reaches the browser with its clip (`audioUrl`) and without its sentence (`text` is
null); the answer result brings the sentence as `transcript`. Practice leaves out listening exercises
that have no clip, because speaking them in the browser would need the sentence. The app's
`AudioService` plays clips through a small cache, preloads a lesson's listening clips, and falls back
to the browser's speech synthesis for words without a clip.

## Environments and deployment

No code checks "am I local or deployed". Every service reads its database, NATS and peer addresses from
environment variables, and whoever starts the process sets them:

- **Local**: the Aspire AppHost starts Postgres and NATS containers and injects their addresses
  (`ConnectionStrings__*`, `PROGRESSDB_*`, `services__*`). It also sets `ASPNETCORE_ENVIRONMENT=Development`,
  which turns on auto-migration and the `/dev/*` endpoints.
- **Deployed**: there is no AppHost. The host's environment variables (set in the Render dashboard)
  point at Neon and Synadia instead, and .NET runs as `Production` by default. Nothing secret lives in
  `appsettings*.json` or the repo.

Hosting: frontend and services on Render (free web services, Docker), Postgres on Neon (project
`glossodos`, databases `identity`, `gateway`, `catalog`, `learner`, `achievements`, `notifications`,
`progress`, `practice` and `review`, direct endpoint, not the pooler:
migrations take session advisory locks), NATS JetStream on Synadia Cloud, password reset and reminder
emails through Brevo, course audio in a public Cloudflare R2 bucket (see Audio). Each image builds from `backend/`: `docker build -f dotnet/Learner/Dockerfile backend` (also
`dotnet/Identity/Dockerfile`, `dotnet/Gateway/Dockerfile`, `dotnet/Catalog/Dockerfile`,
`dotnet/Achievements/Dockerfile`, `dotnet/Notifications/Dockerfile`, and `rust/Dockerfile`
with `--build-arg BIN=progress`, `BIN=practice` or `BIN=review`).

| Service | Environment variables |
|---|---|
| web (`frontend/`) | `NG_ALLOWED_HOSTS=<web host>`, `GATEWAY_URL=https://<gateway host>` (SSR proxies `/api`), `AUDIO_URL=https://<bucket public URL>` (allowed in the CSP) |
| identity | `ConnectionStrings__identitydb` (as for learner, `Database=identity`), `Database__MigrateOnStartup=true`, `ConnectionStrings__nats`, `NATS_CREDS_FILE`, `Identity__Issuer=https://<identity host>`, `Identity__PublicOrigin=https://<web host>`, `Identity__GatewayClientSecret` (secret), `Internal__Secret` (secret, same value as catalog's; notifications reads contact details through it), `Identity__SigningKeyFile=/etc/secrets/signing.pem`, `Identity__EncryptionKeyFile=/etc/secrets/encryption.pem`, `Email__Provider=brevo`, `Email__Brevo__ApiKey` (secret), `Email__From` (a verified Brevo sender), `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` (otherwise the discovery document behind Render's TLS proxy points at `http://…/jwks`, which the .NET services refuse) |
| gateway | `services__identity__https__0`, `services__catalog__https__0`, `services__learner__https__0`, `services__progress__https__0`, `services__practice__https__0`, `services__review__https__0`, `services__achievements__https__0`, `services__notifications__https__0` (`https://<host>` each; `POST /api/wake` wakes every service listed), `ConnectionStrings__gatewaydb` (`Database=gateway`), `Database__MigrateOnStartup=true`, `Auth__GatewayClientSecret` (same value as identity's) |
| learner | `ConnectionStrings__learnerdb=Host=<neon host>;Database=learner;Username=…;Password=…;SSL Mode=Require;GSS Encryption Mode=Disable`, `Database__MigrateOnStartup=true`, `ConnectionStrings__nats=tls://connect.ngs.global`, `NATS_CREDS_FILE=/etc/secrets/nats.creds`, `Auth__Issuer=https://<identity host>`, `services__catalog__https__0=https://<catalog host>`, `Internal__Secret` (secret, same value as catalog's) |
| achievements | `ConnectionStrings__achievementsdb` (as for learner, `Database=achievements`), `Database__MigrateOnStartup=true`, `ConnectionStrings__nats`, `NATS_CREDS_FILE` and `Auth__Issuer` as for learner |
| notifications | `ConnectionStrings__notificationsdb` (as for learner, `Database=notifications`), `Database__MigrateOnStartup=true`, `ConnectionStrings__nats`, `NATS_CREDS_FILE` and `Auth__Issuer` as for learner, `services__identity__https__0=https://<identity host>`, `Internal__Secret` (secret, same value as identity's), `Email__Provider=brevo`, `Email__Brevo__ApiKey` (secret), `Email__From` as for identity, `Reminders__AppOrigin=https://<web host>` (links in the emails) |
| catalog | `ConnectionStrings__catalogdb` (as for learner, `Database=catalog`), `Database__MigrateOnStartup=true`, `Catalog__SeedOnStartup=true` (loads the course JSON on every start; idempotent), `Auth__Issuer` as for learner, `Internal__Secret` (secret), `Audio__BaseUrl=https://<bucket public URL>/` (R2's `r2.dev` URL or a custom domain) |
| progress | `DATABASE_URL=postgresql://…@<neon host>/progress?sslmode=require` (migrates on startup), `ConnectionStrings__nats`, `NATS_CREDS_FILE` as for learner, `Auth__Issuer` as for learner |
| practice | `DATABASE_URL=postgresql://…@<neon host>/practice?sslmode=require` (migrates on startup), `ConnectionStrings__nats`, `NATS_CREDS_FILE` and `Auth__Issuer` as for learner, `services__catalog__https__0=https://<catalog host>`, `services__learner__https__0=https://<learner host>`, `Internal__Secret` (secret, same value as catalog's and learner's) |
| review | `DATABASE_URL=postgresql://…@<neon host>/review?sslmode=require` (migrates on startup), `ConnectionStrings__nats`, `NATS_CREDS_FILE` and `Auth__Issuer` as for learner, `services__catalog__https__0=https://<catalog host>`, `Internal__Secret` (secret, same value as catalog's) |

`NATS_CREDS_FILE` points at the Synadia `.creds` file, added as a Render secret file named `nats.creds`.
The signing and encryption keys are RSA private keys in PEM (`openssl genpkey -algorithm RSA -pkeyopt
rsa_keygen_bits:2048`), added to identity as secret files. Learner, catalog, achievements, notifications, progress, practice and review refuse to start
without `Auth__Issuer`, and identity, learner, catalog, notifications, practice and review without `Internal__Secret` (`openssl rand -base64 32`). Brevo only accepts API calls from authorized IPs unless that check is deactivated for API
keys (Settings → Security → Authorized IPs); Render's outbound addresses are shared, so deactivate it.

Telemetry (traces, metrics, logs) goes to Grafana Cloud over OTLP/HTTP. Without these variables a service only logs
to the console. Set them on identity, catalog, learner, achievements, notifications, progress,
practice, review and gateway:

| Variable | Value |
|---|---|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | The stack's OTLP endpoint, e.g. `https://otlp-gateway-prod-<region>.grafana.net/otlp` |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `http/protobuf` (Grafana Cloud doesn't take gRPC; locally Aspire uses gRPC) |
| `OTEL_EXPORTER_OTLP_HEADERS` | `Authorization=Basic%20<base64 of instanceId:token>` (secret) |
| `OTEL_SERVICE_NAME` | `identity`, `catalog`, `learner`, `achievements`, `notifications`, `progress`, `practice`, `review` or `gateway` |
| `OTEL_RESOURCE_ATTRIBUTES` | `deployment.environment.name=production` |

`service.version` is set from `RENDER_GIT_COMMIT`, which Render provides. Metrics are exported every
60 s (`OTEL_METRIC_EXPORT_INTERVAL`, in ms). The Rust services record `http.server.request.duration`
with the same names, units and buckets as ASP.NET Core, so one query covers both languages. They
also record `db.client.connection.count` for their Postgres pool. Messaging metrics share their
names across both languages:

- `glossodos.events.published`, `glossodos.events.consumed` (with `result` = `ok`, `error` or
  `duplicate`) and `glossodos.events.dead_lettered`;
- `glossodos.events.consume.duration`;
- `glossodos.outbox.pending` and `glossodos.outbox.oldest_age`;
- `glossodos.consumer.pending`, the JetStream backlog of each durable consumer.

The gauges are sampled every 30 s.

Dashboards and alert rules live in `observability/grafana/`:

- dashboards: Services (rate, 5xx ratio and latency by service and route, Postgres pools),
  Messaging (outbox, events, failures, consumer lag) and .NET runtime;
- alert rules: high error rate, slow responses, outbox stuck, consumer failing, event
  dead-lettered and consumer lagging.

Every rule treats "no data" as OK, because a service asleep on Render sends nothing. To push them,
create a service account with the Editor role (Administration → Users and access) and a token.
Then run:

```sh
GRAFANA_URL=https://<stack>.grafana.net GRAFANA_TOKEN=glsa_… ALERT_EMAIL=you@example.com \
  python3 observability/grafana/push.py
```

It creates the Glossodos folder and an email contact point, then uploads the dashboards and the
rule group. Rules route straight to the contact point, so the notification policy tree is left
alone. Running it again updates everything in place. Edits made in Grafana are overwritten, so
export a changed dashboard back into the repo. Grafana Cloud's Application Observability builds
a service map from the traces without any setup.

### Checks after a deploy and dependency audits

`GET /api/status` (anonymous) asks every service's `/health` at once, each with a 5 s timeout, and
answers 200 with `{ status: "ok", services: [{ name, up, code }] }`, or 503 with `degraded` when one
doesn't answer. It also starts waking them, and reuses a report for 10 seconds. After Render finishes a
deploy, run the **Smoke** workflow by hand (Actions → Smoke → Run workflow; set the repository variable
`SMOKE_URL` to the web app's URL once). It wakes the backend, polls `/api/status` for up to five minutes,
then checks that pages carry their CSP and other headers. It never runs on a schedule, since that would
wake the backend.

The **Audit** workflow runs `bun audit`, `cargo audit` and `dotnet list package --vulnerable
--include-transitive` when a lockfile changes and every Monday. NuGet's own restore-time audit already
fails the build, because warnings are errors.

### Personal data

What each part keeps about a user, and how deleting the account removes it:

| Where | What | Removed on account deletion |
|---|---|---|
| identity | email, display name, password hash, passkeys (public key, name), lockout state, OpenIddict tokens and authorizations | the user, tokens and authorizations, in one transaction |
| learner | display name, pass number, native and UI language, enrollments and station states, settings (timezone, reminder time) | all rows, on `identity.account-deleted` |
| practice | lesson and exam sessions with the typed answers, preferences | all rows, on the event |
| progress | XP ledger, daily activity, streaks, skill scores, time per course, timezone | all rows, on the event |
| review | flashcards, review history, daily counters, preferences | all rows, on the event |
| achievements | tickets earned, rule counters | all rows, on the event |
| notifications | reminder schedule (on or off, time, time zone, language, last active day) and scheduled deliveries; no email address | all rows, and the scheduled emails cancelled, on the event |
| gateway, catalog | nothing per user (the session is an encrypted cookie in the browser) | — |
| outboxes | event payloads, which can name the user | sent rows deleted after 7 days |
| inboxes | event ids only | kept for de-duplication |
| `GLOSSODOS_DLQ` stream | copies of events no consumer could handle | expire after 30 days |
| Brevo | email address and the emails sent (password reset, reminders) | by Brevo's retention |
| Grafana Cloud | traces and logs, keyed by user id | by Grafana's retention |

`ProfileFlowTests.DeletingTheAccountLeavesNoRowsInAnyService` checks the service databases.

## Conventions

- Events: envelope `{ id, type, version, occurredAt, userId, traceparent, data }` on subject
  `glossodos.<service>.<event>.v<n>`, one JetStream stream per producer, outbox + inbox. Schemas are in
  [backend/contracts/events](backend/contracts/events). There are matching helpers in .NET
  (`Glossodos.Messaging`) and Rust (`common::events`).
- Gateway: `/api/<service>/**` → service, with the prefix removed. Pages that need data from several
  services get an aggregate in the gateway instead (`GET /api/lines/{courseId}`, `/api/shell`,
  `/api/home`, `/api/progress`; code in `Gateway/Aggregates`), with `missing` naming a service that
  didn't answer. Composition is pure static code (`Compose`), unit-tested for partial answers. The
  frontend shows such a card as `app-missing-part`.
- Waking up: Render's free plan puts a service to sleep after 15 idle minutes, and waking one takes up
  to a minute. The app calls `POST /api/wake` when it starts and every 10 minutes while the tab is
  visible (`core/wake/keep-awake.service.ts`). The gateway answers at once and pings every service in
  its `services__*` settings at the same time, at most once a minute. The services then wake together
  while the first page loads, stay awake while someone uses the app, and sleep again afterwards. Don't
  ping them around the clock instead: the free plan's 750 instance-hours a month are shared by the
  whole workspace, so seven always-on services would use them up in about four days.
- Internal endpoints: service-to-service calls (learner asking catalog for a course outline, or for
  a station's exercises with their answers) go under `/internal/**`, mapped with `MapInternalGroup()`. They need the
  `X-Glossodos-Internal` header with the shared `Internal__Secret` (typed clients add it with
  `AddInternalSecret()`), and the gateway answers 404 for `/api/*/internal/**`, so the browser never
  reaches them.
- Course content: `backend/dotnet/Catalog/Seed/*.json`, one file per course. Ids are slugs
  (`de-a1`, `de-a1-am-bahnhof`, `de-bahnhof`); `Glossodos.Catalog.Tests` checks the files.
- Logs: structured only, with message templates in .NET (`[LoggerMessage]`) and fields in Rust
  `tracing`, never string concatenation. They hold no personal data: no emails, names or
  free text a learner wrote. User ids are fine. Errors from outside services are logged without
  their bodies (a Brevo error keeps only its `code`). Production logs at `Information` / `info`.
  ASP.NET Core, EF SQL, HttpClient, YARP and OpenIddict log only warnings. The log bridge carries
  `trace_id`, so Grafana jumps from a line to its trace.
- Frontend: Bun installs packages, but the Angular CLI runs on Node (SSR route extraction fails under Bun).
- UI: Capy.ai-style (style only, none of its assets or fonts). A calm app frame for everyday work:
  a gray frame (`bg`) with the sidebar on it, the page in a lighter rounded content sheet (`panel`),
  white cards raised by a hairline shadow ring (`shadow-card`) instead of borders, Inter at 14px and one
  blue accent. Short comic moments where something happens (lesson results, empty states, the auth
  hero): Anton uppercase titles (`.display`), halftone backgrounds (`.halftone`), Bao the capybara
  conductor (`app-mascot`, also the logo), speech bubbles and sound words (`app-speech-bubble`, `app-sfx`).
  - Colors come only from the semantic tokens in `frontend/src/styles.css` (`bg-card`, `text-ink`,
    `bg-panel`, `bg-accent`, `text-progress-ink` …), never raw colors or `dark:` variants, so light and
    dark mode follow by themselves. Dark values are written twice there (OS preference and forced
    `data-theme="dark"`); keep both in sync. Bright fills (`attention`, `progress`, `warn`) have
    `-ink` twins for text.
  - Roles: `accent` (blue) for progress, focus and "you are here"; `attention` streaks; `progress` XP;
    `complete` tickets; `good` / `bad` answers. Course lines keep their own colors (`--orange-line`,
    `--blue-line`).
  - Buttons: `appButton` is `secondary` by default (white, 32px; 40px on touch), plus `primary` (blue),
    `soft`, `ghost`, `danger`, `danger-soft`. The comic `press` button (hard offset shadow that
    settles on hover) is for the **one** main action of a screen; `press-outline` on colored backgrounds.
  - Corners use the `rounded-*` scale only: inner bits xs, chips sm, controls md, cards lg, panels and
    dialogs xl, hero cards 2xl. Numbers and ids use `.meta`, section labels `.label` (both mono).
  - At most one comic moment per screen. Fonts must have Vietnamese glyphs (Inter, Anton, Bangers,
    Geist Mono do). Mascot poses are `public/mascot/<pose>.svg` (placeholder art; replace in place).
  - Reuse `shared/ui`: `appButton`, `appInput`, `app-card` (with `label` and `heading`), `app-pill`
    (tones incl. `attention`, `progress`, `complete`), `appIconButton`, `app-theme-switcher` (system /
    light / dark, also in Profile → App settings), `app-mascot`, `app-speech-bubble`, `app-sfx`, and the
    others there. The full spec is in `plans/ui-capy-style/README.md` (local, not in git).
  - Page states come from the kit too:
    - while loading, `app-skeleton` blocks in the shape of what comes, inside one
      `role="status"` with a hidden label;
    - when loading fails, `app-error-state` with the page's own message, `[error]` (it explains
      offline, busy and server errors and waits out Retry-After) and a retry;
    - when there is nothing yet, `app-empty-state` (Bao, a heading, a line, at most one press
      action).
    A part of an aggregate that didn't load is `app-missing-part`. The waking banner (root
    component) covers cold starts, so pages need no slow-request handling of their own.
  - Focus: the shell focuses each new page's h1, so every page needs exactly one `h1` (`sr-only` if
    it shows no title). Programmatic focus targets (`tabindex="-1"`) draw no ring.
