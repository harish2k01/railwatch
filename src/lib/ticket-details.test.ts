import { describe, expect, it } from "vitest";
import { parseTicketDetails } from "./ticket-details";
describe("ticket extraction suggestions", () => {
  it("reads labeled PDF text with separate train and optional allocation fields", () => {
    const details = parseTicketDetails("PNR No: 1234567890\nTrain No./Name: 12347 / SAMPLE EXP\nClass: 3A\nDate of Journey: 01/12/2026\nFrom: NEW DELHI\nTo: KANPUR\nCoach: B1\nSeat No: 42\nBerth: LB\nDeparture Time: 21:30");
    expect(details).toEqual({ pnr: "1234567890", trainNumber: "12347", trainName: "SAMPLE EXP", travelClass: "3A", date: "2026-12-01", from: "NEW DELHI", to: "KANPUR", coach: "B1", seat: "42", berth: "LB", departure: "21:30" });
  });
  it("reads understandable QR JSON aliases", () => {
    expect(parseTicketDetails(JSON.stringify({ PNR: 1234567890, trainNo: "12347", trainName: "Express", seatNo: 42, berthType: "Lower", journeyDate: "01-12-2026" }))).toMatchObject({ pnr: "1234567890", trainNumber: "12347", trainName: "Express", seat: "42", berth: "Lower", date: "2026-12-01" });
  });
  it("reads confirmed passenger allocations", () => { expect(parseTicketDetails("CNF/B1/42/LB")).toEqual({ coach: "B1", seat: "42", berth: "LB", ticketStatus: "CNF" }); });
  it("discards invalid critical values and handles opaque QR payloads", () => {
    expect(parseTicketDetails(JSON.stringify({ pnr: "123", date: "2026-02-30", departure: "25:10", trainNumber: "ABCD" }))).toEqual({});
    expect(parseTicketDetails("opaque-encrypted-QR-payload")).toEqual({});
  });
});

it("reads long berth names and scheduled departure without a colon",()=>{expect(parseTicketDetails("Current Status\nCNF / B2 / 56 / SIDE LOWER\nScheduled Departure\n21:45")).toMatchObject({coach:"B2",seat:"56",berth:"SIDE LOWER",departure:"21:45"});});
it("reads nested QR passengers and normalized keys",()=>{expect(parseTicketDetails(JSON.stringify({"PNR Number":"1234567890",passengers:[{"Coach No":"S2","Berth No":17,"Berth Type":"LOWER"}],"Scheduled Departure":"9:15 PM"}))).toMatchObject({coach:"S2",seat:"17",berth:"LOWER",departure:"21:15"});});

it("reads delimited QR text without including neighboring fields",()=>{expect(parseTicketDetails("PNR:1234567890,TrainNo:12347,TrainName:SAMPLE EXP,From:NEW DELHI,To:KANPUR,Class:AC 3 Tier (3A),Coach:B1,SeatNo:42,BerthType:LOWER,DepartureTime:21:30")).toMatchObject({from:"NEW DELHI",to:"KANPUR",trainNumber:"12347",trainName:"SAMPLE EXP",travelClass:"3A",coach:"B1",seat:"42",berth:"LOWER",departure:"21:30"});});

it("prefers current allocation over the original booking allocation",()=>{expect(parseTicketDetails("Booking Status: CNF/B1/24/UPPER\nCurrent Status: CNF/B2/56/LOWER")).toMatchObject({coach:"B2",seat:"56",berth:"LOWER"});});

it("reads an OCR-ed IRCTC ERS where labels and values sit in table rows", () => {
  const text = ["Electronic Reservation Slip (ERS)-Normal User", "Booked From Boarding At To", "KANPUR CENTRAL. (CNB) KANPUR CENTRAL. (CNB) NEW DELHI (NDLS)", "Start Date* 05-Jan-2027 Departure* N.A. Arrival* N.A.", "PNR Train No./Name Class", "9876543210 12342 / DEMO SF EXP SLEEPER CLASS (SL)", "Quota Distance Booking Date", "GENERAL (GN) 497 KM 06-Nov-2026 08:01:04 HRS", "Passenger Details", "# Name Age Gender Booking Status Current Status", "1. PASSENGER 25 M CNF/S7/27/UPPER CNF /S7/27/UPPER"].join("\n");
  expect(parseTicketDetails(text)).toMatchObject({ pnr: "9876543210", trainNumber: "12342", trainName: "DEMO SF EXP", travelClass: "SL", from: "CNB", to: "NDLS", date: "2027-01-05", coach: "S7", seat: "27", berth: "UPPER", ticketStatus: "CNF" });
});

it("reads the labels-on-their-own-lines layout, Tatkal quota and chair-car seats", () => {
  const text = ["PNR", "4123456789", "Train No./Name", "12346/TEST SF EXP", "Class", "AC CHAIR CAR (CC)", "Quota", "TATKAL (TQ)", "Booked From", "KANPUR CENTRAL (CNB)", "Start Date* 05-Jan-2027", "To", "NEW DELHI (NDLS)", "Booking Status Current Status", "1. A 30 M CNF/D2/45/WS CNF/D2/45/WS"].join("\n");
  expect(parseTicketDetails(text)).toMatchObject({ pnr: "4123456789", trainNumber: "12346", travelClass: "CC", from: "CNB", to: "NDLS", date: "2027-01-05", coach: "D2", seat: "45", berth: "WS", bookingType: "tatkal" });
});

it("reads two-letter coach codes", () => {
  expect(parseTicketDetails("CNF/HA1/7/LOWER")).toMatchObject({ coach: "HA1", seat: "7", berth: "LOWER" });
});

it("reads every passenger's current allocation", () => {
  const text = ["# Name Age Gender Booking Status Current Status", "1. PASSENGER ONE 30 M CNF/S7/27/UPPER CNF/S7/27/UPPER", "2. PASSENGER TWO 28 F CNF/S7/28/LOWER CNF/S7/28/LOWER", "3. PASSENGER THREE 5 M CNF/S8/5/MIDDLE CNF/S8/5/MIDDLE"].join("\n");
  expect(parseTicketDetails(text)).toMatchObject({ coach: "S7, S8", seat: "27, 28, 5", berth: "UPPER, LOWER, MIDDLE" });
});

describe("OCR duplicates and PNR misreads", () => {
  const row = "PNR Train No./Name Class\n9876543210 12345 / SAMPLE EXP SLEEPER CLASS (SL)\nPassenger Details\n1. TEST USER 30 M CNF/S3/41/LOWER CNF /S3/41/LOWER\n";
  it("keeps one allocation when OCR repeats the passenger row", () => {
    const d = parseTicketDetails("Current Status: CNF /S3/41/LOWER\n" + row + "\n" + row);
    expect(d).toMatchObject({ coach: "S3", seat: "41", berth: "LOWER" });
  });
  it("lets the invoice number outvote a misread PNR digit", () => {
    const misread = row.replace("9876543210", "9876543270");
    const d = parseTicketDetails(misread + "\nInvoice Number: PS269876543210 11\nInvoice Number: PS2698765432101\nPNR: 9876543210");
    expect(d.pnr).toBe("9876543210");
  });
});

describe("garbled train label", () => {
  it("finds the train from its number / name value", () => {
    const d = parseTicketDetails("Tra1n N0./Narne        Class\n9876543210      12345 / SAMPLE SF EXP        SLEEPER CLASS (SL)\n");
    expect(d).toMatchObject({ trainNumber: "12345", trainName: "SAMPLE SF EXP" });
  });
});

describe("ERS QR payload", () => {
  const qr = "PNR No.:9876543210\nTXN ID:100000000001\nPassenger Name:TEST USER\nGender:Male\nAge:30\nStatus:CNF/S4/6/UPPER\nQuota:GENERAL (GN)\nTrain No.:12345\nTrain Name:SAMPLE SF EXP\nDate Of Journey:07-Jan-2027\nBoarding Station:NEW DELHI - NDLS\nClass:SLEEPER CLASS (SL)\nFrom:NEW DELHI - NDLS\nTo:KANPUR CENTRAL. - CNB\nTicket Fare: Rs340.0";
  const want = { pnr: "9876543210", trainNumber: "12345", trainName: "SAMPLE SF EXP", travelClass: "SL", date: "2027-01-07", from: "NDLS", to: "CNB", coach: "S4", seat: "6", berth: "UPPER", ticketStatus: "CNF" };
  it("reads line-separated fields", () => expect(parseTicketDetails(qr)).toMatchObject(want));
  it("reads comma-separated fields", () => expect(parseTicketDetails(qr.replace(/\n/g, ","))).toMatchObject(want));
});

it("reads the ERS arrival time and day", () => {
  expect(parseTicketDetails("Start Date* 17-Nov-2026 Departure* 23:10 17-Nov-2026 Arrival* 07:10 18-Nov-2026")).toMatchObject({ departure: "23:10", arrival: "07:10", arrivalDate: "2026-11-18" });
});
