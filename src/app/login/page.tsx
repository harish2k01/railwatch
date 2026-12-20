import { redirect } from "next/navigation";
import { safeJourneyDestination } from "@/lib/journey-links";

/** RailWatch has no sign-in: old /login links (and their ?next=) open the app. */
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = (await searchParams).next;
  redirect(next ? safeJourneyDestination(next) : "/");
}
