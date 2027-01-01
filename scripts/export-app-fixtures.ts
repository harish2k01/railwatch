// Exports parity fixtures for the RailWatch app (github.com/harish2k01/railwatch-app): runs the web app's own rules on a
// fixed set of cases and writes the inputs with the expected outputs. The app's Kotlin tests read the same file, so the
// two implementations can't drift apart unnoticed. Usage: npx tsx scripts/export-app-fixtures.ts <out.json>
import { writeFileSync } from "node:fs";
import { parseTicketDetails } from "../src/lib/ticket-details";
import { ticketPdfText } from "../src/lib/ticket-pdf-text";
import { matchTicket } from "../src/lib/ticket-match";
import { EMPTY_PLANNER, bookingDay, bookingInstant, generateJourneys, reconcileJourneyLifecycle, saveRule, tripTiming, type Journey, type Planner, type Rule } from "../src/lib/travel-planner";

const out = process.argv[2];
if (!out) { console.error("usage: npx tsx scripts/export-app-fixtures.ts <out.json>"); process.exit(1); }

const rule = (over: Partial<Rule>): Rule => ({ id: "r1", name: "Weekly Trip", from: "CNB", to: "NDLS", train: "", travelClass: "", windowDays: 60, originOffset: 0, start: "2026-11-02", end: null, paused: false, excludedDates: [], weekdays: [2], intervalWeeks: 1, departure: "23:10", returnAfterDays: 2, returnDeparture: "21:40", returnTrain: "", returnOriginOffset: 0, ...over });
const settings = (over: Partial<Planner["settings"]> = {}) => ({ ...EMPTY_PLANNER.settings, ...over });
const journey = (over: Partial<Journey>): Journey => ({ id: "j", from: "CNB", to: "NDLS", date: "2027-01-12", departure: "23:10", train: "", travelClass: "", windowDays: 60, originOffset: 0, status: "needs_booking", pnr: "", notes: "", ...over });
const slim = (j: Journey) => ({ id: j.id, date: j.date, from: j.from, to: j.to, departure: j.departure, leg: j.leg ?? null, ruleId: j.ruleId ?? null, train: j.train });

const generate = [
  { name: "weekly Tue with return after 2 days, 6 months", rule: rule({}), today: "2026-11-11", settings: settings() },
  { name: "every 2 weeks Mon+Thu, no return", rule: rule({ weekdays: [1, 4], intervalWeeks: 2, returnAfterDays: null }), today: "2026-11-11", settings: settings({ routineMonthsAhead: 2 }) },
  { name: "count mode: 5 journeys", rule: rule({ returnAfterDays: null }), today: "2026-11-11", settings: settings({ routineHorizonMode: "count", routineTicketCount: 5 }) },
  { name: "end date and excluded dates", rule: rule({ end: "2026-12-31", excludedDates: ["2026-11-17", "2026-12-01"] }), today: "2026-11-11", settings: settings() },
  { name: "start in the future", rule: rule({ start: "2027-01-05" }), today: "2026-11-11", settings: settings({ routineMonthsAhead: 3 }) },
  { name: "paused", rule: rule({ paused: true }), today: "2026-11-11", settings: settings() },
  { name: "monthly on the 15th", rule: rule({ recurrence: { frequency: "monthly", interval: 1, monthlyPattern: "date", dayOfMonth: 15, ordinal: 1, weekday: 1 }, returnAfterDays: null }), today: "2026-11-11", settings: settings() },
  { name: "monthly last Friday", rule: rule({ recurrence: { frequency: "monthly", interval: 1, monthlyPattern: "weekday", dayOfMonth: 1, ordinal: -1, weekday: 5 }, returnAfterDays: null }), today: "2026-11-11", settings: settings() },
  { name: "daily every 3 days", rule: rule({ recurrence: { frequency: "daily", interval: 3, monthlyPattern: "date", dayOfMonth: 1, ordinal: 1, weekday: 1 }, returnAfterDays: null }), today: "2026-11-11", settings: settings({ routineMonthsAhead: 1 }) },
  { name: "horizon at month end (31 Jan + 1 month)", rule: rule({ weekdays: [0, 1, 2, 3, 4, 5, 6], returnAfterDays: null, start: "2027-01-01" }), today: "2027-01-31", settings: settings({ routineMonthsAhead: 1 }) },
].map(c => ({ ...c, expected: generateJourneys(c.rule, c.today, c.settings).map(slim) }));

const booking = [
  journey({}), journey({ date: "2027-03-01", windowDays: 120 }),
  journey({ bookingType: "tatkal", tatkalClass: "ac", trainOriginDate: "2027-01-12" }),
  journey({ bookingType: "tatkal", tatkalClass: "non_ac", trainOriginDate: "2027-01-11" }),
].map(j => ({ journey: j, expected: { bookingDay: bookingDay(j), bookingInstant: bookingInstant(j).toISOString() } }));

const lifecycle = [
  { name: "booked in the past completes the day after", journeys: [journey({ status: "booked", date: "2026-11-09" })], today: "2026-11-11" },
  { name: "cancelled keeps 7 days then archives", journeys: [journey({ id: "a", status: "cancelled", cancelledAt: "2026-11-01" }), journey({ id: "b", status: "cancelled", cancelledAt: "2026-11-08" })], today: "2026-11-11" },
  { name: "skipped without a date gets today", journeys: [journey({ status: "skipped" })], today: "2026-11-11" },
  { name: "custom archive period 30 days", journeys: [journey({ status: "cancelled", cancelledAt: "2026-10-20" })], today: "2026-11-11", archiveDays: 30 },
  { name: "restored journey drops its cancelled date", journeys: [journey({ status: "needs_booking", cancelledAt: "2026-11-01" })], today: "2026-11-11" },
].map(c => { const p = { ...EMPTY_PLANNER, settings: settings(c.archiveDays ? { cancelledArchiveDays: c.archiveDays } : {}), journeys: c.journeys }; return { ...c, expected: reconcileJourneyLifecycle(p, c.today).journeys.map(j => ({ id: j.id, status: j.status, completedAt: j.completedAt ?? null, cancelledAt: j.cancelledAt ?? null, archivedAt: j.archivedAt ?? null })) }; });

const base: Planner = { ...EMPTY_PLANNER, journeys: [] };
const withRule = saveRule(base, rule({ returnAfterDays: null }), "2026-11-11");
const booked = withRule.journeys[1].id;
const edited = { ...withRule, journeys: withRule.journeys.map(j => j.id === booked ? { ...j, status: "booked" as const } : j) };
const saveRuleCase = { name: "re-saving a routine keeps booked journeys and regenerates the rest", initial: edited, rule: rule({ returnAfterDays: null, departure: "22:00" }), today: "2026-11-11", expected: saveRule(edited, rule({ returnAfterDays: null, departure: "22:00" }), "2026-11-11").journeys.map(j => ({ id: j.id, status: j.status, departure: j.departure })) };

const timing = [
  journey({ departureConfirmed: true, departure: "23:10", arrival: "07:10", arrivalDate: "2027-01-13" }),
  journey({ departureConfirmed: true, departure: "06:00", arrival: "12:30", arrivalDate: "2027-01-12" }),
  journey({ departureConfirmed: true, departure: "21:40", arrival: "05:25" }),
  journey({ departureConfirmed: false, departure: "21:40", arrival: "05:25" }),
].map(j => ({ journey: j, expected: tripTiming(j) ?? null }));

// Ticket reading. Every input is synthetic (dummy PNRs), taken from the web app's own parsing tests.
const ers = (t: string, c: string, i: string, total: string) => `Ticket Fare ${t}\nIRCTC Convenience Fee (Incl. of GST) ${c}\nTravel Insurance Premium (Incl. of GST) ${i}\nTotal Fare (all inclusive) ${total}`;
const ersRow = "PNR Train No./Name Class\n9876543210 12345 / SAMPLE EXP SLEEPER CLASS (SL)\nPassenger Details\n1. TEST USER 30 M CNF/S3/41/LOWER CNF /S3/41/LOWER\n";
const qr = "PNR No.:9876543210\nTXN ID:100000000001\nPassenger Name:TEST USER\nGender:Male\nAge:30\nStatus:CNF/S4/6/UPPER\nQuota:GENERAL (GN)\nTrain No.:12345\nTrain Name:SAMPLE SF EXP\nDate Of Journey:07-Jan-2027\nBoarding Station:NEW DELHI - NDLS\nClass:SLEEPER CLASS (SL)\nFrom:NEW DELHI - NDLS\nTo:KANPUR CENTRAL. - CNB\nTicket Fare: Rs340.0";
const parseInputs = [
  "PNR No: 1234567890\nTrain No./Name: 12347 / SAMPLE EXP\nClass: 3A\nDate of Journey: 01/12/2026\nFrom: NEW DELHI\nTo: KANPUR\nCoach: B1\nSeat No: 42\nBerth: LB\nDeparture Time: 21:30",
  JSON.stringify({ PNR: 1234567890, trainNo: "12347", trainName: "Express", seatNo: 42, berthType: "Lower", journeyDate: "01-12-2026" }),
  "CNF/B1/42/LB",
  JSON.stringify({ pnr: "123", date: "2026-02-30", departure: "25:10", trainNumber: "ABCD" }),
  "opaque-encrypted-QR-payload",
  "Current Status\nCNF / B2 / 56 / SIDE LOWER\nScheduled Departure\n21:45",
  JSON.stringify({ "PNR Number": "1234567890", passengers: [{ "Coach No": "S2", "Berth No": 17, "Berth Type": "LOWER" }], "Scheduled Departure": "9:15 PM" }),
  "PNR:1234567890,TrainNo:12347,TrainName:SAMPLE EXP,From:NEW DELHI,To:KANPUR,Class:AC 3 Tier (3A),Coach:B1,SeatNo:42,BerthType:LOWER,DepartureTime:21:30",
  "Booking Status: CNF/B1/24/UPPER\nCurrent Status: CNF/B2/56/LOWER",
  ["Electronic Reservation Slip (ERS)-Normal User", "Booked From Boarding At To", "KANPUR CENTRAL. (CNB) KANPUR CENTRAL. (CNB) NEW DELHI (NDLS)", "Start Date* 05-Jan-2027 Departure* N.A. Arrival* N.A.", "PNR Train No./Name Class", "9876543210 12342 / DEMO SF EXP SLEEPER CLASS (SL)", "Quota Distance Booking Date", "GENERAL (GN) 497 KM 06-Nov-2026 08:01:04 HRS", "Passenger Details", "# Name Age Gender Booking Status Current Status", "1. PASSENGER 25 M CNF/S7/27/UPPER CNF /S7/27/UPPER"].join("\n"),
  ["PNR", "4123456789", "Train No./Name", "12346/TEST SF EXP", "Class", "AC CHAIR CAR (CC)", "Quota", "TATKAL (TQ)", "Booked From", "KANPUR CENTRAL (CNB)", "Start Date* 05-Jan-2027", "To", "NEW DELHI (NDLS)", "Booking Status Current Status", "1. A 30 M CNF/D2/45/WS CNF/D2/45/WS"].join("\n"),
  "CNF/HA1/7/LOWER",
  ["# Name Age Gender Booking Status Current Status", "1. PASSENGER ONE 30 M CNF/S7/27/UPPER CNF/S7/27/UPPER", "2. PASSENGER TWO 28 F CNF/S7/28/LOWER CNF/S7/28/LOWER", "3. PASSENGER THREE 5 M CNF/S8/5/MIDDLE CNF/S8/5/MIDDLE"].join("\n"),
  "Current Status: CNF /S3/41/LOWER\n" + ersRow + "\n" + ersRow,
  ersRow.replace("9876543210", "9876543270") + "\nInvoice Number: PS269876543210 11\nInvoice Number: PS2698765432101\nPNR: 9876543210",
  "Tra1n N0./Narne        Class\n9876543210      12345 / SAMPLE SF EXP        SLEEPER CLASS (SL)\n",
  qr, qr.replace(/\n/g, ","),
  "Start Date* 17-Nov-2026 Departure* 23:10 17-Nov-2026 Arrival* 07:10 18-Nov-2026",
  "PNR: 1234567890\nCurrent Status: RAC 12\nDate of Journey: 05-Jan-2027",
  "PNR: 1234567890\n1. A 30 M GNWL/40 RLWL/4\nBooking Status Current Status\nGNWL 40 WL 4",
  ["Ticket Fare 340.00 SR A yg", "IRCTC Convenience Fee (Incl. of GST) 217.70 ela", "eWallet Transaction Charge X11.80 .- na", "Travel Insurance Premium (Incl. of GST) 20.45 hk", "Total Fare (all inclusive) 369.95 [=]"].join("\n"),
  "Ticket Fare Convenience Fee eWallet Transaction Charge Travel Insurance Premium Total Fare\nRs. 340.00 Rs. 17.70 Rs. 11.80 Rs. 0.45 Rs. 369.95 *",
  "Ticket Fare 340.00\nIRCTC Convenience Fee (Incl. of GST) 11.80\nTravel Insurance Premium (Incl. of GST) 0.45\nTotal Fare (all inclusive) 3352.25",
  ers("2340.00", "11.80", "20.45", "2352.25"), ers("% 1,190.00", "23.60", "20.45", "21,214.05"), ers("2340.00", "211.80", "20.45", "352.25"),
  ers("340.00", "11.80", "2045", "$352.25"), ers("340.00", "11.80", "X0.45", "$352.25").replace("Ticket Fare", "Ticket . Fare"), ers("375.00", "11.80", "0.45", "387.25"),
];
const parse = parseInputs.map(input => ({ input, expected: parseTicketDetails(input) }));

const item = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] });
const pdfText = [
  [item("B2", 20, 86), item("Coach Number", 20, 100), item("21:45", 350, 86), item("Scheduled Departure*", 350, 100), item("56", 140, 86), item("Seat Number", 140, 100), item("Berth Type", 240, 100), item("LOWER", 240, 86)],
  [item("Coach Number", 20, 100), item("B2", 20, 40)],
  [item("Train No./Name", 200, -100), item("Class", 500, -100), item("12345 / SAMPLE EXPRESS", 200, -120), item("SLEEPER CLASS (SL)", 500, -120)],
].map(items => ({ items: items.map(i => ({ str: i.str, x: i.transform[4], y: i.transform[5] })), expected: ticketPdfText(items) }));

const pool = [journey({ id: "a", date: "2027-01-05", from: "CNB", to: "NDLS" }), journey({ id: "b", date: "2027-01-05", from: "NDLS", to: "CNB" }), journey({ id: "c", date: "2027-01-07", from: "NDLS", to: "CNB", pnr: "1234567890" }), journey({ id: "d", date: "2027-01-07", from: "NDLS", to: "CNB" }), journey({ id: "e", date: "2027-01-09", from: "CNB", to: "NDLS", status: "cancelled" })];
const match = [
  { date: "2027-01-05", from: "CNB", to: "NDLS" }, { date: "2027-01-07", from: "NDLS", to: "CNB", pnr: "1234567890" }, { date: "2027-01-07", from: "NDLS", to: "CNB" },
  { date: "2027-01-05", from: "GZB", to: "ALJN" }, { date: "2027-01-09", from: "CNB", to: "NDLS" }, { from: "CNB", to: "NDLS" }, { date: "2027-01-05", from: "KANPUR", to: "NDLS" },
].map(details => { const m = matchTicket(details, pool); return { details, expected: { kind: m.kind, journey: m.kind === "matched" ? m.journey.id : null, candidates: m.kind === "check" ? m.candidates.map(j => j.id) : [] } }; });

writeFileSync(out, JSON.stringify({ source: "railwatch web src/lib/travel-planner.ts", generate, booking, lifecycle, saveRule: saveRuleCase, timing, parse, pdfText, journeys: pool, match }, null, 1) + "\n");
console.log(`wrote ${out}: ${generate.length} generate, ${booking.length} booking, ${lifecycle.length} lifecycle, 1 saveRule, ${timing.length} timing, ${parse.length} parse, ${pdfText.length} pdfText, ${match.length} match`);
