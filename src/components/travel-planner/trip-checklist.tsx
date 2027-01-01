"use client";
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { addList, addTripItem, checklistsOf, leaveOutList, listsToAdd, removeTripItem, setChecked, setSkipped, tripChecklist, type Checklist } from "@/lib/checklists";
import type { Journey } from "@/lib/travel-planner";
import c from "./trip-checklist.module.css";
import u from "./ui.module.css";

/**
 * Before you go: the trip's checklist from the lists that match it. Tick an item, skip it, or add one just for this
 * trip. Lists can be added or left out for this trip, and the whole checklist can be turned off. Changes save quietly
 * a moment after the last one; a save that can't run yet is retried.
 */
export function TripChecklist({ journey, checklists, save, editLists }: { journey: Journey; checklists?: Checklist[]; save: (j: Journey) => Promise<boolean>; editLists?: (j: Journey) => void }) {
  const [draft, setDraft] = useState(""), [choosing, setChoosing] = useState(false), [edits, setEdits] = useState<Journey>();
  // Only the checklist is kept here; the rest of the trip follows what is saved.
  const j: Journey = edits ? { ...journey, checked: edits.checked, checkSkipped: edits.checkSkipped, checkExtra: edits.checkExtra, checkLists: edits.checkLists, checkListsSkipped: edits.checkListsSkipped, checkOff: edits.checkOff } : journey;
  const pending = useRef<Journey | undefined>(undefined), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Always save through the newest callback: an older one would compare against the trip as it was before the last save.
  const latest = useRef(save); useEffect(() => { latest.current = save; });
  const flush = () => { const next = pending.current; if (!next) return; void latest.current(next).then(ok => { if (pending.current !== next) return; if (ok) pending.current = undefined; else timer.current = setTimeout(flush, 800); }); };
  const change = (next: Journey) => { setEdits(next); pending.current = next; clearTimeout(timer.current); timer.current = setTimeout(flush, 600); };
  // Save anything still waiting when the page closes.
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) void latest.current(pending.current); }, []);
  const groups = tripChecklist({ checklists }, j), all = groups.flatMap(g => g.items), lists = checklistsOf({ checklists }), more = listsToAdd({ checklists }, j);
  const left = all.filter(i => !i.done && !i.skipped).length, extra = new Set((j.checkExtra ?? []).map(v => v.toLowerCase()));
  const openLists = async () => { clearTimeout(timer.current); const next = pending.current; pending.current = undefined; if (next) await save(next); editLists?.(j); };
  return <section className={u.card} aria-label="Before you go">
    <div className={c.head}><h2 className={u.h2}>Before you go</h2>{!j.checkOff && all.length > 0 && <span className={u.muted}>{left ? `${left} left` : "All done"}</span>}</div>
    <div className={c.tools}>{editLists && <button type="button" className={u.btn} onClick={() => void openLists()}>Edit lists</button>}
      {!j.checkOff && more.length > 0 && <button type="button" className={u.btn} aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>Add a list</button>}
      <button type="button" className={u.btn} data-kind="quiet" onClick={() => change({ ...j, checkOff: j.checkOff ? undefined : true })}>{j.checkOff ? "Use a checklist" : "Skip for this trip"}</button></div>
    {choosing && !j.checkOff && more.length > 0 && <div className={c.choices} role="group" aria-label="Lists to add">{more.map(l => <button key={l.id} type="button" className={u.btn} onClick={() => { change(addList(j, l)); setChoosing(false); }}><Plus size={15} aria-hidden="true" />{l.name}</button>)}</div>}
    {j.checkOff ? <p className={u.muted}>Skipped. You won’t be reminded about it.</p> : <>
      {groups.map(g => { const list = g.id ? lists.find(l => l.id === g.id) : undefined; return <div key={g.id ?? "trip"} role="group" aria-label={g.id ? g.name : "Only this trip"}>
        <div className={c.name}><span>{g.id ? g.name : "Only this trip"}</span>{list && <button type="button" aria-label={`Leave out ${g.name} for this trip`} onClick={() => change(leaveOutList(j, list))}>Leave out</button>}</div>
        {g.items.map(i => <div key={i.text} className={c.item} data-off={i.done || i.skipped || undefined} data-skipped={i.skipped || undefined}>
          <label><input type="checkbox" checked={i.done} onChange={e => change(setChecked(j, i.text, e.target.checked))} /><span>{i.text}</span></label>
          {extra.has(i.text.toLowerCase()) ? <button type="button" aria-label={`Remove ${i.text}`} onClick={() => change(removeTripItem(j, i.text))}>Remove</button>
            : !i.done && <button type="button" aria-label={`${i.skipped ? "Undo skipping" : "Skip"} ${i.text}`} onClick={() => change(setSkipped(j, i.text, !i.skipped))}>{i.skipped ? "Undo" : "Skip"}</button>}
        </div>)}
      </div>; })}
      {!groups.length && <p className={u.muted}>No list applies to this trip.</p>}
      <form className={c.add} onSubmit={e => { e.preventDefault(); if (!draft.trim()) return; change(addTripItem(j, draft)); setDraft(""); }}>
        <Plus size={18} aria-hidden="true" /><input aria-label="Add an item for this trip" placeholder="Add an item" maxLength={100} value={draft} onChange={e => setDraft(e.target.value)} />{draft.trim() && <button type="submit">Add</button>}
      </form></>}
  </section>;
}
