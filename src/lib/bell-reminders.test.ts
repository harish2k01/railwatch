import { describe, expect, it } from "vitest";
import { bellActive } from "./current-notifications";
import { EMPTY_PLANNER, type Journey } from "./travel-planner";

const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t", from: "AAA", to: "BBB", date: "2027-01-10", departure: "21:00", train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "booked", pnr: "1234567890", notes: "", ...over });
const lists = { ...EMPTY_PLANNER, checklists: [] };

describe("bell entries for booked trips", () => {
  it("stay while the ticket is waitlisted or RAC, or checklist items are open", () => {
    expect(bellActive(lists, trip({ ticketStatus: "WL" }))).toBe(true);
    expect(bellActive(lists, trip({ ticketStatus: "CNF" }))).toBe(false);
    expect(bellActive(EMPTY_PLANNER, trip({ ticketStatus: "CNF" }))).toBe(true); // default list still open
    expect(bellActive(lists, trip({ status: "needs_booking", ticketStatus: "WL" }))).toBe(false);
  });
});
