"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { mainFiles } from "@/lib/second-ticket";
import { bookingDay, bookingInstant, type Journey } from "@/lib/travel-planner";
import { Calendar } from "./calendar";
import { EmptyState } from "./empty-state";
import { useJourneyPages } from "./journey-pages";
import { Past } from "./past";
import { Title } from "./shell";
import type { TripActions } from "./today";
import { clockIST, Dot, Row, seatOf, Section, shortDay, tatkalOpening, tripState, useStationNames } from "./trip-bits";
import type { Planner } from "@/lib/travel-planner";
import u from "./ui.module.css";

export type TripView = "list" | "calendar" | "past";
/** Newest saved copy of a trip, for a list that hasn't reloaded yet. */
export type Fresh = (j: Journey, revision: number) => Journey;
type Props = { planner: Planner; today: string; now: number; revision: number; fresh: Fresh; act: TripActions; view: TripView; tools: React.ReactNode; restore: (j: Journey) => void; bookAgain: (j: Journey) => void };

/** Trips: what's booked, what to book and what opens later, with the calendar and past trips beside them. */
export function Trips(props: Props) {
  const { view, tools } = props;
  const [search, setSearch] = useState("");
  const tab = (id: TripView, label: string) => <Link key={id} href={id === "list" ? "/trips" : `/trips?view=${id}`} aria-current={view === id ? "page" : undefined}>{label}</Link>;
  return <>
    <Title title="Trips" phoneTools={tools}><nav className={u.seg} aria-label="Trips view">{tab("list", "List")}{tab("calendar", "Calendar")}{tab("past", "Past")}</nav></Title>
    {view !== "calendar" && <div className={u.searchRow}><label className={u.search}><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search trips" placeholder="Station, date or PNR" value={search} onChange={e => setSearch(e.target.value)} />{search && <button type="button" className={u.clear} aria-label="Clear search" onClick={() => setSearch("")}><X size={16} aria-hidden="true" /></button>}</label></div>}
    {view === "calendar" ? <Calendar {...props} /> : view === "past" ? <Past {...props} search={search} /> : <List {...props} search={search} />}
  </>;
}

const FIRST = { book: 5, later: 3 };
function List({ today, now, revision, fresh, act, search }: Props & { search: string }) {
  const name = useStationNames(), [open, setOpen] = useState({ book: false, later: false }), q = search.trim();
  const list = useJourneyPages(new URLSearchParams({ view: "board", range: "upcoming", q }).toString(), revision, true);
  const data = list.data, rows = Object.values(data?.pages ?? {}).flatMap(p => p.items).map(j => fresh(j, data!.revision)).filter(j => j.date >= today && !j.archivedAt).sort((a, b) => a.date.localeCompare(b.date) || a.departure.localeCompare(b.departure));
  const ready = (j: Journey) => bookingInstant(j).getTime() <= now;
  const booked = rows.filter(j => j.status === "booked"), cancel = rows.filter(j => j.status === "cancellation_needed"), plan = rows.filter(j => j.status === "needs_booking"), book = plan.filter(ready), later = plan.filter(j => !ready(j));
  // Long lists come in batches: fetch the rest as soon as they are asked for.
  const { more } = list, rest = Boolean(data?.pages.needs_booking?.nextCursor), all = open.book || open.later;
  useEffect(() => { if (rest && all && !list.busy) void more("needs_booking"); }, [rest, all, list.busy, more]);
  const restBooked = Boolean(data?.pages.booked?.nextCursor);
  useEffect(() => { if (restBooked && !list.busy) void more("booked"); }, [restBooked, list.busy, more]);
  const total = data?.pages.needs_booking?.total ?? plan.length, laterTotal = Math.max(later.length, total - book.length);
  const route = (j: Journey) => `${name(j.from)} → ${name(j.to)}`, label = (j: Journey) => `Open ${route(j)}, ${shortDay(j.date)}`;
  const time = (j: Journey) => (j.departureConfirmed ? j.departure : ""), ticketless = (j: Journey) => !mainFiles(j).length;
  const opens = (j: Journey) => `${shortDay(bookingDay(j))}, ${clockIST(bookingInstant(j))}`;
  const left = (j: Journey) => { const n = Math.round((Date.parse(j.date) - Date.parse(today)) / 86_400_000); return n === 0 ? "Today" : `${n} ${n === 1 ? "day" : "days"}`; };
  const cell = (j: Journey) => <th scope="row"><button type="button" className={u.open} aria-label={label(j)} onClick={() => act.open(j)}>{shortDay(j.date)}</button></th>;
  const showAll = (key: "book" | "later", n: number) => n > FIRST[key] && <button type="button" className={`${u.link} ${u.more}`} aria-expanded={open[key]} onClick={() => setOpen({ ...open, [key]: !open[key] })}>{open[key] ? "Show fewer" : `Show all ${n}`}</button>;
  const cut = (key: "book" | "later", items: Journey[]) => open[key] ? items : items.slice(0, FIRST[key]);

  if (list.error && !data) return <p role="alert" className={u.note}>{list.error} <button type="button" className={u.link} onClick={list.refresh}>Try again</button></p>;
  if (!data) return <p role="status" className={u.note}>Loading trips…</p>;
  const past = q ? data.filteredTotals?.past ?? 0 : 0;
  return <>
    {cancel.length > 0 && <Section title="To cancel"><ul className={u.group}>{cancel.map(j => <Row key={j.id} date={j.date} title={route(j)} label={label(j)} sub={[j.currentStatus ?? j.ticketStatus, seatOf(j)].filter(Boolean).join(", ") || undefined} open={() => act.open(j)}><button type="button" className={u.btn} onClick={() => act.cancelled(j)}>Cancelled it</button></Row>)}</ul></Section>}
    {booked.length > 0 && <Section title="Booked" aside={<span>{booked.length}</span>}>
      <div className={`${u.tableBox} ${u.desktopOnly}`}><table className={u.table}><colgroup><col style={{ width: "15%" }} /><col style={{ width: "29%" }} /><col /><col style={{ width: "11%" }} /><col style={{ width: "19%" }} /><col style={{ width: "13%" }} /></colgroup><thead><tr><th scope="col">Date</th><th scope="col">Route</th><th scope="col">Train</th><th scope="col">Leaves</th><th scope="col">Seat</th><th scope="col">PNR</th></tr></thead>
        <tbody>{booked.map(j => { const st = tripState(j, today); return <tr key={j.id}>{cell(j)}<td>{route(j)}</td><td>{j.trainNumber || j.trainName || j.train || "–"}</td><td>{time(j) || "–"}</td><td>{st.tone === "warn" ? <span className={u.pill} data-tone="warn">{st.label}</span> : seatOf(j) || "–"}</td><td>{ticketless(j) && !j.pnr ? <span className={u.acts} style={{ justifyContent: "flex-end" }}><button type="button" className={u.btn} onClick={() => act.attach(j)}>Add ticket</button></span> : j.pnr || "–"}</td></tr>; })}</tbody></table></div>
      <ul className={`${u.group} ${u.phoneOnly}`}>{booked.map(j => { const st = tripState(j, today); return <Row key={j.id} date={j.date} title={route(j)} label={label(j)} sub={[time(j), st.tone === "warn" ? st.label : seatOf(j), ticketless(j) ? "ticket missing" : ""].filter(Boolean).join(", ") || st.label} open={() => act.open(j)}><Dot tone={st.tone} /></Row>; })}</ul>
    </Section>}
    {book.length > 0 && <Section title="To book" aside={<span>{book.length}</span>}>
      <div className={`${u.tableBox} ${u.desktopOnly}`}><table className={u.table}><colgroup><col style={{ width: "15%" }} /><col style={{ width: "29%" }} /><col /><col style={{ width: "15%" }} /><col style={{ width: "16%" }} /></colgroup><thead><tr><th scope="col">Date</th><th scope="col">Route</th><th scope="col">Tatkal opens</th><th scope="col">Days left</th><td /></tr></thead>
        <tbody>{cut("book", book).map(j => { const t = tatkalOpening(j); return <tr key={j.id}>{cell(j)}<td>{route(j)}</td><td>{shortDay(t.day)}, {t.time}</td><td>{left(j)}</td><td><span className={u.acts} style={{ justifyContent: "flex-end" }}><button type="button" className={u.btn} aria-label={`Mark ${route(j)}, ${shortDay(j.date)} booked`} onClick={() => act.booked(j)}>Mark booked</button></span></td></tr>; })}</tbody></table></div>
      <ul className={`${u.group} ${u.phoneOnly}`}>{cut("book", book).map(j => <Row key={j.id} date={j.date} title={route(j)} label={label(j)} sub={`Tatkal ${shortDay(tatkalOpening(j).day)}`} open={() => act.open(j)}><Dot tone="open" /></Row>)}</ul>
      {showAll("book", book.length)}
    </Section>}
    {later.length > 0 && <Section title="Opens later" aside={<span>{laterTotal}</span>}>
      <div className={`${u.tableBox} ${u.desktopOnly}`}><table className={u.table}><colgroup><col style={{ width: "15%" }} /><col style={{ width: "29%" }} /><col /></colgroup><thead><tr><th scope="col">Date</th><th scope="col">Route</th><th scope="col" style={{ textAlign: "left" }}>Booking opens</th></tr></thead>
        <tbody>{cut("later", later).map(j => <tr key={j.id}>{cell(j)}<td>{route(j)}</td><td style={{ textAlign: "left" }}>{opens(j)}</td></tr>)}</tbody></table></div>
      <ul className={`${u.group} ${u.phoneOnly}`}>{cut("later", later).map(j => <Row key={j.id} date={j.date} title={route(j)} label={label(j)} sub={`Opens ${opens(j)}`} open={() => act.open(j)}><Dot tone={undefined} /></Row>)}</ul>
      {showAll("later", laterTotal)}
    </Section>}
    {!rows.length && (q ? <EmptyState art="search" title="No upcoming trips match">{past ? "There are matches in Past." : "Try a station, a date or a PNR."}</EmptyState> : <EmptyState title="No trips yet" action={<button type="button" className={u.btn} data-kind="primary" onClick={() => act.newTrip()}>New trip</button>}>Plan one here, or set up a trip you take often in Plan.</EmptyState>)}
    {past > 0 && <Link className={`${u.link} ${u.more}`} href="/trips?view=past">{past} {past === 1 ? "match" : "matches"} in Past</Link>}
  </>;
}
