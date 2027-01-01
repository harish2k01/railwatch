import { effectiveTicketStatus } from "./pnr-status";
import type { TicketDetails } from "./ticket-details";
import { transitionJourney, type Journey, type OtherTicket, type TicketAttachment } from "./travel-planner";

/*
 * Two tickets for one trip: usually a waitlisted one, then a Tatkal one bought to be safe. The trip shows the ticket
 * being travelled on; the rest sit in `otherTickets` until they are cancelled. The app writes the same JSON.
 */

/** Whether this ticket is a second one for a trip that already has a different PNR. */
export function isSecondTicket(j: Journey, d: Pick<TicketDetails, "pnr">): boolean {
  return Boolean(d.pnr && j.pnr && d.pnr !== j.pnr && ["booked", "cancellation_needed"].includes(j.status) && !j.otherTickets?.some(t => t.pnr === d.pnr));
}

const known = (s: ReturnType<typeof effectiveTicketStatus>) => (s === "CNF" || s === "RAC" || s === "WL" ? s : undefined);
/** The ticket the trip is showing, set aside as one of its other tickets. */
function asOther(j: Journey, files: string[], status: OtherTicket["status"]): OtherTicket {
  return { id: crypto.randomUUID(), status, pnr: j.pnr, trainNumber: j.trainNumber, trainName: j.trainName, travelClass: j.travelClass || undefined, coach: j.coach, seat: j.seat, berth: j.berth, ticketStatus: known(effectiveTicketStatus(j)), currentStatus: j.currentStatus, fare: j.fare, ...(files.length ? { files } : {}) };
}

/** PDFs that belong to the ticket the trip is showing. */
export function mainFiles(j: Journey): TicketAttachment[] {
  const others = new Set((j.otherTickets ?? []).flatMap(t => t.files ?? []));
  return (j.attachments ?? []).filter(f => !others.has(f.id));
}

/** Fills the trip from a ticket. What the ticket says wins; anything it doesn't say keeps the earlier value. */
function fill(j: Journey, d: TicketDetails): Journey {
  const pick = <K extends "pnr" | "trainNumber" | "trainName" | "coach" | "seat" | "berth" | "travelClass" | "ticketStatus">(k: K) => (d[k] ? { [k]: d[k] } : {});
  return { ...j, ...pick("pnr"), ...pick("trainNumber"), ...pick("trainName"), ...pick("coach"), ...pick("seat"), ...pick("berth"), ...pick("travelClass"), ...pick("ticketStatus"),
    ...(d.arrival ? { arrival: d.arrival, arrivalDate: d.arrivalDate } : {}), ...(d.fare ? { fare: d.fare } : {}), ...(d.departure ? { departure: d.departure, departureConfirmed: true } : {}) };
}

/** Nothing of the previous ticket may show on the next one. */
const cleared = (j: Journey): Journey => ({ ...j, pnr: "", trainNumber: undefined, trainName: undefined, train: "", coach: undefined, seat: undefined, berth: undefined, ticketStatus: undefined, currentStatus: undefined, statusLog: undefined, pnrStatus: undefined, pnrLastAttemptAt: undefined, pnrLastError: undefined, fare: undefined, arrival: undefined, arrivalDate: undefined });

/**
 * Adds a ticket PDF to a trip. A different PNR on a trip that is already booked is kept beside the first ticket: the
 * confirmed one is shown, and the other is marked to cancel.
 */
export function addTicket(j: Journey, d: TicketDetails, file: TicketAttachment): Journey {
  const stored = { attachments: [...(j.attachments ?? []), file], readTickets: [...(j.readTickets ?? []), file.id] };
  const earlier = d.pnr ? j.otherTickets?.find(t => t.pnr === d.pnr) : undefined;
  if (earlier) return { ...j, ...stored, otherTickets: j.otherTickets!.map(t => t === earlier ? { ...t, files: [...(t.files ?? []), file.id] } : t) };
  if (!isSecondTicket(j, d)) return { ...fill(j.status === "needs_booking" ? transitionJourney(j, "booked") : j, d), ...stored };
  const keepFirst = j.status === "booked" && effectiveTicketStatus(j) === "CNF" || d.ticketStatus === "WL";
  if (keepFirst) {
    const other = asOther(fill(cleared({ ...j, travelClass: "" }), d), [file.id], "cancellation_needed");
    return { ...j, ...stored, otherTickets: [...(j.otherTickets ?? []), other] };
  }
  const first = asOther(j, mainFiles(j).map(f => f.id), "cancellation_needed");
  return { ...fill({ ...cleared(j), status: "booked" }, d), ...stored, otherTickets: [...(j.otherTickets ?? []), first] };
}

/** Travels on another of the trip's tickets instead; the one shown until now is marked to cancel. */
export function travelOnOther(j: Journey, id: string): Journey {
  const t = j.otherTickets?.find(x => x.id === id);
  if (!t) return j;
  const previous = asOther(j, mainFiles(j).map(f => f.id), "cancellation_needed");
  return { ...cleared(j), status: "booked", pnr: t.pnr, trainNumber: t.trainNumber, trainName: t.trainName, train: (t.trainName ?? "").slice(0, 80), travelClass: t.travelClass ?? "", coach: t.coach, seat: t.seat, berth: t.berth, ticketStatus: t.ticketStatus, currentStatus: t.currentStatus, fare: t.fare,
    otherTickets: [...j.otherTickets!.filter(x => x.id !== id), previous] };
}

/** Marks another ticket cancelled, to cancel, or kept (booked). */
export function markOtherTicket(j: Journey, id: string, status: OtherTicket["status"]): Journey {
  return { ...j, otherTickets: j.otherTickets?.map(t => t.id === id ? { ...t, status } : t) };
}

/** Takes a ticket off the trip. Its PDF stays with the trip, so nothing is lost. */
export function removeOtherTicket(j: Journey, id: string): Journey {
  const rest = j.otherTickets?.filter(t => t.id !== id);
  return { ...j, otherTickets: rest?.length ? rest : undefined };
}

/** What the trip cost across its tickets, less refunds. */
export function tripSpend(j: Pick<Journey, "fare" | "otherTickets">): number {
  return [j.fare, ...(j.otherTickets ?? []).map(t => t.fare)].reduce((sum, f) => sum + (f ? f.total - (f.refund ?? 0) : 0), 0);
}

/** "3A · B2 / 41 · WL 12", whatever is known. */
export function ticketSummary(t: OtherTicket): string {
  return [[t.trainNumber, t.trainName].filter(Boolean).join(" "), t.travelClass, [t.coach, t.seat].filter(Boolean).join(" / "), t.currentStatus ?? t.ticketStatus].filter(Boolean).join(" · ");
}

/** The trip, then one row for each other ticket that was paid for, so spending counts every ticket. */
export function withOtherTickets(j: Journey): Journey[] {
  return [j, ...(j.otherTickets ?? []).filter(t => t.fare).map(t => ({ ...cleared(j), id: `${j.id}:${t.id}`, status: t.status, fare: t.fare, travelClass: t.travelClass ?? "", attachments: undefined, otherTickets: undefined }) as Journey)];
}
