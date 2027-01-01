"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/client-api";
import { spendSummary } from "@/lib/spend";
import { fareAddsUp } from "@/lib/ticket-fare";
import { extractTicketFile, getTicketFile } from "@/lib/ticket-files";
import type { Journey } from "@/lib/travel-planner";

type Paid = Journey & { pdf?: { id: string; name: string }[] };
type Read = { id: string; read: string[]; fare?: NonNullable<Journey["fare"]>; arrival?: string; arrivalDate?: string };

/**
 * What every ticket cost. Each stored PDF is read once here if its fare wasn't read when it was added, and
 * `readTickets` records it even when nothing was found, so it isn't read again.
 */
export function useSpend(today: string, revision: number) {
  const [all, setAll] = useState<Paid[]>([]), [reading, setReading] = useState("");
  useEffect(() => { let live = true; void (async () => {
    const { journeys } = await apiRequest<{ journeys: Paid[] }>("/api/railwatch/spend", { cache: "no-store" });
    if (!live) return; setAll(journeys);
    const todo = journeys.filter(j => j.pdf?.some(p => !j.readTickets?.includes(p.id))), fares: Read[] = [];
    for (const [i, j] of todo.entries()) {
      if (!live) return; setReading(`Reading fares from your tickets, ${i + 1} of ${todo.length}`);
      const entry: Read = { id: j.id, read: [] };
      for (const pdf of j.pdf!.filter(p => !j.readTickets?.includes(p.id))) { try { const blob = await getTicketFile(pdf.id); if (!blob) continue; entry.read.push(pdf.id); const d = (await extractTicketFile(new File([blob], pdf.name, { type: "application/pdf" }))).details; const fare = d.fare?.total && (!j.fare?.total || fareAddsUp(d.fare)) ? d.fare : undefined; if (fare && !entry.fare) entry.fare = fare; if (d.arrival && !entry.arrival) { entry.arrival = d.arrival; entry.arrivalDate = d.arrivalDate; } } catch { /* unreadable: still recorded as read */ } }
      if (entry.read.length) fares.push(entry);
    }
    if (!live) return; setReading("");
    if (fares.length) { await apiRequest("/api/railwatch/spend", { method: "POST", body: JSON.stringify({ fares }) }); const read = new Map(fares.map(f => [f.id, f.fare])); if (live) setAll(journeys.map(j => read.get(j.id) ? { ...j, fare: read.get(j.id) } : j)); }
  })().catch(() => { if (live) setReading(""); }); return () => { live = false; }; }, [today, revision]);
  return { reading, summary: (year: number) => spendSummary(all, year) };
}
