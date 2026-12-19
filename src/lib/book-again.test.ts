import { describe, expect, it } from "vitest";
import { bookAgain, bookAgainDates, canBookAgain, returnOf } from "./book-again";
import { journeySchema, type Journey } from "./travel-planner";

const past = (over: Partial<Journey> = {}): Journey => ({ id: "old", from: "AAA", to: "BBB", date: "2026-11-06", departure: "21:40", departureConfirmed: true, train: "12345 Test Express", trainNumber: "12345", trainName: "Test Express", travelClass: "3A", windowDays: 60, originOffset: 0, status: "completed", pnr: "1234567890", notes: "window seat", coach: "B2", berth: "34 LB", ticketStatus: "CNF", fare: { total: 1200 }, arrival: "05:10", arrivalDate: "2026-11-07", attachments: [{ id: "f", name: "t.pdf", type: "application/pdf", size: 10, createdAt: "2026-10-01T00:00:00.000Z" }], checked: ["ID proof"], ...over });

describe("Book Again", () => {
  it("copies the route, train, class and times, and nothing from the old booking", () => {
    const j = bookAgain(past(), "2027-01-08", "new", 60);
    expect(j).toMatchObject({ id: "new", from: "AAA", to: "BBB", date: "2027-01-08", departure: "21:40", trainNumber: "12345", travelClass: "3A", arrival: "05:10", arrivalDate: "2027-01-09", status: "needs_booking", pnr: "", notes: "" });
    for (const k of ["coach", "berth", "ticketStatus", "fare", "attachments", "checked", "pnrStatus", "statusLog", "completedAt"]) expect(j).not.toHaveProperty(k, expect.anything());
    expect(journeySchema.safeParse(j).success).toBe(true);
  });
  it("moves a Tatkal train's starting date with the trip", () => {
    const j = bookAgain(past({ bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2026-11-05" }), "2027-01-08", "new", 60);
    expect(j.trainOriginDate).toBe("2027-01-07");
    expect(journeySchema.safeParse(j).success).toBe(true);
  });
  it("suggests the next two dates on the same weekday", () => {
    expect(bookAgainDates(past(), "2026-12-19")).toEqual(["2026-12-25", "2027-01-01"]); // Fridays
    expect(bookAgainDates(past(), "2026-12-25")).toEqual(["2027-01-01", "2027-01-08"]);
  });
  it("finds the way back within 30 days", () => {
    const back = past({ id: "back", from: "bbb", to: "AAA", date: "2026-11-08" });
    expect(returnOf({ journeys: [past(), back, past({ id: "far", from: "BBB", to: "AAA", date: "2026-12-07" })] }, past())?.id).toBe("back");
    expect(returnOf({ journeys: [past(), past({ id: "s", from: "BBB", to: "AAA", date: "2026-11-08", status: "skipped" })] }, past())).toBeUndefined();
  });
  it("is offered for past or finished trips", () => {
    expect(canBookAgain(past(), "2026-12-19")).toBe(true);
    expect(canBookAgain(past({ status: "needs_booking", date: "2027-01-01" }), "2026-12-19")).toBe(false);
    expect(canBookAgain(past({ status: "cancelled", date: "2027-01-01" }), "2026-12-19")).toBe(true);
  });
});
