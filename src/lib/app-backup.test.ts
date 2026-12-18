import { describe, expect, it } from "vitest";
import { migratePlanner, reconcileJourneyLifecycle } from "./travel-planner";

// A backup shaped like the RailWatch app writes it (kotlinx.serialization: defaults written, nulls left out).
const settings = { reminderTimes: ["previous_evening", "morning", "opening"], reminderClock: { previous_evening: "20:00", morning: "07:00", opening: "07:55" }, cancellationEnabled: true, cancellationTime: "09:00", bookingWindowDays: 60, routineHorizonMode: "months", routineMonthsAhead: 6, routineTicketCount: 26, weekStartsOn: 0, weekendDays: [0, 6], theme: "dark", pnrNudges: true, bookingCountdown: false, checklistNudge: true };
const rule = { id: "r1", name: "Weekly", from: "AAA", to: "BBB", train: "", travelClass: "", windowDays: 60, originOffset: 0, start: "2026-11-02", paused: false, excludedDates: [], weekdays: [2], intervalWeeks: 1, departure: "23:10", returnDeparture: "", returnTrain: "", returnOriginOffset: 0 };
const journey = { id: "a", from: "AAA", to: "BBB", date: "2027-01-10", departure: "21:00", train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "booked", pnr: "1234567890", notes: "",
  currentStatus: "RAC · 1 of 3 cancelled", statusLog: [{ at: "2027-01-01T00:00:00.123456789Z", status: "RAC", detail: "WL 12 → RAC 3" }],
  pnrStatus: { pnr: "1234567890", checkedAt: "2027-01-01T00:00:00.123456789Z", chartStatus: "", passengers: [{ number: 1, booking: "WL 12", current: "RAC 3", coach: "", berth: "" }] },
  oneWay: true, checked: ["ID proof"], checkSkipped: ["Phone charger"], checkExtra: ["Blanket"] };
const checklists = [{ id: "every", name: "Every Trip", items: ["Ticket saved offline", "ID proof"], rule: { kind: "always", values: [] } }, { id: "sl", name: "Sleeper", items: ["Blanket"], rule: { kind: "class", values: ["SL"] } }];
const backup = { version: 1, journeys: [journey], rules: [rule], holidays: [], settings, checklists };

describe("RailWatch app backups", () => {
  it("restore with the app's own fields intact", () => {
    const planner = migratePlanner(backup);
    const j = planner.journeys[0];
    expect(j).toMatchObject({ oneWay: true, checked: ["ID proof"], checkSkipped: ["Phone charger"], checkExtra: ["Blanket"], currentStatus: "RAC · 1 of 3 cancelled" });
    expect(j.statusLog?.[0].detail).toBe("WL 12 → RAC 3");
    expect(planner.checklists).toEqual(checklists);
    expect(planner.settings).toMatchObject({ pnrNudges: true, bookingCountdown: false, checklistNudge: true, whatsappNumber: "" });
  });
  it("fill the nulls the app leaves out of routines", () => {
    const r = migratePlanner(backup).rules[0];
    expect(r).toMatchObject({ end: null, returnAfterDays: null, returnDeparture: "23:10" });
  });
  it("survive a second round trip unchanged", () => {
    const once = migratePlanner(backup);
    expect(migratePlanner(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
});

describe("station repair", () => {
  it("keeps the code from names saved as 'MADURAI JN. - MDU'", () => {
    const planner = migratePlanner({ ...backup, journeys: [{ ...journey, from: "MADURAI JN. - MDU", to: "CHENNAI EGMORE – MS" }] });
    const j = reconcileJourneyLifecycle(planner, "2026-12-18").journeys[0];
    expect([j.from, j.to]).toEqual(["MDU", "MS"]);
  });
});
