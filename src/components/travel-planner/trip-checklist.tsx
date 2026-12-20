"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { addTripItem, removeTripItem, setChecked, setSkipped, tripChecklist, type Checklist } from "@/lib/checklists";
import type { Journey } from "@/lib/travel-planner";
import s from "./planner.module.css";
import d from "./journey-detail.module.css";
import c from "./trip-checklist.module.css";

/**
 * Before You Go: the trip's checklist from the lists that match it, as in the RailWatch app. Tick an item, mark it
 * not needed, or add one just for this trip. Changes save quietly a moment after the last one; a save that can't
 * run yet (another is in progress) is retried.
 */
export function TripChecklist({ journey, checklists, save }: { journey: Journey; checklists?: Checklist[]; save: (j: Journey) => Promise<boolean> }) {
  const [draft, setDraft] = useState(""), [j, setJ] = useState(journey);
  const pending = useRef<Journey | undefined>(undefined), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = () => { const next = pending.current; if (!next) return; void save(next).then(ok => { if (pending.current !== next) return; if (ok) pending.current = undefined; else timer.current = setTimeout(flush, 800); }); };
  const change = (next: Journey) => { setJ(next); pending.current = next; clearTimeout(timer.current); timer.current = setTimeout(flush, 600); };
  // Save anything still waiting when the panel closes.
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) void save(pending.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- on unmount only
  const groups = tripChecklist({ checklists }, j), all = groups.flatMap(g => g.items);
  const handled = all.filter(i => i.done || i.skipped).length;
  const extra = new Set((j.checkExtra ?? []).map(v => v.toLowerCase()));
  return <section className={`${d.section} ${c.panel}`} aria-label="Before you go">
    <div className={d.line}><h3>Before You Go</h3><span className={d.note}>{handled} of {all.length}</span></div>
    {groups.map(g => <fieldset key={g.name} className={c.group}><legend>{g.name}</legend>
      {g.items.map(i => <div key={i.text} className={c.item} data-done={i.done || undefined} data-skipped={i.skipped || undefined}>
        <label className={s.check}><input type="checkbox" checked={i.done} onChange={e => change(setChecked(j, i.text, e.target.checked))} /><span>{i.text}</span></label>
        <button type="button" className={s.textButton} aria-pressed={i.skipped} onClick={() => change(setSkipped(j, i.text, !i.skipped))}>{i.skipped ? "Needed" : "Not needed"}</button>
        {extra.has(i.text.toLowerCase()) && <button type="button" className={c.remove} aria-label={`Remove ${i.text}`} onClick={() => change(removeTripItem(j, i.text))}><X size={16} aria-hidden="true" /></button>}
      </div>)}
    </fieldset>)}
    <form className={c.add} onSubmit={e => { e.preventDefault(); if (!draft.trim()) return; change(addTripItem(j, draft)); setDraft(""); }}>
      <input aria-label="Add an item for this trip" placeholder="Add an item for this trip" maxLength={100} value={draft} onChange={e => setDraft(e.target.value)} />
      <button type="submit" className={s.secondary} disabled={!draft.trim()}>Add</button>
    </form>
    <p className={d.note}>Edit your lists in Settings › Trips & days off › Checklists.</p>
  </section>;
}
