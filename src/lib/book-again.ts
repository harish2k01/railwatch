import { addDays, daysBetween, weekday, type Journey, type Planner } from "./travel-planner";

/*
 * Book Again from a past trip, ported from the RailWatch app (shared/domain/BookAgain.kt).
 */

/**
 * A new trip like `source` on `date`: same route, train, class, times and quota, to book again. Nothing from the old
 * booking comes along (PNR, ticket, berth, statuses, fare, checklist ticks).
 */
export function bookAgain(source: Journey, date: string, id: string, windowDays: number): Journey {
  const shift = daysBetween(source.date, date);
  return {
    id, from: source.from, to: source.to, date, departure: source.departure, departureConfirmed: source.departureConfirmed,
    train: source.train, trainNumber: source.trainNumber, trainName: source.trainName, travelClass: source.travelClass,
    bookingType: source.bookingType, tatkalClass: source.tatkalClass, windowDays, originOffset: source.originOffset,
    trainOriginDate: source.trainOriginDate ? addDays(source.trainOriginDate, shift) : undefined,
    arrival: source.arrival, arrivalDate: source.arrivalDate ? addDays(source.arrivalDate, shift) : undefined,
    reminderOverride: source.reminderOverride, oneWay: source.oneWay,
    status: "needs_booking", pnr: "", notes: "",
  };
}

/** The next two dates on the same weekday as `source`, after today. */
export function bookAgainDates(source: Journey, today: string): string[] {
  const ahead = (weekday(source.date) - weekday(today) + 7) % 7;
  const first = addDays(today, ahead === 0 ? 7 : ahead);
  return [first, addDays(first, 7)];
}

/** The way back after `source`: a trip from its destination to its start within 30 days after, if there was one. */
export function returnOf(planner: Pick<Planner, "journeys">, source: Journey): Journey | undefined {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return planner.journeys.filter(j => j.id !== source.id && same(j.from, source.to) && same(j.to, source.from) && j.date >= source.date && daysBetween(source.date, j.date) <= 30 && j.status !== "skipped")
    .sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** Whether a journey is in the past or finished, so Book Again makes sense for it. */
export function canBookAgain(j: Journey, today: string) {
  return j.date < today || ["completed", "cancelled", "skipped"].includes(j.status);
}
