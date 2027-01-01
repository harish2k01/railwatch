import { WORKSPACE_ID } from "@/lib/workspace-id";
import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/db";
import { assertSameOrigin, jsonData, routeError } from "@/lib/http";
import { storedPlanner } from "@/lib/workspace-storage";
import { calendarFile } from "@/lib/travel-planner";
import { getAppSettings } from "@/lib/settings";
import { logger } from "@/lib/logger";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/**
 * Live calendar feed (iCalendar). Google Calendar and Outlook subscribe to this URL and refresh it themselves,
 * so journeys, booking openings and time off stay in sync without exporting. The URL carries a secret token
 * (stored hashed); anyone with the link can read the calendar, so it can be reset.
 */
export async function GET(request: Request) {
  try {
    const token = new URL(request.url).searchParams.get("token") ?? "";
    if (!/^[A-Za-z0-9_-]{20,}$/.test(token)) return new Response("Not found", { status: 404 });
    if (!await prisma.appSettings.count({ where: { calendarTokenHash: hash(token) } })) return new Response("Not found", { status: 404 });
    const workspace = await prisma.railWorkspace.findUnique({ where: { id: WORKSPACE_ID }, select: { payload: true, storageVersion: true } });
    if (!workspace) return new Response("Not found", { status: 404 });
    const planner = await storedPlanner(prisma, workspace);
    logger.info("calendar.feed_served", { journeys: planner.journeys.length });
    return new Response(calendarFile(planner), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900", "Content-Disposition": "inline; filename=railwatch.ics" } });
  } catch (error) { return routeError(error, request); }
}

/** Creates (or resets) the calendar link. The previous link stops working. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const token = randomBytes(24).toString("base64url");
    await getAppSettings();
    await prisma.appSettings.update({ where: { id: "global" }, data: { calendarTokenHash: hash(token) } });
    const origin = process.env.APP_URL ?? new URL(request.url).origin;
    return jsonData({ url: `${origin}/api/railwatch/calendar/feed?token=${token}` });
  } catch (error) { return routeError(error, request); }
}
