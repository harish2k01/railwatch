import { describe, expect, it } from "vitest";
import { EMPTY_PLANNER, extendRoutines, saveRule, type Journey, type Rule } from "./travel-planner";

const today = "2026-12-22";
const rule: Rule = { id: "r", name: "Weekly", from: "AAA", to: "BBB", train: "", travelClass: "", windowDays: 60, originOffset: 0, start: "2026-12-01", end: null, paused: false, excludedDates: [], weekdays: [4], intervalWeeks: 1, departure: "21:00", returnAfterDays: null, returnDeparture: "21:00", returnTrain: "", returnOriginOffset: 0 };

describe("routine trips keep what the person chose", () => {
  const planner = saveRule(EMPTY_PLANNER, rule, today), first = planner.journeys[0];
  it("through a routine top-up", () => {
    const chosen: Journey = { ...first, notes: "window", timeOffKept: true, oneWay: true, reminderOverride: { mode: "off", times: [], clock: planner.settings.reminderClock }, bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: first.date, checked: ["ID proof"], checkSkipped: ["Charger"], checkExtra: ["Snacks"] };
    const next = extendRoutines({ ...planner, journeys: [chosen, ...planner.journeys.slice(1)] }, today);
    expect(next.journeys.find(j => j.id === first.id)).toEqual(chosen);
    expect(next.journeys).toHaveLength(planner.journeys.length);
  });
  it("while the routine's own changes still apply", () => {
    const next = saveRule({ ...planner, journeys: [{ ...first, timeOffKept: true }, ...planner.journeys.slice(1)] }, { ...rule, departure: "22:30" }, today);
    expect(next.journeys.find(j => j.id === first.id)).toMatchObject({ departure: "22:30", timeOffKept: true });
  });
  it("and an unchanged planner stays the same object", () => expect(extendRoutines(planner, today)).toBe(planner));
});
