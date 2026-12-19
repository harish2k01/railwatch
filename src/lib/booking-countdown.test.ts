import { describe, expect, it } from "vitest";
import { countdownAt, reminderJobs } from "./railwatch-jobs";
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
  it("stops once the window has been open for an hour", () => {
    expect(reminderJobs({ ...planner, journeys: [trip()] }, new Date("2026-12-31T03:30:00Z"), undefined, ["phone"]).some(j => j.type === "countdown")).toBe(false);
  });
});
