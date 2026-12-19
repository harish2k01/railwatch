import { describe, expect, it } from "vitest";
import { addTripItem, checklistLeft, checklistNudgeAt, DEFAULT_CHECKLISTS, isOvernight, removeTripItem, ruleLabel, ruleMatches, setChecked, setSkipped, showsChecklist, TICKET_ITEM, tripChecklist, type Checklist } from "./checklists";
import { reminderJobs } from "./railwatch-jobs";
import { EMPTY_PLANNER, migratePlanner, type Journey } from "./travel-planner";

const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t", from: "AAA", to: "BBB", date: "2027-01-10", departure: "21:00", train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "booked", pnr: "", notes: "", ...over });
const lists: Checklist[] = [
  { id: "every", name: "Every Trip", items: [TICKET_ITEM, "ID proof"], rule: { kind: "always", values: [] } },
  { id: "sl", name: "Sleeper", items: ["Blanket", "id proof"], rule: { kind: "class", values: ["sl", "3 E"] } },
  { id: "night", name: "Overnight", items: ["Torch"], rule: { kind: "overnight", values: [] } },
];
const planner = { ...EMPTY_PLANNER, checklists: lists };

describe("checklist rules", () => {
  it("match by class, train, destination, overnight and Tatkal", () => {
    expect(ruleMatches({ kind: "class", values: ["3 E"] }, trip({ travelClass: "3E" }))).toBe(true);
    expect(ruleMatches({ kind: "train", values: ["12345"] }, trip({ trainNumber: "12345" }))).toBe(true);
    expect(ruleMatches({ kind: "train", values: ["12345"] }, trip())).toBe(false);
    expect(ruleMatches({ kind: "to", values: ["bbb"] }, trip())).toBe(true);
    expect(ruleMatches({ kind: "tatkal", values: [] }, trip({ bookingType: "tatkal" }))).toBe(true);
    expect(isOvernight(trip({ arrival: "06:00" }))).toBe(true);
    expect(isOvernight(trip({ departure: "06:00", arrival: "12:00" }))).toBe(false);
    expect(ruleLabel({ kind: "to", values: ["BBB"] })).toBe("To BBB");
  });
  it("group items by list, once each, with This Trip last", () => {
    const groups = tripChecklist(planner, addTripItem(trip({ arrival: "06:00" }), "Snacks"));
    expect(groups.map(g => [g.name, g.items.map(i => i.text)])).toEqual([["Every Trip", [TICKET_ITEM, "ID proof"]], ["Sleeper", ["Blanket"]], ["Overnight", ["Torch"]], ["This Trip", ["Snacks"]]]);
  });
  it("tick the ticket item once a PDF is attached", () => {
    const j = trip({ attachments: [{ id: "f", name: "t.pdf", type: "application/pdf", size: 1, createdAt: "2026-12-01T00:00:00.000Z" }] });
    expect(tripChecklist(planner, j)[0].items[0]).toEqual({ text: TICKET_ITEM, done: true, skipped: false });
  });
  it("track ticked, not needed and one-off items", () => {
    let j = setChecked(trip(), "ID proof", true);
    j = setSkipped(j, "Blanket", true);
    expect(checklistLeft(planner, j)).toEqual([TICKET_ITEM]);
    j = setChecked(j, "Blanket", true);
    expect(j.checkSkipped).toEqual([]);
    j = removeTripItem(addTripItem(j, "Snacks"), "Snacks");
    expect(j.checkExtra).toEqual([]);
  });
  it("use the default list until the lists are edited", () => {
    expect(tripChecklist(EMPTY_PLANNER, trip())[0].name).toBe(DEFAULT_CHECKLISTS[0].name);
  });
  it("show from two days before travel", () => {
    expect(showsChecklist(trip(), "2027-01-08")).toBe(true);
    expect(showsChecklist(trip(), "2027-01-07")).toBe(false);
    expect(showsChecklist(trip({ status: "cancelled" }), "2027-01-09")).toBe(false);
  });
  it("survive a backup round trip", () => {
    const j = setSkipped(setChecked(addTripItem(trip(), "Snacks"), "ID proof", true), "Blanket", true);
    expect(migratePlanner(JSON.parse(JSON.stringify({ ...planner, journeys: [j] })))).toMatchObject({ checklists: lists, journeys: [{ checked: ["ID proof"], checkSkipped: ["Blanket"], checkExtra: ["Snacks"] }] });
  });
});

describe("checklist reminder", () => {
  const now = new Date("2027-01-09T00:00:00Z");
  it("comes at 20:00 the evening before a booked trip with items left", () => {
    expect(checklistNudgeAt(trip())?.toISOString()).toBe("2027-01-09T14:30:00.000Z");
    const jobs = reminderJobs({ ...planner, journeys: [trip()] }, now, undefined, ["phone"]).filter(j => j.type === "checklist");
    expect(jobs).toHaveLength(1);
    expect(jobs[0].message).toBe(`3 items left on your checklist for AAA to BBB tomorrow: ${TICKET_ITEM}, ID proof, Blanket.`);
  });
  it("isn't sent when everything is handled or it's turned off", () => {
    const done = ["ID proof", "Blanket", TICKET_ITEM].reduce((j, i) => setChecked(j, i, true), trip());
    expect(reminderJobs({ ...planner, journeys: [done] }, now, undefined, ["phone"]).some(j => j.type === "checklist")).toBe(false);
    expect(reminderJobs({ ...planner, journeys: [trip()], settings: { ...planner.settings, checklistNudge: false } }, now, undefined, ["phone"]).some(j => j.type === "checklist")).toBe(false);
    expect(reminderJobs({ ...planner, journeys: [trip({ status: "needs_booking" })] }, now, undefined, ["phone"]).some(j => j.type === "checklist")).toBe(false);
  });
});
