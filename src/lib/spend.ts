import type { Journey } from "./travel-planner";

export type Spend = { tickets: number; total: number; months: Record<string, number>; lines: [label: string, amount: number, note?: string][] };

/** Where a year's money went, from the fares read off tickets. Trips without a fare are left out. */
export function spendSummary(journeys: Pick<Journey, "date" | "fare">[], year: number): Spend {
  const paid = journeys.filter((j): j is typeof j & { fare: NonNullable<Journey["fare"]> } => Boolean(j.fare?.total) && j.date.startsWith(String(year)));
  const sum = (k: "total" | "ticket" | "convenience" | "wallet" | "insurance" | "refund") => paid.reduce((a, j) => a + (j.fare[k] ?? 0), 0);
  const months: Record<string, number> = {};
  for (const j of paid) { const m = j.date.slice(0, 7); months[m] = (months[m] ?? 0) + j.fare.total - (j.fare.refund ?? 0); }
  const total = sum("total"), refund = sum("refund"), wallet = sum("wallet"), part = (label: string, n: number, note?: string): Spend["lines"] => n > 0 ? [[label, n, note]] : [];
  return { tickets: paid.length, total, months, lines: paid.length ? [["Average ticket", total / paid.length, `${paid.length} ${paid.length === 1 ? "ticket" : "tickets"}`], ...part("Fares", sum("ticket")), ...part("IRCTC fee", sum("convenience")), ...part("Payment charges", wallet, "none with UPI"), ...part("Insurance", sum("insurance")), ...part("Refunded", refund)] : [] };
}
