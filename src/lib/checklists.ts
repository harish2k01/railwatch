import { addDays, daysBetween, type Journey, type Planner } from "./travel-planner";

/*
 * Packing checklists, ported from the RailWatch app (shared/domain/Checklists.kt). Lists live on the planner
 * (`checklists`), and each trip keeps its own ticks (`checked`), "not needed" marks (`checkSkipped`) and one-off
 * items (`checkExtra`), in the same JSON the app writes, so backups move between the two.
 */

export type Checklist = NonNullable<Planner["checklists"]>[number];
export type ChecklistKind = Checklist["rule"]["kind"];

/** Ticks itself once a ticket PDF is attached to the trip. */
export const TICKET_ITEM = "Ticket saved offline";

/** The list everyone starts with, until they edit their lists. */
export const DEFAULT_CHECKLISTS: Checklist[] = [{ id: "every", name: "Every Trip", items: [TICKET_ITEM, "ID proof", "Phone charger"], rule: { kind: "always", values: [] } }];

export function checklistsOf(planner: Pick<Planner, "checklists">): Checklist[] { return planner.checklists ?? DEFAULT_CHECKLISTS; }

const norm = (v: string) => v.toUpperCase().replace(/\s/g, "");

/** Arrives on a later day than it leaves (or at an earlier clock time). */
export function isOvernight(j: Journey) {
  return Boolean((j.arrivalDate && j.arrivalDate > j.date) || (j.arrival && j.departure && j.arrival < j.departure));
}

/** How a route is written in a list: "AAA>BBB", one direction. */
export const routeKey = (j: Pick<Journey, "from" | "to">) => `${j.from.trim()}>${j.to.trim()}`;

/** Whether a list applies to a trip. */
export function ruleMatches(rule: Checklist["rule"], j: Journey) {
  switch (rule.kind) {
    case "manual": return false;
    case "routine": return Boolean(j.ruleId) && rule.values.includes(j.ruleId!);
    case "route": return rule.values.some(v => norm(v) === norm(routeKey(j)));
    case "class": return rule.values.map(norm).includes(norm(j.travelClass));
    case "train": return Boolean(j.trainNumber?.trim()) && rule.values.some(v => v.trim() === j.trainNumber!.trim());
    case "to": return rule.values.map(norm).includes(norm(j.to));
    case "overnight": return isOvernight(j);
    case "tatkal": return j.bookingType === "tatkal";
    default: return true;
  }
}

/** "Always", "Friday Home", "AAA → BBB", "SL, 2S", "Train 12345", "To BBB", "Overnight", "Tatkal", "When added". */
export function ruleLabel(rule: Checklist["rule"], rules: Pick<Planner["rules"][number], "id" | "name">[] = []) {
  switch (rule.kind) {
    case "manual": return "When added";
    case "routine": return rule.values.map(v => rules.find(r => r.id === v)?.name).filter(Boolean).join(", ") || "Routine";
    case "route": return rule.values.map(v => v.split(">").join(" → ")).join(", ") || "Route";
    case "class": return rule.values.join(", ") || "Class";
    case "train": return `Train ${rule.values.join(", ")}`;
    case "to": return `To ${rule.values.join(", ")}`;
    case "overnight": return "Overnight";
    case "tatkal": return "Tatkal";
    default: return "Always";
  }
}

export type CheckItem = { text: string; done: boolean; skipped: boolean };
/** A list on the trip; `id` is missing for the trip's own items. */
export type CheckGroup = { id?: string; name: string; items: CheckItem[] };

/** The lists on a trip: the ones that match it and the ones added by hand, less the ones left out. */
export function listsOn(planner: Pick<Planner, "checklists">, j: Journey): Checklist[] {
  return checklistsOf(planner).filter(l => (ruleMatches(l.rule, j) || j.checkLists?.includes(l.id)) && !j.checkListsSkipped?.includes(l.id));
}

/** Lists that can still be added to a trip. */
export function listsToAdd(planner: Pick<Planner, "checklists">, j: Journey): Checklist[] { const on = new Set(listsOn(planner, j).map(l => l.id)); return checklistsOf(planner).filter(l => !on.has(l.id)); }

const without = (list: string[] | undefined, id: string) => { const rest = (list ?? []).filter(v => v !== id); return rest.length ? rest : undefined; };
/** Adds a list to this trip only. */
export const addList = (j: Journey, l: Checklist): Journey => ({ ...j, checkListsSkipped: without(j.checkListsSkipped, l.id), checkLists: ruleMatches(l.rule, j) ? j.checkLists : [...(without(j.checkLists, l.id) ?? []), l.id] });
/** Leaves a list out of this trip only. */
export const leaveOutList = (j: Journey, l: Checklist): Journey => ({ ...j, checkLists: without(j.checkLists, l.id), checkListsSkipped: ruleMatches(l.rule, j) ? [...(without(j.checkListsSkipped, l.id) ?? []), l.id] : j.checkListsSkipped });

const hasTicket = (j: Journey) => Boolean(j.attachments?.some(a => a.type === "application/pdf"));

/**
 * The trip's checklist, grouped by the lists that matched (in list order) and then "This Trip" for one-off items.
 * An item in several lists shows once, under the first.
 */
export function tripChecklist(planner: Pick<Planner, "checklists">, j: Journey): CheckGroup[] {
  if (j.checkOff) return [];
  const seen = new Set<string>(), checked = new Set((j.checked ?? []).map(v => v.toLowerCase())), skipped = new Set((j.checkSkipped ?? []).map(v => v.toLowerCase()));
  const item = (text: string): CheckItem => ({ text, done: checked.has(text.toLowerCase()) || (text === TICKET_ITEM && hasTicket(j)), skipped: skipped.has(text.toLowerCase()) });
  const fresh = (t: string) => { const k = t.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; };
  const groups = listsOn(planner, j).map(l => ({ id: l.id, name: l.name, items: l.items.filter(fresh).map(t => item(t.trim())) })).filter(g => g.items.length);
  const extra = (j.checkExtra ?? []).filter(fresh).map(t => item(t.trim()));
  return extra.length ? [...groups, { name: "This Trip", items: extra }] : groups;
}

/** Items still to do: not ticked and not marked not needed. */
export function checklistLeft(planner: Pick<Planner, "checklists">, j: Journey): string[] {
  return tripChecklist(planner, j).flatMap(g => g.items).filter(i => !i.done && !i.skipped).map(i => i.text);
}

const toggle = (list: string[] | undefined, item: string, on: boolean) => { const rest = (list ?? []).filter(v => v.toLowerCase() !== item.toLowerCase()); return on ? [...rest, item] : rest; };
export const setChecked = (j: Journey, item: string, on: boolean): Journey => ({ ...j, checked: toggle(j.checked, item, on), checkSkipped: on ? toggle(j.checkSkipped, item, false) : j.checkSkipped });
export const setSkipped = (j: Journey, item: string, on: boolean): Journey => ({ ...j, checkSkipped: toggle(j.checkSkipped, item, on), checked: on ? toggle(j.checked, item, false) : j.checked });
export const addTripItem = (j: Journey, item: string): Journey => item.trim() ? { ...j, checkExtra: toggle(j.checkExtra, item.trim().slice(0, 100), true) } : j;
export const removeTripItem = (j: Journey, item: string): Journey => ({ ...j, checkExtra: toggle(j.checkExtra, item, false), checked: toggle(j.checked, item, false), checkSkipped: toggle(j.checkSkipped, item, false) });

/** Whether a trip can have a checklist: planned or booked, and not over. */
export function hasChecklist(j: Journey, today: string) { return (j.status === "booked" || j.status === "needs_booking") && j.date >= today; }

/** Today brings up the checklist from two days before departure until the train leaves. */
export function showsChecklist(j: Journey, today: string) {
  const days = daysBetween(today, j.date);
  return (j.status === "booked" || j.status === "needs_booking") && days >= 0 && days <= 2;
}

/** 20:00 IST the evening before a booked trip. */
export function checklistNudgeAt(j: Journey): Date | undefined {
  return j.status === "booked" ? new Date(`${addDays(j.date, -1)}T20:00:00+05:30`) : undefined;
}
