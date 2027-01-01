"use client";
import { useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { hasChecklist, type Checklist } from "@/lib/checklists";
import { stationLabel } from "@/lib/journey-display";
import { journeyStages } from "@/lib/journey-stages";
import { isAcClass } from "@/lib/pnr-status";
import { mainFiles, markOtherTicket, removeOtherTicket, travelOnOther } from "@/lib/second-ticket";
import { bookingDay, bookingInstant, daysBetween, type Journey, type TicketAttachment } from "@/lib/travel-planner";
import { ActionMenu } from "./action-menu";
import { OtherTickets } from "./other-tickets";
import { PnrStatus } from "./pnr-status";
import { Title } from "./shell";
import { TripChecklist } from "./trip-checklist";
import { clockIST, Facts, RouteHead, seatOf, Section, shortDay, tatkalOpening, tripState } from "./trip-bits";
import u from "./ui.module.css";

const rupees = (n: number) => "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** One trip on its own page: the route and ticket, how far along it is, a second ticket, the rest, and its checklist. */
export function Trip({ trip: j, today, now, routine, reminders, uploads, checklists, back, save, pnrSaved, edit, editLists, view, attach, attachFile, bookingDay: book, booked, cancelled, skip, restore, archive, bookAgain, setOneWay, updateStatus }: {
  trip: Journey; today: string; now: number; routine?: string; reminders: string; uploads: boolean; checklists?: Checklist[];
  back: () => void; save: (j: Journey) => Promise<boolean>; pnrSaved: (j: Journey) => void; edit: () => void; editLists: (j: Journey) => void;
  view: (file: TicketAttachment) => void; attach: () => void; attachFile: (file: File) => void; bookingDay: () => void; booked: () => void; cancelled: () => void;
  skip: () => void; restore: () => void; archive: () => void; bookAgain?: () => void; setOneWay: (oneWay: boolean) => void; updateStatus: (text: string) => Promise<boolean>;
}) {
  const [checking, setChecking] = useState(0), [typing, setTyping] = useState(false), [over, setOver] = useState(false), pnr = useRef<HTMLDivElement>(null);
  const state = tripState(j, today), pdfs = mainFiles(j).filter(f => f.type === "application/pdf");
  const planned = j.status === "needs_booking" && j.date >= today, live = planned || j.status === "booked", over_ = ["cancelled", "skipped", "completed"].includes(j.status) || Boolean(j.archivedAt);
  const opened = bookingInstant(j).getTime() <= now, tatkal = tatkalOpening(j), soon = daysBetween(today, bookingDay(j)) <= 1;
  const withPnr = Boolean(j.pnr), showPnr = withPnr && (checking > 0 || Boolean(j.pnrStatus) || j.ticketStatus === "WL" || j.ticketStatus === "RAC");
  const check = () => { setChecking(n => n + 1); setTimeout(() => pnr.current?.scrollIntoView({ block: "center" }), 50); };
  const stages = journeyStages(j, today, routine);
  const actions = [
    ...(bookAgain ? [{ label: "Book again", onClick: bookAgain }] : []),
    ...(planned && !soon ? [{ label: "Booking day", onClick: book }] : []),
    ...(uploads && !over_ && pdfs.length ? [{ label: "Add another ticket", onClick: attach }] : []),
    ...(live ? [{ label: j.oneWay ? "Expect a trip back" : "One way, no trip back", onClick: () => setOneWay(!j.oneWay) }] : []),
    ...(j.status === "booked" && j.date >= today ? [{ label: "I’ve cancelled this ticket", onClick: cancelled }] : []),
    ...(planned ? [{ label: "Skip this trip", onClick: skip }] : []),
    ...(j.status === "skipped" || j.archivedAt ? [{ label: "Restore trip", onClick: restore }] : over_ ? [{ label: "Archive", onClick: archive }] : []),
  ];
  const drop = uploads && !over_ ? { onDragOver: (e: React.DragEvent) => { if (![...e.dataTransfer.types].includes("Files")) return; e.preventDefault(); setOver(true); }, onDragLeave: () => setOver(false), onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) attachFile(f); } } : {};
  return <div className={u.tripPage} {...drop}>
    <Title title={shortDay(j.date)} pill={<span className={u.pill} data-tone={state.tone}>{state.label}</span>} back={<button type="button" className={u.btn} data-kind="icon" aria-label="Back" onClick={back}><ChevronLeft size={22} aria-hidden="true" /></button>}>
      <button type="button" className={u.btn} onClick={edit}>Edit</button>{actions.length > 0 && <ActionMenu label="More for this trip" actions={actions} />}
    </Title>
    <div className={u.tripGrid}>
      <section className={`${u.pass} ${over ? u.drop : ""}`} data-plain data-at="route" aria-label="Trip"><div>
        <RouteHead trip={j} />
        <Facts items={[["Train", [j.trainNumber, j.trainNumber ? "" : j.trainName || j.train].filter(Boolean).join(" ")], ["Seat", seatOf(j)], ["Class", j.travelClass], ["PNR", j.pnr]]} />
        {planned && <p className={u.muted}>{opened ? <>Booking is open. {j.bookingType !== "tatkal" && <>Tatkal ({isAcClass(j) ? "AC" : "non-AC"}) opens {shortDay(tatkal.day)}, {tatkal.time}.</>}</> : <>{j.bookingType === "tatkal" ? "Tatkal" : "Booking"} opens <b>{shortDay(bookingDay(j))}, {clockIST(bookingInstant(j))}</b>.</>}</p>}
        <div className={u.passActs}>
          {pdfs.map((f, i) => <button key={f.id} type="button" className={u.btn} data-kind={i ? undefined : "primary"} onClick={() => view(f)}>Show ticket{pdfs.length > 1 ? ` ${i + 1}` : ""}</button>)}
          {j.status === "cancellation_needed" && <button type="button" className={u.btn} data-kind="primary" onClick={cancelled}>Cancelled it</button>}
          {planned && (opened || soon) && <button type="button" className={u.btn} data-kind="primary" onClick={book}>{opened ? "Book" : "Get ready"}</button>}
          {planned && <button type="button" className={u.btn} onClick={booked}>Mark booked</button>}
          {!pdfs.length && uploads && !over_ && <button type="button" className={u.btn} data-kind={j.status === "booked" ? "primary" : undefined} onClick={attach}>Add ticket PDF</button>}
          {withPnr && !over_ && <button type="button" className={u.btn} onClick={check}>Check PNR</button>}
          {j.status === "skipped" && <button type="button" className={u.btn} onClick={restore}>Restore trip</button>}
          {j.status === "completed" && bookAgain && <button type="button" className={u.btn} data-kind={pdfs.length ? undefined : "primary"} onClick={bookAgain}>Book again</button>}
        </div>
      </div></section>
      {hasChecklist(j, today) && <div data-at="list"><TripChecklist key={j.id} journey={j} checklists={checklists} save={save} editLists={editLists} /></div>}
      <div className={u.col} data-at="rest">
        {!["skipped", "cancelled"].includes(j.status) && <section className={u.card} aria-label="Progress"><ol className={u.steps}>{stages.map((s, i) => <li key={s.label} data-state={s.state} data-filled={s.state === "done" && stages[i + 1]?.state !== "todo" || undefined}><b>{s.label}</b><small data-warn={s.warn || undefined}>{s.note}</small></li>)}</ol></section>}
        <OtherTickets journey={j} view={view} mark={(id, status) => void save(markOtherTicket(j, id, status))} travelOn={id => void save(travelOnOther(j, id))} remove={id => void save(removeOtherTicket(j, id))} />
        {showPnr && <div ref={pnr}><PnrStatus key={j.id + j.pnr + checking} journey={j} saved={pnrSaved} start={checking > 0} /></div>}
        <Section title="More"><ul className={u.group}>
          {["booked", "cancellation_needed"].includes(j.status) && <li className={u.row}>{typing ? <form className={u.inline} onSubmit={e => { e.preventDefault(); void updateStatus(String(new FormData(e.currentTarget).get("status") ?? "")).then(ok => { if (ok) setTyping(false); }); }}><input name="status" aria-label="Ticket status" placeholder="WL 4, RAC 2, CNF, or paste the SMS" autoFocus /><button className={u.btn} data-kind="primary">Save</button><button type="button" className={u.btn} onClick={() => setTyping(false)}>Cancel</button></form> : <><span className={u.text}><b>Ticket status</b><small>{[j.currentStatus ?? state.label, (j.statusLog?.length ?? 0) > 1 ? `was ${j.statusLog!.slice(0, -1).map(x => x.status).slice(-3).join(", ")}` : ""].filter(Boolean).join(", ")}</small></span><button type="button" className={u.link} aria-label="Update ticket status" onClick={() => setTyping(true)}>Update</button></>}</li>}
          {(planned || j.status === "cancellation_needed") && <li className={u.row}><span className={u.text}><b>Reminders</b><small>{reminders}</small></span><button type="button" className={u.link} aria-label="Change reminders" onClick={edit}>Change</button></li>}
          {j.fare?.total ? <li className={u.row}><span className={u.text}><b>Fare</b><small>{rupees(j.fare.total)}{j.fare.refund ? `, ${rupees(j.fare.refund)} refunded` : ""}</small></span></li> : null}
          {routine && <li className={u.row}><span className={u.text}><b>Regular trip</b><small>{routine}</small></span></li>}
          <li className={u.row}><span className={u.text}><b>Notes</b><small className={u.notes}>{j.notes || "None"}</small></span><button type="button" className={u.link} aria-label={j.notes ? "Edit notes" : "Add notes"} onClick={edit}>{j.notes ? "Edit" : "Add"}</button></li>
        </ul></Section>
      </div>
    </div>
    <p className={u.srOnly}>{stationLabel(j.from)} to {stationLabel(j.to)}</p>
  </div>;
}
