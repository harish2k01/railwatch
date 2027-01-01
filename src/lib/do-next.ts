import { effectiveTicketStatus } from "./pnr-status";
import { addDays, bookingDay, type Journey } from "./travel-planner";

/*
 * Do next warnings, ported from the RailWatch app (shared/domain/Views.kt) so Today says the same on both.
 * Every function takes the account's upcoming active journeys, which the dashboard reads in full on the server.
 */

/** Journeys still in play from today: not archived, and planned, booked or waiting to be cancelled. */
export function upcomingActive(journeys: Journey[], today: string) {
  return journeys.filter(j => !j.archivedAt && j.date >= today && ["needs_booking", "booked", "cancellation_needed"].includes(j.status))
    .sort((a, b) => a.date.localeCompare(b.date) || a.departure.localeCompare(b.departure) || a.id.localeCompare(b.id));
}

/** When a trip occupies: departure to arrival (one hour if the arrival isn't known), as epoch milliseconds in IST. */
function span(j: Journey): [number, number] | undefined {
  if (!/^\d{2}:\d{2}$/.test(j.departure)) return undefined;
  const start = Date.parse(`${j.date}T${j.departure}:00+05:30`);
  // The arrival is on its own date, or the next day when it's earlier than the departure (overnight trains).
  const arrivalDay = j.arrivalDate ?? (j.arrival && j.arrival < j.departure ? addDays(j.date, 1) : j.date);
  const end = j.arrival ? Date.parse(`${arrivalDay}T${j.arrival}:00+05:30`) : NaN;
  return [start, end > start ? end : start + 3_600_000];
}

/** Pairs of upcoming booked or planned trips whose travel times overlap, soonest first. */
export function clashes(journeys: Journey[], today: string): [Journey, Journey][] {
  const trips = upcomingActive(journeys, today).filter(j => j.status === "booked" || j.status === "needs_booking")
    .flatMap(j => { const s = span(j); return s ? [{ j, s }] : []; });
  const out: [Journey, Journey][] = [];
  for (let i = 0; i < trips.length; i++) for (let k = i + 1; k < trips.length; k++) {
    if (trips[i].s[0] < trips[k].s[1] && trips[k].s[0] < trips[i].s[1]) out.push([trips[i].j, trips[k].j]);
  }
  return out;
}

/** Booked trips travelling within the booking window with no trip back (B → A) within 30 days after, unless marked one-way. */
export function missingReturns(journeys: Journey[], today: string, windowDays: number): Journey[] {
  const trips = upcomingActive(journeys, today), horizon = addDays(today, windowDays);
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return trips.filter(j => j.status === "booked" && !j.oneWay && j.date <= horizon && !trips.some(r =>
    r.id !== j.id && same(r.from, j.to) && same(r.to, j.from) && r.date >= j.date && r.date <= addDays(j.date, 30)));
}

/** Trips with a second ticket still to cancel. */
export function ticketsToCancel(journeys: Journey[], today: string): Journey[] {
  return journeys.filter(j => !j.archivedAt && j.date >= today && j.otherTickets?.some(t => t.status === "cancellation_needed")).sort((a, b) => a.date.localeCompare(b.date));
}

/** Booked trips still waitlisted or RAC, soonest first. */
export function waitlistedTrips(journeys: Journey[], today: string): Journey[] {
  return upcomingActive(journeys, today).filter(j => j.status === "booked" && ["WL", "RAC"].includes(effectiveTicketStatus(j) ?? ""));
}

/** More open booking windows than this become one "Book N trips" card, as in the app. */
export const BOOK_MANY_AT = 3;

/** Planned trips grouped by when booking opens: open now, this week, later. */
export function plannedGroups(list: Journey[], today: string): { label: string; journeys: Journey[] }[] {
  const week = addDays(today, 7);
  return [
    { label: "Booking open now", journeys: list.filter(j => bookingDay(j) <= today) },
    { label: "Opens this week", journeys: list.filter(j => bookingDay(j) > today && bookingDay(j) <= week) },
    { label: "Opens later", journeys: list.filter(j => bookingDay(j) > week) },
  ].filter(g => g.journeys.length);
}
