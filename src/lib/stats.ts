import { effectiveTicketStatus } from "./pnr-status";
import { tripSpend } from "./second-ticket";
import { addDays, daysBetween, weekday, type Journey } from "./travel-planner";

/*
 * Stats › Your Year, ported from the RailWatch app (shared/domain/Stats.kt): trips, time on the train, routes,
 * streaks and records, from data RailWatch already has.
 */

/** A run of successes: the one going on now, and the longest ever. */
export type Streak = { current: number; best: number };

export type YearStats = {
  year: number; trips: number; spent: number; minutes: number; stations: number;
  route?: [string, string]; routeTrips: number; routeTrain?: string; routeClass?: string;
  byMonth: number[];
  tatkal: Streak; tatkalTries: number; tatkalBooked: number;
  windows: Streak; weeks: number;
  confirmedFirst: number; withStatus: number; waitlistCleared: number; waitlisted: number;
  longest?: { from: string; to: string; date: string }; longestMinutes: number;
  earliest?: string; berth?: [string, number];
};

const travelled = new Set<Journey["status"]>(["booked", "completed"]);
const gotTicket = new Set<Journey["status"]>(["booked", "completed", "cancellation_needed", "cancelled"]);

/** Minutes on the train from the ticket's departure and arrival; undefined when the arrival isn't known. */
export function rideMinutes(j: Journey): number | undefined {
  if (!j.arrival || !/^\d{2}:\d{2}$/.test(j.arrival) || !/^\d{2}:\d{2}$/.test(j.departure)) return undefined;
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const days = j.arrivalDate ? daysBetween(j.date, j.arrivalDate) : m(j.arrival) < m(j.departure) ? 1 : 0;
  const minutes = days * 1440 + m(j.arrival) - m(j.departure);
  return minutes >= 1 && minutes <= 4 * 1440 ? minutes : undefined;
}

/**
 * Whether booking worked out for a trip, for streaks: true when a ticket was got (even if later cancelled), false
 * when the trip passed still unbooked, undefined when it doesn't count (skipped, or still to come).
 */
function booked(j: Journey, today: string): boolean | undefined {
  if (gotTicket.has(j.status) && (j.status !== "cancelled" || Boolean(j.pnr))) return true;
  if (j.status === "needs_booking" && j.date < today) return false;
  return undefined;
}

function streak(results: boolean[]): Streak {
  let current = 0, best = 0;
  for (const r of results) { if (r) { current++; best = Math.max(best, current); } else current = 0; }
  return { current, best };
}

/** Monday of the week (as in the app, whose weeks start on Monday). */
const weekStart = (day: string) => addDays(day, -((weekday(day) + 6) % 7));

function mostCommon<T>(list: T[]): T | undefined {
  const counts = new Map<T, number>(); let best: T | undefined, n = 0;
  for (const v of list) { const c = (counts.get(v) ?? 0) + 1; counts.set(v, c); if (c > n) { n = c; best = v; } }
  return best;
}

/** Everything on Your Year for `year`. Streaks run across years, up to today. */
export function yearStats(journeys: Journey[], year: number, today: string): YearStats {
  const y = String(year);
  const trips = journeys.filter(j => j.date.startsWith(y) && j.date <= today && travelled.has(j.status));
  const spent = journeys.filter(j => j.date.startsWith(y) && j.status !== "skipped").reduce((a, j) => a + tripSpend(j), 0);
  const routes = new Map<string, Journey[]>();
  for (const j of trips) { const key = [j.from, j.to].sort().join("|"); routes.set(key, [...(routes.get(key) ?? []), j]); }
  const top = [...routes.entries()].sort((a, b) => b[1].length - a[1].length)[0];
  const ordered = [...journeys].sort((a, b) => (a.date + a.departure).localeCompare(b.date + b.departure));
  const results = (list: Journey[]) => list.map(j => booked(j, today)).filter((r): r is boolean => r !== undefined);
  const tatkalYear = results(ordered.filter(j => j.bookingType === "tatkal" && j.date.startsWith(y)));
  const weeksTravelled = new Set(journeys.filter(j => j.date <= today && travelled.has(j.status)).map(j => weekStart(j.date)));
  let week = weekStart(today); if (!weeksTravelled.has(week)) week = addDays(week, -7);
  let weeks = 0; while (weeksTravelled.has(week)) { weeks++; week = addDays(week, -7); }
  const withStatus = trips.filter(j => j.ticketStatus);
  const waitlisted = trips.filter(j => j.ticketStatus === "WL" || (j.statusLog ?? []).some(e => e.status === "WL"));
  const longest = trips.map(j => ({ j, m: rideMinutes(j) })).filter((x): x is { j: Journey; m: number } => x.m !== undefined).sort((a, b) => b.m - a.m)[0];
  const berths = trips.map(j => j.berth?.trim().toUpperCase() ?? "").filter(b => /[A-Z]/.test(b));
  const berth = mostCommon(berths);
  return {
    year, trips: trips.length, spent, minutes: trips.reduce((a, j) => a + (rideMinutes(j) ?? 0), 0),
    stations: new Set(trips.flatMap(j => [j.from, j.to])).size,
    route: top ? top[0].split("|") as [string, string] : undefined, routeTrips: top?.[1].length ?? 0,
    routeTrain: top ? mostCommon(top[1].flatMap(j => j.trainNumber?.trim() ? [[j.trainNumber.trim(), j.trainName?.trim()].filter(Boolean).join(" ")] : [])) : undefined,
    routeClass: top ? mostCommon(top[1].map(j => j.travelClass).filter(Boolean)) : undefined,
    byMonth: Array.from({ length: 12 }, (_, m) => trips.filter(j => Number(j.date.slice(5, 7)) === m + 1).length),
    tatkal: streak(results(ordered.filter(j => j.bookingType === "tatkal"))), tatkalTries: tatkalYear.length, tatkalBooked: tatkalYear.filter(Boolean).length,
    windows: streak(results(ordered)), weeks,
    confirmedFirst: withStatus.filter(j => j.ticketStatus === "CNF").length, withStatus: withStatus.length,
    waitlistCleared: waitlisted.filter(j => ["CNF", "RAC"].includes(effectiveTicketStatus(j) ?? "")).length, waitlisted: waitlisted.length,
    longest: longest ? { from: longest.j.from, to: longest.j.to, date: longest.j.date } : undefined, longestMinutes: longest?.m ?? 0,
    earliest: trips.map(j => j.departure).filter(d => d.length >= 4).sort()[0],
    berth: berth ? [berth, berths.filter(b => b === berth).length] : undefined,
  };
}

/** Years that have any trip, newest first, always including this one. */
export function statYears(journeys: Journey[], today: string): number[] {
  const now = Number(today.slice(0, 4));
  return [...new Set([...journeys.map(j => Number(j.date.slice(0, 4))).filter(y => y <= now), now])].sort((a, b) => b - a);
}
