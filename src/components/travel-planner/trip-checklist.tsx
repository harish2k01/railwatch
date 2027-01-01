"use client";
import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { addList, addTripItem, checklistsOf, leaveOutList, listsToAdd, removeTripItem, setChecked, setSkipped, tripChecklist, type Checklist } from "@/lib/checklists";
import type { Journey } from "@/lib/travel-planner";
import { ActionMenu } from "./action-menu";
import s from "./planner.module.css";
import d from "./journey-detail.module.css";
import c from "./trip-checklist.module.css";

/**
 * Before You Go: the trip's checklist from the lists that match it, as in the RailWatch app. Tick an item, mark it
 * not needed, or add one just for this trip. Lists can be added or left out for this trip, and the whole checklist can
 * be turned off. Changes save quietly a moment after the last one; a save that can't run yet is retried.
 */
export function TripChecklist({ journey, checklists, save, editLists }: { journey: Journey; checklists?: Checklist[]; save: (j: Journey) => Promise<boolean>; editLists?: (j: Journey) => void }) {
  const [draft, setDraft] = useState(""), [adding, setAdding] = useState(false), [j, setJ] = useState(journey);
  const pending = useRef<Journey | undefined>(undefined), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Always save through the newest callback: an older one would compare against the trip as it was before the last save.
  const latest = useRef(save); useEffect(() => { latest.current = save; });
  const flush = () => { const next = pending.current; if (!next) return; void latest.current(next).then(ok => { if (pending.current !== next) return; if (ok) pending.current = undefined; else timer.current = setTimeout(flush, 800); }); };
  const change = (next: Journey) => { setJ(next); pending.current = next; clearTimeout(timer.current); timer.current = setTimeout(flush, 600); };
  // Save anything still waiting when the panel closes.
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) void latest.current(pending.current); }, []);
  const groups = tripChecklist({ checklists }, j), all = groups.flatMap(g => g.items), lists = checklistsOf({ checklists });
  const handled = all.filter(i => i.done || i.skipped).length;
  const extra = new Set((j.checkExtra ?? []).map(v => v.toLowerCase()));
  const openLists = async () => { clearTimeout(timer.current); const next = pending.current; pending.current = undefined; if (next) await save(next); editLists?.(j); };
  const menu = <ActionMenu label="Checklist options" actions={[...(j.checkOff ? [] : listsToAdd({ checklists }, j).map(l => ({ label: `Add “${l.name}”`, onClick: () => change(addList(j, l)) }))), ...(editLists ? [{ label: "Edit my lists", onClick: () => void openLists() }] : []), { label: j.checkOff ? "Use a checklist" : "Skip for this trip", onClick: () => change({ ...j, checkOff: j.checkOff ? undefined : true }) }]} />;
  return <section className={`${d.section} ${c.panel}`} aria-label="Before you go">
    <div className={d.line}><h3>Before You Go</h3><span className={c.head}>{!j.checkOff && all.length > 0 && <span className={d.note}>{handled} of {all.length}</span>}{menu}</span></div>
    {j.checkOff ? <p className={d.note}>Skipped for this trip. You won’t be reminded about it.</p> : <>
      {groups.map(g => { const list = g.id ? lists.find(l => l.id === g.id) : undefined; return <fieldset key={g.id ?? "trip"} className={c.group}><legend>{g.name}</legend>
        {list && <button type="button" className={c.leave} aria-label={`Leave out ${g.name} for this trip`} onClick={() => change(leaveOutList(j, list))}>Leave Out</button>}
        {g.items.map(i => <div key={i.text} className={c.item} data-done={i.done || undefined} data-skipped={i.skipped || undefined}>
          <label className={s.check}><input type="checkbox" checked={i.done} onChange={e => change(setChecked(j, i.text, e.target.checked))} /><span>{i.text}</span></label>
          <button type="button" className={s.textButton} aria-pressed={i.skipped} onClick={() => change(setSkipped(j, i.text, !i.skipped))}>{i.skipped ? "Needed" : "Not needed"}</button>
          {extra.has(i.text.toLowerCase()) && <button type="button" className={c.remove} aria-label={`Remove ${i.text}`} onClick={() => change(removeTripItem(j, i.text))}><X size={16} aria-hidden="true" /></button>}
        </div>)}
      </fieldset>; })}
      {!groups.length && <p className={d.note}>No list applies to this trip. Add an item, or choose a list from the menu.</p>}
      {!adding ? <button type="button" className={c.addButton} onClick={() => setAdding(true)}><Plus size={16} aria-hidden="true" />Add an Item</button> : <form className={c.add} onSubmit={e => { e.preventDefault(); if (!draft.trim()) return; change(addTripItem(j, draft)); setDraft(""); }}>
        <input autoFocus aria-label="Add an item for this trip" placeholder="Add an item for this trip" maxLength={100} value={draft} onChange={e => setDraft(e.target.value)} />
        <button type="submit" className={s.secondary} disabled={!draft.trim()}>Add</button>
      </form>}</>}
  </section>;
}
