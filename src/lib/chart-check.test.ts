import { describe, expect, it } from "vitest";
import { chartCheckAt } from "./railwatch-jobs";
import { chartTime } from "./pnr-status";

const base = { status: "booked", departure: "22:30", date: "2026-12-01", departureConfirmed: true };

describe("chartTime", () => {
  it("is 8 hours before departure for trains leaving after 14:00 or before 05:01", () => {
    expect(chartTime({ date: "2026-12-01", departure: "22:30" })?.toISOString()).toBe("2026-12-01T09:00:00.000Z");
    expect(chartTime({ date: "2026-12-01", departure: "05:00" })?.toISOString()).toBe("2026-11-30T15:30:00.000Z");
    expect(chartTime({ date: "2026-12-01", departure: "14:01" })?.toISOString()).toBe("2026-12-01T00:31:00.000Z");
  });
  it("is 21:00 the evening before for trains leaving between 05:01 and 14:00", () => {
    expect(chartTime({ date: "2026-12-01", departure: "05:01" })?.toISOString()).toBe("2026-11-30T15:30:00.000Z");
    expect(chartTime({ date: "2026-12-01", departure: "14:00" })?.toISOString()).toBe("2026-11-30T15:30:00.000Z");
  });
  it("is unknown without a departure time", () => expect(chartTime({ date: "2026-12-01", departure: "" })).toBeUndefined());
});

describe("chartCheckAt", () => {
  it("is 15 minutes after the chart for RAC and waitlisted tickets", () => {
    expect(chartCheckAt({ ...base, ticketStatus: "RAC" })?.toISOString()).toBe("2026-12-01T09:15:00.000Z");
    expect(chartCheckAt({ ...base, ticketStatus: "WL" })?.toISOString()).toBe("2026-12-01T09:15:00.000Z");
  });
  it("is skipped for confirmed, cancelled, unknown, unbooked or unconfirmed-time journeys", () => {
    expect(chartCheckAt({ ...base, ticketStatus: "CNF" })).toBeUndefined();
    expect(chartCheckAt({ ...base, pnr: "1234567890", pnrStatus: { pnr: "1234567890", checkedAt: "2026-11-30T00:00:00Z", chartStatus: "", passengers: [{ number: 1, booking: "WL 3", current: "CAN", coach: "", berth: "" }] } })).toBeUndefined();
    expect(chartCheckAt({ ...base })).toBeUndefined();
    expect(chartCheckAt({ ...base, ticketStatus: "WL", status: "needs_booking" })).toBeUndefined();
    expect(chartCheckAt({ ...base, ticketStatus: "WL", departureConfirmed: false })).toBeUndefined();
  });
});
