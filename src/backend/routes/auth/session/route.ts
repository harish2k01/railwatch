import { getCurrentUser } from "@/lib/auth";
import { getAppSettings, publicPolicy } from "@/lib/settings";
import { jsonData, routeError } from "@/lib/http";

/** Returns the owner and non-secret instance policy. RailWatch has no sign-in, so there is always a user. */
export async function GET(request: Request) {
  try {
    const [user, settings] = await Promise.all([getCurrentUser(), getAppSettings()]);
    return jsonData({ user, policy: publicPolicy(settings) });
  } catch (error) { return routeError(error, request); }
}
