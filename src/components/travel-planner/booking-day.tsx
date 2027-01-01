"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { bookingDay, bookingInstant, formatDay, type Journey } from "@/lib/travel-planner";
import { stationLabel } from "@/lib/journey-display";
import { useStationNames } from "./trip-bits";
import u from "./ui.module.css";
import b from "./booking-day.module.css";

const NORMAL_ITEMS = ["Signed in to IRCTC", "Passenger list ready", "Payment ready"];
// Tatkal sells out in minutes: be logged in early, with passengers and payment ready to go.
const TATKAL_ITEMS = ["Signed in to IRCTC 5 minutes early", "Passenger list ready, with ID", "UPI or IRCTC eWallet ready", "Boarding station noted", "A second train in mind"];
const key = (id: string) => `railwatch:booking-checklist:${id}`;
/** Reads the per-device checklist; storage may be unavailable, which leaves every item unticked. */
const readChecklist = (id: string): boolean[] => { try { const v = JSON.parse(localStorage.getItem(key(id)) ?? "[]"); return Array.isArray(v) ? v.map(Boolean) : []; } catch { return []; } };
const noop = () => () => {};
const ist = (d: Date) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(d);

/** Time left until booking opens: MM:SS under an hour, otherwise HH:MM:SS; null once open. */
export function countdown(ms: number) { if (ms <= 0) return null; const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60; return (h ? [h, m, sec] : [m, sec]).map((n) => String(n).padStart(2, "0")).join(":"); }

/** The morning booking opens: a countdown, what to book, what to have ready, and how it went. */
export function BookingDay({ journey: j, routine, booked, addTicket, retryTatkal, skip }: { journey: Journey; routine?: string; booked: (status: "CNF" | "RAC" | "WL") => void; addTicket?: (files: File[]) => void; retryTatkal?: () => void; skip: () => void }) {
  const opens = bookingInstant(j), [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const stored = useSyncExternalStore(noop, () => JSON.stringify(readChecklist(j.id)), () => "[]");
  const [checks, setChecks] = useState<boolean[] | null>(null);
  const ticked = checks ?? (JSON.parse(stored) as boolean[]), tatkalTrip = j.bookingType === "tatkal", items = tatkalTrip ? TATKAL_ITEMS : NORMAL_ITEMS;
  const toggle = (i: number) => { const next = items.map((_, k) => k === i ? !ticked[k] : Boolean(ticked[k])); setChecks(next); try { localStorage.setItem(key(j.id), JSON.stringify(next)); } catch { /* device only */ } };
  const ms = opens.getTime() - now, left = countdown(ms), far = ms > 86400000, name = useStationNames();
  // The Tatkal opening for the same trip: the days and times in Settings.
  const tatkal = { ...j, bookingType: "tatkal" as const, tatkalClass: j.tatkalClass ?? (["SL", "2S"].includes(j.travelClass) ? "non_ac" as const : "ac" as const), trainOriginDate: j.trainOriginDate ?? j.date };
  const facts = [["Train", [j.trainNumber, j.trainName || j.train].filter(Boolean).join(" ")], ["Class", j.travelClass], ["Leaves", j.departureConfirmed ? j.departure : ""], ["Quota", tatkalTrip ? `Tatkal, ${j.tatkalClass === "non_ac" ? "non-AC" : "AC"}` : "General"], ["Regular trip", routine ?? ""]].filter(([, v]) => v);
  return <div className={b.day}>
    <div className={u.col}>
      <section className={b.hero} aria-label="Booking opens">
        <span>{left ? `${tatkalTrip ? "Tatkal" : "Booking"} opens ${far ? `${formatDay(bookingDay(j), { weekday: "short", day: "numeric", month: "short" })} ` : ""}at ${ist(opens)}` : `${tatkalTrip ? "Tatkal" : "Booking"} opened at ${ist(opens)}`}</span>
        <b className={b.timer} role="timer" aria-live="off">{left ? far ? `${Math.ceil(ms / 86400000)} days` : left : "Open now"}</b>
        <div><h3>{name(j.from) || stationLabel(j.from)} → {name(j.to) || stationLabel(j.to)}</h3><p>{formatDay(j.date, { weekday: "long", day: "numeric", month: "long" })}</p></div>
        <a className={u.btn} data-kind="primary" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Open IRCTC</a>
      </section>
      <section className={u.section} aria-labelledby="booking-outcome"><h3 id="booking-outcome" className={u.h2}>How did it go?</h3>
        <div className={b.pills}>{([["CNF", "Confirmed"], ["RAC", "RAC"], ["WL", "Waitlisted"]] as const).map(([v, label]) => <button key={v} type="button" className={u.btn} onClick={() => booked(v)}>{label}</button>)}
          {retryTatkal && !tatkalTrip && <button type="button" className={u.btn} onClick={retryTatkal}>Try Tatkal</button>}
          {addTicket && <label className={u.btn}>Add ticket PDF<input type="file" accept="application/pdf" className={u.srOnly} onChange={e => { const files = [...e.target.files ?? []]; if (files.length) addTicket(files); e.target.value = ""; }} /></label>}
          <button type="button" className={u.btn} data-kind="quiet" onClick={skip}>Skip this trip</button></div>
      </section>
    </div>
    <div className={u.col}>
      <section className={u.section} aria-labelledby="booking-what"><h3 id="booking-what" className={u.h2}>What to book</h3><dl className={b.facts}>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
      <section className={u.section} aria-labelledby="booking-ready"><h3 id="booking-ready" className={u.h2}>Get ready</h3><div className={b.checks}>{items.map((label, i) => <label key={label}><input type="checkbox" checked={Boolean(ticked[i])} onChange={() => toggle(i)} /><span>{label}</span></label>)}</div></section>
      {retryTatkal && !tatkalTrip && <section className={u.section} aria-labelledby="booking-miss"><h3 id="booking-miss" className={u.h2}>If you miss it</h3><div className={b.miss}><b>Tatkal opens</b><small>{formatDay(bookingDay(tatkal), { weekday: "short", day: "numeric", month: "short" })}, {ist(bookingInstant(tatkal))}</small></div></section>}
    </div>
  </div>;
}
