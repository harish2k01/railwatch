"use client";
import Link from "next/link";
import { House, List, Plus, Repeat2, Settings2, Ticket } from "lucide-react";
import type { ReactNode } from "react";
import { RailWatchMark } from "@/components/railwatch-mark";
import { NotificationBell } from "./notification-bell";
import u from "./ui.module.css";

export type Place = "today" | "trips" | "plan" | "tickets" | "settings";
const PLACES = [{ id: "today", label: "Today", href: "/", icon: House }, { id: "trips", label: "Trips", href: "/trips", icon: List }, { id: "plan", label: "Plan", href: "/plan", icon: Repeat2 }, { id: "tickets", label: "Tickets", href: "/tickets", icon: Ticket }] as const;

/** The bar across the top on wide screens. */
export function TopBar({ place, openTrip, newTrip, disabled, guard }: { place: Place; openTrip: (id: string) => void; newTrip: () => void; disabled: boolean; guard: (event: React.MouseEvent, href: string) => void }) {
  return <header className={u.top} inert={disabled}>
    <Link href="/" className={u.brand} aria-label="RailWatch" onClick={e => guard(e, "/")}><span className={u.mark}><RailWatchMark size={20} /></span>RailWatch</Link>
    <nav className={u.nav} aria-label="Main">{PLACES.map(p => <Link key={p.id} href={p.href} aria-current={place === p.id ? "page" : undefined} onClick={e => guard(e, p.href)}>{p.label}</Link>)}</nav>
    <div className={u.tools}><NotificationBell openJourney={openTrip} />
      <Link href="/settings" className={u.btn} data-kind="icon" aria-label="Settings" title="Settings" aria-current={place === "settings" ? "page" : undefined} onClick={e => guard(e, "/settings")}><Settings2 size={20} aria-hidden="true" /></Link>
      <button type="button" className={u.btn} data-kind="primary" onClick={newTrip}><Plus size={16} aria-hidden="true" />New trip</button></div>
  </header>;
}
/** The bar at the bottom on phones. */
export function TabBar({ place, newTrip, disabled, guard }: { place: Place; newTrip: () => void; disabled: boolean; guard: (event: React.MouseEvent, href: string) => void }) {
  const link = (p: typeof PLACES[number]) => <Link key={p.id} href={p.href} aria-current={place === p.id ? "page" : undefined} onClick={e => guard(e, p.href)}><p.icon size={21} aria-hidden="true" />{p.label}</Link>;
  return <nav className={u.tabs} aria-label="Main" inert={disabled}>{PLACES.slice(0, 2).map(link)}<button type="button" aria-label="New trip" onClick={newTrip}><Plus size={24} strokeWidth={2.4} aria-hidden="true" /></button>{PLACES.slice(2).map(link)}</nav>;
}
/** A page's large title, its controls, and on phones the bell and Settings. */
export function Title({ title, above, back, pill, phoneTools, children }: { title: string; above?: string; back?: ReactNode; pill?: ReactNode; phoneTools?: ReactNode; children?: ReactNode }) {
  return <div className={u.title} data-back={back ? true : undefined}>{back}<div>{above && <span className={u.date}>{above}</span>}<h1>{title}</h1>{pill}</div>{phoneTools}{children}</div>;
}
