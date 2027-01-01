import { describe, expect, it } from "vitest";
import { clashes, missingReturns, plannedGroups, upcomingActive, waitlistedTrips } from "./do-next";
import type { Journey } from "./travel-planner";

const trip = (id: string, over: Partial<Journey> = {}): Journey => ({ id, from: "AAA", to: "BBB", date: "2027-01-10", departure: "21:00", train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "booked", pnr: "", notes: "", ...over });
const today = "2027-01-01";

describe("clashes", () => {
  it("finds trips whose times overlap, using the arrival when known", () => {
    const a = trip("a", { arrival: "07:00" }), b = trip("b", { date: "2027-01-11", departure: "06:00", from: "BBB", to: "CCC" });
    expect(clashes([a, b], today).map(([x, y]) => [x.id, y.id])).toEqual([["a", "b"]]);
  });
  it("gives a trip without an arrival one hour", () => {
    expect(clashes([trip("a"), trip("b", { departure: "21:59" })], today)).toHaveLength(1);
    expect(clashes([trip("a"), trip("b", { departure: "22:00" })], today)).toHaveLength(0);
  });
  it("ignores cancelled, skipped, past and archived trips", () => {
    for (const other of [{ status: "skipped" as const }, { status: "cancellation_needed" as const }, { date: "2026-12-31" }, { archivedAt: "2026-12-30" }])
      expect(clashes([trip("a"), trip("b", other)], today)).toHaveLength(0);
  });
});

describe("missing returns", () => {
  it("flags a booked trip with no way back within 30 days", () => {
    expect(missingReturns([trip("a")], today, 60).map(j => j.id)).toEqual(["a"]);
    expect(missingReturns([trip("a"), trip("r", { from: "bbb", to: "AAA", date: "2027-02-09", status: "needs_booking" })], today, 60)).toEqual([]);
    expect(missingReturns([trip("a"), trip("r", { from: "BBB", to: "AAA", date: "2027-02-10", status: "needs_booking" })], today, 60).map(j => j.id)).toEqual(["a"]);
  });
  it("skips one-way, unbooked and far-off trips", () => {
    expect(missingReturns([trip("a", { oneWay: true }), trip("b", { status: "needs_booking" }), trip("c", { date: "2027-03-03" })], today, 60)).toEqual([]);
  });
});

describe("waitlisted trips and planned groups", () => {
  it("lists booked WL and RAC trips", () => {
    expect(waitlistedTrips([trip("a", { ticketStatus: "WL" }), trip("b", { ticketStatus: "CNF" }), trip("c", { ticketStatus: "RAC", status: "needs_booking" })], today).map(j => j.id)).toEqual(["a"]);
  });
  it("groups planned trips by when booking opens", () => {
    const list = [trip("now", { status: "needs_booking", date: "2027-02-20" }), trip("week", { status: "needs_booking", date: "2027-03-05" }), trip("later", { status: "needs_booking", date: "2027-04-01" })];
    expect(plannedGroups(list, today).map(g => [g.label, g.journeys.map(j => j.id)])).toEqual([["Booking open now", ["now"]], ["Opens this week", ["week"]], ["Opens later", ["later"]]]);
  });
  it("orders upcoming trips by date and departure", () => {
    expect(upcomingActive([trip("b", { departure: "22:00" }), trip("a"), trip("c", { date: "2027-01-09" })], today).map(j => j.id)).toEqual(["c", "a", "b"]);
  });
});
