# Deployment

RailWatch is one image that runs as two services, plus PostgreSQL 18.

| Service | Settings | Who reaches it |
|---|---|---|
| Frontend | `RAILWATCH_SERVICE=frontend`, `BACKEND_URL`, `APP_URL` | You, on port 3000 |
| Backend | `RAILWATCH_SERVICE=backend`, `DATABASE_URL`, `APP_URL`, `APP_ENCRYPTION_KEY`, `RATE_LIMIT_SALT`, `CRON_SECRET` | The frontend only, on port 3001 |
| PostgreSQL | A user, password and database | The backend only |

The frontend holds no passwords or keys. The backend also sends reminders and does the scheduled work, so no cron job is needed.

There is no sign-in. Only the frontend should be reachable, and only on a private network or behind your own sign-in.

## Settings

| Name | What it is |
|---|---|
| `APP_URL` | The address you type in the browser, such as `https://railwatch.example.com`. Saving fails if this doesn't match. |
| `APP_ENCRYPTION_KEY` | 32 random bytes in base64. Encrypts trips, tickets and connections. Keep a copy somewhere else. |
| `RATE_LIMIT_SALT`, `CRON_SECRET` | Long random values, different from each other. |
| `BACKEND_URL` | Where the frontend finds the backend. |
| `BACKEND_PORT` | Where the backend listens. 3001 by default. |
| `SCHEDULER_ENABLED` | `false` runs a backend without reminders. One backend must have it on. |

Everything else is in Settings inside RailWatch.

## Open it from other devices

With the Compose file, only the computer it runs on can open RailWatch. To open it from your phone, add these to `.env` and run `docker compose up -d` again:

```sh
LISTEN=0.0.0.0
APP_URL=http://192.168.1.20:3000
```

Use your own computer's address. Phone notifications and installing it as an app need HTTPS, for example through Tailscale Serve or a reverse proxy. Set `APP_URL` to the HTTPS address then.

## ARM

The published image is for 64-bit Intel and AMD. On ARM, build it from a clone of this repository and add `RAILWATCH_IMAGE=railwatch` to `.env`:

```sh
docker build -t railwatch .
```

## Kubernetes

[This Helm chart](https://github.com/harish2k01/homelab-ops/tree/main/charts/railwatch) is a working example: two Deployments, a PostgreSQL StatefulSet, a migration job and network policies.

1. Create a Secret with `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD`, `DATABASE_URL`, `APP_ENCRYPTION_KEY`, `CRON_SECRET` and `RATE_LIMIT_SALT`.
2. Run `npm run prisma:migrate:deploy` from the release image before each new version starts.
3. Start the backend, wait for `/api/health/ready`, then start the frontend.
4. Give the backend 300 seconds to stop, so it can finish what it is sending.

The backend needs outgoing HTTPS for notifications, Telegram, Google Calendar and PNR checks. Nothing needs to reach it from the internet.

## Google Calendar

1. In Google Cloud, turn on the Calendar API and create an OAuth client of type Web application. Add yourself as a test user, or publish it.
2. In RailWatch, open **Settings → Google Calendar** and copy the redirect URI shown there into the client.
3. Enter the client ID and secret, save, then connect.

RailWatch makes its own calendar and can only see that one. Changing the client disconnects it, and connecting again can create a second calendar.

## Updates and backups

Back up the database before an update, and keep `APP_ENCRYPTION_KEY` with your other secrets. A database backup can't be read without the key. Updates prepare the database themselves. To go back a version, restore the backup you took before the update.

**Settings → Export** saves your trips, settings and ticket PDFs in one file. It isn't encrypted, so keep it somewhere private.

## Monitoring

`GET /api/health/metrics` on either service returns Prometheus metrics. Send `Authorization: Bearer <CRON_SECRET>`. They cover the scheduler, the reminder queue and failed deliveries, with no trip details. [monitoring/railwatch-alerts.yaml](../monitoring/railwatch-alerts.yaml) has alert rules for a scrape job named `railwatch`.

`/api/health/live` and `/api/health/ready` are for health checks. **Settings → Delivery details** shows the same state inside RailWatch.
