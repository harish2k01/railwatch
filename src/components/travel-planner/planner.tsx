"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Moon, Settings2, Sun, TrainFront } from "lucide-react";
import { canBookAgain } from "@/lib/book-again";
import { apiRequest } from "@/lib/client-api";
import type { FeaturePolicy } from "@/lib/feature-policy";
import { parseHolidayICS } from "@/lib/holiday-ics";
import { journeyLink } from "@/lib/journey-links";
import type { JourneyPages } from "@/lib/journey-pages";
import { offlineEnabled, offlineTargets, syncOffline } from "@/lib/offline-tickets";
import { exportName } from "@/lib/planner-file";
import type { DashboardView } from "@/lib/planning-views";
import { parseSharedPnr, sharedPnrSummary } from "@/lib/pnr-text";
import type { RoutineChangePreview } from "@/lib/routine-overview";
import { addTicket, isSecondTicket, markOtherTicket } from "@/lib/second-ticket";
import { takeShared } from "@/lib/shared-inbox";
import type { TicketDetails } from "@/lib/ticket-details";
import { decodeBackupFiles, deleteTicketFile, exportFile, extractTicketFile, saveTicketFile, validateTicketFile } from "@/lib/ticket-files";
import { recognizeTicket } from "@/lib/ticket-ocr";
import { parseBookingStatus } from "@/lib/ticket-status";
import { addDays, calendarFile, daysBetween, EMPTY_PLANNER, findBreaks, formatDay, holidaySchema, isDay, migratePlanner, parseHolidayCSV, plannerSchema, skipForTimeOff, todayIST, transitionJourney, type Journey, type Planner, type Rule, type TicketAttachment } from "@/lib/travel-planner";
import type { AccountWorkspace } from "./account-app";
import { AdminPanel } from "./admin";
import { BookAgain } from "./book-again";
import { BookingDay } from "./booking-day";
import { ChecklistSettings } from "./checklist-settings";
import { ask, ConfirmHost } from "./confirm";
import { DateInput } from "./date-time-input";
import { FirstRun } from "./first-run";
import { Field, JourneyForm, Modal, RuleForm } from "./forms";
import { BusyPill, TopProgress } from "./loader";
import { NotificationBell } from "./notification-bell";
import { Plan } from "./plan";
import s from "./planner.module.css";
import { usePlanningView } from "./planning-views";
import { Profile } from "./profile";
import { RestoreFile } from "./restore-file";
import { Select } from "./select";
import { settingsNavigationAllowed } from "./settings-guard";
import { SettingsHub } from "./settings-hub";
import { TabBar, Title, TopBar, type Place } from "./shell";
import { TicketImport } from "./ticket-import";
import { TicketViewer } from "./ticket-viewer";
import { Tickets } from "./tickets";
import { Toast } from "./toast";
import { Today, type TripActions } from "./today";
import { Trip } from "./trip";
import { Trips, type TripView } from "./trips";
import u from "./ui.module.css";
import { useViewMotion } from "./view-motion";

type Editor = { type: "checklists"; journey?: Journey } | { type: "restore"; name: string; here: Planner; next: Planner; missing: number; files: { id: string; blob: Blob }[] } | { type: "tickets"; files?: File[] } | { type: "booking"; journey: Journey } | { type: "bookAgain"; journey: Journey } | { type: "journey"; journey?: Journey; date?: string; from?: string; to?: string } | { type: "rule"; rule?: Partial<Rule> } | { type: "holiday" } | { type: "import" } | null;
const placeOf = (path: string): Place => path.startsWith("/trips") ? "trips" : path.startsWith("/plan") ? "plan" : path.startsWith("/tickets") ? "tickets" : path.startsWith("/settings") ? "settings" : "today";
/** Parses and migrates the saved plans, reporting data that can't be read. */
function read(raw: string) { try { return { planner: migratePlanner(JSON.parse(raw)), invalid: false }; } catch { return { planner: EMPTY_PLANNER, invalid: true }; } }
/** Downloads text as a file. */
function download(name: string, value: string, type: string) { const url = URL.createObjectURL(new Blob([value], { type })); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }

/** Holds the plans, saves changes and shows the screen for the current address. */
export function TravelPlanner({ account }: { account: AccountWorkspace & { policy: FeaturePolicy } }) {
  const router = useRouter(), pathname = usePathname(), params = useSearchParams(), policy = account.policy;
  const place = placeOf(pathname), view: TripView = params.get("view") === "calendar" ? "calendar" : params.get("view") === "past" ? "past" : "list", tripId = place === "trips" ? params.get("journey") ?? "" : "";
  const saveLock = useRef(false), [busyLabel, setBusyLabel] = useState("");
  const [remote, setRemote] = useState(JSON.stringify(account.planner)), [revision, setRevision] = useState(account.revision), [saving, setSaving] = useState(false);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { const tick = () => setNow(new Date()); const timer = setInterval(tick, 30000), initial = setTimeout(tick, 0); return () => { clearInterval(timer); clearTimeout(initial); }; }, []);
  // The offline page and reminders on this device both need the service worker.
  useEffect(() => { if ("serviceWorker" in navigator && window.isSecureContext) void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined); }, []);
  const today = now ? todayIST(now) : "", loaded = useMemo(() => read(remote), [remote]);
  const [notice, setNotice] = useState(""), [error, setError] = useState(""), [closedError, setClosedError] = useState(""), [invalidDismissed, setInvalidDismissed] = useState(false);
  const [undo, setUndo] = useState<{ trip: Journey; before: Journey } | null>(null), [icsPreview, setIcsPreview] = useState<Omit<Planner["holidays"][number], "id">[] | null>(null);
  const [editor, setEditor] = useState<Editor>(null), [viewTicket, setViewTicket] = useState<TicketAttachment>();
  // A dialog belongs to the page it was opened on.
  const address = pathname + tripId, [openedAt, setOpenedAt] = useState(address);
  if (openedAt !== address) { setOpenedAt(address); if (editor) setEditor(null); if (viewTicket) setViewTicket(undefined); }
  const dashboard = usePlanningView<DashboardView>("view=dashboard&minute=" + Math.floor((now?.getTime() ?? 0) / 60000), revision, ["today", "plan"].includes(place) && Boolean(today));
  const viewRevision = dashboard.data?.revision ?? 0;
  useEffect(() => { if (viewRevision <= revision || saving) return; let live = true; void apiRequest<AccountWorkspace>("/api/railwatch/workspace?partial=1", { cache: "no-store" }).then(value => { if (live) { setRemote(JSON.stringify(value.planner)); setRevision(value.revision); } }).catch(e => { if (live) setError(e.message); }); return () => { live = false; }; }, [viewRevision, revision, saving]);
  // Trips as last saved here. Lists reload after each save; until they have, they show and edit these, not older rows.
  const [recent, setRecent] = useState<{ revision: number; rows: Record<string, Journey> }>({ revision: 0, rows: {} });
  const fresh = (j: Journey, at: number) => at < recent.revision ? recent.rows[j.id] ?? j : j;
  const dash = useMemo(() => {
    const d = dashboard.data; if (!d) return undefined;
    const f = (j: Journey) => d.revision < recent.revision ? recent.rows[j.id] ?? j : j, on = (list: Journey[] | undefined, keep: (j: Journey) => boolean) => (list ?? []).map(f).filter(j => !j.archivedAt && keep(j)), w = d.warnings;
    const live = (j: Journey) => ["booked", "needs_booking"].includes(j.status);
    return { ...d, attention: on(d.attention, j => ["needs_booking", "cancellation_needed"].includes(j.status)), upcoming: on(d.upcoming, live), bookingSoon: on(d.bookingSoon, j => j.status === "needs_booking"), window: on(d.window, live), onDaysOff: on(d.onDaysOff, live), conflicts: on(d.conflicts, j => live(j) && !j.timeOffKept),
      warnings: w && { ...w, clashes: w.clashes.map(([a, b]): [Journey, Journey] => [f(a), f(b)]).filter(p => p.every(live)), noReturn: on(w.noReturn, j => j.status === "booked" && !j.oneWay), waitlisted: on(w.waitlisted, j => j.status === "booked"), secondTickets: on(w.secondTickets, j => Boolean(j.otherTickets?.some(t => t.status === "cancellation_needed"))) } };
  }, [dashboard.data, recent]);
  // The trip on screen, loaded on its own when its link was opened directly.
  const [opened, setOpened] = useState<{ journey: Journey; revision: number }>();
  const trip = tripId && opened?.journey.id === tripId ? fresh(opened.journey, opened.revision) : undefined, missing = Boolean(tripId) && !trip;
  useEffect(() => { if (!missing || tripId.length > 128) return; let live = true; void apiRequest<{ journey: Journey }>("/api/railwatch/journeys?id=" + encodeURIComponent(tripId)).then(({ journey }) => { if (live) setOpened({ journey, revision }); }).catch(() => { if (live) { setError("This trip isn’t here any more."); router.replace("/trips"); } }); return () => { live = false; }; }, [missing, tripId]); // eslint-disable-line react-hooks/exhaustive-deps -- once per trip; saves update it from then on
  const planner = useMemo<Planner>(() => { const rows = new Map<string, Journey>(); for (const j of [...(dash?.window ?? []), ...Object.values(recent.rows), ...(trip ? [trip] : [])]) rows.set(j.id, j); return { ...loaded.planner, journeys: [...rows.values()] }; }, [loaded.planner, dash, recent, trip]);
  const theme = planner.settings.theme;
  useEffect(() => { document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0b0f17" : "#f6f5f2"); }, [theme]);
  const breaks = today ? findBreaks(planner, today) : [];
  const viewMotion = useViewMotion<HTMLElement>(`${pathname}:${view}:${tripId}`);
  // Opening a trip starts at the top; going back returns to the same spot in the list.
  const spot = useRef(0), inApp = useRef(false);
  useLayoutEffect(() => { if (place === "trips") window.scrollTo(0, tripId ? 0 : spot.current); }, [place, tripId]);

  /** Opens a trip's own page. */
  function openTrip(j: Journey) { const go = () => { if (place === "trips" && !tripId) spot.current = window.scrollY; else if (place !== "trips") spot.current = 0; inApp.current = true; setError(""); setOpened({ journey: j, revision: Math.max(revision, recent.revision) }); router.push(journeyLink(j.id)); }; if (settingsNavigationAllowed(go)) go(); }
  /** Opens a trip known only by its id, such as from a reminder. */
  const openId = (id: string) => { const go = () => { inApp.current = true; router.push(journeyLink(id)); }; if (settingsNavigationAllowed(go)) go(); };
  function back() { if (inApp.current) { inApp.current = false; router.back(); } else router.push("/trips"); }
  /** Asks about unsaved settings before leaving, and starts lists at the top. */
  function guard(event: React.MouseEvent, href: string) { setError(""); inApp.current = false; spot.current = 0; if (event.defaultPrevented) return; if (!settingsNavigationAllowed(() => router.push(href))) event.preventDefault(); }
  function open(next: Editor) { setError(""); setEditor(next); }
  function close() { if (saving) return; setEditor(null); setError(""); }

  /** Saves edits against what they were made from, keeping work that can't be saved on screen. `known` holds trips as they were before the edit. */
  async function commit(next: Planner, message: string, restore = false, known: Journey[] = []) {
    if (saveLock.current) return false;
    if (loaded.invalid && !restore) { setError("Restore an exported file before editing. Your unreadable saved data has been kept."); return false; }
    const ids = new Set(known.map(j => j.id)), base = { ...planner, journeys: [...planner.journeys.filter(j => !ids.has(j.id)), ...known] };
    saveLock.current = true; setSaving(true);
    try {
      const data = plannerSchema.parse(next);
      const saved = await apiRequest<AccountWorkspace>("/api/railwatch/workspace", { method: "PUT", body: JSON.stringify({ planner: data, revision, base: restore ? undefined : base, partial: !restore, restore }) });
      const sent = new Set(data.journeys.map(j => j.id)), gone = new Set(base.journeys.filter(j => !sent.has(j.id)).map(j => j.id));
      setRemote(JSON.stringify({ ...saved.planner, journeys: [] })); setRevision(saved.revision);
      setRecent(old => ({ revision: saved.revision, rows: restore ? {} : Object.fromEntries([...Object.entries(old.rows).filter(([id]) => !gone.has(id)), ...saved.planner.journeys.map(j => [j.id, j])]) }));
      if (message) { setNotice(message); setUndo(null); } setError(""); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your changes."); return false; } finally { saveLock.current = false; setSaving(false); }
  }
  /** Saves one trip. `before` is the trip as it was shown. */
  const saveTrip = (after: Journey, before: Journey, message: string) => commit({ ...planner, journeys: [...planner.journeys.filter(j => j.id !== after.id), after] }, message, false, [before]);
  /** Changes a trip's status and offers to undo it. */
  async function setStatus(j: Journey, status: Journey["status"], message: string) { const next = transitionJourney(j, status); if (await saveTrip(next, j, message)) setUndo({ trip: next, before: j }); }
  function undoLast() { if (!undo) return; void saveTrip(undo.before, recent.rows[undo.trip.id] ?? undo.trip, "Undone."); }
  async function cancelled(j: Journey) { if (await ask("Have you cancelled this ticket on IRCTC?", { confirmLabel: "Yes, cancelled" })) await setStatus(j, "cancelled", "Marked cancelled."); }
  /** Skips a trip, and that date of its regular trip, so it isn't planned again. */
  const skipped = (j: Journey) => commit(skipForTimeOff({ ...planner, journeys: planner.journeys.some(x => x.id === j.id) ? planner.journeys : [...planner.journeys, j] }, j), "Trip skipped.", false, [j]);
  const act: TripActions = {
    open: openTrip, view: setViewTicket, attach: pickTicketFor, newTrip: start => open({ type: "journey", ...start }), booked: j => void setStatus(j, "booked", "Marked booked."), cancelled: j => void cancelled(j),
    cancelledOther: j => { const t = j.otherTickets?.find(x => x.status === "cancellation_needed"); if (t) void saveTrip(markOtherTicket(j, t.id, "cancelled"), j, "Marked cancelled."); },
    bookingDay: j => open({ type: "booking", journey: j }), skip: j => void skipped(j), keep: j => void saveTrip({ ...j, timeOffKept: true }, j, "Trip kept."), oneWay: j => void saveTrip({ ...j, oneWay: true }, j, "Marked one way."),
    importTickets: policy.ticketUploadsEnabled ? () => open({ type: "tickets" }) : undefined,
  };
  const exportCalendar = () => { void apiRequest<AccountWorkspace>("/api/railwatch/workspace").then(full => { download("railwatch.ics", calendarFile(full.planner), "text/calendar;charset=utf-8"); setNotice("Calendar exported."); }).catch(e => setError(e.message)); };
  /** Says where a trip's reminder times come from. */
  const reminderLabel = (j: Journey) => { const own = j.reminderOverride?.mode, rule = planner.rules.find(x => x.id === j.ruleId)?.reminderOverride?.mode; return own === "off" ? "Off" : own === "custom" ? "Set for this trip" : rule && rule !== "inherit" ? "From the regular trip" : "Your usual times"; };
  const ruleName = (j: Journey) => planner.rules.find(r => r.id === j.ruleId)?.name;
  /** Refreshes this device's offline tickets from trips booked for the next three days. */
  const syncOfflineTickets = async () => { if (!today || !offlineEnabled()) return 0; const until = addDays(today, 3); try { const page = await apiRequest<JourneyPages>(`/api/railwatch/journeys?view=list&range=all&status=booked&from=${today}&to=${until}`); return await syncOffline(offlineTargets(page.pages.all?.items ?? [], today, until)); } catch { return 0; } };
  useEffect(() => { if (today && offlineEnabled()) void syncOfflineTickets(); }, [today, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Attaches an IRCTC PDF straight from the journey: stores it, reads its details and marks the trip booked. */
  async function attachTicketFile(j: Journey, file: File) {
    setBusyLabel("Reading your ticket…");
    try {
      if (file.type !== "application/pdf") throw new Error("Choose the IRCTC e-ticket PDF.");
      const meta = validateTicketFile(file);
      let details: TicketDetails = {};
      try { details = (await extractTicketFile(file, setBusyLabel)).details; } catch { /* manual entry stays available */ }
      if (details.date && details.date !== j.date && !await ask(`This ticket is for ${formatDay(details.date)}, not ${formatDay(j.date)}. Attach it anyway?`)) return;
      await saveTicketFile(meta.id, file, meta.name);
      const second = isSecondTicket(j, details), next = addTicket(j, details, meta);
      if (await saveTrip(next, j, second ? "Kept as a second ticket. Cancel the one you won’t use." : "Ticket added.")) { if (tripId !== j.id) openTrip(next); } else await deleteTicketFile(meta.id).catch(() => undefined);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn’t attach this ticket."); }
    finally { setBusyLabel(""); }
  }
  /** Opens the file picker for one journey and attaches the chosen PDF. */
  function pickTicketFor(j: Journey) { const input = document.createElement("input"); input.type = "file"; input.accept = "application/pdf,.pdf"; input.onchange = () => { const f = input.files?.[0]; if (f) void attachTicketFile(j, f); }; input.click(); }
  /** Shared to RailWatch from another app: ticket PDFs open Attach tickets; PNR result text or a screenshot updates its journey after confirming. */
  async function receiveShared() {
    const shared = await takeShared(); if (!shared) return;
    const pdfs = shared.files.filter(f => f.type === "application/pdf");
    if (pdfs.length) { open({ type: "tickets", files: pdfs }); return; }
    let text = shared.text;
    for (const image of shared.files.filter(f => f.type.startsWith("image/"))) {
      setBusyLabel("Reading the shared screenshot…");
      try { const bitmap = await createImageBitmap(image), canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height; canvas.getContext("2d")!.drawImage(bitmap, 0, 0); text += "\n" + await recognizeTicket(canvas); } catch { /* fall through to "couldn't read" */ }
    }
    setBusyLabel("");
    const pnr = parseSharedPnr(text), summary = sharedPnrSummary(pnr);
    if (!pnr.pnr || !summary) { setError("Couldn’t find a PNR status in what was shared. Share the PNR result page text or a screenshot of it."); return; }
    const found = (await apiRequest<JourneyPages>(`/api/railwatch/journeys?view=list&range=all&q=${pnr.pnr}`)).pages.all?.items.find(j => j.pnr === pnr.pnr);
    if (!found) { setError(`No trip has PNR ${pnr.pnr}. Add the PNR to the trip first.`); return; }
    const first = pnr.passengers.find(p => p.status !== "CAN"), trip = `${found.from} → ${found.to} on ${formatDay(found.date)}`;
    if (summary === "CAN") {
      if (await ask(`The PNR shows every passenger cancelled. Mark ${trip} cancelled?`, { confirmLabel: "Mark cancelled", danger: true })) await commit({ ...planner, journeys: [...planner.journeys.filter(j => j.id !== found.id), transitionJourney(found, "cancelled")] }, "Trip marked cancelled.", false, [found]);
      return;
    }
    const seat = first?.coach ? `${first.coach}${first.berth ? ` / ${first.berth}` : ""}${first.berthType ? ` ${first.berthType}` : ""}` : summary === "WL" ? `WL ${first?.position ?? ""}`.trim() : summary;
    if (!await ask(`Update ${trip}: ${seat}${pnr.chartPrepared ? " · chart prepared" : ""}?`, { confirmLabel: "Update trip" })) return;
    const next: Journey = { ...found, ticketStatus: summary, currentStatus: summary === "WL" && first?.position ? `WL ${first.position}` : summary, ...(first?.coach ? { coach: first.coach } : {}), ...(first?.berth ? { seat: first.berth } : {}), ...(first?.berthType ? { berth: first.berthType } : {}), statusLog: [...(found.statusLog ?? []), { at: new Date().toISOString(), status: summary }].slice(-40) };
    await commit({ ...planner, journeys: [...planner.journeys.filter(j => j.id !== found.id), next] }, "PNR status updated.", false, [found]);
  }
  useEffect(() => { if (new URL(location.href).searchParams.get("shared") !== "1") return; const t = setTimeout(() => { history.replaceState(null, "", location.pathname); void receiveShared(); }, 0); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, on arriving from the share sheet
  /** Records a new WL, RAC or CNF status, typed or pasted from the PNR SMS, with its history. */
  async function updateTicketStatus(j: Journey, text: string) {
    const parsed = parseBookingStatus(text);
    if (!parsed) { setError("Type a status like WL 4, RAC 2 or CNF, or paste the IRCTC PNR SMS."); return false; }
    return saveTrip({ ...j, ticketStatus: parsed.ticketStatus, currentStatus: parsed.currentStatus, statusLog: [...(j.statusLog ?? []), { at: new Date().toISOString(), status: parsed.currentStatus }].slice(-40) }, j, "Status updated.");
  }
  function restoreTrip(j: Journey) { if (j.archivedAt) void saveTrip({ ...j, archivedAt: undefined, cancelledAt: ["cancelled", "skipped"].includes(j.status) ? today : j.cancelledAt }, j, "Trip restored."); else void setStatus(j, "needs_booking", "Trip restored."); }
  /** Saves the plans and their ticket PDFs as one file, which opens here and in the phone app. */
  async function exportAll() {
    setBusyLabel("Exporting…");
    try {
      if (loaded.invalid) { download(exportName(today), remote, "application/json"); return true; }
      const { text, missing } = await exportFile((await apiRequest<{ planner: Planner }>("/api/railwatch/workspace?export=1", { cache: "no-store" })).planner);
      download(exportName(today), text, "application/json");
      setNotice(missing ? `Exported. ${missing} ticket ${missing === 1 ? "PDF" : "PDFs"} could not be found and ${missing === 1 ? "is" : "are"} not in the file.` : "Exported."); return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Could not export your data."); return false; } finally { setBusyLabel(""); }
  }
  // First run saves the outbound routine and then its linked return; the second save needs the first one's revision.
  const latestRevision=useRef(revision);useEffect(()=>{latestRevision.current=revision;},[revision]);
  async function saveFirstRunRoutine(rule:Rule){try{const saved=await apiRequest<AccountWorkspace>("/api/railwatch/routines",{method:"POST",body:JSON.stringify({action:"save",rule,revision:latestRevision.current})});latestRevision.current=saved.revision;setRemote(JSON.stringify(saved.planner));setRevision(saved.revision);setNotice("Saved. Your trips are planned.");return true;}catch(e){setError(e instanceof Error?e.message:"Could not save this regular trip.");return false;}}
  async function saveRoutine(rule: Rule,reviewRevision:number) { if(await routineAction("save","Saved. Your trips are planned.",undefined,rule,reviewRevision))close(); }
  /** Previews changes against every canonical occurrence without saving the proposed routine. */
  async function previewRoutine(rule:Rule){return apiRequest<RoutineChangePreview>("/api/railwatch/routines",{method:"POST",body:JSON.stringify({action:"preview",rule,revision,baseRule:editor?.type==="rule"&&editor.rule?.id?editor.rule:undefined})});}
  /** Applies canonical routine changes without downloading or rewriting unloaded occurrences. */
  async function routineAction(action:"save"|"pause"|"resume"|"remove",message:string,id?:string,rule?:Rule,reviewRevision?:number){
    if(saveLock.current)return false;saveLock.current=true;setSaving(true);
    try{const saved=await apiRequest<AccountWorkspace>("/api/railwatch/routines",{method:"POST",body:JSON.stringify({action,id,rule,revision:reviewRevision??revision})});setRemote(JSON.stringify(saved.planner));setRevision(saved.revision);setNotice(message);setError("");return true;}catch(e){setError(e instanceof Error?e.message:"Could not update this regular trip.");return false;}finally{saveLock.current=false;setSaving(false);}
  }
  /** Removes a routine while retaining booked tickets and individual exceptions on the server. */
  async function removeRoutine(rule:Rule){if(await ask(`Remove ${rule.name}? Its trips that aren’t booked go too. Booked trips stay.`))void routineAction("remove","Regular trip removed.",rule.id);}
    /** Validates and saves a time-off entry. */
  async function addHoliday(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = new FormData(e.currentTarget); const start = String(form.get("date")); const end = String(form.get("end") || start);
    const h = holidaySchema.safeParse({ id: crypto.randomUUID(), name: form.get("name"), date: start, type: form.get("type") });
    if (!h.success || !isDay(end) || end < start || daysBetween(start, end) > 366) { setError("Choose a name and valid dates, no more than a year apart."); return; }
    const holidays = [...planner.holidays];
    for (let date = start; date <= end; date = addDays(date, 1)) if (!holidays.some(x => x.date === date && x.name.toLowerCase() === h.data.name.toLowerCase())) holidays.push({ ...h.data, id: crypto.randomUUID(), date });
    if (await commit({ ...planner, holidays }, "Days off added.")) close();
  }
  /** Removes only the selected stored day after the existing confirmation. */
  async function removeTimeOff(id: string) {
    const day = planner.holidays.find(item => item.id === id);
    if (day && await ask(`Remove ${day.name} on ${formatDay(day.date)}?`))
      void commit({ ...planner, holidays: planner.holidays.filter(item => item.id !== id) }, "Day off removed.");
  }
  /** Parses a holiday import and adds validated entries. */
  /** Adds parsed holidays that aren't already present (same date and name). */
  async function importHolidays(text: string, list?: Omit<Planner["holidays"][number], "id">[]) {
    try { const holidays = [...planner.holidays]; const parsed = list ?? parseHolidayCSV(text);
      for (const h of parsed) if (!holidays.some(x => x.date === h.date && x.name.toLowerCase() === h.name.toLowerCase())) holidays.push({ ...h, id: crypto.randomUUID() });
      if (await commit({ ...planner, holidays }, `${holidays.length - planner.holidays.length} holidays imported.`)) close();
    } catch (e) { setError(e instanceof Error ? e.message : "Check the CSV file."); }
  }
  /** Reads an exported file and shows what it holds beside what is here. Nothing changes yet. */
  async function restore(file?: File) {
    if (!file) return; if (file.size > 80000000) { setError("Choose a file smaller than 80 MB."); return; }
    setBusyLabel("Reading the file…");
    try {
      let value: unknown; try { value = JSON.parse(await file.text()); } catch { throw new Error("That isn’t a RailWatch file."); }
      let next: Planner; try { next = migratePlanner(value); } catch { throw new Error("That isn’t a RailWatch file, or it was made by a newer version."); }
      const files = decodeBackupFiles(value, next), have = new Set(files.map(f => f.id));
      const here = loaded.invalid ? EMPTY_PLANNER : (await apiRequest<AccountWorkspace>("/api/railwatch/workspace")).planner;
      const held = new Set(here.journeys.flatMap(j => j.attachments ?? []).map(f => f.id));
      // A trip can't point at a PDF that is neither in the file nor already here.
      const kept = { ...next, journeys: next.journeys.map(j => ({ ...j, attachments: j.attachments?.filter(f => have.has(f.id) || held.has(f.id)) })) };
      const count = (p: Planner) => p.journeys.reduce((n, j) => n + (j.attachments?.length ?? 0), 0);
      setEditor({ type: "restore", name: file.name, here, next: kept, missing: count(next) - count(kept), files });
    } catch (e) { setError(e instanceof Error ? e.message : "That file could not be read."); } finally { setBusyLabel(""); }
  }
  /** Replaces everything with the file, or leaves everything as it was. */
  async function replaceAll(here: Planner, next: Planner, files: { id: string; blob: Blob }[]) {
    const held = new Set(here.journeys.flatMap(j => j.attachments ?? []).map(f => f.id)), names = new Map(next.journeys.flatMap(j => j.attachments ?? []).map(f => [f.id, f.name])), added: string[] = [];
    try {
      for (const f of files) if (!held.has(f.id)) { await saveTicketFile(f.id, f.blob, names.get(f.id)); added.push(f.id); }
      if (!await commit(next, "Restored.", true)) throw new Error("");
      setEditor(null); router.refresh(); dashboard.refresh(); return true;
    } catch (e) { await Promise.all(added.map(id => deleteTicketFile(id).catch(() => undefined))); if (e instanceof Error && e.message) setError(`${e.message} Nothing was changed.`); return false; }
  }
    /** Reloads account workspace and policy after administrator changes. */
  async function refreshWorkspace(){const saved=await apiRequest<AccountWorkspace>("/api/railwatch/workspace?partial=1",{cache:"no-store"});setRemote(JSON.stringify(saved.planner));setRevision(saved.revision);router.refresh();}
  const toggleRule = async (rule: Rule) => { if (rule.paused || await ask(`Pause ${rule.name}? Its trips that aren’t booked are removed until you resume. Booked trips stay.`)) void routineAction(rule.paused ? "resume" : "pause", rule.paused ? "Resumed." : "Paused.", rule.id); };
  if (!now) return <div className={s.loading}><TrainFront /><span>Loading your trips…</span></div>;
  const titles: Record<NonNullable<Editor>["type"], string> = { restore: "Restore from this file?", checklists: "My checklists", tickets: "Add tickets", booking: "Booking day", bookAgain: "Book again", journey: editor?.type === "journey" && editor.journey ? "Edit trip" : "New trip", rule: editor?.type === "rule" && editor.rule?.id ? "Edit regular trip" : "New regular trip", holiday: "Add days off", import: "Import holidays" };
  const about = editor?.type === "bookAgain" ? `Like your trip on ${formatDay(editor.journey.date, { day: "numeric", month: "short", year: "numeric" })}` : undefined;
  const tools = <div className={`${u.acts} ${u.phoneOnly}`}><NotificationBell openJourney={openId} /><Link href="/settings" className={u.btn} data-kind="icon" aria-label="Settings"><Settings2 size={21} aria-hidden="true" /></Link></div>;
  const failed = dashboard.error, flip = () => void commit({ ...planner, settings: { ...planner.settings, theme: theme === "light" ? "dark" : "light" } }, "");
  const lists = { planner, today, now: now.getTime(), revision, fresh, act, tools };
  return <div className={`${s.app} ${u.shell}`} data-theme={theme}>
    {viewTicket && <TicketViewer file={viewTicket} close={() => setViewTicket(undefined)} />}
    <ConfirmHost /><TopProgress active={dashboard.pending} /><BusyPill label={busyLabel} />
    <TopBar place={place} openTrip={openId} newTrip={() => act.newTrip()} disabled={saving} guard={guard} />
    <main ref={viewMotion} className={u.main} aria-busy={saving}>
      {failed && closedError !== failed && <Toast key={failed} error message={failed} dismiss={() => setClosedError(failed)} action={{ label: "Reload", run: dashboard.refresh }} />}
      {loaded.invalid && !invalidDismissed && <Toast error message="Saved data could not be read. Restore an exported file in Settings; your data has been kept." dismiss={() => setInvalidDismissed(true)} />}
      {notice && !error && <Toast key={`${revision}-${notice}`} message={notice} dismiss={() => { setNotice(""); setUndo(null); }} undo={undo ? undoLast : undefined} />}
      {error && <Toast key={error} error message={error} dismiss={() => setError("")} />}
      {place === "today" && <><Title title="Today" above={formatDay(today, { weekday: "long", day: "numeric", month: "long" })} phoneTools={tools} />{dash ? <Today planner={planner} today={today} data={dash} breaks={breaks} act={act} /> : <div role="status" aria-label="Loading" className={s.skeleton}><span /><span /><span /></div>}</>}
      {place === "trips" && <div className={u.keep} hidden={Boolean(tripId)}><Trips {...lists} view={view} restore={restoreTrip} bookAgain={journey => open({ type: "bookAgain", journey })} /></div>}
      {missing && <p role="status" className={u.note}>Opening the trip…</p>}
      {trip && <Trip key={trip.id} trip={trip} today={today} now={now.getTime()} routine={ruleName(trip)} reminders={reminderLabel(trip)} uploads={policy.ticketUploadsEnabled} checklists={planner.checklists} back={back} save={j => saveTrip(j, trip, "")} edit={() => open({ type: "journey", journey: trip })} editLists={journey => open({ type: "checklists", journey })} view={setViewTicket} attach={() => pickTicketFor(trip)} attachFile={file => void attachTicketFile(trip, file)}
        pnrSaved={journey => { void apiRequest<AccountWorkspace>("/api/railwatch/workspace?partial=1", { cache: "no-store" }).then(saved => { setRemote(JSON.stringify(saved.planner)); setRevision(saved.revision); setRecent(old => ({ revision: saved.revision, rows: { ...old.rows, [journey.id]: journey } })); }).catch(e => setError(e.message)); }}
        bookingDay={() => act.bookingDay(trip)} booked={() => act.booked(trip)} cancelled={() => act.cancelled(trip)} skip={async () => { if (await ask("Skip this trip? You won’t be reminded to book it.", { confirmLabel: "Skip trip" })) void skipped(trip); }} restore={() => restoreTrip(trip)} archive={() => void saveTrip({ ...trip, archivedAt: today }, trip, "Archived.")} bookAgain={canBookAgain(trip, today) ? () => open({ type: "bookAgain", journey: trip }) : undefined} setOneWay={oneWay => void saveTrip({ ...trip, oneWay: oneWay || undefined }, trip, oneWay ? "Marked one way." : "RailWatch will look for a trip back.")} updateStatus={text => updateTicketStatus(trip, text)} />}
      {place === "plan" && <Plan planner={planner} today={today} data={dash} breaks={breaks} act={act} tools={tools} editRule={rule => open({ type: "rule", rule })} toggleRule={rule => void toggleRule(rule)} removeRule={rule => void removeRoutine(rule)} addDays={() => open({ type: "holiday" })} importDays={() => open({ type: "import" })} removeDay={id => void removeTimeOff(id)} editLists={() => open({ type: "checklists" })} />}
      {place === "tickets" && <Tickets {...lists} fail={setError} />}
      {place === "settings" && <><Title title="Settings"><button type="button" className={u.btn} onClick={flip}>{theme === "light" ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}{theme === "light" ? "Dark" : "Light"}</button></Title>
        {pathname.startsWith("/settings/workspace") ? <AdminPanel view={pathname.endsWith("/health") ? "operations" : pathname.endsWith("/integrations") ? "integrations" : "settings"} notice={setNotice} refresh={refreshWorkspace} />
          : <SettingsHub planner={planner} saving={saving} saveSettings={next => void commit({ ...planner, settings: next }, "Settings saved.")} syncOffline={syncOfflineTickets} personal={section => <Profile inline={section} policy={policy} planner={planner} commit={commit} notice={setNotice} fail={setError} backup={() => void exportAll()} restore={file => void restore(file)} exportCalendar={exportCalendar} />} backup={() => void exportAll()} restore={file => void restore(file)} exportCalendar={exportCalendar} />}</>}
      {dash && place === "today" && <FirstRun planner={planner} empty={!planner.rules.length && !planner.holidays.length && !dash.totals.upcoming} saveRoutine={saveFirstRunRoutine} importHolidays={() => open({ type: "import" })} addTimeOff={() => open({ type: "holiday" })} reminders={() => router.push("/settings#settings-reminders")} />}
    </main>
    <TabBar place={place} newTrip={() => act.newTrip()} disabled={saving} guard={guard} />
    {editor && <Modal title={titles[editor.type]} subtitle={about} close={close} wide={["tickets", "booking"].includes(editor.type) || (editor.type === "journey" && Boolean(editor.journey))} guard={["bookAgain", "journey", "rule", "holiday", "import", "checklists"].includes(editor.type)}>
      {editor.type === "bookAgain" && <BookAgain source={editor.journey} planner={planner} today={today} save={async trips => { const saved = await commit({ ...planner, journeys: [...planner.journeys, ...trips] }, trips.length > 1 ? "Both trips planned." : "Trip planned."); if (saved) { setEditor(null); openTrip(trips[0]); } return saved; }} />}
      {editor.type === "restore" && <RestoreFile name={editor.name} here={editor.here} next={editor.next} missing={editor.missing} exportFirst={exportAll} replace={() => replaceAll(editor.here, editor.next, editor.files)} cancel={close} />}
      {editor.type === "checklists" && <ChecklistSettings planner={planner} trip={editor.journey} commit={commit} done={close} />}
      {editor.type === "tickets" && <TicketImport planner={planner} commit={commit} fail={setError} done={close} initial={editor.files} />}
      {editor.type === "booking" && <BookingDay journey={editor.journey} routine={ruleName(editor.journey)} fail={setError} booked={(status, ticket) => { const j = editor.journey, next: Journey = { ...transitionJourney(j, "booked"), ticketStatus: status, attachments: ticket ? [...(j.attachments ?? []), ticket] : j.attachments }; void saveTrip(next, j, status === "CNF" ? "Marked booked." : `Marked booked (${status}).`).then(saved => { if (saved) { setEditor(null); if (tripId !== j.id) openTrip(next); } }); }}
        retryTatkal={() => { const before = editor.journey, j: Journey = { ...before, bookingType: "tatkal", tatkalClass: before.tatkalClass ?? "ac", trainOriginDate: before.trainOriginDate ?? before.date }; void saveTrip(j, before, "Switched to Tatkal.").then(saved => { if (saved) setEditor({ type: "booking", journey: j }); }); }}
        skip={async () => { if (await ask("Skip this trip? You won’t be reminded to book it.", { confirmLabel: "Skip trip" }) && await skipped(editor.journey)) setEditor(null); }} />}
      <div inert={saving}>
      {editor.type === "journey" && <JourneyForm remindersEnabled={policy.remindersEnabled} uploadsEnabled={policy.ticketUploadsEnabled} journey={editor.journey} date={editor.date} from={editor.from} to={editor.to} planner={planner} today={today} fail={setError} save={async (j, extra = []) => { const ids = new Set([j.id, ...extra.map(x => x.id)]), before = editor.journey, saved = await commit({ ...planner, journeys: [...planner.journeys.filter(old => !ids.has(old.id)), j, ...extra] }, before ? "Saved." : extra.length ? "Both trips planned." : "Trip planned.", false, before ? [before] : []); if (saved) setEditor(null); return saved; }} />}
      {editor.type === "rule" && <RuleForm saving={saving} remindersEnabled={policy.remindersEnabled} rule={editor.rule} planner={planner} today={today} fail={setError} preview={previewRoutine} save={saveRoutine} />}
      {editor.type === "holiday" && <form className={s.form} onSubmit={addHoliday}><Field label="Name"><input name="name" maxLength={100} placeholder="Holiday or personal plan" required /></Field><Field label="Type"><Select name="type"><option value="company">Company holiday</option><option value="leave">Personal leave / holiday</option></Select></Field><div className={s.formGrid}><Field label="Date"><DateInput name="date" defaultValue={today} required /></Field><Field label="Through (Optional)"><DateInput name="end" /></Field></div><button className={s.primary}>Add days off</button></form>}
      {editor.type === "import" && <form className={s.form} onSubmit={e => { e.preventDefault(); importHolidays(String(new FormData(e.currentTarget).get("csv"))); }}><p className={s.help}>Import a calendar (.ics) from Google or Outlook, or a CSV with columns: date,name,type. Types: company or leave. Dates use YYYY-MM-DD.</p><pre className={s.csvExample}>date,name,type{"\n"}2027-01-01,New Year,company</pre><Field label="Choose CSV or calendar (.ics) file"><input type="file" accept=".csv,text/csv,.ics,text/calendar" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 1000000) { setError("Choose a file smaller than 1 MB."); return; } try { const text = await f.text(); if (/\.ics$/i.test(f.name) || /BEGIN:VCALENDAR/i.test(text)) { try { setIcsPreview(parseHolidayICS(text)); } catch (err) { setError(err instanceof Error ? err.message : "Could not read the calendar file."); } } else importHolidays(text); } catch { setError("Could not read the file."); } }} /></Field>{icsPreview && <div className={s.icsPreview} role="region" aria-label="Calendar import preview"><b>{icsPreview.length} {icsPreview.length === 1 ? "day" : "days"} found</b><ul>{icsPreview.slice(0, 8).map(h => <li key={h.date + h.name}>{formatDay(h.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })} · {h.name}</li>)}{icsPreview.length > 8 && <li>and {icsPreview.length - 8} more</li>}</ul><div className={s.icsActions}><Select aria-label="Import as" value={icsPreview[0]?.type ?? "company"} onChange={e => setIcsPreview(icsPreview.map(h => ({ ...h, type: e.target.value as "company" | "leave" })))}><option value="company">Company holidays</option><option value="leave">Personal leave</option></Select><button type="button" className={s.primary} onClick={() => { const list = icsPreview; setIcsPreview(null); void importHolidays("", list); }}>Import {icsPreview.length} {icsPreview.length === 1 ? "day" : "days"}</button></div></div>}<Field label="Or paste CSV"><textarea name="csv" rows={6} placeholder="date,name,type" required /></Field><button className={s.primary}>Import holidays</button></form>}
      </div>
    </Modal>}
  </div>;
}
