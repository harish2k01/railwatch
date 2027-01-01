"use client";
import { useSyncExternalStore } from "react";

/** Whether a media query matches, kept up to date as the window changes. False until the browser says. */
export function useMedia(query: string) {
  return useSyncExternalStore(change => { const m = window.matchMedia(query); m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, () => window.matchMedia(query).matches, () => false);
}
