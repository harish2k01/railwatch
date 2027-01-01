# Development

You need Node.js 24 or later and PostgreSQL 18.

```sh
docker run -d --name railwatch-dev -p 127.0.0.1:5432:5432 -e POSTGRES_USER=railwatch -e POSTGRES_PASSWORD=change-me -e POSTGRES_DB=railwatch postgres:18-alpine
cp .env.example .env   # then fill in the three empty values
npm ci
npm run prisma:generate
npm run prisma:migrate:deploy
npm run dev
```

`npm run dev` starts the frontend on port 3000 and the backend on port 3001.

## Where things are

| Path | What |
|---|---|
| `src/components/travel-planner` | The pages and forms |
| `src/lib/travel-planner.ts` | Trips, regular trips and booking dates |
| `src/lib/railwatch-store.ts` | Reading and saving, and merging changes made at the same time |
| `src/lib/railwatch-jobs.ts` | Planning and sending reminders |
| `src/lib/booking-rules.ts`, `src/lib/checklists.ts` | Booking rules and checklists |
| `src/backend/server.ts`, `src/backend/scheduler.ts` | The API and the once-a-minute work |
| `src/backend/routes` | One folder for each API address |

Trips are stored one per row. Names, notes, PNRs and tickets are encrypted; dates and status are not, so lists stay fast. Search uses keyed hashes of short pieces of text. Two browsers can edit at once: changes to different things are merged, and a clash is refused. A PostgreSQL lock lets only one backend run the scheduled work.

The export format is shared with the [Android app](https://github.com/harish2k01/railwatch-app). `src/lib/fixtures/transfer.json` is a sample both test against.

## Tests

- `npm run verify` checks types, lint, unit tests and the build.
- Database tests need `RUN_DB_TESTS=1` and a database whose name ends in `_test`.
- Browser tests need `RUN_E2E=1`, such a database, and Playwright's Chromium: `npm run test:e2e`.

Both erase the test database. Use made-up trips and PNRs such as `1234567890` in tests and screenshots, never real tickets.

## Releases

Give each pull request one label: `major`, `minor` or `patch`. Merging it builds the image, tags it and writes the release notes.
