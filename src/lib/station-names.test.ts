import { expect, it } from "vitest";
import { pathToFileURL } from "node:url";
import path from "node:path";

it("keeps existing station names and takes NTES names only for new or unnamed codes", async () => {
  const { keepNames } = await import(pathToFileURL(path.resolve("scripts/ntes/names.mjs")).href) as { keepNames: (a: Map<string, string>, b: Map<string, string>) => Map<string, string> };
  const previous = new Map([["MAS", "Chennai Central"], ["OLD", "Closed Halt"], ["XX", ""]]);
  const next = new Map([["MAS", "Puratchi Thalaivar Dr. Mgr Ctl"], ["NEW", "New Halt"], ["XX", "Now Named"]]);
  expect([...keepNames(previous, next)]).toEqual([["MAS", "Chennai Central"], ["NEW", "New Halt"], ["XX", "Now Named"]]);
});
