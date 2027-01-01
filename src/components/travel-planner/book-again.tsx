"use client";
import { useState } from "react";
import { bookAgain, bookAgainDates, returnOf } from "@/lib/book-again";
import { stationLabel } from "@/lib/journey-display";
import { addDays, bookingDay, bookingTimeLabel, daysBetween, formatDay, type Journey, type Planner } from "@/lib/travel-planner";
import { DateInput } from "./date-time-input";
import { Field } from "./form-ui";
import s from "./planner.module.css";
import b from "./book-again.module.css";

/**
 * Book Again from a past trip, as in the RailWatch app: the route, train, class and times are filled in; pick a date
 * (the same weekday is suggested) and, if the old trip had a way back, add that too. Saves as Needs Booking.
 */
export function BookAgain({ source, planner, today, save }: { source: Journey; planner: Planner; today: string; save: (trips: Journey[]) => Promise<boolean> }) {
  const suggestions = bookAgainDates(source, today), back = returnOf(planner, source);
  const [date, setDate] = useState(""), [withReturn, setWithReturn] = useState(Boolean(back)), [busy, setBusy] = useState(false);
  const window = planner.settings.bookingWindowDays;
  const draft = date ? { ...bookAgain(source, date, "", window), bookingRules: planner.settings.bookingRules } : undefined, opens = draft && bookingDay(draft);
  const gap = back ? daysBetween(source.date, back.date) : 0;
  const label = (d: string) => formatDay(d, { weekday: "short", day: "numeric", month: "short" });
  const details = [source.trainNumber ? [source.trainNumber, source.trainName].filter(Boolean).join(" ") : source.train, source.travelClass, source.departureConfirmed && source.departure ? `departs ${source.departure}` : "", source.bookingType === "tatkal" ? "Tatkal" : ""].filter(Boolean).join(" · ");
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!date) return; setBusy(true);
    try {
      const trips = [bookAgain(source, date, crypto.randomUUID(), window), ...(withReturn && back ? [bookAgain(back, addDays(date, gap), crypto.randomUUID(), window)] : [])];
      await save(trips);
    } finally { setBusy(false); }
  }
  return <form className={b.sheet} onSubmit={e => void submit(e)}>
    <div className={b.summary}><b>{stationLabel(source.from)} → {stationLabel(source.to)}</b><span>{details || "Same route"}</span></div>
    <Field label="Travel date"><DateInput name="date" min={today} value={date} onChange={e => setDate(e.target.value)} required /></Field>
    <div className={b.chips} role="group" aria-label="Same weekday">{suggestions.map(d => <button key={d} type="button" className={s.secondary} aria-pressed={d === date} onClick={() => setDate(d)}>{label(d)}</button>)}</div>
    {back && <label className={s.check}><input type="checkbox" checked={withReturn} onChange={e => setWithReturn(e.target.checked)} />Add the return too: {stationLabel(back.from)} → {stationLabel(back.to)}, {gap === 0 ? "the same day" : `${gap} day${gap === 1 ? "" : "s"} later`}</label>}
    {draft && opens && <p className={s.help}>{opens <= today ? `Booking for ${label(date)} is open now. It shows in Do next.` : `Booking opens ${label(opens)} at ${bookingTimeLabel(draft)}. You’ll get the usual reminders.`}</p>}
    <button type="submit" className={s.primary} disabled={!date || busy}>{busy ? "Saving…" : withReturn && back ? "Save Both Trips" : "Save Trip"}</button>
  </form>;
}
