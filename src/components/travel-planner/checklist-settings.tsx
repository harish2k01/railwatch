"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { checklistsOf, routeKey, ruleLabel, type Checklist, type ChecklistKind } from "@/lib/checklists";
import type { Journey, Planner } from "@/lib/travel-planner";
import { Field } from "./form-ui";
import { StationInput } from "./station-input";
import s from "./planner.module.css";
import c from "./trip-checklist.module.css";

const KINDS: { kind: ChecklistKind; label: string; values?: string }[] = [
  { kind: "always", label: "Every trip" }, { kind: "routine", label: "Trips from a regular trip" }, { kind: "route", label: "Trips on a route" }, { kind: "class", label: "Class", values: "Classes, e.g. SL, 3A" }, { kind: "train", label: "Train", values: "Train numbers, e.g. 12345" },
  { kind: "to", label: "Destination", values: "Station codes, e.g. MAS" }, { kind: "overnight", label: "Overnight trips" }, { kind: "tatkal", label: "Tatkal trips" }, { kind: "manual", label: "Only trips I add it to" },
];
const split = (v: string) => v.split(/[,\n]/).map(x => x.trim()).filter(Boolean);
/** Only these kinds of list keep values. */
const keepsValues = (kind: ChecklistKind) => ["routine", "route", "class", "train", "to"].includes(kind);

/**
 * The lists trips are checked against, in Settings and from Before You Go on a trip (`trip`), where a new list starts
 * attached to that trip's routine or route. A trip shows the items of every list that matches it, once each.
 */
export function ChecklistSettings({ planner, commit, trip, done }: { planner: Planner; commit: (planner: Planner, message: string) => Promise<boolean>; trip?: Journey; done?: () => void }) {
  const [lists, setLists] = useState<Checklist[]>(() => checklistsOf(planner)), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const [nudge, setNudge] = useState(planner.settings.checklistNudge !== false);
  const edit = (i: number, patch: Partial<Checklist>) => { setProblem(""); setLists(ls => ls.map((l, k) => k === i ? { ...l, ...patch } : l)); };
  const routine = trip && planner.rules.find(r => r.id === trip.ruleId);
  const fresh = (): Checklist => ({ id: crypto.randomUUID(), name: routine?.name ?? (trip ? `${trip.from} → ${trip.to}` : ""), items: [], rule: routine ? { kind: "routine", values: [routine.id] } : trip ? { kind: "route", values: [routeKey(trip)] } : { kind: "always", values: [] } });
  async function save() {
    const clean = lists.map(l => ({ ...l, name: l.name.trim() || "Checklist", items: [...new Set(l.items.map(i => i.trim()).filter(Boolean))].slice(0, 100), rule: { kind: l.rule.kind, values: keepsValues(l.rule.kind) ? l.rule.values : [] } }));
    const open = clean.find(l => keepsValues(l.rule.kind) && !l.rule.values.length || l.rule.kind === "route" && l.rule.values.some(v => v.split(">").some(x => !x.trim())));
    if (open) { setProblem(`Choose which trips “${open.name}” is for.`); return; }
    setBusy(true);
    try { if (await commit({ ...planner, checklists: clean, settings: { ...planner.settings, checklistNudge: nudge } }, "Checklists saved.")) done?.(); } finally { setBusy(false); }
  }
  return <div className={s.formSection}>
    {lists.map((l, i) => { const kind = KINDS.find(k => k.kind === l.rule.kind) ?? KINDS[0], [from = "", to = ""] = (l.rule.kind === "route" ? l.rule.values[0] ?? "" : "").split(">"); return <fieldset key={l.id} className={c.group}><legend>{[...new Set([l.name || "New list", ruleLabel(l.rule, planner.rules)])].join(" · ")}</legend>
      <div className={s.formGrid}>
        <Field label="List name"><input value={l.name} maxLength={80} onChange={e => edit(i, { name: e.target.value })} /></Field>
        <Field label="Use when"><select value={l.rule.kind} onChange={e => edit(i, { rule: { kind: e.target.value as ChecklistKind, values: [] } })}>{KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select></Field>
        {kind.values && <Field label={kind.values}><input defaultValue={l.rule.values.join(", ")} onChange={e => edit(i, { rule: { ...l.rule, values: split(e.target.value).slice(0, 50) } })} /></Field>}
        {l.rule.kind === "route" && <><Field label="From"><StationInput name={`from-${l.id}`} maxLength={80} value={from} onChange={e => edit(i, { rule: { kind: "route", values: [`${e.target.value}>${to}`] } })} /></Field><Field label="To"><StationInput name={`to-${l.id}`} maxLength={80} value={to} onChange={e => edit(i, { rule: { kind: "route", values: [`${from}>${e.target.value}`] } })} /></Field></>}
      </div>
      {l.rule.kind === "routine" && (planner.rules.length ? <fieldset className={c.choices}><legend>Regular trips</legend>{planner.rules.map(r => <label key={r.id} className={s.check}><input type="checkbox" checked={l.rule.values.includes(r.id)} onChange={e => edit(i, { rule: { kind: "routine", values: e.target.checked ? [...l.rule.values, r.id] : l.rule.values.filter(v => v !== r.id) } })} />{r.name}</label>)}</fieldset> : <p className={s.help}>You have no regular trips yet. Use “Trips on a route” instead.</p>)}
      <Field label="Items, one per line"><textarea rows={Math.max(3, l.items.length + 1)} value={l.items.join("\n")} onChange={e => edit(i, { items: e.target.value.split("\n") })} /></Field>
      <button type="button" className={s.textButton} onClick={() => setLists(ls => ls.filter((_, k) => k !== i))}><Trash2 size={15} aria-hidden="true" />Delete list</button>
    </fieldset>; })}
    <button type="button" className={s.secondary} disabled={lists.length >= 50} onClick={() => setLists(ls => [...ls, fresh()])}><Plus size={15} aria-hidden="true" />{routine ? `Add a list for ${routine.name}` : trip ? "Add a list for This Route" : "Add a list"}</button>
    <label className={s.check}><input type="checkbox" checked={nudge} onChange={e => setNudge(e.target.checked)} />Remind me at 20:00 the evening before a booked trip while items are still open</label>
    <p className={s.help}>“Ticket saved offline” ticks itself once a ticket is attached.</p>
    {problem && <p role="alert">{problem}</p>}
    <div className={s.settingsActions}><button type="button" className={s.primary} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button></div>
  </div>;
}
