"use client";
import { ticketSummary } from "@/lib/second-ticket";
import type { Journey, OtherTicket, TicketAttachment } from "@/lib/travel-planner";
import { ActionMenu } from "./action-menu";
import s from "./planner.module.css";
import o from "./other-tickets.module.css";

const LABEL: Record<OtherTicket["status"], string> = { cancellation_needed: "Still to cancel", cancelled: "Cancelled", booked: "Kept" };

/** The trip's other tickets, such as the waitlisted one a Tatkal ticket replaced, until each is cancelled. */
export function OtherTickets({ journey, view, mark, travelOn, remove }: { journey: Journey; view: (file: TicketAttachment) => void; mark: (id: string, status: OtherTicket["status"]) => void; travelOn: (id: string) => void; remove: (id: string) => void }) {
  if (!journey.otherTickets?.length) return null;
  return <section className={o.panel} aria-labelledby="journey-other-tickets"><h3 id="journey-other-tickets">Other {journey.otherTickets.length === 1 ? "Ticket" : "Tickets"} For This Trip</h3>
    {journey.otherTickets.map(t => { const file = journey.attachments?.find(f => t.files?.includes(f.id)), name = t.pnr ? `PNR ${t.pnr}` : "Ticket"; return <div key={t.id} className={o.ticket} data-status={t.status}>
      <span className={o.text}><b>{name}</b><small>{ticketSummary(t) || "No details"}</small></span><span className={o.pill}>{LABEL[t.status]}</span>
      <span className={o.actions}>{file && <button type="button" className={s.secondary} onClick={() => view(file)}>View Ticket</button>}{t.status === "cancellation_needed" && <button type="button" className={s.primary} onClick={() => mark(t.id, "cancelled")}>I’ve Cancelled It</button>}
        <ActionMenu label={`More for ${name}`} actions={[...(t.status !== "cancelled" ? [{ label: "Travel on this one", onClick: () => travelOn(t.id) }] : []), ...(t.status !== "booked" ? [{ label: "Keep this ticket", onClick: () => mark(t.id, "booked") }] : []), ...(t.status !== "cancellation_needed" ? [{ label: "Still to cancel", onClick: () => mark(t.id, "cancellation_needed") }] : []), { label: "Remove from trip", danger: true, onClick: () => remove(t.id) }]} /></span>
    </div>; })}
  </section>;
}
