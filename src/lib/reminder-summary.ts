import type { ReminderSchedule } from "./travel-planner";

/** Reminder times in a few words, earliest first: "Evening before, 07:00, 07:55". */
export function scheduleSummary(schedule: ReminderSchedule): string {
  if (!schedule.length) return "Off";
  const words = [...schedule].sort((a, b) => b.daysBefore - a.daysBefore || a.time.localeCompare(b.time)).map(r => r.daysBefore === 0 ? r.time : r.daysBefore === 1 ? r.time >= "17:00" ? "evening before" : `day before ${r.time}` : `${r.daysBefore} days before`);
  const text = [...new Set(words)].join(", ");
  return text[0].toUpperCase() + text.slice(1);
}
