import { expect, it } from "vitest";
import { spendSummary } from "./spend";

it("adds up one year's fares, charges and refunds, and leaves out trips without a fare", () => {
  const s = spendSummary([
    { date: "2026-03-04", fare: { total: 500, ticket: 470, convenience: 17, wallet: 13 } },
    { date: "2026-03-20", fare: { total: 300, ticket: 300, refund: 120 } },
    { date: "2026-04-01", fare: undefined },
    { date: "2025-12-31", fare: { total: 999 } },
  ], 2026);
  expect(s).toMatchObject({ tickets: 2, total: 800, months: { "2026-03": 680 } });
  expect(Object.fromEntries(s.lines.map(([k, n]) => [k, n]))).toEqual({ "Average ticket": 400, Fares: 770, "IRCTC fee": 17, "Payment charges": 13, Refunded: 120 });
  expect(spendSummary([], 2026)).toEqual({ tickets: 0, total: 0, months: {}, lines: [] });
});
