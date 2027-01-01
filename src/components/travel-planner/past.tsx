"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { apiRequest } from "@/lib/client-api";
import { canBookAgain } from "@/lib/book-again";
import { stationLabel } from "@/lib/journey-display";
import { tripSpend } from "@/lib/second-ticket";
import type { YearStats } from "@/lib/stats";
import { formatDay, type Journey } from "@/lib/travel-planner";
import { EmptyState } from "./empty-state";
import { useJourneyPages } from "./journey-pages";
import { Spinner } from "./loader";
import { useSpend } from "./spend";
import type { TripActions } from "./today";
import type { Fresh } from "./trips";
import { dayMonth, Row, Section, tripState, useStationNames } from "./trip-bits";
import u from "./ui.module.css";

const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const hours = (m: number) => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`;
type Year = { years: number[]; stats: YearStats };

/** Past trips by year: totals, each month's trips with fares, how booking went and where the money went. */
export function Past({ today, revision, fresh, act, search, restore, bookAgain }: { today: string; revision: number; fresh: Fresh; act: TripActions; search: string; restore: (j: Journey) => void; bookAgain: (j: Journey) => void }) {
  const name = useStationNames(), q = search.trim(), now = Number(today.slice(0, 4)), [picked, setPicked] = useState<number>(), [data, setData] = useState<Year>(), [error, setError] = useState("");
  useEffect(() => { let live = true; apiRequest<Year>(`/api/railwatch/stats${picked ? `?year=${picked}` : ""}`, { cache: "no-store" }).then(v => { if (live) { setData(v); setError(""); } }).catch(e => { if (live) setError(e instanceof Error ? e.message : "Could not load this year."); }); return () => { live = false; }; }, [picked, revision]);
  // January opens on last year while this one is still empty.
  const auto = !picked && data?.stats.trips === 0 && data.years.length > 1 ? data.years.find(y => y < data.stats.year) : undefined;
  if (auto && picked !== auto) setPicked(auto);
  const year = picked ?? data?.stats.year ?? now, years = data?.years ?? [year], st = data?.stats.year === year ? data.stats : undefined;
  const list = useJourneyPages(new URLSearchParams({ view: "past", range: "all", sort: "recent", q, ...(q ? {} : { from: `${year}-01-01`, ...(year === now ? {} : { to: `${year}-12-31` }) }) }).toString(), revision, Boolean(data));
  const spend = useSpend(today, revision), money = spend.summary(year);
  const rows = (list.data?.pages.all?.items ?? []).map(j => fresh(j, list.data!.revision)), months = [...new Set(rows.map(j => j.date.slice(0, 7)))];
  const row = (j: Journey) => { const over = tripState(j, today), paid = tripSpend(j), done = ["booked", "completed"].includes(j.status);
    return <Row key={j.id} date={j.date} under="weekday" title={`${name(j.from)} → ${name(j.to)}`} label={`Open ${name(j.from)} → ${name(j.to)}, ${dayMonth(j.date)}`} sub={done ? [j.travelClass, j.ticketStatus === "WL" ? "waitlisted" : ""].filter(Boolean).join(", ") || "Travelled" : over.label} open={() => act.open(j)}>
      {paid > 0 && <span className={u.amount}>{inr(paid)}</span>}
      {j.status === "skipped" && j.date >= today || j.archivedAt ? <button type="button" className={u.btn} onClick={() => restore(j)}>Restore</button> : canBookAgain(j, today) && <button type="button" className={`${u.btn} ${u.desktopOnly}`} onClick={() => bookAgain(j)}>Book again</button>}
    </Row>; };
  const at = years.indexOf(year), step = (n: number) => { const y = years[at + n]; if (y) setPicked(y); };
  const record: [string, string, string?][] = st ? [
    ["Booked when it opened", `${st.windows.current} in a row`, `best ${st.windows.best}`],
    ...(st.tatkal.best ? [["Tatkal", `${st.tatkal.current} in a row`, st.tatkalTries ? `${st.tatkalBooked} of ${st.tatkalTries} this year` : `best ${st.tatkal.best}`] as [string, string, string]] : []),
    ...(st.withStatus ? [["Confirmed first time", `${st.confirmedFirst} of ${st.withStatus}`] as [string, string]] : []),
    ...(st.waitlisted ? [["Waitlist cleared", `${st.waitlistCleared} of ${st.waitlisted}`] as [string, string]] : []),
    ...(st.route ? [["Most travelled", `${stationLabel(st.route[0])} ⇄ ${stationLabel(st.route[1])}`, [`${st.routeTrips} ${st.routeTrips === 1 ? "trip" : "trips"}`, st.routeTrain].filter(Boolean).join(", ")] as [string, string, string]] : []),
    ...(st.longest ? [["Longest ride", hours(st.longestMinutes), `${stationLabel(st.longest.from)} → ${stationLabel(st.longest.to)}, ${dayMonth(st.longest.date)}`] as [string, string, string]] : []),
    ...(st.earliest ? [["Earliest start", st.earliest] as [string, string]] : []),
    ...(st.berth ? [["Usual berth", st.berth[0], `${st.berth[1]} ${st.berth[1] === 1 ? "time" : "times"}`] as [string, string, string]] : []),
  ] : [];
  const pairs = (items: [string, string, string?][]) => <dl className={u.group}>{items.map(([k, v, note]) => <div key={k} className={u.pair}><dt>{k}</dt><dd>{v}{note && <small>{note}</small>}</dd></div>)}</dl>;
  return <>
    {(error || list.error) && <p role="alert" className={u.note}>{error || list.error}</p>}
    {!q && <><div className={u.calHead}><h2 className={u.h2}>{year}</h2>{years.length > 1 && <div className={u.acts}><button type="button" className={u.btn} data-kind="icon" aria-label="Earlier year" disabled={at >= years.length - 1} onClick={() => step(1)}><ChevronLeft size={20} aria-hidden="true" /></button><button type="button" className={u.btn} data-kind="icon" aria-label="Later year" disabled={at <= 0} onClick={() => step(-1)}><ChevronRight size={20} aria-hidden="true" /></button></div>}</div>
      {st && <div className={u.stats}><div className={u.stat}><span>Trips</span><b>{st.trips}</b></div><div className={u.stat}><span>On the train</span><b>{st.minutes ? hours(st.minutes) : "–"}</b></div><div className={u.stat}><span>Spent</span><b>{inr(st.spent)}</b></div><div className={u.stat}><span>Weeks in a row</span><b>{st.weeks}</b></div></div>}</>}
    <div className={q ? u.section : u.past}>
      <div className={u.col}>
        {!list.data && !list.error && <p role="status" className={u.note}>Loading trips…</p>}
        {months.map(m => { const spent = money.months[m]; return <Section key={m} title={formatDay(`${m}-01`, { month: "long", ...(q ? { year: "numeric" } : {}) })} aside={!q && spent ? <span>{inr(spent)}</span> : undefined}><ul className={u.group}>{rows.filter(j => j.date.startsWith(m)).map(row)}</ul></Section>; })}
        {list.data?.pages.all?.nextCursor && <button type="button" className={`${u.btn} ${u.more}`} disabled={list.busy} onClick={() => void list.more("all")}>Show more</button>}
        {list.data && !rows.length && <EmptyState art={q ? "search" : "journeys"} title={q ? "No past trips match" : `No past trips in ${year}`}>{q ? "Try a station, a date or a PNR." : "Trips move here once you’ve travelled."}</EmptyState>}
      </div>
      {!q && <div className={u.col}>
        {record.length > 0 && <Section title="Booking record">{pairs(record)}</Section>}
        {money.tickets > 0 && <Section title="Spending">{pairs(money.lines.map(([k, n, note]) => [k, inr(n), note]))}</Section>}
        {spend.reading && <p className={u.note} role="status"><Spinner /> {spend.reading}</p>}
      </div>}
    </div>
  </>;
}
