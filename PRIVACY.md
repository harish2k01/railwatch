# Privacy

RailWatch is self-hosted. You control what is stored and for how long. It has no sign-in and keeps no name, email address or password.

It stores your travel plans and ticket details (encrypted), ticket PDFs (encrypted), reminder history, company holidays and leave, the devices you turned notifications on for, and, if you connect them, your Telegram chat and Google Calendar credentials (encrypted).

What leaves your server:

- Device notifications go through your browser maker's push service. The message is encrypted for your device.
- Telegram reminders send the route and dates to Telegram.
- Google Calendar sync sends trips and holidays to the calendar you connect.
- Checking a PNR sends that PNR to Indian Railways, only when you ask for it.

Tickets and QR codes are read in your browser. Ticket PDFs are deleted after the time set in Settings (7 days after a trip finishes or is cancelled, by default). Trip history and ticket details stay until you delete them.

Your own database backups are outside RailWatch and keep their own copies.
