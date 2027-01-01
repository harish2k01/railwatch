# PNR status

A saved journey with a 10-digit PNR has a **PNR status** section. The status is checked only when you click **Check status**: RailWatch shows Indian Railways' enquiry check (a small sum such as "33 + 10 = ?"), you type the answer, and RailWatch submits it with the journey's saved PNR. Nothing solves that check automatically, and there is no background polling.

RailWatch suggests a check when travel is close: within three days of the journey, if the ticket is waitlisted or RAC, or hasn't been checked in the last 12 hours. The suggestion shows on the journey and on Today's next trip; it never runs a check by itself.

The section shows each passenger's booking and current status, coach and berth when supplied, chart preparation and when it was last checked (IST). A failed check keeps the last successful result. A wrong answer records nothing; RailWatch fetches a new picture to try again. Each picture takes one answer and expires after three minutes.

## Cancellations

When every passenger shows CAN, CANCELLED or CANCELED, RailWatch offers **Mark cancelled** and asks before changing the journey. Partial or ambiguous statuses offer nothing. Fares stay unchanged and no refund is inferred (IRCTC's cancellation email records the refund).

## How it talks to Indian Railways

The backend calls the enquiry's own endpoints on `indianrail.gov.in` (CAPTCHA picture, then the answer with the PNR) with a plain `RailWatch` user agent; it doesn't pretend to be a browser. If the site stops answering those requests, the check fails with a message and the **Check on Indian Railways** link remains. This is an unofficial integration and may stop working at any time.

The API accepts a saved trip, never an arbitrary PNR. Requests must come from RailWatch's own page and are rate-limited (30 an hour, 6 pictures a minute for each trip). The site session for a check lives in backend memory for three minutes, tied to that trip and PNR. Network calls run outside database transactions, and saves recheck the journey and revision. No PNR or response body is logged. Backend outbound HTTPS must reach `indianrail.gov.in`; the browser never calls it.

Results are stored encrypted with the trip.

Indian Railways' own terms apply to its enquiry page. RailWatch is not connected with Indian Railways.

## History and partly cancelled tickets

Every check that changes the status, or moves a position within it (WL 12 → WL 5), is added to **Status history** with what moved, for example "WL 12 → RAC 3" or "P1 WL 9 → RAC 1 · P2 WL 10 → RAC 2" for several passengers. The last 40 changes are kept. When only some passengers are cancelled, the status shows the passengers still travelling and how many were cancelled ("RAC · 1 of 3 cancelled").

While a booked ticket is waitlisted or RAC, the section shows when the chart is usually out. Once a check shows the chart prepared with every travelling passenger still waitlisted, RailWatch warns that Indian Railways cancels and refunds such e-tickets. For a normal-quota ticket it also shows when Tatkal for the same train opens, as a backup.

## Chart-check reminder

A booked journey whose status is RAC or waitlisted, with a confirmed departure time, gets one reminder 15 minutes after the first reservation chart is usually prepared. Since July 2025 that is 8 hours before departure, or 21:00 the evening before for trains leaving between 05:01 and 14:00 (`chartTime` in `src/lib/pnr-status.ts`, the same rule as the RailWatch app). The time is worked out from the boarding time, so for a train that started upstream the chart can come a little sooner.

## Waitlisted and RAC reminders

**Settings → PNR and Tatkal backup** (on by default) adds two kinds of reminder for booked trips that are still waitlisted or RAC:

- **PNR check:** 09:00 IST on each of the five days before travel and on the travel day, unless the train has left by then.
- **Tatkal backup:** 15 minutes before Tatkal opens for the same train (at the day and times in Settings → IRCTC booking rules), for normal-quota tickets.

They go to push devices and Telegram, follow snoozes, and stop as soon as a check shows the ticket confirmed. RailWatch only reminds; it never checks a PNR by itself. The PNR check also follows quiet hours; the Tatkal backup does not.
