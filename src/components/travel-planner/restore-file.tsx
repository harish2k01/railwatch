"use client";
import { useState } from "react";
import { exportName, plannerCounts, type PlannerCounts } from "@/lib/planner-file";
import type { Planner } from "@/lib/travel-planner";
import s from "./planner.module.css";
import r from "./restore-file.module.css";

const ROWS: [keyof PlannerCounts, string][] = [["trips", "Trips"], ["upcoming", "Still to come"], ["routines", "Routines"], ["daysOff", "Days off"], ["checklists", "Checklists"], ["tickets", "Ticket PDFs"]];

/** What is here next to what the file has, with an export first for anyone unsure. Nothing changes until Replace. */
export function RestoreFile({ name, here, next, missing, exportFirst, replace, cancel }: { name: string; here: Planner; next: Planner; missing: number; exportFirst: () => Promise<boolean>; replace: () => Promise<boolean>; cancel: () => void }) {
  const [busy, setBusy] = useState(""), [exported, setExported] = useState(false);
  const now = plannerCounts(here), file = plannerCounts(next);
  const fewer = file.trips < now.trips;
  async function run(label: string, action: () => Promise<boolean>) { setBusy(label); try { return await action(); } finally { setBusy(""); } }
  return <div className={r.restore}>
    <table className={r.table}><caption className={r.caption}>{name}</caption><thead><tr><td /><th scope="col">Here now</th><th scope="col">In the file</th></tr></thead>
      <tbody>{ROWS.map(([key, label]) => <tr key={key}><th scope="row">{label}</th><td>{now[key]}</td><td data-changed={now[key] !== file[key] || undefined}>{file[key]}</td></tr>)}</tbody></table>
    {missing > 0 && <p className={r.warn} role="status">{missing} ticket {missing === 1 ? "PDF is" : "PDFs are"} missing from this file. Those trips keep their details without the PDF.</p>}
    {fewer && <p className={r.warn} role="status">The file has fewer trips than you have here.</p>}
    <p className={s.help}>Everything here is replaced by the file, including settings. Telegram, calendar and device connections stay as they are.</p>
    <div className={r.actions}>
      <button type="button" className={s.secondary} disabled={Boolean(busy)} onClick={() => void run("export", exportFirst).then(ok => { if (ok) setExported(true); })}>{busy === "export" ? "Exporting…" : exported ? `Saved ${exportName()}` : "Export What’s Here First"}</button>
      <span className={r.end}><button type="button" className={s.secondary} disabled={Boolean(busy)} onClick={cancel}>Cancel</button><button type="button" className={s.primary} disabled={Boolean(busy)} onClick={() => void run("replace", replace)}>{busy === "replace" ? "Restoring…" : "Replace"}</button></span>
    </div>
  </div>;
}
