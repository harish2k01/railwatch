import { getCurrentUser, singleUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getAppSettings, publicPolicy } from "@/lib/settings";
import { jsonData, routeError } from "@/lib/http";

/** Returns authenticated account state and non-secret instance policy. */
export async function GET(request: Request) {
  try {
    const [user, settings, count] = await Promise.all([getCurrentUser(), getAppSettings(), prisma.user.count()]);
    const single = singleUser();
    return jsonData({ user, policy: publicPolicy(settings), firstSignup: !single && count === 0, allowSignups: !single && settings.allowSignups, singleUser: single });
  } catch (error) { return routeError(error, request); }
}
