import { createHash } from "node:crypto";
import { ApiError } from "./http";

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
