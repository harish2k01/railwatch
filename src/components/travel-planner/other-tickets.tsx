"use client";
import { ticketSummary } from "@/lib/second-ticket";
import type { Journey, OtherTicket, TicketAttachment } from "@/lib/travel-planner";
import { ActionMenu } from "./action-menu";
import { Section } from "./trip-bits";
import u from "./ui.module.css";

const LABEL: Record<OtherTicket["status"], string> = { cancellation_needed: "still to cancel", cancelled: "cancelled", booked: "kept" };

/** The trip's other tickets, such as the waitlisted one a Tatkal ticket replaced, until each is cancelled. */
export function OtherTickets({ journey, view, mark, travelOn, remove }: { journey: Journey; view: (file: TicketAttachment) => void; mark: (id: string, status: OtherTicket["status"]) => void; travelOn: (id: string) => void; remove: (id: string) => void }) {
  if (!journey.otherTickets?.length) return null;
  return <Section title={journey.otherTickets.length === 1 ? "Backup ticket" : "Backup tickets"}><ul className={u.group}>
    {journey.otherTickets.map(t => { const file = journey.attachments?.find(f => t.files?.includes(f.id)), name = t.pnr ? `PNR ${t.pnr}` : "Ticket"; return <li key={t.id} className={u.row}>
      <span className={u.text}><b>{ticketSummary(t) || "Ticket"}</b><small>{name}, {LABEL[t.status]}</small></span>
      <span className={u.acts}>{t.status === "cancellation_needed" && <button type="button" className={u.btn} onClick={() => mark(t.id, "cancelled")}>Cancelled it</button>}
        <ActionMenu label={`More for ${name}`} actions={[...(file ? [{ label: "Show ticket", onClick: () => view(file) }] : []), ...(t.status !== "cancelled" ? [{ label: "Travel on this one", onClick: () => travelOn(t.id) }] : []), ...(t.status !== "booked" ? [{ label: "Keep this ticket", onClick: () => mark(t.id, "booked") }] : []), ...(t.status !== "cancellation_needed" ? [{ label: "Still to cancel", onClick: () => mark(t.id, "cancellation_needed") }] : []), { label: "Remove from trip", danger: true, onClick: () => remove(t.id) }]} /></span>
    </li>; })}
  </ul></Section>;
}
