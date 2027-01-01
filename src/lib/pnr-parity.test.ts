import { describe, expect, it } from "vitest";
import { applyPnrStatus, chartPrepared, isAcClass, partlyCancelled, pnrChange, pnrNudgeTimes, readableStatus, tatkalBackupAt, waitlistedAfterChart, watchesChart, type PnrSnapshot } from "./pnr-status";
import { reminderJobs } from "./railwatch-jobs";
import { EMPTY_PLANNER, type Journey } from "./travel-planner";

const snap = (current: string[], over: Partial<PnrSnapshot> = {}): PnrSnapshot => ({ pnr: "1234567890", checkedAt: "2027-01-05T03:30:00.000Z", chartStatus: "Chart Not Prepared", passengers: current.map((c, i) => ({ number: i + 1, booking: `WL ${12 + i}`, current: c, coach: "", berth: "" })), ...over });
const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t", from: "AAA", to: "BBB", date: "2027-01-10", departure: "21:00", departureConfirmed: true, train: "", travelClass: "3A", windowDays: 60, originOffset: 0, status: "booked", pnr: "1234567890", notes: "", ticketStatus: "WL", ...over });

describe("PNR history", () => {
  it("reads statuses the way people write them", () => {
    expect(readableStatus("WL/12")).toBe("WL 12");
    expect(readableStatus(" RLWL   7 ")).toBe("RLWL 7");
  });
  it("describes what moved, from the booking status on the first check", () => {
    expect(pnrChange(undefined, snap(["RAC 3"]))).toBe("WL 12 → RAC 3");
    expect(pnrChange(snap(["WL 5"]), snap(["WL 5"]))).toBeUndefined();
    expect(pnrChange(snap(["WL 9", "WL 10"]), snap(["RAC 1", "WL 10"]))).toBe("P1 WL 9 → RAC 1");
  });
  it("logs a move within the same status and keeps the detail", () => {
    const first = applyPnrStatus(trip(), snap(["WL 9"]));
    const second = applyPnrStatus(first, snap(["WL 4"], { checkedAt: "2027-01-06T03:30:00.000Z" }));
    expect(second.statusLog?.map(e => [e.status, e.detail])).toEqual([["WL", "WL 12 → WL 9"], ["WL", "WL 9 → WL 4"]]);
  });
  it("flags partly cancelled tickets and summarises the passengers still travelling", () => {
    const s = snap(["CAN", "RAC 4", "RAC 5"]);
    expect(partlyCancelled(s)).toBe("1 of 3 cancelled");
    expect(applyPnrStatus(trip(), s).currentStatus).toBe("RAC · 1 of 3 cancelled");
    expect(partlyCancelled(snap(["CAN"]))).toBeUndefined();
  });
});

describe("chart", () => {
  it("knows when the chart is out", () => {
    expect(chartPrepared(snap(["WL 1"], { chartStatus: "Chart Prepared" }))).toBe(true);
    expect(chartPrepared(snap(["WL 1"]))).toBe(false);
  });
  it("watches the chart for waitlisted or RAC trips until it's out", () => {
    expect(watchesChart(trip())).toBe(true);
    expect(watchesChart(trip({ pnrStatus: snap(["WL 2"], { chartStatus: "Chart Prepared" }) }))).toBe(false);
    expect(watchesChart(trip({ ticketStatus: "CNF" }))).toBe(false);
  });
  it("warns when the chart is out and every travelling passenger is still waitlisted", () => {
    expect(waitlistedAfterChart(trip({ pnrStatus: snap(["WL 2", "CAN"], { chartStatus: "Chart Prepared" }) }))).toBe(true);
    expect(waitlistedAfterChart(trip({ pnrStatus: snap(["RAC 2"], { chartStatus: "Chart Prepared" }) }))).toBe(false);
    expect(waitlistedAfterChart(trip({ pnrStatus: snap(["WL 2"]) }))).toBe(false);
  });
});

describe("PNR nudges and the Tatkal backup", () => {
  it("nudges at 09:00 IST on the five days before travel and the day itself, from today", () => {
    expect(pnrNudgeTimes(trip(), "2027-01-08").map(d => d.toISOString())).toEqual(["2027-01-08T03:30:00.000Z", "2027-01-09T03:30:00.000Z", "2027-01-10T03:30:00.000Z"]);
    expect(pnrNudgeTimes(trip(), "2027-01-01")).toHaveLength(6);
  });
  it("sends no nudge once the train has left", () => {
    const morning = trip({ departure: "06:15" });
    expect(pnrNudgeTimes(morning, "2027-01-09").map(d => d.toISOString())).toEqual(["2027-01-09T03:30:00.000Z"]);
    expect(pnrNudgeTimes({ ...morning, departureConfirmed: false }, "2027-01-10")).toHaveLength(1); // the time is only a guess
    const late = reminderJobs({ ...EMPTY_PLANNER, journeys: [trip({ departure: "09:20" })] }, new Date("2027-01-10T04:00:00Z"), undefined, ["phone"]);
    expect(late.filter(j => j.type === "pnr")).toEqual([]);
  });
  it("doesn't nudge for confirmed, unbooked or PNR-less trips", () => {
    expect(pnrNudgeTimes(trip({ pnrStatus: snap(["CNF B1 12"]) }), "2027-01-08")).toEqual([]);
    expect(pnrNudgeTimes(trip({ status: "needs_booking" }), "2027-01-08")).toEqual([]);
    expect(pnrNudgeTimes(trip({ pnr: "" }), "2027-01-08")).toEqual([]);
  });
  it("reminds 15 minutes before Tatkal opens the day before the train starts", () => {
    expect(tatkalBackupAt(trip())?.toISOString()).toBe("2027-01-09T04:15:00.000Z"); // 3A: 10:00 IST
    expect(tatkalBackupAt(trip({ travelClass: "SL" }))?.toISOString()).toBe("2027-01-09T05:15:00.000Z"); // 11:00 IST
    expect(tatkalBackupAt(trip({ trainOriginDate: "2027-01-09" }))?.toISOString()).toBe("2027-01-08T04:15:00.000Z");
    expect(tatkalBackupAt(trip({ bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2027-01-10" }))).toBeUndefined();
    expect(tatkalBackupAt(trip({ ticketStatus: "CNF" }))).toBeUndefined();
  });
  it("treats sleeper and second sitting as non-AC", () => {
    expect(isAcClass({ travelClass: "SL" })).toBe(false);
    expect(isAcClass({ travelClass: "2 S" })).toBe(false);
    expect(isAcClass({ travelClass: "CC" })).toBe(true);
    expect(isAcClass({ travelClass: "SL", tatkalClass: "ac" })).toBe(true);
  });
});

describe("reminder jobs", () => {
  const now = new Date("2027-01-08T00:00:00.000Z");
  const planner = { ...EMPTY_PLANNER, journeys: [trip()], settings: { ...EMPTY_PLANNER.settings, checklistNudge: false } };
  it("plan PNR, chart and Tatkal reminders by push, not email", () => {
    const jobs = reminderJobs({ ...planner, settings: { ...planner.settings, emailEnabled: true } }, now, "a@example.invalid", ["phone"]);
    expect(jobs.map(j => j.type).sort()).toEqual(["chart", "pnr", "pnr", "pnr", "tatkal"]);
    expect(jobs.every(j => j.kind === "PUSH")).toBe(true);
    expect(jobs.find(j => j.type === "tatkal")?.message).toContain("10:00 IST");
  });
  it("stop when PNR nudges are turned off (the chart check stays)", () => {
    expect(reminderJobs({ ...planner, settings: { ...planner.settings, pnrNudges: false } }, now, undefined, ["phone"]).map(j => j.type)).toEqual(["chart"]);
  });
  it("keep stable identities across planning runs", () => {
    expect(reminderJobs(planner, now, undefined, ["phone"]).map(j => j.key)).toEqual(reminderJobs(planner, new Date(now.getTime() + 60_000), undefined, ["phone"]).map(j => j.key));
  });
});
