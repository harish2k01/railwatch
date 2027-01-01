# RailWatch

A self-hosted train travel planner with recurring journeys (routines), booking reminders, a Today page, a journeys timeline and board, a calendar with month, week and agenda views, company holidays and personal leave, and private PDF ticket storage with local image/QR extraction.

## One person, no sign-in

RailWatch serves one person, like the RailWatch app: it opens straight into your plans. There are no accounts, and it doesn't ask for a name, email or password. Keep it on a private network (LAN or Tailscale), because anyone who can reach it can use it.

Updating from a version with accounts keeps everything as it is, including the calendar link. If more than one person had plans in the same database, the update stops without changing anything; download each person's data from the previous version first.

## Run locally

Requires Node.js 24+ and PostgreSQL. Copy .env.example to .env, configure a fresh database and a base64-encoded 32-byte encryption key, then run:

```sh
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
npm run dev
```

Or use `docker compose up --build` for a local app, dedicated frontend, persistent backend, PostgreSQL, and one-time migrations. Compose credentials are for development only. Open http://localhost:3000; RailWatch opens straight into an empty plan.

## Architecture

RailWatch runs as three separate services: a Next.js frontend, a Fastify backend, and PostgreSQL. The frontend renders pages and proxies same-origin `/api/*` requests; it has no database or provider credentials. The backend owns plans, ticket storage, reminders and integrations. Both application services use the same versioned image with `RAILWATCH_SERVICE=frontend` or `backend` and can be scaled separately.

Scheduled work runs inside the persistent backend. Once a minute it completes booked journeys after their travel date in IST, archives cancelled or skipped journeys after the period set in Settings (seven days by default), replenishes routines, reads Telegram messages with outgoing requests, reconciles reminders, delivers due jobs, and synchronizes calendars. PostgreSQL advisory locking prevents overlapping scheduler runs across replicas. Reminder jobs retain their durable leases, retries, and delivery records. Regular API requests never spawn Kubernetes jobs. One-time database migrations and database backups remain operational jobs.

Linked routines appear together, with a separate recurrence, next scheduled date and controls for each direction. Routine changes are reviewed against the complete plan before saving: the review counts added, changed, removed and retained journeys without saving the proposed change. Confirmation uses the reviewed workspace revision; concurrent changes require a fresh review. Booked tickets, history and individual exceptions remain protected. A scheduled date describes the recurrence, not a confirmed train departure.

`BACKEND_URL` points the frontend to the private backend (default `http://127.0.0.1:3001`). The backend listens on `BACKEND_PORT` (default 3001). Only the frontend needs to be exposed. `APP_URL` is the canonical URL users access, including an HTTP LAN URL if hosting without a domain. Provider traffic is outgoing; optional OAuth consent returns through the user's browser. See [service deployment](docs/service-architecture.md).

## Deployment and providers

[Deployment guide](docs/railwatch-deployment.md) covers GHCR releases, manual Kubernetes hosting, secrets, backups, and Google Calendar OAuth. Providers can be configured later.

[Ticket reader](docs/ticket-reader.md) covers viewing, search, zoom, and opening the original.

[Booking and cancellation reminders](docs/booking-reminders.md) explains normal/Tatkal dates, custom reminder schedules, cancellation follow-ups, and device notifications.

Navigation is Today (`/`), Journeys (`/journeys`), Calendar (`/calendar`), Time off (`/time-off`) and Settings (`/settings`); Routines (`/routines`) and Tickets (`/tickets`) are secondary links. On phones the tab bar is Today, Journeys, Calendar and More. `/settings` holds reminders, trips and days off, connections and data; `/settings/workspace` holds booking rules, `/integrations` and `/health`. Old `/holidays` and `/admin/*` links redirect permanently. Opening a journey shows a read-only detail panel first (stages, ticket, details, reminders and notes); Edit is in its More journey actions menu, and `?journey=<id>` deep links open the same panel. Reminders arrive through enabled delivery channels without a separate notification inbox. Journey reminder controls offer snooze/resume; optional quiet hours are configured under Preferences. See [notification controls](docs/notification-controls.md).

Set `APP_URL` to the base URL at runtime so reminder links and Google OAuth use the deployed hostname. Existing RailWatch installations can apply the checked-in Prisma migrations; a fresh installation starts with an empty database.

Planned or booked trips on time off appear under Needs a decision on Today and on Time off: Skip this trip skips it (and, for a routine trip, adds the date to the routine's exceptions), Keep stops it being raised again. Time off opens with upcoming time off and marks ranges in progress and how many trips fall on them; Trips during your time off offers Skip it or Keep. Past entries remain available through the Past filter; consecutive matching days stay together, including ranges already in progress. Expand a range to manage individual days. Today’s Do next also warns about trips whose times overlap, booked trips with no trip back within 30 days (mark a trip **One-Way** to stop that), and booked trips still waitlisted or RAC with when the chart is usually out. These are worked out on the server from every upcoming trip. When three or more booking windows are open they become one “N trips are open for booking” card, and the phone’s Planned list is grouped by when booking opens (open now, this week, later), as in the RailWatch app. Long-weekend suggestions use the same saved holidays, leave and booking rules on desktop and mobile.

**Stats** (formerly Spend) opens on **Your Year**: trips, time on the train, stations, spend less refunds, weeks in a row with a trip, trips by month, your most-used route with its usual train and class, streaks (booked when the window opened, Tatkal, confirmed first time, waitlist cleared) and records (longest ride, earliest departure, favourite berth). It’s worked out on the server from every journey, for any year with trips; **Spend** is the second view.

**Checklists** are lists of things to take. Each one applies to every trip, or to one routine, route, class, train, destination, overnight or Tatkal trips, or only to trips you add it to. Every upcoming trip shows **Before You Go**: tick items, mark them not needed, add an item or a whole list for that trip, leave a list out, or skip the checklist. Edit the lists there or in Settings. On the evening before a booked trip a reminder lists what is still open.

**IRCTC booking rules** (how many days ahead booking opens, the opening time, and when Tatkal opens for AC and non-AC) are in Settings → Booking rules. Change them when IRCTC does, and every booking date and countdown follows.

**Two tickets for one trip**: attach a second PDF with a different PNR, such as a Tatkal ticket bought while the first was waitlisted, and RailWatch keeps both. The confirmed one is shown, and the other stays marked to cancel, with a daily reminder until you have cancelled it.

**Export and Restore** (Settings → Devices & data) saves trips, routines, days off, checklists, settings and ticket PDFs in one file, which also opens in the Android app. Restoring shows what the file holds next to what is here before replacing it, and either restores everything or changes nothing. Telegram, calendar and device connections are never in the file.

**Book Again** (in a past or finished journey’s actions menu) plans the same route, train, class, times and quota on a new date. It suggests the next two dates on the same weekday, offers to add the old trip’s way back with the same gap, and copies nothing from the old booking (PNR, ticket, berth, status or fare).

## Tickets and history

**Import tickets** on the Tickets page reads up to 30 IRCTC e-ticket PDFs on the device, matches each to a journey (PNR, then route, on the travel date) and shows it as Matched, Check or New journey. Confirming uploads the originals and saves every attached or created journey in one workspace commit; a failed save removes the uploaded files.

Ticket extraction reads PDF text and QR codes, and uses local browser OCR for scanned PDFs and ticket images. English recognition assets ship with the app; recognition does not send ticket pixels to an external service. Review detected details before applying them. Completed journeys appear in History and archived cancellations retain entered ticket details. Original PDFs are deleted after the retention period set in Settings (default seven days after cancellation or completion).

## Verify

`npm run verify` runs type checking, lint, coverage, and the production build. Database tests need `RUN_DB_TESTS=1` and an isolated database ending in `_test`. Browser tests need `RUN_E2E=1`, that isolated database, and Playwright Chromium: `npm run test:e2e`. The browser suite resets the test database.

Booking day (from a planned journey's panel, the day before booking opens or later) shows an IST countdown, a checklist kept on the device, Open IRCTC, and the outcome: Confirmed, RAC or Waitlisted marks the journey booked with that ticket status; Try Tatkal switches the quota; Skip this trip skips it. Settings → System health shows the running and latest version, scheduler status and 24-hour delivery failure rates per channel.

## Releases

Every PR needs exactly one label: `major`, `minor`, or `patch`. Each merged PR still gets its own version tag and release notes, but one release run builds and deploys only the newest version: older releases in the same batch are marked superseded. The release `verify` job is skipped when the merge commit's tree equals the PR head that already passed `verify`. After merge, validation runs before release reconciliation assigns the next version to each merged PR in order. The release workflow publishes that exact commit to GHCR with `vX.Y.Z`, `X.Y.Z`, full commit-SHA, and latest aliases. The `image.json` release asset records the digest, and the newest release is committed to the homelab-ops chart for Argo CD to deploy. Retries reuse an existing commit image. Apply the migrations for each release; ordinary upgrades preserve the existing database.

The deployment chart and Argo CD Application live in [homelab-ops](https://github.com/harish2k01/homelab-ops/tree/main/charts/railwatch).

## Ticket files and retention

Uploaded PDF originals are encrypted in PostgreSQL's `RailFile` table as raw AES-256-GCM bytes (`payloadBytes`), read and written through `src/lib/ticket-storage.ts`. They are not stored on a frontend or backend pod filesystem. Open **View Ticket** in Ticket Vault or a journey's attachments to read the original inside RailWatch; PDFs support page navigation. Images and QR codes extract details locally and are not uploaded or stored. Download and remove actions use the attachment menu.

The backend scheduler permanently removes original files after the configured period following cancellation or completion (default seven days). It also removes their attachment references atomically. Journey history, entered ticket details, and notes remain available in the archive. Historical database backups retain their own independent retention policy.

## Operations and code navigation

Frontend API gateway logs and backend request logs share `x-request-id`, with method, route, status, and duration. Successful health checks are suppressed. Scheduler, Telegram polling, Google synchronization, reminder failures, and file cleanup emit structured JSON to stdout/stderr. Logs exclude credentials, cookies, ticket contents, and request bodies. Inspect them with `kubectl -n railwatch logs deployment/railwatch-frontend` or `kubectl -n railwatch logs deployment/railwatch-backend`.

`src/backend/server.ts` handles API routing; `src/backend/scheduler.ts` elects a scheduler leader. `src/lib/railwatch-store.ts` manages encrypted workspaces and concurrent edits; `travel-planner.ts` owns planning and journey lifecycle rules; `ticket-retention.ts` selects expired originals; `railwatch-jobs.ts` dispatches reminders. UI components live under `src/components/travel-planner`. Named methods include purpose comments. Existing database table names and applied migration directory names are intentionally preserved to keep upgrades compatible.

## Product scope and readiness

RailWatch supports journey planning, stored tickets and scheduled reminders. [Production readiness](docs/production-readiness.md) records operational validation and known limitations. Synthetic data is confined to automated test fixtures.

For recovery and monitoring, see [reminder operations](docs/reminder-operations.md).

For paginated journey lists, encrypted search and remaining scaling work, see [account scale](docs/account-scale.md). For staged row storage, scheduler limits and rollback, see [workspace storage](docs/workspace-storage.md).

For desktop Board/List views, travel-date ranges, quick filters and matching counts, see [journey workspace](docs/journey-workspace.md).

For the brand colours, logo, icons and station directory, see [design system](docs/design-system.md).

## Station refresh and retention

See [native NTES station refresh](docs/stations.md). The station directory is derived only from NTES; legacy station-building tools are removed. Settings → Devices & data → Data retention sets how long cancelled/skipped trips stay before archiving and how long original PDFs are kept (1–3650 days). Both default to 7 days. PDF age starts at completion/cancellation, independently of archive age. Shorter retention applies to already eligible files on cleanup, including workspace saves; increases cannot restore deleted files. Journey history, entered ticket details and past time off remain.

## PNR status

A journey with a PNR has a **Check status** action: RailWatch shows Indian Railways' enquiry CAPTCHA, you type the answer, and the result is saved with each passenger's status, the chart status and supplied coach/berth, privately and with a last-checked time. Nothing is checked automatically or in the background. A failed check keeps the last successful result. When every passenger shows cancelled, RailWatch asks you to confirm before marking the journey Cancelled. Booked RAC or waitlisted trips get one chart-check reminder 15 minutes after the chart is usually prepared. See [PNR status](docs/pnr-status.md) for setup and limits.
