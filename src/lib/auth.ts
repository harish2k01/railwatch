import { createHash } from "crypto";
import { ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";

export type AuthUser = {
  id: string;
  email: string;
  name?: string;
  phoneNumber: string;
  role: "ADMIN" | "USER";
  mustResetPassword: boolean;
  timeZone: string;
  emailVerified: boolean;
};

const toAuthUser = (u: { id: string; email: string; name: string | null; phoneNumber: string | null; timeZone: string; emailVerifiedAt: Date | null }): AuthUser =>
  ({ id: u.id, email: u.email, name: u.name ?? undefined, phoneNumber: u.phoneNumber ?? "", role: "ADMIN", mustResetPassword: false, timeZone: u.timeZone, emailVerified: Boolean(u.emailVerifiedAt) });

/**
 * RailWatch serves one person and has no sign-in: every request acts as the owner, the oldest active administrator
 * (else the oldest active account). A fresh installation gets one; its email is a placeholder until a reminder
 * address is saved and verified.
 */
export async function ownerUser(): Promise<AuthUser> {
  const owner = await prisma.user.findFirst({ where: { isActive: true }, orderBy: [{ role: "asc" }, { createdAt: "asc" }] })
    ?? await prisma.user.upsert({ where: { email: "you@railwatch.local" }, update: { isActive: true }, create: { email: "you@railwatch.local", role: "ADMIN" } });
  return toAuthUser(owner);
}

/** The owner (null only without a database, e.g. during a static build). */
export async function getCurrentUser(): Promise<AuthUser | null> {
  return process.env.DATABASE_URL ? ownerUser() : null;
}

/** Rejects unauthenticated or restricted accounts before protected operations. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Sign in to continue.", "UNAUTHENTICATED");
  return user;
}

/** Requires an authenticated administrator for instance-wide configuration. */
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new ApiError(403, "Administrator access is required.", "FORBIDDEN");
  return user;
}

/** Authorizes the protected maintenance endpoint using the configured worker secret. */
export function assertCronSecret(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!expected || !provided || expected.length !== provided.length) {
    throw new ApiError(401, "Invalid worker credentials.", "UNAUTHENTICATED");
  }
  const expectedHash = createHash("sha256").update(expected).digest();
  const providedHash = createHash("sha256").update(provided).digest();
  if (!expectedHash.equals(providedHash)) throw new ApiError(401, "Invalid worker credentials.", "UNAUTHENTICATED");
}
