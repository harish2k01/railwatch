"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { checklistsOf, ruleLabel, type Checklist, type ChecklistKind } from "@/lib/checklists";
import type { Planner } from "@/lib/travel-planner";
import { Field } from "./form-ui";
import s from "./planner.module.css";
import c from "./trip-checklist.module.css";

const KINDS: { kind: ChecklistKind; label: string; values?: string }[] = [
  { kind: "always", label: "Every trip" }, { kind: "class", label: "Class", values: "Classes, e.g. SL, 3A" }, { kind: "train", label: "Train", values: "Train numbers, e.g. 12345" },
  { kind: "to", label: "Destination", values: "Station codes, e.g. MAS" }, { kind: "overnight", label: "Overnight trips" }, { kind: "tatkal", label: "Tatkal trips" },
];
const split = (v: string) => v.split(/[,\n]/).map(x => x.trim()).filter(Boolean);

/**
 * Settings › Preferences › Checklists: the lists trips are checked against, as in the RailWatch app. A trip shows the
 * items of every list that matches it, once each. Saving replaces the default Every Trip list.
 */
export function ChecklistSettings({ planner, commit }: { planner: Planner; commit: (planner: Planner, message: string) => Promise<boolean> }) {
  const [lists, setLists] = useState<Checklist[]>(() => checklistsOf(planner)), [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState(planner.settings.checklistNudge !== false);
  const edit = (i: number, patch: Partial<Checklist>) => setLists(ls => ls.map((l, k) => k === i ? { ...l, ...patch } : l));
  async function save() {
    setBusy(true);
    const clean = lists.map(l => ({ ...l, name: l.name.trim() || "Checklist", items: [...new Set(l.items.map(i => i.trim()).filter(Boolean))].slice(0, 100), rule: { kind: l.rule.kind, values: KINDS.find(k => k.kind === l.rule.kind)?.values ? l.rule.values : [] } }));
    try { await commit({ ...planner, checklists: clean, settings: { ...planner.settings, checklistNudge: nudge } }, "Checklists saved."); } finally { setBusy(false); }
  }
  return <div className={s.formSection}>
    <p className={s.help}>A trip shows the items of every list that matches it, once each. Use “Not needed” on a trip to skip an item just for that trip. “Ticket saved offline” ticks itself once a ticket is attached.</p>
    {lists.map((l, i) => { const kind = KINDS.find(k => k.kind === l.rule.kind)!; return <fieldset key={l.id} className={c.group}><legend>{l.name || "New list"} · {ruleLabel(l.rule)}</legend>
      <div className={s.formGrid}>
        <Field label="List name"><input value={l.name} maxLength={80} onChange={e => edit(i, { name: e.target.value })} /></Field>
        <Field label="Use when"><select value={l.rule.kind} onChange={e => edit(i, { rule: { kind: e.target.value as ChecklistKind, values: [] } })}>{KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select></Field>
        {kind.values && <Field label={kind.values}><input value={l.rule.values.join(", ")} onChange={e => edit(i, { rule: { ...l.rule, values: split(e.target.value).slice(0, 50) } })} /></Field>}
      </div>
      <Field label="Items, one per line"><textarea rows={Math.max(3, l.items.length + 1)} value={l.items.join("\n")} onChange={e => edit(i, { items: e.target.value.split("\n") })} /></Field>
      <button type="button" className={s.textButton} onClick={() => setLists(ls => ls.filter((_, k) => k !== i))}><Trash2 size={15} aria-hidden="true" />Delete List</button>
    </fieldset>; })}
    <button type="button" className={s.secondary} disabled={lists.length >= 50} onClick={() => setLists(ls => [...ls, { id: crypto.randomUUID(), name: "", items: [], rule: { kind: "always", values: [] } }])}><Plus size={15} aria-hidden="true" />Add a List</button>
    <label className={s.check}><input type="checkbox" checked={nudge} onChange={e => setNudge(e.target.checked)} />Remind me at 20:00 the evening before a booked trip while items are still open</label>
    <div className={s.settingsActions}><button type="button" className={s.primary} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save Checklists"}</button></div>
  </div>;
}
