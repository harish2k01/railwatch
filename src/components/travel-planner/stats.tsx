"use client";
import { useEffect, useState, type ReactNode } from "react";
import { apiRequest } from "@/lib/client-api";
import { stationLabel } from "@/lib/journey-display";
import type { YearStats } from "@/lib/stats";
import { formatDay } from "@/lib/travel-planner";
import { Spinner } from "./loader";
import s from "./spend.module.css";
import y from "./stats.module.css";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const hours = (m: number) => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`;
const pct = (a: number, b: number) => b ? `${Math.round((a / b) * 100)}%` : "—";

/** Stats, as in the RailWatch app: Your Year (trips, streaks, records) and Spend. */
export function StatsAndSpend({ spend }: { spend: ReactNode }) {
  const [view, setView] = useState<"year" | "spend">("year");
  return <div className={s.page}>
    <div className={s.periods} role="group" aria-label="Stats">{([["year", "Your Year"], ["spend", "Spend"]] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}</div>
    {view === "year" ? <YourYear /> : spend}
  </div>;
}

/** Your Year: worked out on the server from every journey. */
export function YourYear() {
  const [year, setYear] = useState<number>();
  const [data, setData] = useState<{ years: number[]; stats: YearStats }>(), [error, setError] = useState("");
  useEffect(() => { let live = true; apiRequest<{ years: number[]; stats: YearStats }>(`/api/railwatch/stats${year ? `?year=${year}` : ""}`, { cache: "no-store" }).then(v => { if (live) { setData(v); setError(""); } }).catch(e => { if (live) setError(e instanceof Error ? e.message : "Could not load stats."); }); return () => { live = false; }; }, [year]);
  if (error) return <p className={s.note}>{error}</p>;
  if (!data) return <p className={s.muted}><Spinner /> Loading your year…</p>;
  return <YearView years={data.years} stats={data.stats} choose={setYear} />;
}

/** The Your Year cards for one year. */
export function YearView({ years, stats: st, choose }: { years: number[]; stats: YearStats; choose: (year: number) => void }) {
  const max = Math.max(1, ...st.byMonth);
  return <>
    {years.length > 1 && <div className={s.periods} role="group" aria-label="Year">{years.map(v => <button key={v} type="button" aria-pressed={v === st.year} onClick={() => choose(v)}>{v}</button>)}</div>}
    <div className={s.stats}>
      <div className={s.stat}><span>Trips in {st.year}</span><b>{st.trips}</b><small>{st.stations} {st.stations === 1 ? "station" : "stations"}</small></div>
      <div className={s.stat}><span>On the train</span><b>{st.minutes ? hours(st.minutes) : "—"}</b><small>From tickets with an arrival time</small></div>
      <div className={s.stat}><span>Spent</span><b>{inr(st.spent)}</b><small>Fares less refunds</small></div>
      <div className={s.stat}><span>Weeks in a row</span><b>{st.weeks}</b><small>With at least one trip</small></div>
    </div>
    {st.trips > 0 && <section className={y.card} aria-labelledby="stats-months"><h2 id="stats-months">Trips by month</h2>
      <div className={y.bars} role="img" aria-label={st.byMonth.map((n, i) => `${formatDay(`${st.year}-${String(i + 1).padStart(2, "0")}-01`, { month: "long" })} ${n}`).join(", ")}>{st.byMonth.map((n, i) => <div key={i} className={y.bar}><span style={{ height: `${(n / max) * 100}%` }} data-empty={n === 0 || undefined} /><small>{MONTHS[i]}</small></div>)}</div>
    </section>}
    {st.route && <section className={y.card} aria-labelledby="stats-route"><h2 id="stats-route">Your route</h2>
      <p className={y.big}>{stationLabel(st.route[0])} ⇄ {stationLabel(st.route[1])}</p>
      <p className={s.muted}>{st.routeTrips} {st.routeTrips === 1 ? "trip" : "trips"}{st.routeTrain ? ` · mostly ${st.routeTrain}` : ""}{st.routeClass ? ` · ${st.routeClass}` : ""}</p>
    </section>}
    <section className={y.card} aria-labelledby="stats-streaks"><h2 id="stats-streaks">Streaks</h2>
      <dl className={y.list}>
        <div><dt>Booked when the window opened</dt><dd>{st.windows.current} in a row <small>best {st.windows.best}</small></dd></div>
        <div><dt>Tatkal</dt><dd>{st.tatkal.best ? <>{st.tatkal.current} in a row <small>best {st.tatkal.best}{st.tatkalTries ? ` · ${st.tatkalBooked} of ${st.tatkalTries} this year` : ""}</small></> : "None yet"}</dd></div>
        <div><dt>Confirmed first time</dt><dd>{pct(st.confirmedFirst, st.withStatus)} <small>{st.confirmedFirst} of {st.withStatus} with a ticket status</small></dd></div>
        <div><dt>Waitlist cleared</dt><dd>{pct(st.waitlistCleared, st.waitlisted)} <small>{st.waitlistCleared} of {st.waitlisted} waitlisted</small></dd></div>
      </dl>
    </section>
    {(st.longest || st.earliest || st.berth) && <section className={y.card} aria-labelledby="stats-records"><h2 id="stats-records">Records</h2>
      <dl className={y.list}>
        {st.longest && <div><dt>Longest ride</dt><dd>{hours(st.longestMinutes)} <small>{stationLabel(st.longest.from)} → {stationLabel(st.longest.to)}, {formatDay(st.longest.date, { day: "numeric", month: "short" })}</small></dd></div>}
        {st.earliest && <div><dt>Earliest departure</dt><dd>{st.earliest} IST</dd></div>}
        {st.berth && <div><dt>Favourite berth</dt><dd>{st.berth[0]} <small>{st.berth[1]} {st.berth[1] === 1 ? "time" : "times"}</small></dd></div>}
      </dl>
    </section>}
    {st.trips === 0 && <p className={s.muted}>No trips travelled in {st.year} yet. Completed and booked trips count here.</p>}
  </>;
}
