/**
 * One source for the Settings navigation, shared by every Settings page, so both show
 * the same list. Each entry is one topic; nothing is configured in two places.
 */
export const PERSONAL_SECTIONS = [
  { id: "reminders", label: "Reminders", hint: "Where and when RailWatch reminds you" },
  { id: "trips", label: "Trips & days off", hint: "Your regular days off" },
  { id: "connections", label: "Connections", hint: "Calendar sync" },
  { id: "devices", label: "Devices & data", hint: "Offline tickets, backup and the app" },
] as const;
export const ADMIN_SECTIONS = [
  { id: "booking", label: "Booking rules", hint: "How many days ahead booking opens", href: "/settings/workspace?section=booking" },
  { id: "planning", label: "Routines & calendar", hint: "How far ahead routines plan, week start", href: "/settings/workspace?section=planning" },
  { id: "integrations", label: "Integrations", hint: "Telegram bot and Google Calendar", href: "/settings/workspace/integrations" },
  { id: "features", label: "Features", hint: "Turn features on or off", href: "/settings/workspace?section=features" },
  { id: "operations", label: "System health", hint: "Delivery queue and failures", href: "/settings/workspace/health" },
] as const;
