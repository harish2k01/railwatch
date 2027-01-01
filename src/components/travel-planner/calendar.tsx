"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { stationLabel } from "@/lib/journey-display";
import type { CalendarView } from "@/lib/planning-views";
import { addDays, bookingDay, bookingInstant, formatDay, weekday, type Journey, type Planner } from "@/lib/travel-planner";
import { usePlanningView } from "./planning-views";
import type { TripActions } from "./today";
import type { Fresh } from "./trips";
import { clockIST, dayMonth, Dot, Row, Section, seatOf, useStationNames, type Tone } from "./trip-bits";
import u from "./ui.module.css";

type Kind = "booked" | "plan" | "opens" | "cancel" | "off";
const KINDS: { id: Kind; label: string; tone: Tone }[] = [{ id: "booked", label: "Booked", tone: "ok" }, { id: "plan", label: "To book", tone: undefined }, { id: "opens", label: "Booking opens", tone: "open" }, { id: "cancel", label: "To cancel", tone: "cancel" }, { id: "off", label: "Days off", tone: "off" }];
type Event = { id: string; kind: Kind; text: string; trip?: Journey };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A month of trips, booking dates and days off, and everything on the day you pick. */
export function Calendar({ planner, today, revision, fresh, act }: { planner: Planner; today: string; revision: number; fresh: Fresh; act: TripActions }) {
  const name = useStationNames(), [month, setMonth] = useState(today.slice(0, 7)), [day, setDay] = useState(today), [hidden, setHidden] = useState<Kind[]>([]);
  const first = `${month}-01`, start = addDays(first, -((weekday(first) - planner.settings.weekStartsOn + 7) % 7));
  // Five weeks when they hold the month, six when they don't.
  const cells = addDays(start, 35).slice(0, 7) === month ? 42 : 35;
  const view = usePlanningView<CalendarView>(new URLSearchParams({ view: "calendar", from: start, to: addDays(start, cells - 1) }).toString(), revision, true);
  const { more, data } = view, rest = Boolean(data?.nextCursor);
  useEffect(() => { if (rest && !view.busy) void more(); }, [rest, view.busy, more]);
  const trips = (data?.journeys ?? []).map(j => fresh(j, data!.revision)).filter(j => !j.archivedAt);
  const on = (date: string): Event[] => [
    ...planner.holidays.filter(h => h.date === date).map((h): Event => ({ id: h.id, kind: "off", text: h.name })),
    ...trips.filter(j => j.date === date && ["booked", "needs_booking", "cancellation_needed"].includes(j.status)).map((j): Event => ({ id: j.id, kind: j.status === "booked" ? "booked" : j.status === "needs_booking" ? "plan" : "cancel", text: `${j.departureConfirmed ? `${j.departure} ` : ""}to ${stationLabel(j.to)}`, trip: j })),
    ...trips.filter(j => j.status === "needs_booking" && bookingDay(j) === date).map((j): Event => ({ id: "b" + j.id, kind: "opens", text: `Book for ${dayMonth(j.date)}`, trip: j })),
  ].filter(e => !hidden.includes(e.kind));
  const tone = (k: Kind) => KINDS.find(x => x.id === k)!.tone;
  const shift = (n: number) => { const d = new Date(`${first}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); const to = d.toISOString().slice(0, 7); setMonth(to); setDay(to === today.slice(0, 7) ? today : `${to}-01`); };
  const picked = on(day);
  return <>
    <div className={u.calHead}><h2 className={u.h2}>{formatDay(first, { month: "long", year: "numeric" })}</h2><div className={u.acts}><button type="button" className={u.btn} data-kind="icon" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={20} aria-hidden="true" /></button><button type="button" className={u.btn} onClick={() => { setMonth(today.slice(0, 7)); setDay(today); }}>Today</button><button type="button" className={u.btn} data-kind="icon" aria-label="Next month" onClick={() => shift(1)}><ChevronRight size={20} aria-hidden="true" /></button></div></div>
    {view.error && <p role="alert" className={u.note}>{view.error} <button type="button" className={u.link} onClick={view.refresh}>Try again</button></p>}
    <section className={u.cal} aria-label={formatDay(first, { month: "long", year: "numeric" })} aria-busy={!data}>
      {Array.from({ length: 7 }, (_, i) => <span key={i} aria-hidden="true">{DAYS[(i + planner.settings.weekStartsOn) % 7]}</span>)}
      {Array.from({ length: cells }, (_, i) => { const date = addDays(start, i), events = on(date), show = events.length > 3 ? 2 : 3; return <div key={date} className={u.cell} data-other={date.slice(0, 7) !== month || undefined} data-today={date === today || undefined} data-picked={date === day || undefined}>
        <button type="button" className={u.num} aria-pressed={date === day} aria-label={`${formatDay(date, { weekday: "long", day: "numeric", month: "long" })}${events.length ? `, ${events.length} ${events.length === 1 ? "event" : "events"}` : ""}`} onClick={() => setDay(date)}>{Number(date.slice(-2))}</button>
        {events.slice(0, show).map(e => e.trip ? <button key={e.id} type="button" className={u.ev} data-tone={tone(e.kind)} onClick={() => act.open(e.trip!)}>{e.text}</button> : <span key={e.id} className={u.ev} data-tone="off">{e.text}</span>)}
        {events.length > show && <button type="button" className={u.ev} onClick={() => setDay(date)}>{events.length - show} more</button>}
        <span className={u.dots} aria-hidden="true">{events.slice(0, 4).map(e => <i key={e.id} className={u.dot} data-tone={tone(e.kind)} />)}</span>
      </div>; })}
    </section>
    <div className={u.legend} role="group" aria-label="Show on the calendar">{KINDS.map(k => <button key={k.id} type="button" className={u.pill} data-tone={k.tone} aria-pressed={!hidden.includes(k.id)} onClick={() => setHidden(hidden.includes(k.id) ? hidden.filter(x => x !== k.id) : [...hidden, k.id])}>{k.label}</button>)}</div>
    <Section title={day === today ? "Today" : formatDay(day, { weekday: "long", day: "numeric", month: "long" })} aside={<button type="button" className={u.btn} onClick={() => act.newTrip({ date: day })}>Plan trip</button>}>
      {picked.length ? <ul className={u.group}>{picked.map(e => e.trip ? <Row key={e.id} title={e.kind === "opens" ? `${e.trip.bookingType === "tatkal" ? "Tatkal" : "Booking"} opens, ${clockIST(bookingInstant(e.trip))}` : `${name(e.trip.from)} → ${name(e.trip.to)}`} sub={e.kind === "opens" ? `${name(e.trip.from)} → ${name(e.trip.to)}, ${dayMonth(e.trip.date)}` : [e.trip.departureConfirmed && e.trip.departure, e.kind === "plan" ? "to book" : e.kind === "cancel" ? "to cancel" : seatOf(e.trip) || "booked"].filter(Boolean).join(", ")} open={() => act.open(e.trip!)}><Dot tone={tone(e.kind)} /></Row> : <Row key={e.id} title={e.text} sub="Day off"><Dot tone="off" /></Row>)}</ul> : <p className={u.note}>Nothing on this day.</p>}
    </Section>
  </>;
}
