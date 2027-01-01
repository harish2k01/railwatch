import { lockWorkspace } from "@/lib/workspace-id";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { ApiError, assertSameOrigin, jsonData, parseJson, routeError } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getFeaturePolicy } from "@/lib/settings";
import { validPushEndpoint, pushEndpointHash, pushIdentity, sendBrowserPush } from "@/lib/browser-push";
const subscriptionSchema = z.object({ endpoint: z.string().max(2048).refine(validPushEndpoint), keys: z.object({ p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}==?$/).or(z.string().regex(/^[A-Za-z0-9_-]{22}$/)) }).strict() });
/** Returns the public key browsers need to subscribe. */
export async function GET(request: Request) { try { return jsonData({ publicKey: (await pushIdentity()).publicKey, enabled: (await getFeaturePolicy()).remindersEnabled }); } catch (e) { return routeError(e, request); } }
/** Registers, tests or removes the current device without changing other devices. */
export async function POST(request: Request) { try {
  assertSameOrigin(request); await enforceRateLimit(request, "push", 15, 60000);
  const input = await parseJson(request, z.object({ action: z.enum(["subscribe", "remove", "test", "status"]), endpoint: z.string().max(2048).optional(), subscription: subscriptionSchema.optional() }).strict(), 4096);
  const endpoint = input.subscription?.endpoint ?? input.endpoint;
  if (!endpoint || !validPushEndpoint(endpoint)) throw new ApiError(400, "Unsupported browser push service.");
  const endpointHash = pushEndpointHash(endpoint);
  const device = await prisma.railPush.findUnique({ where: { endpointHash } });
  if (input.action === "status") return jsonData({ subscribed: Boolean(device) });
  if (input.action === "remove") { await prisma.railPush.deleteMany({ where: { endpointHash } }); return jsonData({ saved: true }); }
  if (!(await getFeaturePolicy()).remindersEnabled) throw new ApiError(403, "Reminders are turned off in Settings.");
  if (input.action === "test") { if (!device) throw new ApiError(400, "Enable notifications on this device first."); await sendBrowserPush(device.id, "Your browser notifications are working.", "railwatch-test"); return jsonData({ saved: true }); }
  if (!input.subscription) throw new ApiError(400, "A browser subscription is required.");
  const subscription = input.subscription;
  if (Buffer.from(subscription.keys.p256dh, "base64url").length !== 65 || Buffer.from(subscription.keys.p256dh, "base64url")[0] !== 4 || Buffer.from(subscription.keys.auth, "base64url").length !== 16) throw new ApiError(400, "Invalid browser subscription keys.");
  await prisma.$transaction(async tx => {
    // Serialize the device limit check across backend replicas.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${endpointHash}))`;
    await lockWorkspace(tx);
    const current = await tx.railPush.findUnique({ where: { endpointHash } });
    if (!current && await tx.railPush.count() >= 10) throw new ApiError(400, "RailWatch can send to ten devices. Turn notifications off on one you no longer use.");
    await tx.railPush.upsert({ where: { endpointHash }, create: { endpointHash, subscription: encryptSecret(JSON.stringify(subscription)) }, update: { subscription: encryptSecret(JSON.stringify(subscription)) } });
  });
  return jsonData({ saved: true });
} catch (e) { return routeError(e, request); } }
