import { todayIST, type Planner } from "./travel-planner";

/*
 * Export and Restore: one file that opens here and in the Android app. It holds trips, routines, days off, checklists,
 * settings and ticket PDFs. It never holds the Telegram chat or bot, calendar links or other connections.
 */

/** The plans as they go in the file, with snoozed reminders and without connections. */
export function plannerForFile(planner: Planner, snoozes: { journeyId: string; until: Date }[] = [], now = new Date()): Planner {
  const until = new Map(snoozes.filter(s => s.until > now).map(s => [s.journeyId, s.until.toISOString()]));
  return { ...planner, settings: { ...planner.settings, telegramEnabled: false, telegramChatId: "", telegramProviderId: "" }, journeys: planner.journeys.map(j => until.has(j.id) ? { ...j, snoozedUntil: until.get(j.id) } : j) };
}

export type PlannerCounts = { trips: number; upcoming: number; routines: number; daysOff: number; checklists: number; tickets: number };

/** What a set of plans holds, for comparing a file with what is here before replacing it. */
export function plannerCounts(planner: Planner, today = todayIST()): PlannerCounts {
  return {
    trips: planner.journeys.length,
    upcoming: planner.journeys.filter(j => !j.archivedAt && j.date >= today && ["needs_booking", "booked", "cancellation_needed"].includes(j.status)).length,
    routines: planner.rules.length, daysOff: planner.holidays.length, checklists: planner.checklists?.length ?? 1,
    tickets: planner.journeys.reduce((n, j) => n + (j.attachments?.length ?? 0), 0),
  };
}

/** "railwatch-2027-01-31.json" */
export const exportName = (today = todayIST()) => `railwatch-${today}.json`;

