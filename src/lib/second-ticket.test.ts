import { describe, expect, it } from "vitest";
import { addTicket, isSecondTicket, mainFiles, markOtherTicket, removeOtherTicket, travelOnOther, tripSpend, withOtherTickets } from "./second-ticket";
import { matchTicket } from "./ticket-match";
import { ticketsToCancel } from "./do-next";
import { reminderJobs } from "./railwatch-jobs";
import { EMPTY_PLANNER, journeySchema, type Journey } from "./travel-planner";

const pdf = (id: string) => ({ id, name: `${id}.pdf`, type: "application/pdf" as const, size: 10, createdAt: "2026-12-01T00:00:00.000Z" });
const trip = (over: Partial<Journey> = {}): Journey => journeySchema.parse({ id: "t", from: "AAA", to: "BBB", date: "2027-01-10", departure: "21:00", train: "", travelClass: "SL", windowDays: 60, originOffset: 0, status: "booked", pnr: "1234567890", ticketStatus: "WL", currentStatus: "WL 12", coach: "S1", fare: { total: 500 }, attachments: [pdf("one")], notes: "", ...over });
const tatkal = { pnr: "1234567891", travelClass: "3A", ticketStatus: "CNF" as const, coach: "B2", seat: "41", fare: { total: 1500 } };

describe("two tickets for one trip", () => {
  it("shows the confirmed ticket and keeps the waitlisted one to cancel", () => {
    const j = addTicket(trip(), tatkal, pdf("two"));
    expect(j).toMatchObject({ status: "booked", pnr: "1234567891", ticketStatus: "CNF", coach: "B2", seat: "41", travelClass: "3A", fare: { total: 1500 } });
    expect(j.currentStatus).toBeUndefined();
    expect(j.otherTickets).toMatchObject([{ pnr: "1234567890", status: "cancellation_needed", ticketStatus: "WL", currentStatus: "WL 12", files: ["one"] }]);
    expect(mainFiles(j).map(f => f.id)).toEqual(["two"]);
    expect(journeySchema.parse(j).otherTickets).toHaveLength(1);
  });
  it("never replaces a confirmed ticket with another one", () => {
    const j = addTicket(trip({ ticketStatus: "CNF", currentStatus: undefined }), tatkal, pdf("two"));
    expect(j).toMatchObject({ pnr: "1234567890", coach: "S1", travelClass: "SL" });
    expect(j.otherTickets).toMatchObject([{ pnr: "1234567891", coach: "B2", files: ["two"] }]);
    expect(mainFiles(j).map(f => f.id)).toEqual(["one"]);
  });
  it("updates the same ticket, and fills a planned trip", () => {
    const same = addTicket(trip(), { pnr: "1234567890", ticketStatus: "CNF" }, pdf("new"));
    expect(same.otherTickets).toBeUndefined(); expect(same.ticketStatus).toBe("CNF"); expect(same.coach).toBe("S1");
    const both = addTicket(addTicket(trip(), tatkal, pdf("two")), { pnr: "1234567890" }, pdf("again"));
    expect(both.pnr).toBe("1234567891"); expect(both.otherTickets![0].files).toEqual(["one", "again"]);
    expect(addTicket(trip({ status: "needs_booking", pnr: "", ticketStatus: undefined }), tatkal, pdf("two"))).toMatchObject({ status: "booked", pnr: "1234567891" });
    expect(isSecondTicket(trip(), {})).toBe(false);
  });
  it("can travel on the other one, mark it and take it off", () => {
    const j = addTicket(trip(), tatkal, pdf("two")), back = travelOnOther(j, j.otherTickets![0].id);
    expect(back).toMatchObject({ pnr: "1234567890", ticketStatus: "WL", coach: "S1", otherTickets: [{ pnr: "1234567891", status: "cancellation_needed", files: ["two"] }] });
    const done = markOtherTicket(j, j.otherTickets![0].id, "cancelled");
    expect(ticketsToCancel([j], "2027-01-01")).toHaveLength(1); expect(ticketsToCancel([done], "2027-01-01")).toHaveLength(0);
    expect(removeOtherTicket(j, j.otherTickets![0].id).otherTickets).toBeUndefined();
    expect(removeOtherTicket(j, j.otherTickets![0].id).attachments).toHaveLength(2);
  });
  it("finds the trip by either PNR, and counts both fares", () => {
    const j = addTicket(trip(), tatkal, pdf("two"));
    expect(matchTicket({ date: j.date, pnr: "1234567890" }, [j])).toMatchObject({ kind: "matched" });
    expect(tripSpend(j)).toBe(2000);
    expect(withOtherTickets(j).map(r => r.fare?.total)).toEqual([1500, 500]);
  });
  it("reminds every day until it is cancelled", () => {
    const j = addTicket(trip(), tatkal, pdf("two"));
    const jobs = (x: Journey, day: string) => reminderJobs({ ...EMPTY_PLANNER, journeys: [x] }, new Date(`${day}T00:00:00+05:30`), ["phone"]).filter(r => r.type === "second_ticket");
    const first = jobs(j, "2027-01-05"), next = jobs(j, "2027-01-06");
    expect(first[0].message).toContain("1234567890"); expect(next[0].key).not.toBe(first[0].key);
    expect(jobs(j, "2027-01-11")).toEqual([]);
    expect(jobs(markOtherTicket(j, j.otherTickets![0].id, "cancelled"), "2027-01-05")).toEqual([]);
  });
});
