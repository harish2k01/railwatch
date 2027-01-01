import { describe, expect, it } from "vitest";
import { countdownAt, countdownText, ignoresQuietHours, reminderJobs, usefulUntil } from "./railwatch-jobs";
import { EMPTY_PLANNER, type Journey } from "./travel-planner";

const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t", from: "AAA", to: "BBB", date: "2027-03-01", departure: "21:00", train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "needs_booking", pnr: "", notes: "", ...over });
const planner = EMPTY_PLANNER;

describe("booking countdown", () => {
  it("is 15 minutes before the window opens, for normal and Tatkal quotas", () => {
    expect(countdownAt(planner, trip())?.toISOString()).toBe("2026-12-31T02:15:00.000Z"); // 07:45 IST, 60 days before
    expect(countdownAt(planner, trip({ bookingType: "tatkal", tatkalClass: "non_ac", trainOriginDate: "2027-03-01" }))?.toISOString()).toBe("2027-02-28T05:15:00.000Z"); // 10:45 IST
  });
  it("is off for booked trips, trips with reminders off, and when turned off in settings", () => {
    expect(countdownAt(planner, trip({ status: "booked" }))).toBeUndefined();
    expect(countdownAt(planner, trip({ reminderOverride: { mode: "off", times: [], clock: { previous_evening: "20:00", morning: "07:00", opening: "07:55" } } }))).toBeUndefined();
    expect(countdownAt({ ...planner, settings: { ...planner.settings, bookingCountdown: false } }, trip())).toBeUndefined();
  });
  it("is planned for push devices with its own text", () => {
    const jobs = reminderJobs({ ...planner, journeys: [trip()] }, new Date("2026-12-20T00:00:00Z"), undefined, ["phone"]).filter(j => j.type === "countdown");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: "PUSH", deviceId: "phone", dueAt: new Date("2026-12-31T02:15:00.000Z") });
    expect(jobs[0].message).toBe("Booking opens in 15 minutes, at 8:00 AM IST, for AAA to BBB on 1 March. Log in to IRCTC now.");
  });
  it("says what is true when it goes out late", () => {
    expect(countdownText(trip(), new Date("2026-12-31T02:22:30Z"))).toContain("Booking opens in 8 minutes, at 8:00 AM IST");
    expect(countdownText(trip(), new Date("2026-12-31T02:29:30Z"))).toContain("opens in 1 minute,");
    expect(countdownText(trip(), new Date("2026-12-31T02:30:00Z"))).toBe("Booking is open now for AAA to BBB on 1 March. Book on IRCTC.");
  });
  it("is not held back by quiet hours, unlike ordinary reminders", () => {
    expect(ignoresQuietHours("countdown")).toBe(true);
    expect(ignoresQuietHours("tatkal")).toBe(true);
    for (const type of ["booking", "cancellation", "pnr", "chart", "checklist"] as const) expect(ignoresQuietHours(type)).toBe(false);
  });
  it("expires when booking opens, and other reminders no later than departure", () => {
    expect(usefulUntil("countdown", trip(), new Date("2026-12-31T02:15:00Z")).toISOString()).toBe("2026-12-31T02:30:00.000Z");
    expect(usefulUntil("countdown", trip(), new Date("2026-12-31T02:40:00Z")).toISOString()).toBe("2026-12-31T03:40:00.000Z");
    expect(usefulUntil("pnr", trip({ departureConfirmed: true }), new Date("2027-03-01T03:30:00Z")).toISOString()).toBe("2027-03-01T15:30:00.000Z");
    expect(usefulUntil("booking", trip(), new Date("2026-12-31T01:30:00Z")).toISOString()).toBe("2026-12-31T13:30:00.000Z");
  });
  it("stops once the window has been open for an hour", () => {
    expect(reminderJobs({ ...planner, journeys: [trip()] }, new Date("2026-12-31T03:30:00Z"), undefined, ["phone"]).some(j => j.type === "countdown")).toBe(false);
  });
});
