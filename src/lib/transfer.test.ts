import { describe, expect, it } from "vitest";
import file from "./fixtures/transfer.json";
import { checklistLeft, tripChecklist } from "./checklists";
import { plannerCounts, plannerForFile } from "./planner-file";
import { decodeBackupFiles } from "./ticket-files";
import { bookingDay, bookingTimeLabel, migratePlanner } from "./travel-planner";

// The same file is tested in the Android app (shared/src/jvmTest/resources/transfer.json). Keep the two copies equal.
describe("the export file", () => {
  const planner = migratePlanner(file);
  it("keeps every trip, routine, list and setting", () => {
    const { attachmentFiles, ...plans } = file;
    expect(attachmentFiles).toHaveLength(2);
    expect(planner.journeys).toMatchObject(plans.journeys);
    expect(planner.holidays).toEqual(plans.holidays);
    expect(planner.checklists).toEqual(plans.checklists);
    expect(planner.settings).toMatchObject(plans.settings);
    expect(migratePlanner(JSON.parse(JSON.stringify(planner)))).toEqual(planner);
  });
  it("carries the ticket PDFs", async () => {
    const files = decodeBackupFiles(file, planner);
    expect(files.map(f => f.id)).toEqual(["pdf-1", "pdf-2"]);
    expect(await files[0].blob.text()).toContain("%PDF-");
    expect(() => decodeBackupFiles({ attachmentFiles: [{ id: "other", data: "x" }] }, planner)).toThrow("doesn’t match its trip");
  });
  it("means the same after moving: lists and booking times", () => {
    const [trip, later] = planner.journeys;
    expect(tripChecklist(planner, trip).map(g => g.name)).toEqual(["Every Trip", "Friday Bag", "Home Keys", "Trek", "This Trip"]);
    expect(checklistLeft(planner, later)).toEqual([]);
    expect(bookingDay({ ...trip, bookingType: "tatkal" })).toBe("2027-03-10");
    expect(bookingTimeLabel({ ...trip, bookingType: "tatkal", tatkalClass: "non_ac" })).toBe("11:30 AM IST");
  });
  it("leaves connections out and adds reminders still snoozed", () => {
    const now = new Date("2027-01-01T00:00:00Z"), linked = { ...planner, settings: { ...planner.settings, telegramEnabled: true, telegramChatId: "42", telegramProviderId: "bot" } };
    const out = plannerForFile(linked, [{ journeyId: "two-tickets", until: new Date("2027-01-02T00:00:00Z") }, { journeyId: "snoozed", until: new Date("2026-12-31T00:00:00Z") }], now);
    expect(JSON.stringify(out)).not.toMatch(/"42"|"bot"/);
    expect(out.settings.telegramEnabled).toBe(false);
    expect(out.journeys[0].snoozedUntil).toBe("2027-01-02T00:00:00.000Z");
  });
  it("counts what it holds", () => {
    expect(plannerCounts(planner, "2027-03-13")).toEqual({ trips: 2, upcoming: 1, routines: 1, daysOff: 1, checklists: 5, tickets: 2 });
  });
});
