"use client";
import { useEffect, useRef, useState } from "react";
import type { Journey } from "@/lib/travel-planner";
import { chartTime, partlyCancelled, pnrSummary, suggestPnrCheck, tatkalBackupAt, waitlistedAfterChart, watchesChart } from "@/lib/pnr-status";
import { todayIST } from "@/lib/travel-planner";
import { apiRequest } from "@/lib/client-api";
import { ask } from "./confirm";
import u from "./ui.module.css";
import p from "./pnr-status.module.css";

/**
 * PNR status from Indian Railways' enquiry. The user answers the enquiry's CAPTCHA (shown here); RailWatch never
 * solves it. A cancelled status is only offered, never applied without confirming.
 */
const ist = (at: Date | string, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...options });
const LABELS: Record<string, string> = { CANCELLED: "Cancelled", CNF: "Confirmed", WL: "Waitlisted", RAC: "RAC" };

export function PnrStatus({ journey: j, saved, start: startNow = false }: { journey: Journey; saved: (journey: Journey) => void; /** Ask for the picture straight away. */ start?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [check, setCheck] = useState<{ token: string; image: string }>(), [answer, setAnswer] = useState("");
  const snapshot = j.pnrStatus?.pnr === j.pnr ? j.pnrStatus : undefined;
  const summary = snapshot ? pnrSummary(snapshot) : undefined;
  const active = ["booked", "cancellation_needed", "needs_booking"].includes(j.status);
  const suggest = !check && suggestPnrCheck(j, todayIST());
  const partly = snapshot ? partlyCancelled(snapshot) : undefined;
  const chart = watchesChart(j) ? chartTime(j) : undefined;
  const [openedAt] = useState(() => Date.now());
  const tatkal = tatkalBackupAt(j), tatkalOpens = tatkal && tatkal.getTime() > openedAt ? new Date(tatkal.getTime() + 15 * 60_000) : undefined;
  const history = [...(j.statusLog ?? [])].reverse();
  async function call<T>(body: object) { return apiRequest<T>("/api/railwatch/pnr", { method: "POST", body: JSON.stringify({ id: j.id, ...body }) }); }
  async function start() {
    setBusy(true); setError(""); setAnswer("");
    try { setCheck(await call<{ token: string; image: string }>({ action: "start" })); }
    catch (e) { setCheck(undefined); setError(e instanceof Error ? e.message : "Could not start the check."); }
    finally { setBusy(false); }
  }
  const begun = useRef(false);
  useEffect(() => { if (!startNow || begun.current) return; begun.current = true; const t = setTimeout(() => void start(), 0); return () => { clearTimeout(t); begun.current = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when opened by Check PNR
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (!check || !answer.trim()) return;
    setBusy(true); setError("");
    try { const result = await call<{ journey: Journey }>({ action: "answer", token: check.token, answer: answer.trim() }); setCheck(undefined); saved(result.journey); }
    catch (e) {
      setError(e instanceof Error ? e.message : "Could not check this ticket.");
      // Each picture takes one answer: fetch a fresh one for another try.
      const code = (e as { code?: string }).code;
      if (code === "PNR_CAPTCHA" || code === "PNR_EXPIRED") { setBusy(false); await start(); return; }
      setCheck(undefined);
    }
    finally { setBusy(false); }
  }
  async function markCancelled() {
    if (!await ask(`Indian Railways shows every passenger on this ticket cancelled. Mark ${j.from} → ${j.to} cancelled?`, { confirmLabel: "Mark cancelled", danger: true })) return;
    setBusy(true); setError("");
    try { saved((await call<{ journey: Journey }>({ action: "cancel" })).journey); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not update this journey."); }
    finally { setBusy(false); }
  }
  return <section className={u.card} aria-label="PNR status">
    <div className={p.head}><h2 className={u.h2}>PNR status</h2>{!check && <button type="button" className={u.btn} disabled={busy} onClick={() => void start()}>{busy ? "Loading…" : snapshot ? "Check again" : "Check status"}</button>}</div>
    {suggest && <p className={p.suggest}>Travel is close. Check the PNR for the latest status, chart and berth.</p>}
    {check && <form className={p.captcha} onSubmit={e => void submit(e)} aria-label="Indian Railways quick check">
      <p className={p.captchaHint}>Indian Railways asks for a quick check. Solve the sum to see your status.</p>
      <div className={p.captchaRow}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a one-off data: URL from the enquiry */}
        <img src={check.image} alt="Sum to solve" width={150} height={30} />
        <span className={p.equals} aria-hidden="true">=</span>
        <input aria-label="Answer to the sum" placeholder="Answer" inputMode="numeric" autoComplete="off" autoFocus maxLength={12} value={answer} onChange={e => setAnswer(e.target.value.replace(/[^0-9-]/g, ""))} disabled={busy} />
        <button type="submit" className={u.btn} data-kind="primary" disabled={busy || !answer.trim()}>{busy ? "Checking…" : "Check"}</button>
      </div>
      <div className={p.captchaActions}>
        <button type="button" className={u.link} disabled={busy} onClick={() => void start()}>New picture</button>
        <button type="button" className={u.link} disabled={busy} onClick={() => { setCheck(undefined); setError(""); }}>Cancel</button>
      </div>
    </form>}
    <p className={p.summary} data-status={summary}>{partly ? j.currentStatus : summary ? LABELS[summary] : snapshot ? "See passenger statuses" : "Not checked yet"}</p>
    {waitlistedAfterChart(j) && <p className={p.suggest} role="status">The chart is out and this ticket is still waitlisted. Indian Railways cancels waitlisted e-tickets after the chart and refunds them, so plan another way to travel.</p>}
    {chart && <p className={p.info}>Chart usually out {ist(chart, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })} IST. You’ll get a reminder to check it.</p>}
    {tatkalOpens && <p className={p.info}>Backup: Tatkal for this train opens {ist(tatkalOpens, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })} IST.</p>}
    {summary === "CANCELLED" && active && <div className={p.cancel}><span>Every passenger shows cancelled.</span><button type="button" className={u.btn} disabled={busy} onClick={() => void markCancelled()}>Mark cancelled</button></div>}
    {snapshot ? <>
      <p className={u.muted}>{snapshot.chartStatus || "Chart status unavailable"} · Last checked {new Date(snapshot.checkedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST</p>
      <div className={p.scroll}><table><caption className={p.caption}>Passenger booking and current status</caption><thead><tr><th>Passenger</th><th>Booked</th><th>Current</th><th>Coach / berth</th></tr></thead><tbody>{snapshot.passengers.map(person => <tr key={person.number}><th scope="row">{person.number}</th><td>{person.booking || "—"}</td><td>{person.current}</td><td>{[person.coach, person.berth].filter(Boolean).join(" / ") || "Not supplied"}</td></tr>)}</tbody></table></div>
    </> : null}
    {history.length > 0 && <details className={p.history}><summary>Status history ({history.length})</summary><ol>{history.map(e => <li key={e.at + e.status}><time dateTime={e.at}>{ist(e.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })}</time><span>{e.detail ?? LABELS[e.status] ?? e.status}</span></li>)}</ol></details>}
    {(error || (snapshot && j.pnrLastError)) && <p role="alert" className={p.error}>{error || j.pnrLastError}</p>}
    <a className={u.link} href="https://www.indianrail.gov.in/enquiry/PNR/PnrEnquiry.html" target="_blank" rel="noreferrer">Check on Indian Railways</a>
  </section>;
}
