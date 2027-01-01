import { describe, expect, it } from "vitest";
import { EMPTY_PLANNER, extendRoutines, removeRule, saveRule, type Rule } from "./travel-planner";

const rule: Rule = { id: "r", name: "Weekly", from: "AAA", to: "BBB", train: "", travelClass: "", windowDays: 60, originOffset: 0, start: "2027-01-01", end: null, paused: false, excludedDates: [], weekdays: [5], intervalWeeks: 1, departure: "21:00", returnAfterDays: 2, returnDeparture: "20:00", returnTrain: "", returnOriginOffset: 0 };

describe("the way back of a regular trip", () => {
  const friday = saveRule(EMPTY_PLANNER, rule, "2027-01-01"), saturday = extendRoutines(friday, "2027-01-02");
  const ids = (p: typeof friday) => p.journeys.map(j => j.id);
  it("stays after the outbound date has passed, without doubling later ones", () => {
    expect(ids(saturday)).toContain("r:2027-01-01:return");
    expect(new Set(ids(saturday)).size).toBe(saturday.journeys.length);
    expect(extendRoutines(saturday, "2027-01-02")).toBe(saturday);
  });
  it("stays when the regular trip moves to another day", () => expect(ids(saveRule(saturday, { ...rule, weekdays: [4] }, "2027-01-02"))).toContain("r:2027-01-01:return"));
  it("goes with the regular trip when that is removed", () => expect(ids(removeRule(saturday, "r", "2027-01-02"))).not.toContain("r:2027-01-01:return"));
});
