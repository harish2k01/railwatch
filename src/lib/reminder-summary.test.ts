import { expect, it } from "vitest";
import { scheduleSummary } from "./reminder-summary";

it("describes reminder times in a few words, earliest first", () => {
  expect(scheduleSummary([{ daysBefore: 0, time: "07:55" }, { daysBefore: 1, time: "20:00" }, { daysBefore: 0, time: "07:00" }])).toBe("Evening before, 07:00, 07:55");
  expect(scheduleSummary([{ daysBefore: 3, time: "09:00" }, { daysBefore: 1, time: "09:00" }])).toBe("3 days before, day before 09:00");
  expect(scheduleSummary([])).toBe("Off");
});
