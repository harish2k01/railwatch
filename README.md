# RailWatch

Never miss the morning IRCTC booking opens.

RailWatch is a self-hosted planner for people who travel by train in India every week or every month. Tell it your regular trips once. It plans them months ahead, works out when booking opens for each one, reminds you in time, and keeps the tickets.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/today-dark.png">
  <img alt="Today: the next trip, what to do next, and what is open for booking" src="docs/screenshots/today.png">
</picture>

<p>
  <img alt="Today on a phone" src="docs/screenshots/phone-today.png" width="32%">
  <img alt="A trip on a phone" src="docs/screenshots/phone-trip.png" width="32%">
  <img alt="Booking day on a phone" src="docs/screenshots/phone-booking.png" width="32%">
</p>

The screenshots use made-up trips.

## What it does

- **Today** shows your next trip and what needs doing: book, cancel, check a waitlist, or sort out a trip on a day off.
- **Regular trips** are planned ahead by themselves, both ways. Booked tickets and trips you edited are never touched.
- **Booking reminders** arrive on your phone or Telegram, for general and Tatkal booking, with a countdown 15 minutes before.
- **Booking day** has the countdown, what to book, and one tap to record how it went.
- **Holidays, leave and long weekends** show when to book before everyone else does.
- **Tickets**: drop in IRCTC ticket PDFs. They are read in your browser, matched to trips and kept encrypted. You can keep the next few days' tickets on your phone for when there is no signal.
- **Two tickets for one trip**: keep a waitlisted ticket and its Tatkal backup together, with a daily reminder to cancel the one you don't need.
- **Checklists** for every trip, one route or one trip.
- **PNR status** when you ask for it. You type the CAPTCHA yourself.
- **Past trips** with fares, time on the train and your most-used routes.
- **Calendar**: Google Calendar, a calendar link, or a file.
- **IRCTC's rules are settings.** If the 60-day window or the Tatkal times change, change them in Settings.

RailWatch does not book or cancel tickets. You do that on IRCTC.

There is also an [Android app](https://github.com/harish2k01/railwatch-app) that works without a server. **Export** and **Restore** in Settings move everything between the two in one file.

## Keep it private

**RailWatch has no sign-in. Anyone who can open it can see and change everything in it.** It is made for one person on a home network or a private one such as Tailscale. Don't put it on the internet without a sign-in in front of it.

## Run it

You need Docker with Compose, on a 64-bit Intel or AMD machine.

```sh
mkdir railwatch && cd railwatch
curl -fsSLO https://raw.githubusercontent.com/harish2k01/railwatch/main/docker-compose.yml
cat > .env <<END
POSTGRES_PASSWORD=$(openssl rand -hex 24)
APP_ENCRYPTION_KEY=$(openssl rand -base64 32)
RATE_LIMIT_SALT=$(openssl rand -hex 32)
CRON_SECRET=$(openssl rand -hex 32)
END
docker compose up -d
```

Open http://localhost:3000.

Keep `.env` safe. Your trips and tickets are encrypted with `APP_ENCRYPTION_KEY` and can't be read without it.

To update: `docker compose pull && docker compose up -d`.

To open it from your phone, get reminders there, use Kubernetes, connect Google Calendar or build for ARM, see [Deployment](docs/deployment.md).

## Docs

- [Deployment](docs/deployment.md): addresses, settings, Kubernetes, Google Calendar, backups, monitoring
- [Reminders](docs/reminders.md): what is sent, when, and what stops it
- [Telegram](docs/telegram.md): set up the bot
- [On your phone](docs/phone.md): install it, notifications, tickets without signal
- [PNR status](docs/pnr-status.md): how checking works and its limits
- [Development](docs/development.md): run it from source, tests, releases
- [Design system](docs/design-system.md) and [station directory](docs/stations.md)
- [Privacy](PRIVACY.md) and [security](SECURITY.md)

## Not connected with Indian Railways

RailWatch is a personal project. It is not made, endorsed or supported by IRCTC or Indian Railways. Booking dates are worked out from the rules in Settings, so check IRCTC before you rely on them. PNR status comes from Indian Railways' public enquiry page, one check at a time, and may stop working whenever that page changes. Their terms apply when you use it.

## License

[MIT](LICENSE). Station data has [its own notice](src/data/STATIONS-LICENSE.md).
