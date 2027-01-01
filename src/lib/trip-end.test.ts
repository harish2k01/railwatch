import { expect, it } from "vitest";
import { googleEvents } from "./railwatch-google";
import { calendarFile, EMPTY_PLANNER, tripEnd, type Journey } from "./travel-planner";

const trip = (over: Partial<Journey> = {}): Journey => ({ id: "t", from: "AAA", to: "BBB", date: "2027-01-05", departure: "22:15", departureConfirmed: true, train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "booked", pnr: "", notes: "", ...over });

it("ends a trip when it arrives, on the right day", () => {
  expect(tripEnd(trip({ arrival: "11:30" })).toISOString()).toBe("2027-01-06T06:00:00.000Z");
  expect(tripEnd(trip({ departure: "06:00", arrival: "12:30" })).toISOString()).toBe("2027-01-05T07:00:00.000Z");
  expect(tripEnd(trip({ arrival: "23:00", arrivalDate: "2027-01-06" })).toISOString()).toBe("2027-01-06T17:30:00.000Z");
});
it("falls back to an hour when the arrival is unknown or impossible", () => {
  expect(tripEnd(trip()).toISOString()).toBe("2027-01-05T17:45:00.000Z");
  expect(tripEnd(trip({ arrival: "11:30", arrivalDate: "2027-01-01" })).toISOString()).toBe("2027-01-05T17:45:00.000Z");
});
it("uses the arrival in Google Calendar and the calendar file", () => {
  const planner = { ...EMPTY_PLANNER, journeys: [trip({ arrival: "11:30" })] };
  expect(googleEvents(planner)[0].end).toEqual({ dateTime: "2027-01-06T06:00:00.000Z", timeZone: "Asia/Kolkata" });
  expect(calendarFile(planner)).toContain("DTEND:20270106T060000Z");
});
