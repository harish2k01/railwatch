import { describe, expect, it } from "vitest";
import { tatkalBackupAt } from "./pnr-status";
import { applyAccountSettings } from "./railwatch-store";
import { publicPolicy } from "./settings";
import { bookingDay, bookingInstant, bookingTimeLabel, defaultTatkalSchedule, EMPTY_PLANNER, scheduledReminders, type Journey } from "./travel-planner";

const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t", from: "AAA", to: "BBB", date: "2027-06-10", departure: "21:00", train: "", travelClass: "3A", windowDays: 60, originOffset: 0, status: "needs_booking", pnr: "", notes: "", ...over });
const policy = (over = {}) => publicPolicy({ weekStartsOn: 0, routineHorizonMode: "months", routineMonthsAhead: 6, routineTicketCount: 26, bookingWindowDays: 60, bookingOpensAt: "08:00", tatkalDaysBefore: 1, tatkalAcAt: "10:00", tatkalNonAcAt: "11:00", remindersEnabled: true, telegramEnabled: true, googleCalendarEnabled: true, ticketUploadsEnabled: true, calendarExportEnabled: true, ...over });
const changed = policy({ bookingWindowDays: 120, bookingOpensAt: "09:30", tatkalDaysBefore: 2, tatkalAcAt: "12:00", tatkalNonAcAt: "13:15" });
const apply = (p: ReturnType<typeof policy>, j: Journey) => applyAccountSettings({ ...EMPTY_PLANNER, journeys: [j] }, p);

describe("IRCTC's booking rules come from Settings", () => {
  it("leave trips untouched while they are the usual ones", () => {
    const planner = apply(policy(), trip());
    expect(planner.settings.bookingRules).toBeUndefined(); expect(planner.journeys[0].bookingRules).toBeUndefined();
    expect(bookingInstant(planner.journeys[0]).toISOString()).toBe("2027-04-11T02:30:00.000Z");
  });
  it("move every booking date and time when they change", () => {
    const normal = apply(changed, trip()).journeys[0], tatkal = apply(changed, trip({ bookingType: "tatkal", tatkalClass: "non_ac" })).journeys[0];
    expect([bookingDay(normal), bookingTimeLabel(normal)]).toEqual(["2027-02-10", "9:30 AM IST"]);
    expect([bookingDay(tatkal), bookingTimeLabel(tatkal)]).toEqual(["2027-06-08", "1:15 PM IST"]);
    expect(tatkalBackupAt(apply(changed, trip({ status: "booked", ticketStatus: "WL" })).journeys[0])?.toISOString()).toBe("2027-06-08T06:15:00.000Z");
  });
  it("go back when the rules do", () => {
    const moved = apply(changed, trip());
    expect(applyAccountSettings(moved, policy()).journeys[0].bookingRules).toBeUndefined();
  });
  it("move reminders left at their usual times, and not ones set by hand", () => {
    const planner = apply(changed, trip()), now = new Date("2027-01-01T00:00:00Z");
    expect(scheduledReminders(planner, planner.journeys[0], now)).toEqual(["2027-02-09T20:00:00+05:30", "2027-02-10T08:30:00+05:30", "2027-02-10T09:25:00+05:30"]);
    const own = { ...planner, settings: { ...planner.settings, bookingSchedule: [{ daysBefore: 0, time: "07:00" }] } };
    expect(scheduledReminders(own, own.journeys[0], now)).toEqual(["2027-02-10T07:00:00+05:30"]);
    expect(defaultTatkalSchedule(undefined)).toEqual([{ daysBefore: 1, time: "20:00" }, { daysBefore: 0, time: "09:30" }, { daysBefore: 0, time: "09:55" }]);
    expect(defaultTatkalSchedule(undefined, "non_ac").slice(1).map(r => r.time)).toEqual(["10:30", "10:55"]);
  });
});
