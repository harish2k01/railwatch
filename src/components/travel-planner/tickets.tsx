"use client";
import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { mainFiles } from "@/lib/second-ticket";
import { downloadTicketFile } from "@/lib/ticket-files";
import { addDays, formatDay, type Journey, type Planner, type TicketAttachment } from "@/lib/travel-planner";
import { ActionMenu } from "./action-menu";
import { EmptyState } from "./empty-state";
import { useJourneyPages } from "./journey-pages";
import { Title } from "./shell";
import { TicketReader } from "./ticket-viewer";
import type { TripActions } from "./today";
import type { Fresh } from "./trips";
import { Row, seatOf, Section, shortDay, useStationNames } from "./trip-bits";
import u from "./ui.module.css";
import { useMedia } from "./use-media";

/** Every saved ticket PDF, beside the one that's open. On phones a ticket opens on its own. */
export function Tickets({ planner, today, revision, fresh, act, tools, fail }: { planner: Planner; today: string; revision: number; fresh: Fresh; act: TripActions; tools: React.ReactNode; fail: (message: string) => void }) {
  const name = useStationNames(), wide = useMedia("(min-width: 981px)"), [search, setSearch] = useState(""), [picked, setPicked] = useState(""), q = search.trim();
  const query = (p: Record<string, string>) => new URLSearchParams({ q, ...p }).toString();
  const ahead = useJourneyPages(query({ view: "tickets", from: today }), revision, true), before = useJourneyPages(query({ view: "tickets", to: addDays(today, -1), sort: "recent" }), revision, true), without = useJourneyPages(query({ view: "list", quick: "no_ticket", range: "upcoming" }), revision, true);
  const rows = (p: typeof ahead) => (p.data?.pages.all?.items ?? []).map(j => fresh(j, p.data!.revision));
  const pdfs = (j: Journey) => { const main = new Set(mainFiles(j).map(f => f.id)); return (j.attachments ?? []).filter(f => f.type === "application/pdf").map(file => ({ j, file, backup: !main.has(file.id) })); };
  const upcoming = rows(ahead).flatMap(pdfs), past = rows(before).flatMap(pdfs), missing = rows(without).filter(j => j.status === "booked" && !pdfs(j).length);
  const current = [...upcoming, ...past].find(x => x.file.id === picked) ?? upcoming[0] ?? past[0];
  const months = [...new Set(past.map(x => x.j.date.slice(0, 7)))], ready = ahead.data && before.data && without.data, error = ahead.error || before.error || without.error;
  const show = (file: TicketAttachment) => { if (wide) setPicked(file.id); else act.view(file); };
  const row = ({ j, file, backup }: (typeof past)[number]) => <Row key={file.id} date={j.date} title={`${name(j.from)} → ${name(j.to)}`} label={`Show ticket ${name(j.from)} → ${name(j.to)}, ${shortDay(j.date)}`} sub={backup ? "Backup ticket" : [j.departureConfirmed && j.departure, seatOf(j)].filter(Boolean).join(", ") || "Ticket"} current={wide && current?.file.id === file.id} open={() => show(file)}>
    <ActionMenu label={`More for the ticket on ${shortDay(j.date)}`} actions={[{ label: "See trip", onClick: () => act.open(j) }, { label: "Download", onClick: () => void downloadTicketFile(file).catch(e => fail(e.message)) }]} /></Row>;
  const days = planner.settings.ticketRetentionDays ?? 7;
  return <>
    <Title title="Tickets" phoneTools={tools}>{act.importTickets && <button type="button" className={u.btn} onClick={act.importTickets}>Add tickets</button>}</Title>
    <div className={u.tickets}>
      <div className={u.col}>
        <label className={u.search}><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search tickets" placeholder="Station, date or PNR" value={search} onChange={e => setSearch(e.target.value)} /></label>
        {error && <p role="alert" className={u.note}>{error}</p>}
        {!ready && !error && <p role="status" className={u.note}>Loading tickets…</p>}
        {upcoming.length + missing.length > 0 && <Section title="Upcoming"><ul className={u.group}>{[...upcoming.map(x => ({ date: x.j.date, node: row(x) })), ...missing.map(j => ({ date: j.date, node: <Row key={j.id} date={j.date} title={`${name(j.from)} → ${name(j.to)}`} label={`Open ${name(j.from)} → ${name(j.to)}, ${shortDay(j.date)}`} sub="No ticket yet" open={() => act.open(j)}><button type="button" className={u.btn} onClick={() => act.attach(j)}>Add</button></Row> }))].sort((a, b) => a.date.localeCompare(b.date)).map(x => x.node)}</ul></Section>}
        {months.map(m => <Section key={m} title={formatDay(`${m}-01`, { month: "long", ...(m.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) })}><ul className={u.group}>{past.filter(x => x.j.date.startsWith(m)).map(row)}</ul></Section>)}
        {[ahead, before].map((p, i) => p.data?.pages.all?.nextCursor && <button key={i} type="button" className={`${u.btn} ${u.more}`} disabled={p.busy} onClick={() => void p.more("all")}>{i ? "Show older tickets" : "Show more upcoming"}</button>)}
        {ready && !upcoming.length && !past.length && !missing.length && <EmptyState art={q ? "search" : "tickets"} title={q ? "No tickets match" : "No tickets yet"}>{q ? "Try a station, a date or a PNR." : "Add the IRCTC PDF to a trip and it opens from here."}</EmptyState>}
        {ready && <p className={u.note}>PDFs are deleted {days} {days === 1 ? "day" : "days"} after the trip. <Link className={u.link} href="/settings#settings-devices">Change</Link></p>}
      </div>
      {wide && current && <section className={`${u.group} ${u.reader}`} aria-label="Ticket"><TicketReader key={current.file.id} file={current.file} /></section>}
    </div>
  </>;
}
