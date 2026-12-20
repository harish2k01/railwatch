import { createHash, randomBytes } from "crypto";
import { cookies } from "@/backend/context";
import { ApiError } from "@/lib/http";
import { requestIpHash } from "@/lib/rate-limit";
import { prisma } from "@/lib/db";

const SESSION_COOKIE = "railwatch_session";
const SESSION_DAYS = 14;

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

/** Hashes an opaque token before storing or comparing it, keeping raw credentials out of the database. */
function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a secure session cookie backed by a hashed database token. */
export async function createSession(userId: string, request?: Request) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      ipHash: request ? requestIpHash(request) : undefined,
      userAgent: request?.headers.get("user-agent")?.slice(0, 500),
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "http://localhost").startsWith("https:"),
    path: "/",
    expires: expiresAt,
    priority: "high",
  });
}

/** Revokes the current session and clears its browser cookie. */
export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  cookieStore.delete(SESSION_COOKIE);
}

/** RailWatch serves one person: no sign-in, every request acts as the owner. RAILWATCH_SINGLE_USER=false keeps accounts (tests). */
export function singleUser() { return process.env.RAILWATCH_SINGLE_USER !== "false"; }

const toAuthUser = (u: { id: string; email: string; name: string | null; phoneNumber: string | null; role: "ADMIN" | "USER"; mustResetPassword: boolean; timeZone: string; emailVerifiedAt: Date | null }, single = false): AuthUser =>
  ({ id: u.id, email: u.email, name: u.name ?? undefined, phoneNumber: u.phoneNumber ?? "", role: single ? "ADMIN" : u.role, mustResetPassword: single ? false : u.mustResetPassword, timeZone: u.timeZone, emailVerified: Boolean(u.emailVerifiedAt) });

/**
 * The one person RailWatch serves: the oldest active administrator, else the oldest active account. A fresh
 * installation gets one (its email is only a placeholder until a reminder address is set and verified).
 */
export async function ownerUser(): Promise<AuthUser> {
  const owner = await prisma.user.findFirst({ where: { isActive: true }, orderBy: [{ role: "asc" }, { createdAt: "asc" }] })
    ?? await prisma.user.upsert({ where: { email: "you@railwatch.local" }, update: { isActive: true }, create: { email: "you@railwatch.local", role: "ADMIN" } });
  return toAuthUser(owner, true);
}

/** Resolves the active user from the session cookie; in single-person mode, the owner when there is none. */
export async function getCurrentUser(): Promise<AuthUser | null> {
  if (!process.env.DATABASE_URL) return null;
  const fromSession = await sessionUser();
  if (fromSession) return singleUser() ? { ...fromSession, role: "ADMIN", mustResetPassword: false } : fromSession;
  return singleUser() ? ownerUser() : null;
}

async function sessionUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
    if (session) await prisma.session.delete({ where: { id: session.id } });
    return null;
  }

  if (Date.now() - session.lastSeenAt.getTime() > 15 * 60_000) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }

  return toAuthUser(session.user);
}

/** Sign-up, sign-in, password reset and user management exist only when accounts are on (not single-person mode). */
export function assertAccounts() { if (singleUser()) throw new ApiError(410, "RailWatch is a single-person app: there are no accounts to sign in to.", "SINGLE_USER"); }

/** Rejects unauthenticated or restricted accounts before protected operations. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, "Sign in to continue.", "UNAUTHENTICATED");
  if (user.mustResetPassword) throw new ApiError(403, "Reset your password to continue.", "PASSWORD_RESET_REQUIRED");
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
