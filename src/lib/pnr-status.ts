import { z } from "zod";
import type { Journey } from "./travel-planner";

export const pnrSnapshotSchema = z.object({
  pnr: z.string().regex(/^\d{10}$/), checkedAt: z.string().datetime(),
  chartStatus: z.string().max(100),
  passengers: z.array(z.object({ number: z.number().int().min(1).max(100), booking: z.string().max(100), current: z.string().max(100), coach: z.string().max(20), berth: z.string().max(30) })).min(1).max(100),
});
export type PnrSnapshot = z.infer<typeof pnrSnapshotSchema>;
const text = (v: unknown, max = 100) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, max) : "";
const record = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};

/** Validates provider output before it can replace the last successful snapshot. Fare is intentionally excluded. */
export function parsePnrStatus(value: unknown, pnr: string, now = new Date()): PnrSnapshot {
  const data = record(value);
  // The enquiry's own JSON (pnrNumber, passengerList) and ntes-client's naming (PNR, passengers) are both accepted.
  const number = String(data.PNR ?? data.pnrNumber ?? data.pnrNo ?? "").replace(/\D/g, "");
  if (data.errorMessage || (number && number !== pnr)) throw new Error("PNR_LOOKUP_FAILED");
  const list = data.passengers ?? data.passengerList ?? data.passengerDetails;
  const passengers = Array.isArray(list) ? list : [];
  const info = Array.isArray(data.other_info) ? Object.assign({}, ...data.other_info.map(record)) : record(data.other_info);
  return pnrSnapshotSchema.parse({ pnr, checkedAt: now.toISOString(), chartStatus: text(info.chartStatus ?? data.chartStatus ?? (typeof data.chartPrepared === "boolean" ? (data.chartPrepared ? "Chart Prepared" : "Chart Not Prepared") : "")), passengers: passengers.map((raw, index) => {
    const p = record(raw);
    const current = text(p.currentStatusDetails ?? p.currentStatus);
    if (!current) throw new Error("PNR_LOOKUP_FAILED");
    return { number: Number(p.passengerSerialNumber ?? index + 1), booking: text(p.bookingStatusDetails ?? p.bookingStatus), current, coach: text(p.currentCoachId ?? p.coach, 20), berth: text(p.currentBerthNo ?? p.berth, 30) };
  }) });
}

/** Reduces passenger statuses conservatively: a mixed PNR must never appear fully confirmed. */
export function pnrSummary(snapshot: PnrSnapshot): "CNF" | "RAC" | "WL" | "CANCELLED" | undefined {
  const values = snapshot.passengers.map(p => p.current.toUpperCase());
  if (values.length && values.every(s => /^(CAN|CANCELLED|CANCELED)$/.test(s.trim()))) return "CANCELLED";
  if (values.some(s => /WL|WAIT/.test(s))) return "WL";
  if (values.some(s => /RAC/.test(s))) return "RAC";
  if (values.every(s => /^(CNF|CONFIRMED)(\b|[-/])/.test(s))) return "CNF";
  return undefined;
}

/** Uses a matching live snapshot before legacy ticket/SMS status, without rewriting original booking data. */
export function effectiveTicketStatus(journey: Pick<Journey, "pnr" | "pnrStatus" | "currentStatus" | "ticketStatus">) {
  if (journey.pnrStatus) return journey.pnrStatus.pnr === journey.pnr ? pnrSummary(journey.pnrStatus) : journey.ticketStatus;
  if (journey.currentStatus) {
    if (/WL|WAIT/i.test(journey.currentStatus)) return "WL";
    if (/RAC/i.test(journey.currentStatus)) return "RAC";
    if (/^(CNF|CONFIRMED)/i.test(journey.currentStatus)) return "CNF";
  }
  return journey.ticketStatus;
}

/** Whether one passenger's current status is cancelled. */
export function isCancelledPassenger(p: PnrSnapshot["passengers"][number]) { return /^(CAN|CANCELLED|CANCELED)\b/i.test(p.current.trim()); }

/** "1 of 3 cancelled" when only some passengers are cancelled; undefined otherwise. */
export function partlyCancelled(snapshot: PnrSnapshot): string | undefined {
  const n = snapshot.passengers.filter(isCancelledPassenger).length;
  return n > 0 && n < snapshot.passengers.length ? `${n} of ${snapshot.passengers.length} cancelled` : undefined;
}

/** "WL/12" or "RLWL  12" → "WL 12": the readable form of one passenger's status. */
export function readableStatus(status: string) { return status.trim().replace(/\s*\/\s*/g, " ").replace(/\s+/g, " "); }

/**
 * What moved since the last check, e.g. "WL 12 → RAC 3", or "P1 WL 12 → RAC 3 · P2 WL 13 → RAC 4" for several
 * passengers. Without an earlier check the booking status is the starting point. Undefined when nothing moved.
 */
export function pnrChange(before: PnrSnapshot | undefined, after: PnrSnapshot): string | undefined {
  const moved = after.passengers.flatMap(p => {
    const was = readableStatus(before?.passengers.find(b => b.number === p.number)?.current ?? p.booking), now = readableStatus(p.current);
    return !was || was.toLowerCase() === now.toLowerCase() ? [] : [{ number: p.number, was, now }];
  });
  if (!moved.length) return undefined;
  return after.passengers.length === 1 ? `${moved[0].was} → ${moved[0].now}` : moved.map(m => `P${m.number} ${m.was} → ${m.now}`).join(" · ");
}

/** Records the checked status and its history; it never cancels the journey (the user confirms that separately). */
export function applyPnrStatus(journey: Journey, snapshot: PnrSnapshot): Journey {
  if (journey.pnr !== snapshot.pnr) throw new Error("PNR_CHANGED");
  const summary = pnrSummary(snapshot);
  const before = journey.pnrStatus?.pnr === journey.pnr ? journey.pnrStatus : undefined;
  const previous = before ? pnrSummary(before) : journey.currentStatus ?? journey.ticketStatus;
  const detail = pnrChange(before, snapshot)?.slice(0, 200);
  // Logged when the summary changes (WL → RAC) or a position moves within it (WL 12 → WL 5).
  const statusLog = summary && (summary !== previous || detail) ? [...(journey.statusLog ?? []), { at: snapshot.checkedAt, status: summary, ...(detail ? { detail } : {}) }].slice(-40) : journey.statusLog;
  // Passengers still travelling decide the summary when only some are cancelled.
  const partly = partlyCancelled(snapshot);
  const live = partly ? pnrSummary({ ...snapshot, passengers: snapshot.passengers.filter(p => !isCancelledPassenger(p)) }) : undefined;
  const shown = partly ? [live, partly].filter(Boolean).join(" · ") : summary ?? "See passengers";
  // A cancelled status never changes the journey by itself: the user confirms it (confirmPnrCancellation).
  return { ...journey, pnrStatus: snapshot, pnrLastAttemptAt: snapshot.checkedAt, pnrLastError: undefined, currentStatus: shown.slice(0, 40), statusLog };
}

/**
 * Whether to suggest a PNR check (never run one): a booked trip with a PNR within three days of travel that is
 * waitlisted or RAC, or hasn't been checked in the last 12 hours.
 */
export function suggestPnrCheck(journey: Journey, today: string, now = Date.now()): boolean {
  if (!journey.pnr || journey.status !== "booked") return false;
  const days = Math.round((Date.parse(`${journey.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days < 0 || days > 3) return false;
  const snapshot = journey.pnrStatus?.pnr === journey.pnr ? journey.pnrStatus : undefined;
  const summary = snapshot ? pnrSummary(snapshot) : effectiveTicketStatus(journey);
  if (summary === "CANCELLED") return false;
  return summary === "WL" || summary === "RAC" || !snapshot || now - Date.parse(snapshot.checkedAt) > 12 * 3_600_000;
}

/**
 * When Indian Railways usually prepares the first reservation chart (rule since July 2025): 8 hours before
 * departure, or at 21:00 the evening before for trains leaving between 05:01 and 14:00. Same rule as the app's chartTime.
 */
export function chartTime(j: { date: string; departure: string }): Date | undefined {
  const m = /^(\d{2}):(\d{2})$/.exec(j.departure.trim()); if (!m) return undefined;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  if (minutes >= 301 && minutes <= 840) { const d = new Date(`${j.date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return new Date(`${d.toISOString().slice(0, 10)}T21:00:00+05:30`); }
  return new Date(new Date(`${j.date}T${j.departure.trim()}:00+05:30`).getTime() - 8 * 3_600_000);
}

/** Whether the last check said the chart is prepared ("Chart Prepared", not "Chart Not Prepared"). */
export function chartPrepared(snapshot?: PnrSnapshot) { const c = snapshot?.chartStatus ?? ""; return /prepared/i.test(c) && !/not/i.test(c); }

type PnrJourney = Pick<Journey, "status" | "pnr" | "pnrStatus" | "currentStatus" | "ticketStatus" | "date" | "departure" | "departureConfirmed">;
const live = (j: Pick<Journey, "pnr" | "pnrStatus">) => j.pnrStatus?.pnr === j.pnr ? j.pnrStatus : undefined;

/** A booked, waitlisted or RAC trip whose chart hasn't been seen yet: the chart time is worth showing. */
export function watchesChart(j: PnrJourney) {
  const status = effectiveTicketStatus(j);
  return j.status === "booked" && Boolean(j.pnr) && (status === "WL" || status === "RAC") && !chartPrepared(live(j));
}

/** The chart is out and every passenger still travelling is waitlisted: an e-ticket like this is cancelled and refunded. */
export function waitlistedAfterChart(j: PnrJourney) {
  const s = live(j);
  return Boolean(s) && j.status === "booked" && chartPrepared(s) && pnrSummary({ ...s!, passengers: s!.passengers.filter(p => !isCancelledPassenger(p)) }) === "WL";
}

/**
 * PNR check nudges for a booked trip still waitlisted or RAC: 09:00 IST on each of the five days before travel and on
 * the travel day itself, unless the train has left by then. The chart itself has its own reminder (`chartCheckAt`). The person runs the check.
 */
export function pnrNudgeTimes(j: PnrJourney, today: string): Date[] {
  if (j.status !== "booked" || !j.pnr) return [];
  const s = live(j), status = s ? pnrSummary(s) : effectiveTicketStatus(j);
  if (status !== "WL" && status !== "RAC") return [];
  const day = (n: number) => new Date(new Date(`${j.date}T00:00:00Z`).getTime() - n * 86_400_000).toISOString().slice(0, 10);
  // Only a confirmed time says when the train leaves; a planned trip's time is a guess.
  const leaves = j.departureConfirmed ? new Date(`${j.date}T${j.departure}:00+05:30`).getTime() : Infinity;
  return [5, 4, 3, 2, 1, 0].map(day).filter(d => d >= today).map(d => new Date(`${d}T09:00:00+05:30`)).filter(at => at.getTime() < leaves);
}

/** Whether a class books Tatkal at the AC time rather than the non-AC one: the ticket's Tatkal class, else the travel class. */
export function isAcClass(j: Pick<Journey, "tatkalClass" | "travelClass">) {
  if (j.tatkalClass) return j.tatkalClass !== "non_ac";
  return !["SL", "2S", "FC", "UR", "GN"].includes(j.travelClass.toUpperCase().replace(/\s/g, ""));
}

/**
 * A backup chance for a booked normal-quota trip still waitlisted or RAC: Tatkal for the same train opens
 * before it starts, on the day and at the times in Settings. Reminds 15 minutes before it opens.
 */
export function tatkalBackupAt(j: PnrJourney & Pick<Journey, "bookingType" | "tatkalClass" | "travelClass" | "trainOriginDate" | "bookingRules">): Date | undefined {
  if (j.status !== "booked" || j.bookingType === "tatkal") return undefined;
  const status = effectiveTicketStatus(j);
  if (status !== "WL" && status !== "RAC") return undefined;
  const start = j.trainOriginDate ?? j.date, rules = j.bookingRules ?? { tatkalDaysBefore: 1, tatkalAcAt: "10:00", tatkalNonAcAt: "11:00" };
  const day = new Date(new Date(`${start}T00:00:00Z`).getTime() - rules.tatkalDaysBefore * 86_400_000).toISOString().slice(0, 10);
  return new Date(new Date(`${day}T${isAcClass(j) ? rules.tatkalAcAt : rules.tatkalNonAcAt}:00+05:30`).getTime() - 15 * 60_000);
}
