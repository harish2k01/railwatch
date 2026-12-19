import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { jsonData, routeError } from "@/lib/http";
import { statYears, yearStats } from "@/lib/stats";
import { todayIST } from "@/lib/travel-planner";
import { storedPlanner } from "@/lib/workspace-storage";

/**
 * Stats › Your Year for the signed-in account: worked out here from every journey (the browser's planner holds
 * only the journeys it has paged in). `?year=YYYY` picks the year; the default is this year.
 */
export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const today = todayIST();
    const workspace = await prisma.railWorkspace.findUnique({ where: { userId: user.id }, select: { payload: true, storageVersion: true } });
    if (!workspace) return jsonData({ years: [Number(today.slice(0, 4))], stats: yearStats([], Number(today.slice(0, 4)), today) });
    const { journeys } = await storedPlanner(prisma, user.id, workspace);
    const years = statYears(journeys, today);
    const asked = Number(new URL(request.url).searchParams.get("year"));
    const year = years.includes(asked) ? asked : years[0];
    return jsonData({ years, stats: yearStats(journeys, year, today) });
  } catch (error) { return routeError(error, request); }
}
