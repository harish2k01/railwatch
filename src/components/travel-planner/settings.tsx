"use client";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePush } from "@/components/browser-push";
import { PwaInstall, useInstalled } from "@/components/pwa-install";
import { checklistsOf } from "@/lib/checklists";
import { apiRequest } from "@/lib/client-api";
import type { FeaturePolicy } from "@/lib/feature-policy";
import { offlineCount, offlineEnabled, offlineSupported, setOfflineEnabled } from "@/lib/offline-tickets";
import { scheduleSummary } from "@/lib/reminder-summary";
import { clockFor, DEFAULT_BOOKING_RULES, defaultTatkalSchedule, type Planner } from "@/lib/travel-planner";
import { ChecklistSettings } from "./checklist-settings";
import { Connections, type ConnectionStatus } from "./connections";
import { CancellationFields, DAYS, Field, legacySchedule, Modal, ScheduleFields, scheduleFromForm, Weekdays } from "./forms";
import { TimeInput } from "./date-time-input";
import { ReminderOperations } from "./operations";
import { ProviderSettings } from "./providers";
import { Select } from "./select";
import { Title } from "./shell";
import s from "./planner.module.css";
import u from "./ui.module.css";

type Delivery = { lastSent: string | null; next: string | null; failing: { at: string; error: string } | null };
type Status = ConnectionStatus & { deliveries?: Record<string, Delivery> };
type Health = { system?: { version: string; updateAvailable: boolean; latest: { tag: string; url: string } | null }; health: { succeededAt: string | null; exhausted: number; alerts: string[] } };
type Sheet = "telegram" | "booking" | "tatkal" | "cancel" | "quiet" | "delete" | "rules" | "ahead" | "daysoff" | "checklists" | "google" | "feed" | "features" | "health";
const TITLES: Record<Sheet, string> = { telegram: "Telegram", booking: "Booking reminders", tatkal: "Tatkal reminders", cancel: "Tickets to cancel", quiet: "Quiet hours", delete: "Clean up", rules: "IRCTC booking rules", ahead: "Plan regular trips", daysoff: "Days off each week", checklists: "Checklists", google: "Google Calendar", feed: "Calendar link", features: "Features", health: "Reminder delivery" };
const FEATURES = [["remindersEnabled", "Reminders"], ["telegramEnabled", "Telegram"], ["googleCalendarEnabled", "Google Calendar"], ["ticketUploadsEnabled", "Ticket PDFs"], ["calendarExportEnabled", "Calendar file"]] as const;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const ist = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(new Date(iso));
const ago = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? `${m} ${m === 1 ? "minute" : "minutes"} ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${days(Math.round(m / 1440))} ago`; };

/** One setting: its name, an optional line under it, and its value or control. With `open` the whole row opens it. */
function Row({ title, hint, warn, value, open, children }: { title: string; hint?: string; warn?: boolean; value?: string; open?: () => void; children?: ReactNode }) {
  return <li className={u.row}><div className={u.text}>{open ? <button type="button" className={u.open} onClick={open}>{title}</button> : <b>{title}</b>}{hint && <small className={warn ? u.warnText : undefined}>{hint}</small>}</div>{value && <span className={u.value}>{value}</span>}{children && <div className={u.acts}>{children}</div>}</li>;
}
function Switch({ on, label, change, disabled }: { on: boolean; label: string; change: (next: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={u.switch} onClick={() => change(!on)}><span /></button>;
}
const Group = ({ id, title, tools, note, children }: { id: string; title: string; tools?: ReactNode; note?: string; children: ReactNode }) => <section id={`settings-${id}`} className={u.section} aria-labelledby={`settings-${id}-h`}><div className={u.head}><h2 id={`settings-${id}-h`} className={u.h2}>{title}</h2>{tools}</div><ul className={u.group}>{children}</ul>{note && <p className={u.note}>{note}</p>}</section>;

/** Every setting on one page; each row shows its value and opens a small form. */
export function Settings({ planner, policy, commit, refresh, notice, fail, backup, restore, exportCalendar, syncOffline }: {
  planner: Planner; policy: FeaturePolicy; commit: (next: Planner, message: string) => Promise<boolean>; refresh: () => Promise<void>; notice: (message: string) => void; fail: (message: string) => void;
  backup: () => void; restore: (file: File) => void; exportCalendar: () => void; syncOffline: () => Promise<number>;
}) {
  const st = planner.settings, rules = st.bookingRules ?? DEFAULT_BOOKING_RULES, push = usePush({ notice, fail }), installed = useInstalled();
  const [sheet, setSheet] = useState<Sheet | null>(null), [busy, setBusy] = useState(false), [status, setStatus] = useState<Status>(), [health, setHealth] = useState<Health>(), [provider, setProvider] = useState(0);
  const load = useCallback(() => { void apiRequest<Status>("/api/railwatch/connections", { cache: "no-store" }).then(setStatus).catch(() => undefined); }, []);
  useEffect(load, [load, push.connected]);
  useEffect(() => { void apiRequest<Health>("/api/settings/health").then(setHealth).catch(() => undefined); }, []);
  // Telegram and Google return here after their own consent page.
  useEffect(() => {
    const url = new URL(location.href), telegram = url.searchParams.get("telegram"), google = url.searchParams.get("google");
    if (!telegram && !google) return;
    const t = setTimeout(() => {
      url.searchParams.delete("telegram"); url.searchParams.delete("google"); history.replaceState(null, "", url.pathname + url.search + url.hash);
      if (telegram) { if (telegram === "connected") notice("Telegram connected."); else fail("Telegram didn’t connect. Try again, or pair with a code."); setSheet("telegram"); }
      else { if (google === "connected") notice("Google Calendar connected."); else fail("Google Calendar didn’t connect. Try again."); setSheet("google"); }
    }, 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const close = () => { setSheet(null); load(); }, set = (patch: Partial<Planner["settings"]>, message = "Saved.") => commit({ ...planner, settings: { ...st, ...patch } }, message);
  async function patchApp(body: object) { setBusy(true); try { await apiRequest("/api/settings", { method: "PATCH", body: JSON.stringify(body) }); await refresh(); notice("Saved."); return true; } catch (e) { fail(e instanceof Error ? e.message : "Could not save."); return false; } finally { setBusy(false); } }

  const normal = st.bookingSchedule ?? legacySchedule(st.reminderTimes, clockFor(st.reminderClock, rules.opensAt)), tatkal = st.tatkalSchedule ?? defaultTatkalSchedule(rules), nonAc = st.tatkalNonAcSchedule ?? defaultTatkalSchedule(rules, "non_ac");
  const device = status?.deliveries?.PUSH, telegram = status?.telegram, chat = status?.deliveries?.TELEGRAM, lists = checklistsOf(planner).length, week = [...st.weekendDays].sort((a, b) => (a - st.weekStartsOn + 7) % 7 - (b - st.weekStartsOn + 7) % 7).map(d => DAYS[d]).join(", ");
  async function test() {
    if (push.connected) await push.run("test");
    if (telegram?.enabled) await apiRequest("/api/railwatch/telegram", { method: "POST", body: JSON.stringify({ action: "test" }) }).then(() => notice(push.connected ? "Test sent to this device and Telegram." : "Test sent to Telegram.")).catch(e => fail(e.message));
  }

  /** Saves the open form: what it changes depends on the sheet. */
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const f = new FormData(event.currentTarget), n = (key: string) => Number(f.get(key)), text = (key: string) => String(f.get(key) ?? "");
    let saved = false;
    if (sheet === "rules") saved = await patchApp({ bookingWindowDays: n("bookingWindowDays"), bookingOpensAt: text("bookingOpensAt"), tatkalDaysBefore: n("tatkalDaysBefore"), tatkalAcAt: text("tatkalAcAt"), tatkalNonAcAt: text("tatkalNonAcAt") });
    else if (sheet === "ahead") saved = await patchApp({ routineHorizonMode: text("routineHorizonMode"), ...(f.has("routineMonthsAhead") ? { routineMonthsAhead: n("routineMonthsAhead") } : {}), ...(f.has("routineTicketCount") ? { routineTicketCount: n("routineTicketCount") } : {}) });
    else if (sheet === "features") saved = await patchApp(Object.fromEntries(FEATURES.map(([key]) => [key, f.has(key)])));
    else {
      const weekendDays = f.getAll("weekendDays").map(Number);
      if (sheet === "daysoff" && weekendDays.length > 6) { fail("Keep at least one working day, so long weekends can be found."); return; }
      const patch: Partial<Planner["settings"]> = sheet === "booking" ? { bookingSchedule: scheduleFromForm(f, "normal"), bookingCountdown: f.has("bookingCountdown") }
        : sheet === "tatkal" ? { tatkalSchedule: scheduleFromForm(f, "tatkal"), tatkalNonAcSchedule: scheduleFromForm(f, "tatkal_non_ac") }
        : sheet === "cancel" ? { cancellationEnabled: f.has("cancellationEnabled"), cancellationTime: f.has("cancellationTime") ? text("cancellationTime") : st.cancellationTime, cancellationSchedule: scheduleFromForm(f, "cancel") }
        : sheet === "quiet" ? { quietHours: { enabled: f.has("quietHoursEnabled"), start: text("quietHoursStart"), end: text("quietHoursEnd") } }
        : sheet === "delete" ? { ticketRetentionDays: n("ticketRetentionDays"), cancelledArchiveDays: n("cancelledArchiveDays") } : { weekendDays };
      setBusy(true); try { saved = await set(patch); } finally { setBusy(false); }
    }
    if (saved) setSheet(null);
  }
  const number = (name: string, label: string, value: number, min: number, max: number) => <Field label={label}><input name={name} type="number" required min={min} max={max} defaultValue={value} /></Field>;
  const time = (name: string, label: string, value: string) => <Field label={label}><TimeInput name={name} required defaultValue={value} /></Field>;
  const fields: Partial<Record<Sheet, ReactNode>> = {
    booking: <><ScheduleFields prefix="normal" initial={normal} /><label className={s.check}><input name="bookingCountdown" type="checkbox" defaultChecked={st.bookingCountdown !== false} />Countdown 15 minutes before it opens</label></>,
    tatkal: <><h3>AC, opens {rules.tatkalAcAt}</h3><ScheduleFields prefix="tatkal" initial={tatkal} /><h3>Non-AC, opens {rules.tatkalNonAcAt}</h3><ScheduleFields prefix="tatkal_non_ac" initial={nonAc} /></>,
    cancel: <CancellationFields enabled={st.cancellationEnabled} time={st.cancellationTime} schedule={st.cancellationSchedule} />,
    quiet: <><label className={s.check}><input name="quietHoursEnabled" type="checkbox" defaultChecked={Boolean(st.quietHours?.enabled)} />Hold reminders during these hours</label><div className={s.formGrid}>{time("quietHoursStart", "From", st.quietHours?.start ?? "22:00")}{time("quietHoursEnd", "To", st.quietHours?.end ?? "07:00")}</div><p className={s.help}>Held reminders arrive when quiet hours end. The countdown just before booking opens is never held.</p></>,
    delete: <><div className={s.formGrid}>{number("ticketRetentionDays", "Delete ticket PDFs after (days)", st.ticketRetentionDays ?? 7, 1, 3650)}{number("cancelledArchiveDays", "Archive cancelled and skipped trips after (days)", st.cancelledArchiveDays ?? 7, 1, 3650)}</div><p className={s.help}>PDFs are counted from the trip, and can’t be brought back once deleted. The trip and its details stay. A shorter time can delete older PDFs as soon as you save.</p></>,
    rules: <><h3>Booking</h3><div className={s.formGrid}>{number("bookingWindowDays", "Opens this many days before travel", policy.bookingWindowDays, 1, 365)}{time("bookingOpensAt", "Opens at", policy.bookingOpensAt)}</div><h3>Tatkal</h3><div className={s.formGrid}>{number("tatkalDaysBefore", "Opens this many days before the train starts", policy.tatkalDaysBefore, 0, 30)}{time("tatkalAcAt", "AC opens at", policy.tatkalAcAt)}{time("tatkalNonAcAt", "Non-AC opens at", policy.tatkalNonAcAt)}</div><p className={s.help}>Booking dates and countdowns follow. Reminder times you set yourself stay as they are.</p></>,
    ahead: <AheadFields policy={policy} />,
    daysoff: <><Weekdays weekStartsOn={st.weekStartsOn} name="weekendDays" selected={st.weekendDays} /><p className={s.help}>Long weekends are worked out from these and your holidays.</p></>,
    features: <>{FEATURES.map(([key, label]) => <label key={key} className={s.check}><input type="checkbox" name={key} defaultChecked={policy[key]} />{label}</label>)}<p className={s.help}>Turning one off hides it and stops what it does. Nothing is deleted.</p></>,
  };
  const telegramValue = !status ? "" : telegram ? telegram.enabled ? "Connected" : "Paused" : status.telegramReady ? "Connect" : "Set up", googleValue = !status ? "" : status.google ? status.google.enabled ? "Connected" : "Paused" : status.googleReady ? "Connect" : "Set up";

  return <>
    <Title title="Settings" back={<Link href="/" className={`${u.btn} ${u.phoneOnly}`} data-kind="icon" aria-label="Back to Today"><ChevronLeft size={22} aria-hidden="true" /></Link>} />
    <div className={u.two}>
      <div className={u.col}>
        {policy.remindersEnabled && <Group id="reminders" title="Reminders" tools={(push.connected || telegram?.enabled) && <button type="button" className={u.link} disabled={push.busy} onClick={() => void test()}>Send a test</button>}>
          <Row title="This device" warn={Boolean(push.connected && device?.failing)} hint={!push.supported ? "Needs HTTPS. On iPhone, install RailWatch first." : push.connected ? device?.failing ? `Not arriving. ${device.failing.error}` : device?.next ? `Next: ${ist(device.next)}` : undefined : "Off"}><Switch on={push.connected} label="Reminders on this device" disabled={!push.supported || push.busy} change={on => void push.run(on ? "enable" : "remove")} /></Row>
          {policy.telegramEnabled && <Row title="Telegram" warn={Boolean(telegram?.enabled && chat?.failing)} hint={telegram?.enabled && chat?.failing ? `Not arriving. ${chat.failing.error}` : undefined} value={telegramValue} open={() => setSheet("telegram")} />}
          <Row title="Booking" hint={scheduleSummary(normal)} value="Change" open={() => setSheet("booking")} />
          <Row title="Tatkal" hint="AC and non-AC" value="Change" open={() => setSheet("tatkal")} />
          <Row title="PNR and Tatkal backup" hint="For waitlisted and RAC tickets"><Switch on={st.pnrNudges !== false} label="PNR and Tatkal backup" change={on => void set({ pnrNudges: on })} /></Row>
          <Row title="Tickets to cancel" hint={!st.cancellationEnabled ? "Off" : st.cancellationSchedule ? scheduleSummary(st.cancellationSchedule) : `Daily at ${st.cancellationTime}`} open={() => setSheet("cancel")}><Switch on={st.cancellationEnabled} label="Tickets to cancel reminders" change={on => void set({ cancellationEnabled: on })} /></Row>
          <Row title="Quiet hours" value={st.quietHours?.enabled ? `${st.quietHours.start} to ${st.quietHours.end}` : "Off"} open={() => setSheet("quiet")} />
        </Group>}
        <Group id="devices" title="Your data">
          <Row title="Export" hint="Everything, with ticket PDFs"><button type="button" className={u.btn} onClick={backup}>Export</button></Row>
          <Row title="Restore" hint="From a RailWatch file"><label className={u.btn}>Choose file<input type="file" accept="application/json,.json" className={u.srOnly} onChange={e => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ""; }} /></label></Row>
          <Row title="Delete ticket PDFs" value={`${days(st.ticketRetentionDays ?? 7)} after the trip`} open={() => setSheet("delete")} />
          <OfflineRow sync={syncOffline} />
          {!installed && <Row title="Install" hint="Open it like an app"><PwaInstall /></Row>}
        </Group>
      </div>
      <div className={u.col}>
        <Group id="rules" title="IRCTC booking rules" note="Change these if IRCTC does. Booking dates and reminders move with them.">
          <Row title="Booking opens" value={`${days(policy.bookingWindowDays)} before`} open={() => setSheet("rules")} />
          <Row title="Opening time" value={policy.bookingOpensAt} open={() => setSheet("rules")} />
          <Row title="Tatkal opens" value={`${days(policy.tatkalDaysBefore)} before`} open={() => setSheet("rules")} />
          <Row title="Tatkal, AC" value={policy.tatkalAcAt} open={() => setSheet("rules")} />
          <Row title="Tatkal, non-AC" value={policy.tatkalNonAcAt} open={() => setSheet("rules")} />
        </Group>
        <Group id="trips" title="Planning">
          <Row title="Plan regular trips" value={policy.routineHorizonMode === "months" ? `${policy.routineMonthsAhead} ${policy.routineMonthsAhead === 1 ? "month" : "months"} ahead` : `${policy.routineTicketCount} trips ahead`} open={() => setSheet("ahead")} />
          <Row title="Days off each week" value={week || "None"} open={() => setSheet("daysoff")} />
          <Row title="Checklists" value={`${lists} ${lists === 1 ? "list" : "lists"}`} open={() => setSheet("checklists")} />
          <Row title="Theme"><select className={u.pick} aria-label="Theme" value={st.theme} onChange={e => void set({ theme: e.target.value as "light" | "dark" }, "")}><option value="light">Light</option><option value="dark">Dark</option></select></Row>
          <Row title="Week starts on"><select className={u.pick} aria-label="Week starts on" disabled={busy} value={policy.weekStartsOn} onChange={e => void patchApp({ weekStartsOn: Number(e.target.value) })}><option value="0">Sunday</option><option value="1">Monday</option></select></Row>
        </Group>
        {(policy.googleCalendarEnabled || policy.calendarExportEnabled) && <Group id="connections" title="Calendar">
          {policy.googleCalendarEnabled && <Row title="Google Calendar" warn={Boolean(status?.google?.lastError)} hint={status?.google?.lastError ?? undefined} value={googleValue} open={() => setSheet("google")} />}
          {policy.calendarExportEnabled && <><Row title="Calendar link" value="Get link" open={() => setSheet("feed")} /><Row title="Calendar file"><button type="button" className={u.btn} onClick={exportCalendar}>Download</button></Row></>}
        </Group>}
      </div>
    </div>
    <p className={u.foot}><span>{health?.system && `Version ${health.system.version.replace(/^v/, "")}. `}{health && (health.health.succeededAt ? `Reminders last checked ${ago(health.health.succeededAt)}.` : "Reminders haven’t been checked yet.")}</span>
      {health?.system?.updateAvailable && health.system.latest && <a className={u.link} href={health.system.latest.url} target="_blank" rel="noreferrer">{health.system.latest.tag} is out</a>}
      <button type="button" className={u.link} onClick={() => setSheet("health")}>Delivery details{health && (health.health.exhausted || health.health.alerts.length) ? " (needs a look)" : ""}</button><button type="button" className={u.link} onClick={() => setSheet("features")}>Features</button></p>
    {sheet && <Modal key={sheet} title={TITLES[sheet]} close={close} guard={sheet !== "health" && sheet !== "feed"} wide={sheet === "health" || sheet === "checklists"}>
      {fields[sheet] ? <form className={`${s.form} ${u.sheet}`} onSubmit={e => void submit(e)}>{fields[sheet]}<div className={s.formFooter}><button className={u.btn} data-kind="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button></div></form>
        : <div className={`${s.form} ${u.sheet}`}>
          {sheet === "checklists" && <ChecklistSettings planner={planner} commit={commit} done={close} />}
          {sheet === "health" && <ReminderOperations notice={notice} />}
          {sheet === "feed" && <CalendarFeed />}
          {(sheet === "telegram" || sheet === "google") && <><Connections key={provider} part={sheet} policy={policy} notice={notice} fail={fail} />
            {status && <details className={s.advancedConfig} open={sheet === "telegram" ? !status.telegramReady : !status.googleReady}><summary>{sheet === "telegram" ? "Bot" : "Google project"}</summary><ProviderSettings provider={sheet} notice={notice} saved={() => { setProvider(v => v + 1); load(); }} /></details>}</>}
        </div>}
    </Modal>}
  </>;
}

/** How far ahead regular trips are added: by months, or by a number of trips. */
function AheadFields({ policy }: { policy: FeaturePolicy }) {
  const [mode, setMode] = useState(policy.routineHorizonMode);
  return <><div className={s.formGrid}><Field label="Plan by"><Select name="routineHorizonMode" value={mode} onChange={e => setMode(e.target.value as typeof mode)}><option value="months">Months ahead</option><option value="count">Number of trips</option></Select></Field>
    {mode === "months" ? <Field label="Months"><input name="routineMonthsAhead" type="number" min={1} max={24} required defaultValue={policy.routineMonthsAhead} /></Field> : <Field label="Trips for each regular trip"><input name="routineTicketCount" type="number" min={1} max={100} required defaultValue={policy.routineTicketCount} /></Field>}</div>
    <p className={s.help}>New trips are added as time passes. Booked and edited trips are kept.</p></>;
}

/** Keeps tickets for the next three days on this device. */
function OfflineRow({ sync }: { sync: () => Promise<number> }) {
  const [state, setState] = useState({ on: false, count: 0, supported: true }), [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; const supported = offlineSupported(), on = supported && offlineEnabled(); void offlineCount().then(count => { if (live) setState({ on, count, supported }); }); return () => { live = false; }; }, []);
  async function change(on: boolean) { setOfflineEnabled(on); setState(old => ({ ...old, on })); setBusy(true); try { if (on) await sync(); const count = on ? await offlineCount() : 0; setState(old => ({ ...old, count })); } finally { setBusy(false); } }
  return <Row title="Tickets without signal" hint={!state.supported ? "This browser can’t store tickets safely." : state.on ? `${state.count} ${state.count === 1 ? "ticket" : "tickets"} kept here, for the next 3 days` : "Keep the next 3 days on this device"}><Switch on={state.on} label="Tickets without signal" disabled={busy || !state.supported} change={on => void change(on)} /></Row>;
}

/** A private address that other calendars follow. */
function CalendarFeed() {
  const [url, setUrl] = useState(""), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false), [error, setError] = useState("");
  async function issue() { setBusy(true); setError(""); try { setUrl((await apiRequest<{ url: string }>("/api/railwatch/calendar/feed", { method: "POST", body: "{}" })).url); setCopied(false); } catch (e) { setError(e instanceof Error ? e.message : "Could not make the link."); } finally { setBusy(false); } }
  return <><p className={s.help}>Add this link once in Google Calendar, Outlook or Apple Calendar, and trips, booking openings and days off stay up to date. Anyone with the link can see them.</p>
    {url ? <><Field label="Calendar link"><input readOnly value={url} onFocus={e => e.currentTarget.select()} /></Field><p className={s.help}>Google Calendar: Other calendars, +, From URL. Outlook: Add calendar, Subscribe from web.</p></> : <p className={s.help}>Making a new link stops the previous one.</p>}
    {error && <p role="alert" className={u.warnText}>{error}</p>}
    <div className={s.formFooter}><button type="button" className={u.btn} data-kind="primary" disabled={busy} onClick={() => { if (url) void navigator.clipboard.writeText(url).then(() => setCopied(true)); else void issue(); }}>{busy ? "Working…" : url ? copied ? "Copied" : "Copy" : "Make a link"}</button></div></>;
}
