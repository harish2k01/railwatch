"use client";
import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { bookingInstant, formatDay, type Journey } from "@/lib/travel-planner";
import { stationLabel } from "@/lib/journey-display";
import { countdown } from "./booking-day";
import o from "./opening-soon.module.css";

/** Shown from an hour before a booking window opens until it opens. */
const WINDOW_MS = 3_600_000;

/**
 * A live countdown to the next booking window opening within the hour, as the RailWatch app shows on the lock screen.
 * It ticks on its own and disappears once the window opens (Do next then lists the trip as open).
 */
export function OpeningSoon({ journeys, openBookingDay }: { journeys: Journey[]; openBookingDay?: (j: Journey) => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const next = journeys.filter(j => j.status === "needs_booking").map(j => ({ j, at: bookingInstant(j).getTime() }))
    .filter(x => x.at > now && x.at - now <= WINDOW_MS).sort((a, b) => a.at - b.at)[0];
  if (!next) return null;
  const { j, at } = next;
  const clock = new Date(at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  return <section className={o.card} aria-labelledby="opening-soon">
    <Clock3 size={26} aria-hidden="true" className={o.icon} />
    <div className={o.text}>
      <h2 id="opening-soon">{j.bookingType === "tatkal" ? "Tatkal opens" : "Booking opens"} at {clock} IST</h2>
      <p>{stationLabel(j.from)} → {stationLabel(j.to)} · travel {formatDay(j.date, { weekday: "short", day: "numeric", month: "short" })}</p>
    </div>
    <b className={o.timer} role="timer" aria-live="off" aria-label={`Opens in ${countdown(at - now)}`}>{countdown(at - now)}</b>
    {openBookingDay && <button type="button" className={o.action} onClick={() => openBookingDay(j)}>Booking Day</button>}
  </section>;
}
