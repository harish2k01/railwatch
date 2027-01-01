import "server-only";
import type { FeaturePolicy } from "./feature-policy";

/** Reads the app's settings from the private backend for server-rendered pages. */
export async function getPolicy(): Promise<FeaturePolicy> {
  const response = await fetch(new URL("/api/settings", process.env.BACKEND_URL ?? "http://127.0.0.1:3001"), {
    cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("RailWatch backend is unavailable.");
  return (await response.json()).data;
}
