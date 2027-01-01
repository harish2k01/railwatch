"use client";
import { useState } from "react";
import { checklistsOf, ruleMatches } from "@/lib/checklists";
import { timeOffGroups } from "@/lib/journey-display";
import type { DashboardView } from "@/lib/planning-views";
import { groupRoutines, nextRoutineDate } from "@/lib/routine-overview";
import { daysBetween, type findBreaks, recurrenceLabel, type Journey, type Planner, type Rule } from "@/lib/travel-planner";
import { ActionMenu } from "./action-menu";
import { EmptyState } from "./empty-state";
import { Title } from "./shell";
import type { TripActions } from "./today";
import { dayMonth, Dot, Row, Section, shortDay, useStationNames } from "./trip-bits";
import u from "./ui.module.css";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Plan: regular trips, days off with the trips they touch, and long weekends. */
export function Plan({ planner, today, data, breaks, act, tools, editRule, toggleRule, removeRule, addDays, importDays, removeDay, editLists }: {
  planner: Planner; today: string; data?: DashboardView; breaks: ReturnType<typeof findBreaks>; act: TripActions; tools: React.ReactNode;
  editRule: (rule?: Partial<Rule>) => void; toggleRule: (rule: Rule) => void; removeRule: (rule: Rule) => void; addDays: () => void; importDays: () => void; removeDay: (id: string) => void; editLists: () => void;
}) {
  const name = useStationNames(), [past, setPast] = useState(false), first = planner.settings.weekStartsOn;
  const rules = groupRoutines(planner.rules).flatMap(g => g.rules), lists = checklistsOf(planner), groups = timeOffGroups(planner.holidays, today, past), long = breaks.filter(b => b.end >= today);
  const routine = (rule: Rule) => {
    const next = nextRoutineDate(rule, today, planner.settings), ended = Boolean(rule.end && rule.end < today), n = data?.routines?.[rule.id], route = `${name(rule.from)} → ${name(rule.to)}`;
    const sample = { from: rule.from, to: rule.to, ruleId: rule.id, travelClass: rule.travelClass, departure: rule.departure, trainNumber: rule.train } as Journey, mine = lists.filter(l => ruleMatches(l.rule, sample)).length;
    const weekly = !rule.recurrence || rule.recurrence.frequency === "weekly", every = rule.recurrence?.interval ?? rule.intervalWeeks;
    const counts = n ? [n.planned && `${n.planned} planned`, n.booked && `${n.booked} booked`].filter(Boolean).join(", ") : "";
    return <article key={rule.id} className={u.card} aria-label={route}>
      <div className={u.calHead} style={{ padding: 0 }}><div><h2 className={u.h2}>{route}</h2>{rule.name && rule.name.toLowerCase() !== `${rule.from} → ${rule.to}`.toLowerCase() && <span className={u.muted}>{rule.name}</span>}</div>
        <span className={u.acts}>{(rule.paused || ended) && <span className={u.pill}>{rule.paused ? "Paused" : "Ended"}</span>}<ActionMenu label={`More for ${rule.name || route}`} actions={[{ label: "Edit", onClick: () => editRule(rule) }, { label: rule.paused ? "Resume" : "Pause", onClick: () => toggleRule(rule) }, ...(!rule.linkedRuleId ? [{ label: "Add the trip back", onClick: () => editRule({ name: `${rule.name} return`, from: rule.to, to: rule.from, linkedRuleId: rule.id, start: rule.start > today ? rule.start : today, end: rule.end, intervalWeeks: rule.intervalWeeks, recurrence: rule.recurrence }) }] : []), { label: "Remove", danger: true, onClick: () => removeRule(rule) }]} /></span></div>
      {weekly ? <ul className={u.week} aria-label={recurrenceLabel(rule)}>{DAYS.map((_, i) => (i + first) % 7).map(d => <li key={d} data-on={rule.weekdays.includes(d) || undefined} aria-label={`${DAYS[d]}${rule.weekdays.includes(d) ? ", yes" : ""}`}>{DAYS[d][0]}</li>)}</ul> : <p className={u.muted}>{recurrenceLabel(rule)}</p>}
      <p className={u.muted}>{[weekly && every > 1 ? `Every ${every} weeks.` : "", rule.paused ? "No trips are planned while it’s paused." : next ? `Next ${dayMonth(next)}.` : "No dates coming up.", counts && `${counts}.`].filter(Boolean).join(" ")}</p>
      <button type="button" className={`${u.link} ${u.start}`} onClick={editLists}>{mine} {mine === 1 ? "checklist" : "checklists"}</button>
    </article>;
  };
  return <>
    <Title title="Plan" phoneTools={tools}><button type="button" className={u.btn} data-kind="primary" onClick={() => editRule()}>New regular trip</button></Title>
    {rules.length ? <div className={u.two}>{rules.map(routine)}</div> : <div className={u.card}><EmptyState compact art="routine" title="No regular trips" action={<button type="button" className={u.btn} onClick={() => editRule()}>New regular trip</button>}>Set a route and its days once. RailWatch plans each trip and reminds you to book.</EmptyState></div>}
    <div className={u.two}>
      <Section title="Holidays and leave" aside={<button type="button" className={u.link} aria-pressed={past} onClick={() => setPast(!past)}>{past ? "Show upcoming" : "Show past"}</button>}>
        {groups.length ? <ul className={u.group}>{groups.map(g => {
          const trips = past ? [] : (data?.onDaysOff ?? []).filter(j => j.date >= g.start && j.date <= g.end), ask = trips.filter(j => !j.timeOffKept), one = ask[0], days = g.days.length, left = daysBetween(today, g.end);
          const on = !past && g.start <= today;
          return <Row key={`${g.type}${g.name}${g.start}`} date={g.start} title={days > 1 ? `${g.name}, ${days} days` : g.name} open={trips.length ? () => act.open(trips[0]) : undefined} sub={[g.type === "leave" ? "Leave" : "", trips.length ? `${trips.length} ${trips.length === 1 ? "trip" : "trips"} ${days > 1 ? "then" : "that day"}` : "", on && days > 1 ? (left ? `${left} ${left === 1 ? "day" : "days"} left` : "last day") : ""].filter(Boolean).join(", ") || undefined}>
            {one ? <>{one.status === "needs_booking" && <button type="button" className={u.btn} aria-label={`Skip the trip on ${shortDay(one.date)}`} onClick={() => act.skip(one)}>Skip trip</button>}<button type="button" className={u.btn} aria-label={`Keep the trip on ${shortDay(one.date)}`} onClick={() => act.keep(one)}>Keep</button></> : <Dot tone="off" />}
            <ActionMenu label={`More for ${g.name}`} actions={g.days.map(d => ({ label: days > 1 ? `Remove ${dayMonth(d.date)}` : "Remove", danger: true, onClick: () => removeDay(d.id) }))} />
          </Row>;
        })}</ul> : <p className={u.note}>{past ? "Nothing in the past yet." : "Add holidays and leave to plan around them."}</p>}
        <div className={u.acts}><button type="button" className={u.btn} onClick={addDays}>Add days off</button><button type="button" className={u.btn} onClick={importDays}>Import calendar file</button></div>
      </Section>
      <Section title="Long weekends">{long.length ? <ul className={u.group}>{long.map(b => <Row key={b.start} date={b.start} title={`${b.names.join(" + ")}, ${b.days} days`} sub={b.start <= today ? "On now" : b.bookingAlreadyOpen ? `Until ${shortDay(b.end)}. Booking is open` : `Until ${shortDay(b.end)}. Booking opens ${dayMonth(b.planBy)}`}><button type="button" className={u.btn} aria-label={`Plan a trip for ${b.names.join(" + ")}`} onClick={() => act.newTrip({ date: b.start < today ? today : b.start })}>Plan trip</button></Row>)}</ul> : <p className={u.note}>Three or more days off in a row show up here.</p>}</Section>
    </div>
  </>;
}
