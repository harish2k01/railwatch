"use client";
import { useEffect, useId, useState } from "react";
import { Check, Paperclip, FileText } from "lucide-react";
import { formatDay, type Journey, type TicketAttachment, tripTiming } from "@/lib/travel-planner";
import { berthLabel } from "@/lib/journey-display";
import { journeyStages } from "@/lib/journey-stages";
import { bookingDay as bookingDate, daysBetween } from "@/lib/travel-planner";
/** Days from today until booking opens (0 = today, negative = already open). */
const daysUntilOpen = (j: Journey, today: string) => daysBetween(today, bookingDate(j));
import { stationLabel } from "@/lib/journey-display";
import { loadStations } from "@/lib/stations";
import { ActionMenu } from "./action-menu";
import { ModalActions } from "./form-ui";
import { useMobileWorkspace } from "./mobile-workspace";
import s from "./planner.module.css";
import d from "./journey-detail.module.css";
import { PnrStatus } from "./pnr-status";
import { TripChecklist } from "./trip-checklist";
import { hasChecklist, type Checklist } from "@/lib/checklists";
import { mainFiles, markOtherTicket, removeOtherTicket, travelOnOther } from "@/lib/second-ticket";
import { OtherTickets } from "./other-tickets";

/** Resolves a station code to its directory name, once the directory has loaded. */
export function useStationName(code: string) {
  const [name, setName] = useState("");
  useEffect(() => { let live = true; void loadStations().then((all) => { if (live) setName(all.find(([c]) => c === code.trim().toUpperCase())?.[1] ?? ""); }); return () => { live = false; }; }, [code]);
  return name;
}

/** Read-first journey panel (plan 2.2): stages, ticket, details, reminders and notes; edits sit behind ⋯. */
const PILL: Record<Journey["status"], string> = { needs_booking: "Planned", booked: "Booked", skipped: "Skipped", cancellation_needed: "To cancel", cancelled: "Cancelled", completed: "Travelled" };

export function JourneyDetail({ editLists, checklists, saveJourney, bookAgain, setOneWay, pnrSaved, skip, restore, attachFile, journey: j, today, routine, reminders, uploadsEnabled, edit, attach, view, cancel, remove, bookingDay }: {
  editLists?: (j: Journey) => void; checklists?: Checklist[]; saveJourney?: (j: Journey) => Promise<boolean>; bookAgain?: () => void; setOneWay?: (oneWay: boolean) => void; pnrSaved: (journey: Journey) => void; bookingDay?: () => void; attachFile?: (file: File) => void; skip?: () => void; restore?: () => void;
  journey: Journey; today: string; routine?: string; reminders: string; uploadsEnabled: boolean;
  edit: () => void; attach: () => void; view: (file: TicketAttachment) => void; cancel: () => void; remove?: () => void;
}) {
  const mobile = useMobileWorkspace();
  const pickerId = useId();
  const [dragging, setDragging] = useState(false);
  const choose = attachFile ? () => (document.getElementById(pickerId) as HTMLInputElement | null)?.click() : attach;
  const from = useStationName(j.from), to = useStationName(j.to);
  const pdfs = mainFiles(j).filter((f) => f.type === "application/pdf");
  const stages = journeyStages(j, today, routine);
  const details: [string, string][] = [
    ["Train", [j.trainNumber, j.trainName || j.train].filter(Boolean).join(" · ")], ["PNR", j.pnr],
    ["Coach · berth", [j.coach, j.seat, berthLabel(j.berth)].filter(Boolean).join(" · ")], ["Departs", j.departureConfirmed && j.departure ? (tripTiming(j) ?? `${j.departure} IST`) : ""],
    ["Class", j.travelClass], ["Ticket status", j.currentStatus ?? (j.ticketStatus === "CNF" ? "Confirmed" : j.ticketStatus ?? "")],
  ];
  const booked = j.status === "booked";
  const main = j.status === "cancellation_needed" ? { label: "Confirm cancellation", run: cancel }
    : booked && !pdfs.length && uploadsEnabled ? { label: "Attach ticket", run: choose }
    : j.status === "needs_booking" && bookingDay && daysUntilOpen(j, today) <= 1 ? { label: "Booking day", run: bookingDay }
    : j.status === "needs_booking" ? { label: "Record booked ticket", run: attach } : undefined;
  const actions = [...(bookAgain ? [{ label: "Book Again", onClick: bookAgain }] : []), { label: "Edit journey", onClick: edit }, ...(bookingDay ? [{ label: "Booking day", onClick: bookingDay }] : []), ...(j.status === "cancellation_needed" ? [{ label: "Confirm cancellation", onClick: cancel }] : []), ...(skip ? [{ label: "Skip this trip", onClick: skip }] : []), ...(setOneWay && ["booked", "needs_booking"].includes(j.status) ? [{ label: j.oneWay ? "Expect a Return Trip" : "Mark as One-Way Trip", onClick: () => setOneWay(!j.oneWay) }] : []), ...(restore ? [{ label: "Restore trip", onClick: restore }] : []), ...(remove ? [{ label: "Delete journey", onClick: remove, danger: true }] : [])];
  return <div className={d.detail}>
    <header className={d.head}>
      <div>
        <p className={d.kicker}>{formatDay(j.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}{mobile ? " · Onward" : routine ? ` · ${routine}` : ""}</p>
        {mobile ? <h2 className={d.route}>{stationLabel(j.from)} → {stationLabel(j.to)}</h2> : <p className={d.route}><b title={j.from}>{stationLabel(j.from)}</b> → <b title={j.to}>{stationLabel(j.to)}</b></p>}
        {(from || to) && <p className={d.names}>{from || j.from} to {to || j.to}</p>}
        {mobile && <span className={d.pill} data-status={j.status}>{PILL[j.status]}</span>}
      </div>
      <ModalActions><ActionMenu label="More journey actions" actions={actions} /></ModalActions>
    </header>
    <ol className={d.stages} aria-label="Journey stages">{stages.map((st) => <li key={st.label} data-state={st.state}><span className={d.dot} aria-hidden="true">{st.state === "done" && <Check size={12} strokeWidth={3} />}</span><span className={d.stageText}><span className={d.stageLabel}>{st.label}</span><span className={st.warn ? d.warn : d.note}>{st.note}</span></span></li>)}</ol>
    <section aria-labelledby="journey-ticket" className={d.section}>
      <h3 id="journey-ticket">{mobile ? "Ticket details" : "Ticket"}</h3>
      {pdfs.length ? <ul className={d.files}>{pdfs.map((file, i) => <li key={file.id}><button type="button" className={s.secondary} onClick={() => view(file)}><FileText size={16} />View ticket{pdfs.length > 1 ? ` ${i + 1}` : ""}</button></li>)}</ul>
        : mobile ? null : uploadsEnabled && j.status !== "cancelled" ? <button type="button" className={d.drop} data-dragging={dragging || undefined} onClick={choose} onDragOver={e => { if (!attachFile) return; e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { if (!attachFile) return; e.preventDefault(); setDragging(false); const f = e.dataTransfer.files[0]; if (f) attachFile(f); }}><Paperclip size={22} aria-hidden="true" /><span>Drop the IRCTC PDF here</span><small>Train, coach, berth and PNR are read on this device and filled in below.</small><span className={`${s.primary} ${d.choose}`}>Choose file</span></button>
        : <p className={d.note}>No ticket attached.</p>}
      <dl className={d.grid}>{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd data-empty={!value || undefined}>{value || "Not set"}</dd></div>)}</dl>
      {(j.statusLog?.length ?? 0) > 0 && <p className={d.note}>Status history: {j.statusLog!.map(x => x.status).join(" → ")}</p>}
    </section>
    {saveJourney && <OtherTickets journey={j} view={view} mark={(id, status) => void saveJourney(markOtherTicket(j, id, status))} travelOn={id => void saveJourney(travelOnOther(j, id))} remove={id => void saveJourney(removeOtherTicket(j, id))} />}
    {saveJourney && hasChecklist(j, today) && <TripChecklist key={j.id} journey={j} checklists={checklists} save={saveJourney} editLists={editLists} />}
    {j.pnr && <PnrStatus key={j.id+j.pnr} journey={j} saved={pnrSaved}/>}
    <section aria-labelledby="journey-reminders" className={d.section}>
      <h3 id="journey-reminders">{mobile ? "Reminders & notes" : "Reminders"}</h3>
      {["needs_booking", "cancellation_needed"].includes(j.status) && <div className={d.line}><span>{j.status === "cancellation_needed" ? "Cancellation follow-up" : "Booking reminders"}</span><span className={d.note}>{reminders}</span></div>}
      <div className={d.line}><span>Notes</span>{j.notes ? <span className={d.noteText}>{j.notes}</span> : <button type="button" className={d.link} onClick={edit}>Add note</button>}</div>
      <p className={s.help}>Book or cancel through IRCTC. RailWatch records your plans.</p>
    </section>
    {attachFile && <input id={pickerId} type="file" accept="application/pdf,.pdf" hidden aria-label="Choose ticket PDF" onChange={e => { const f = e.target.files?.[0]; if (f) attachFile(f); e.target.value = ""; }} />}
    {main && <footer className={d.sticky}><button type="button" className={s.primary} onClick={() => main.run()}>{main.label}</button></footer>}
  </div>;
}
