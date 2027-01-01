import { describe, expect, it } from "vitest";
import { rideMinutes, statYears, yearStats } from "./stats";
import type { Journey } from "./travel-planner";

let n = 0;
const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t" + n++, from: "CNB", to: "NDLS", date: "2026-03-06", departure: "21:40", train: "", travelClass: "3A", windowDays: 60, originOffset: 0, status: "completed", pnr: "1234567890", notes: "", ...over });
const today = "2026-12-19";

describe("Your Year", () => {
  it("counts trips, time, stations and the top route", () => {
    const js = [trip({ arrival: "05:10", trainNumber: "12345", trainName: "Test Express" }), trip({ from: "NDLS", to: "CNB", date: "2026-03-08", departure: "22:00", arrival: "06:30", trainNumber: "12345", trainName: "Test Express" }), trip({ to: "TPJ", date: "2026-07-01" }), trip({ date: "2025-01-01" }), trip({ status: "skipped", date: "2026-04-01" })];
    const s = yearStats(js, 2026, today);
    expect(s).toMatchObject({ trips: 3, minutes: 450 + 510, stations: 3, route: ["CNB", "NDLS"], routeTrips: 2, routeTrain: "12345 Test Express", routeClass: "3A", earliest: "21:40" });
    expect(s.byMonth[2]).toBe(2);
    expect(s.longest).toEqual({ from: "NDLS", to: "CNB", date: "2026-03-08" });
  });
  it("adds up spend less refunds, leaving out skipped trips", () => {
    const s = yearStats([trip({ fare: { total: 1000, refund: 200 } }), trip({ status: "cancelled", fare: { total: 500, refund: 400 } }), trip({ status: "skipped", fare: { total: 900 } })], 2026, today);
    expect(s.spent).toBe(900);
  });
  it("tracks Tatkal and booking-window streaks across years", () => {
    const js = [trip({ date: "2025-12-01", bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2025-12-01" }), trip({ date: "2026-01-05", status: "needs_booking", pnr: "", bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2026-01-05" }), trip({ date: "2026-02-01", bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2026-02-01" }), trip({ date: "2026-03-01", bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2026-03-01" })];
    const s = yearStats(js, 2026, today);
    expect(s.tatkal).toEqual({ current: 2, best: 2 });
    expect([s.tatkalTries, s.tatkalBooked]).toEqual([3, 2]);
    expect(s.windows).toEqual({ current: 2, best: 2 });
  });
  it("counts weeks in a row with a trip, up to this week", () => {
    const js = ["2026-12-15", "2026-12-08", "2026-12-01", "2026-11-17"].map(date => trip({ date }));
    expect(yearStats(js, 2026, today).weeks).toBe(3);
  });
  it("reports confirmed-first, waitlist cleared and the favourite berth", () => {
    const s = yearStats([trip({ ticketStatus: "CNF", berth: "34 LB" }), trip({ ticketStatus: "WL", currentStatus: "CNF", berth: "34 LB" }), trip({ ticketStatus: "WL", currentStatus: "WL 3", berth: "12" })], 2026, today);
    expect(s).toMatchObject({ confirmedFirst: 1, withStatus: 3, waitlistCleared: 1, waitlisted: 2, berth: ["34 LB", 2] });
  });
  it("lists years with trips, newest first, including this one", () => {
    expect(statYears([trip({ date: "2024-05-01" }), trip({ date: "2027-01-01" })], today)).toEqual([2026, 2024]);
  });
  it("reads ride time from overnight and dated arrivals", () => {
    expect(rideMinutes(trip({ arrival: "05:10" }))).toBe(450);
    expect(rideMinutes(trip({ arrival: "05:10", arrivalDate: "2026-03-08" }))).toBe(450 + 1440);
    expect(rideMinutes(trip())).toBeUndefined();
  });
});
