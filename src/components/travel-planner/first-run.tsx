"use client";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { addDays, bookingDay, formatDay, ruleSchema, todayIST, weekday, type Planner, type Rule } from "@/lib/travel-planner";
import { RailWatchMark } from "@/components/railwatch-mark";
import { Field } from "./form-ui";
import { StationInput } from "./station-input";
import s from "./first-run.module.css";
import u from "./ui.module.css";

const KEY = "railwatch:first-run-dismissed";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const noop = () => () => {};
/** Reads a per-browser flag; storage can be unavailable (private mode), so failures mean "not dismissed". */
const readDismissed = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const dismiss = () => { try { localStorage.setItem(KEY, "1"); } catch { /* per-browser only */ } };

/** First journey date on or after today that falls on one of the weekdays. */
function nextOn(days: number[], today: string) { for (let i = 0; i < 14; i++) { const d = addDays(today, i); if (days.includes(weekday(d))) return d; } return ""; }

/** A weekly routine as the regular-trip step creates it. */
function weekly(planner: Planner, from: string, to: string, days: number[], name: string, start: string, linkedRuleId?: string): Rule {
  return ruleSchema.parse({ id: crypto.randomUUID(), name, from, to, start, end: null, weekdays: days, intervalWeeks: 1, recurrence: { frequency: "weekly", interval: 1, monthlyPattern: "date", dayOfMonth: Number(start.slice(-2)), ordinal: 1, weekday: weekday(start) }, timePreference: "any", departure: "20:00", train: "", travelClass: "", windowDays: planner.settings.bookingWindowDays, originOffset: 0, returnAfterDays: null, returnDeparture: "20:00", returnTrain: "", returnOriginOffset: 0, linkedRuleId, excludedDates: [], paused: false });
}

/**
 * The first screen of an empty RailWatch: one regular trip, or a file to restore. Skipping is remembered in this
 * browser; automated browsers don't see it unless asked, so scripted checks start on Today.
 */
export function FirstRun({ planner, empty, saveRule, restore }: { planner: Planner; empty: boolean; saveRule: (rule: Rule) => Promise<boolean>; restore: (file: File) => void }) {
  const dismissed = useSyncExternalStore(noop, readDismissed, () => true);
  const automated = useSyncExternalStore(noop, () => Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver) && !location.search.includes("welcome"), () => true);
  const [closed, setClosed] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [going, setGoing] = useState<number[]>([]), [back, setBack] = useState<number[]>([]);
  if (closed || !empty || dismissed || automated) return null;
  const close = () => { dismiss(); setClosed(true); };
  const today = todayIST(), first = nextOn(going.length ? going : back, today), rules = planner.settings.bookingRules;
  const opens = first && bookingDay({ date: first, windowDays: planner.settings.bookingWindowDays, originOffset: 0, bookingRules: rules });
  const label = (d: string) => formatDay(d, { weekday: "short", day: "numeric", month: "short" });
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    const a = from.trim(), b = to.trim();
    if (!a || !b || a.toLowerCase() === b.toLowerCase()) { setError("Choose two different stations."); return; }
    if (!going.length && !back.length) { setError("Pick at least one day."); return; }
    setBusy(true); setError("");
    try {
      const out = going.length ? weekly(planner, a, b, going, `${a} → ${b}`, today) : undefined;
      if (out && !(await saveRule(out))) return;
      if (back.length && !(await saveRule(weekly(planner, b, a, back, `${b} → ${a}`, today, out?.id)))) return;
      close();
    } catch { setError("Check the stations and days."); } finally { setBusy(false); }
  }
  const days = (title: string, value: number[], set: (v: number[]) => void) => <fieldset className={s.days}><legend>{title}</legend><div>{ORDER.map(d => <button key={d} type="button" aria-pressed={value.includes(d)} onClick={() => set(value.includes(d) ? value.filter(x => x !== d) : [...value, d])}>{DAYS[d]}</button>)}</div></fieldset>;
  return <div className={s.screen} role="dialog" aria-modal="true" aria-labelledby="first-run-title">
    <form className={s.inner} onSubmit={e => void submit(e)}>
      <span className={u.mark}><RailWatchMark size={20} /></span>
      <div><h1 id="first-run-title">Where do you travel regularly?</h1><p>RailWatch plans each trip and reminds you before booking opens.</p></div>
      <div className={s.route}><Field label="From"><StationInput recent={[]} name="from" value={from} onChange={e => setFrom(e.target.value)} maxLength={80} placeholder="Station or city" /></Field><Field label="To"><StationInput recent={[]} name="to" value={to} onChange={e => setTo(e.target.value)} maxLength={80} placeholder="Station or city" /></Field></div>
      {days("I go on", going, setGoing)}
      {days("I come back on", back, setBack)}
      <p className={s.first}>{first && opens ? <>First trip <b>{label(first)}</b>. {opens <= today ? "Its booking is already open." : <>Booking opens <b>{label(opens)}</b>.</>}</> : ""}</p>
      {error && <p role="alert" className={u.warnText}>{error}</p>}
      <div className={s.end}><button className={u.btn} data-kind="primary" disabled={busy}>{busy ? "Planning…" : "Plan these trips"}</button>
        <div><label className={u.link}>Restore from a file<input type="file" accept="application/json,.json" className={u.srOnly} onChange={e => { const f = e.target.files?.[0]; if (f) { setClosed(true); restore(f); } e.target.value = ""; }} /></label><button type="button" className={u.link} onClick={close}>Skip for now</button></div></div>
    </form>
  </div>;
}
