"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Ban, Bell, CalendarDays, ClipboardCheck, Clock3, Combine, Hourglass, Repeat, Ticket } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import { checklistLeft, showsChecklist } from "@/lib/checklists";
import { stationLabel, timeOffGroups } from "@/lib/journey-display";
import { chartTime, suggestPnrCheck, watchesChart } from "@/lib/pnr-status";
import type { DashboardView } from "@/lib/planning-views";
import { mainFiles } from "@/lib/second-ticket";
import { extractTicketFile, getTicketFile } from "@/lib/ticket-files";
import { addDays, bookingDay, bookingInstant, daysBetween, formatDay, type findBreaks, type Journey, type Planner, type TicketAttachment } from "@/lib/travel-planner";
import { EmptyState } from "./empty-state";
import { OpeningSoon } from "./opening-soon";
import { clockIST, dayMonth, Dot, Facts, RouteHead, Row, seatOf, Section, shortDay, tatkalOpening, tripState, useStationNames, type Tone } from "./trip-bits";
import u from "./ui.module.css";

export type TripActions = {
  open: (j: Journey) => void; newTrip: (start?: { date?: string; from?: string; to?: string }) => void; view: (file: TicketAttachment) => void; attach: (j: Journey) => void;
  booked: (j: Journey) => void; cancelled: (j: Journey) => void; cancelledOther: (j: Journey) => void; bookingDay: (j: Journey) => void; skip: (j: Journey) => void; keep: (j: Journey) => void; oneWay: (j: Journey) => void; importTickets?: () => void;
};
type Card = { key: string; tone: Exclude<Tone, "ok" | undefined>; icon: typeof Bell; title: string; note: string; open?: () => void; acts: { label: string; run?: () => void; href?: string; primary?: boolean; name?: string; /** Left out on phones, where the card itself opens it. */ wide?: boolean }[] };

/** How many cards Do next shows before "Show more". */
const SHOWN = 6;
const inDays = (today: string, date: string) => { const n = daysBetween(today, date); return n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`; };

/** The next trip with the arrival its ticket PDF gives, for tickets attached before arrivals were read. */
function useArrival(found?: Journey) {
  const [arrival, setArrival] = useState<{ id: string; arrival: string; arrivalDate?: string }>();
  useEffect(() => {
    const pdf = found?.status === "booked" && !found.arrival ? mainFiles(found).find(a => a.type === "application/pdf" && !found.readTickets?.includes(a.id)) : undefined;
    if (!found || !pdf) return; let live = true;
    void (async () => { try { const blob = await getTicketFile(pdf.id); if (!blob) return; const d = (await extractTicketFile(new File([blob], pdf.name, { type: "application/pdf" }))).details; if (d.arrival && live) setArrival({ id: found.id, arrival: d.arrival, arrivalDate: d.arrivalDate }); await apiRequest("/api/railwatch/spend", { method: "POST", body: JSON.stringify({ fares: [{ id: found.id, read: [pdf.id], arrival: d.arrival, arrivalDate: d.arrivalDate }] }) }); } catch { /* the pass still shows the rest */ } })();
    return () => { live = false; };
  }, [found?.id, found?.arrival]); // eslint-disable-line react-hooks/exhaustive-deps -- read once per trip, not on every render
  return found && arrival?.id === found.id ? { ...found, ...arrival } : found;
}

/** What needs doing, most pressing first. */
function doNext(data: DashboardView, planner: Planner, today: string, next: Journey | undefined, act: TripActions): Card[] {
  const w = data.warnings ?? { clashes: [], noReturn: [], waitlisted: [], secondTickets: [], bookMany: false };
  const route = (j: Journey) => `${stationLabel(j.from)} → ${stationLabel(j.to)}`;
  const toCancel = data.attention.filter(j => j.status === "cancellation_needed"), open = data.attention.filter(j => j.status === "needs_booking");
  const grouped = w.bookMany && open.length > 0, soon = data.bookingSoon[0], left = next && showsChecklist(next, today) ? checklistLeft(planner, next) : [];
  // Normal booking came and went without a ticket: Tatkal is what's left.
  const late = (j: Journey) => j.bookingType !== "tatkal" && daysBetween(today, j.date) <= 7;
  const off = (j: Journey) => planner.holidays.find(h => h.date === j.date)?.name ?? "Day off";
  return [
    ...(data.remindersOn === false ? [{ key: "reminders", tone: "warn", icon: Bell, title: "Reminders are off", note: "You won’t hear when booking opens", acts: [{ label: "Turn on", href: "/settings#settings-reminders", primary: true }] } satisfies Card] : []),
    ...toCancel.map((j): Card => ({ key: "c" + j.id, tone: "cancel", icon: Ban, title: `Cancel ${j.currentStatus ?? "ticket"}`, note: `${route(j)}, ${shortDay(j.date)}`, open: () => act.open(j), acts: [{ label: "Cancelled it", run: () => act.cancelled(j) }, { label: "See trip", run: () => act.open(j), wide: true }] })),
    ...w.secondTickets.map((j): Card => { const t = j.otherTickets?.find(x => x.status === "cancellation_needed"); return { key: "s" + j.id, tone: "cancel", icon: Ban, title: `Cancel ${t?.currentStatus ?? t?.ticketStatus ?? "second ticket"}`, note: `Backup for ${shortDay(j.date)}`, open: () => act.open(j), acts: [{ label: "Cancelled it", run: () => act.cancelledOther(j) }, { label: "See trip", run: () => act.open(j), wide: true }] }; }),
    ...w.waitlisted.map((j): Card => { const at = watchesChart(j) ? chartTime(j) : undefined; return { key: "w" + j.id, tone: "warn", icon: Hourglass, title: `${j.currentStatus ?? (j.ticketStatus === "RAC" ? "RAC" : "Waitlisted")} for ${shortDay(j.date)}`, note: at ? `Chart ${formatDay(at.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }), { weekday: "short" })} about ${clockIST(at)}` : `Tatkal opens ${shortDay(tatkalOpening(j).day)}`, acts: [{ label: "Update status", run: () => act.open(j) }] }; }),
    ...w.clashes.map(([a, b]): Card => ({ key: "x" + a.id + b.id, tone: "cancel", icon: Combine, title: "Trips overlap", note: a.date === b.date ? `Both on ${shortDay(a.date)}` : `${shortDay(a.date)} and ${shortDay(b.date)}`, acts: [{ label: route(a), run: () => act.open(a) }, { label: route(b), run: () => act.open(b) }] })),
    ...(grouped ? [{ key: "book", tone: "warn", icon: Ticket, title: `${data.totals.ready} trips to book`, note: `Next: ${shortDay(open[0].date)}`, acts: [{ label: "Book next", run: () => act.bookingDay(open[0]), primary: true }, { label: "See all", href: "/trips" }] } satisfies Card]
      : open.map((j): Card => { const t = tatkalOpening(j); return { key: "b" + j.id, tone: "warn", icon: Ticket, title: `Book ${shortDay(j.date)}`, note: late(j) ? `Tatkal opens ${shortDay(t.day)}, ${t.time}` : route(j), open: () => act.open(j), acts: [{ label: "Book", name: `Book ${route(j)} on ${shortDay(j.date)}`, run: () => act.bookingDay(j), primary: true }, { label: "Mark booked", run: () => act.booked(j) }] }; })),
    ...data.conflicts.map((j): Card => ({ key: "o" + j.id, tone: "off", icon: CalendarDays, title: "Trip on a day off", note: `${off(j)}, ${dayMonth(j.date)}`, open: () => act.open(j), acts: [j.status === "needs_booking" ? { label: "Skip", run: () => act.skip(j) } : { label: "See trip", run: () => act.open(j), wide: true }, { label: "Keep", run: () => act.keep(j) }] })),
    ...(next && left.length ? [{ key: "list", tone: "open", icon: ClipboardCheck, title: `${left.length} left to pack`, note: left.slice(0, 3).join(", "), acts: [{ label: "Checklist", run: () => act.open(next) }] } satisfies Card] : []),
    ...(next && suggestPnrCheck(next, today) && !w.waitlisted.some(j => j.id === next.id) ? [{ key: "pnr", tone: "open", icon: Ticket, title: "Check the PNR", note: `Travel is ${inDays(today, next.date)}`, acts: [{ label: "Check PNR", run: () => act.open(next) }] } satisfies Card] : []),
    ...(soon ? [{ key: "soon", tone: "open", icon: Clock3, title: soon.bookingType === "tatkal" ? "Tatkal opens" : "Booking opens", note: `${bookingDay(soon) === today ? "Today" : bookingDay(soon) === addDays(today, 1) ? "Tomorrow" : daysBetween(today, bookingDay(soon)) < 7 ? formatDay(bookingDay(soon), { weekday: "long" }) : shortDay(bookingDay(soon))}, ${clockIST(bookingInstant(soon))}`, acts: [{ label: "Get ready", run: () => act.bookingDay(soon) }] } satisfies Card] : []),
    ...((data.totals.noTicket ?? 0) > 0 && act.importTickets ? [{ key: "tickets", tone: "warn", icon: Ticket, title: `${data.totals.noTicket} ${data.totals.noTicket === 1 ? "ticket" : "tickets"} missing`, note: "Add the IRCTC PDFs", acts: [{ label: "Add tickets", run: act.importTickets }] } satisfies Card] : []),
    ...w.noReturn.map((j): Card => ({ key: "r" + j.id, tone: "open", icon: Repeat, title: "No trip back", note: `After ${shortDay(j.date)} to ${stationLabel(j.to)}`, acts: [{ label: "Plan return", run: () => act.newTrip({ from: j.to, to: j.from }) }, { label: "One way", run: () => act.oneWay(j) }] })),
  ];
}

/** Trips inside the booking window on one line, booked and still to book. */
function OpenLine({ trips, today, days, off, open }: { trips: Journey[]; today: string; days: number; off: Set<string>; open: (j: Journey) => void }) {
  return <Section title="Open for booking" aside={<span className={u.key}><span>● Booked</span><span>○ To book</span></span>}>
    <div className={u.lineBox}><div className={u.line} style={{ minWidth: Math.max(300, trips.length * 46) }}>
      {trips.map((j, i) => <button key={j.id} type="button" className={u.stop} data-low={i % 2 ? true : undefined} data-booked={j.status === "booked" || undefined} data-off={off.has(j.date) || undefined} style={{ left: `${3 + (daysBetween(today, j.date) / Math.max(1, days)) * 94}%` }} aria-label={`${shortDay(j.date)}, ${stationLabel(j.from)} to ${stationLabel(j.to)}, ${j.status === "booked" ? "booked" : "to book"}`} title={`${stationLabel(j.from)} → ${stationLabel(j.to)}`} onClick={() => open(j)}>{dayMonth(j.date)}<i aria-hidden="true" /></button>)}
    </div></div>
  </Section>;
}

/** Today: the next trip, what needs doing, what's open for booking, this week and the time off ahead. */
export function Today({ planner, today, data, breaks, act }: { planner: Planner; today: string; data: DashboardView; breaks: ReturnType<typeof findBreaks>; act: TripActions }) {
  const name = useStationNames(), [all, setAll] = useState(false);
  const next = useArrival(data.upcoming.find(j => j.status === "booked") ?? data.upcoming[0]);
  const cards = doNext(data, planner, today, next, act), shown = all ? cards : cards.slice(0, SHOWN);
  const pdf = next && mainFiles(next).find(f => f.type === "application/pdf"), trips = data.window ?? [], route = (j: Journey) => `${name(j.from)} → ${name(j.to)}`;
  const offDays = new Set(planner.holidays.map(h => h.date)), end = addDays(today, 6);
  const week = [
    ...planner.holidays.filter(h => h.date >= today && h.date <= end).map(h => ({ date: h.date, key: h.id, node: <Row key={h.id} date={h.date} under="weekday" title={h.name} sub={h.type === "company" ? "Holiday" : "Leave"}><Dot tone="off" /></Row> })),
    ...data.bookingSoon.filter(j => bookingDay(j) <= end).map(j => ({ date: bookingDay(j), key: "b" + j.id, node: <Row key={"b" + j.id} date={bookingDay(j)} under="weekday" title={`${j.bookingType === "tatkal" ? "Tatkal" : "Booking"} opens, ${clockIST(bookingInstant(j))}`} sub={`For ${shortDay(j.date)}`} open={() => act.open(j)}><Dot tone="open" /></Row> })),
    ...trips.filter(j => j.date <= end).map(j => ({ date: j.date, key: j.id, node: <Row key={j.id} date={j.date} under="weekday" title={route(j)} sub={[j.departureConfirmed && j.departure, j.status === "needs_booking" ? "not booked" : mainFiles(j).length ? seatOf(j) : "ticket missing"].filter(Boolean).join(", ")} open={() => act.open(j)}>{j.status === "booked" && !mainFiles(j).length ? <button type="button" className={u.btn} onClick={() => act.attach(j)}>Add ticket</button> : <Dot tone={tripState(j, today).tone} />}</Row> })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const ahead = [
    ...breaks.filter(b => b.end >= today).map(b => ({ date: b.start, node: <Row key={"k" + b.start} date={b.start} title={`${b.names.join(" + ")}, ${b.days} days`} sub={b.bookingAlreadyOpen ? "Booking is open" : `Book from ${dayMonth(b.planBy)}`}><button type="button" className={u.btn} aria-label={`Plan a trip for ${b.names.join(" + ")}`} onClick={() => act.newTrip({ date: b.start < today ? today : b.start })}>Plan trip</button></Row> })),
    ...timeOffGroups(planner.holidays, today, false).filter(g => !breaks.some(b => g.start >= b.start && g.end <= b.end)).map(g => { const n = (data.onDaysOff ?? []).filter(j => j.date >= g.start && j.date <= g.end).length; return { date: g.start, node: <Row key={"g" + g.start + g.name} date={g.start} title={g.days.length > 1 ? `${g.name}, ${g.days.length} days` : g.name} sub={n ? `${n} ${n === 1 ? "trip" : "trips"} ${g.days.length > 1 ? "then" : "that day"}` : g.type === "company" ? "Holiday" : "Leave"}><Dot tone="off" /></Row> }; }),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);

  return <>
    <OpeningSoon journeys={data.bookingSoon} openBookingDay={act.bookingDay} />
    <div className={u.two}>
      {next ? <section className={u.pass} aria-label="Next trip">
        <div><div className={u.passHead}><h2>Next trip, {inDays(today, next.date)}</h2><span className={u.pill}>{tripState(next, today).label}</span></div><RouteHead trip={next} /></div>
        <div className={u.tear} aria-hidden="true"><span /></div>
        <div><Facts items={[["Train", next.trainNumber || next.trainName || next.train], ["Coach", next.coach], ["Berth", seatOf({ seat: next.seat, berth: next.berth })], ["Class", next.travelClass]]} />
          <div className={u.passActs}>{pdf ? <button type="button" className={u.btn} data-kind="primary" onClick={() => act.view(pdf)}>Show ticket</button> : next.status === "booked" ? <button type="button" className={u.btn} data-kind="primary" onClick={() => act.attach(next)}>Add ticket</button> : <button type="button" className={u.btn} data-kind="primary" onClick={() => act.bookingDay(next)}>Book</button>}
            <button type="button" className={u.btn} onClick={() => act.open(next)}>Trip details</button></div></div>
      </section> : <section className={u.card} aria-label="Next trip"><EmptyState compact title="No trips coming up" action={<div className={u.passActs}><Link className={u.btn} href="/plan">Regular trips</Link><button type="button" className={u.btn} data-kind="primary" onClick={() => act.newTrip()}>New trip</button></div>}>Plan one, or set up a trip you take often.</EmptyState></section>}
      <section className={u.section} aria-label="Do next">
        {cards.length ? <div className={u.todo}>{shown.map(c => <article key={c.key} className={u.do} data-tone={c.tone}><c.icon size={20} aria-hidden="true" /><div>{c.open ? <button type="button" className={u.open} onClick={c.open}><b>{c.title}</b></button> : <b>{c.title}</b>}<small>{c.note}</small></div><div>{c.acts.map(a => a.href ? <Link key={a.label} className={u.btn} data-kind={a.primary ? "primary" : undefined} href={a.href}>{a.label}</Link> : <button key={a.label} type="button" className={`${u.btn} ${a.wide && c.acts.length > 1 ? u.desktopOnly : ""}`} data-kind={a.primary ? "primary" : undefined} aria-label={a.name} onClick={a.run}>{a.label}</button>)}</div></article>)}</div>
          : <div className={u.card}><EmptyState compact art="done" title="All caught up">Nothing to book or cancel right now.</EmptyState></div>}
        {cards.length > SHOWN && <button type="button" className={u.link} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show ${cards.length - SHOWN} more`}</button>}
      </section>
    </div>
    {trips.length > 0 && <OpenLine trips={trips} today={today} days={Math.max(7, planner.settings.bookingWindowDays)} off={offDays} open={act.open} />}
    <div className={u.two}>
      <Section title="This week">{week.length ? <ul className={u.group}>{week.map(w => w.node)}</ul> : <p className={u.note}>Nothing in the next seven days.</p>}</Section>
      <Section title="Time off ahead" aside={<Link className={u.link} href="/plan">Plan</Link>}>{ahead.length ? <ul className={u.group}>{ahead.map(a => a.node)}</ul> : <p className={u.note}>Add holidays and leave in Plan to see long weekends here.</p>}</Section>
    </div>
  </>;
}
