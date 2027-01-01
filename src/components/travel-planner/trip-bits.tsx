"use client";
import { useEffect, useState, type ReactNode } from "react";
import { berthLabel, stationLabel } from "@/lib/journey-display";
import { loadStations } from "@/lib/stations";
import { bookingDay, bookingInstant, formatDay, type Journey } from "@/lib/travel-planner";
import { isAcClass } from "@/lib/pnr-status";
import u from "./ui.module.css";

let names: Map<string, string> | undefined;
/** "KANPUR CENTRAL" → "Kanpur Central". */
const readable = (name: string) => name.toLowerCase().replace(/(^|[\s(.\-])[a-z]/g, c => c.toUpperCase());
/** Turns a saved station into its name once the directory has loaded, and its code or text until then. */
export function useStationNames() {
  const [, ready] = useState(Boolean(names));
  useEffect(() => { if (names) return; let live = true; void loadStations().then(all => { names = new Map(all.map(([code, name]) => [code, readable(name)])); if (live) ready(true); }).catch(() => undefined); return () => { live = false; }; }, []);
  return (value: string) => { const label = stationLabel(value).trim(); return names?.get(label.toUpperCase()) ?? label; };
}

export const shortDay = (date: string) => formatDay(date, { weekday: "short", day: "numeric", month: "short" });
export const dayMonth = (date: string) => formatDay(date, { day: "numeric", month: "short" });
/** "08:00", in India's time. */
export const clockIST = (at: Date) => at.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
/** "S4 / 31 Upper". */
export const seatOf = (j: Pick<Journey, "coach" | "seat" | "berth">) => [[j.coach, j.seat].filter(Boolean).join(" / "), berthLabel(j.berth)].filter(Boolean).join(" ");
/** When Tatkal opens for a trip still to book, at the days and times in Settings. */
export function tatkalOpening(j: Journey) { const t = { ...j, bookingType: "tatkal" as const, tatkalClass: j.tatkalClass ?? (isAcClass(j) ? "ac" as const : "non_ac" as const) }; return { day: bookingDay(t), time: clockIST(bookingInstant(t)), at: bookingInstant(t) }; }
/** "13h 15m" when both times are known. */
export function rideLength(j: Journey) {
  if (!j.departureConfirmed || !/^\d{2}:\d{2}$/.test(j.departure) || !j.arrival) return "";
  const start = Date.parse(`${j.date}T${j.departure}:00Z`); let end = Date.parse(`${j.arrivalDate ?? j.date}T${j.arrival}:00Z`);
  if (!j.arrivalDate && end <= start) end += 86_400_000;
  const minutes = (end - start) / 60_000; if (!(minutes > 0 && minutes < 4 * 1440)) return "";
  return [Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h` : "", minutes % 60 ? `${minutes % 60}m` : ""].filter(Boolean).join(" ");
}
/** The date the train arrives: the saved one, or the next day for an overnight ride. */
export const arrivalDay = (j: Journey) => j.arrivalDate ?? (j.arrival && j.arrival < j.departure ? new Date(Date.parse(j.date) + 86_400_000).toISOString().slice(0, 10) : j.date);

export type Tone = "ok" | "warn" | "open" | "cancel" | "off" | undefined;
/** What a trip's state is called, and its colour. */
export function tripState(j: Journey, today: string): { label: string; tone: Tone } {
  switch (j.status) {
    case "booked": return j.ticketStatus === "WL" ? { label: j.currentStatus ?? "Waitlisted", tone: "warn" } : j.ticketStatus === "RAC" ? { label: j.currentStatus ?? "RAC", tone: "warn" } : { label: j.ticketStatus === "CNF" ? "Confirmed" : "Booked", tone: "ok" };
    case "needs_booking": return j.date < today ? { label: "Not booked", tone: undefined } : bookingInstant(j).getTime() <= Date.now() ? { label: "To book", tone: "open" } : { label: "Opens later", tone: undefined };
    case "cancellation_needed": return { label: "To cancel", tone: "cancel" };
    case "cancelled": return { label: "Cancelled", tone: undefined };
    case "skipped": return { label: "Skipped", tone: undefined };
    default: return { label: "Travelled", tone: "ok" };
  }
}

/** One row of a grouped list: day, title, detail, and a dot or actions. */
export function Row({ date, under = "month", title, sub, open, label, current, children }: { date?: string; under?: "month" | "weekday"; title: ReactNode; sub?: ReactNode; open?: () => void; label?: string; current?: boolean; children?: ReactNode }) {
  return <li className={u.row} aria-current={current || undefined}>
    {date && <span className={u.day} aria-hidden="true">{Number(date.slice(-2))}<small>{formatDay(date, under === "month" ? { month: "short" } : { weekday: "short" })}</small></span>}
    <span className={u.text}>{open ? <button type="button" className={u.open} aria-label={label} onClick={open}>{title}</button> : <b>{title}</b>}{sub && <small>{sub}</small>}</span>
    {children && <span className={u.acts}>{children}</span>}
  </li>;
}
export const Dot = ({ tone }: { tone: Tone }) => <span className={u.dot} data-tone={tone} aria-hidden="true" />;
export const Section = ({ title, aside, children, label }: { title: string; aside?: ReactNode; children: ReactNode; label?: string }) => <section className={u.section} aria-label={label ?? title}><div className={u.head}><h2 className={u.h2}>{title}</h2>{aside}</div>{children}</section>;

/** From, to, how long, and both times: shared by the next trip on Today and a trip's own page. */
export function RouteHead({ trip: j }: { trip: Journey }) {
  const name = useStationNames(), from = stationLabel(j.from), to = stationLabel(j.to), ride = rideLength(j);
  const time = j.departureConfirmed ? j.departure : "";
  const end = (code: string) => { const full = name(code); return full.toUpperCase() === code.toUpperCase() ? null : <small>{full}</small>; };
  return <>
    <div className={u.codes}><span className={u.code} data-long={from.length > 5 || undefined}>{from}</span><span className={u.dash} aria-hidden="true" />{ride && <><b>{ride}</b><span className={u.dash} aria-hidden="true" /></>}<span className={u.code} data-long={to.length > 5 || undefined}>{to}</span></div>
    <div className={u.ends}><span>{end(from)}{shortDay(j.date)}{time && <b>{time}</b>}</span><span>{end(to)}{time && j.arrival && <>{shortDay(arrivalDay(j))}<b>{j.arrival}</b></>}</span></div>
  </>;
}
/** The ticket's details that are known. */
export function Facts({ items }: { items: [string, string | undefined][] }) {
  const shown = items.filter((i): i is [string, string] => Boolean(i[1]));
  return shown.length ? <dl className={u.facts}>{shown.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : null;
}
