// Shared data-loading status for the page.
//
// Every live query (useQ in layout.jsx) registers here, so the page knows when the in-browser database
// is slow to start or has failed. The banner at the top of the page, the chart placeholders and the key
// figures all read the same state: when loading has failed, they say so instead of showing "Loading…"
// indefinitely, and they never show a number that was not loaded.
import { useEffect, useState } from "react";

export const SLOW_MS = 12000;
export const FAIL_MS = 45000;

export const status = { pending: new Map(), errors: new Map(), succeeded: 0, subs: new Set() };
export const notify = () => status.subs.forEach((f) => f());

const now = () => (typeof performance !== "undefined" ? performance.now() : 0);
const T0 = now();

/** "ok", "slow" or "failed". A failure clears itself if the data arrives after all. */
export function dataState() {
  const elapsed = now() - T0;
  const waiting = status.pending.size > 0 || status.succeeded === 0;
  if (status.errors.size) return "failed";
  if (waiting && elapsed > FAIL_MS) return "failed";
  if (waiting && elapsed > SLOW_MS) return "slow";
  return "ok";
}

/** The current data state, re-rendering the caller when it changes. */
export function useDataState() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    status.subs.add(f);
    const left = (ms) => Math.max(0, ms - (now() - T0)) + 50;
    const timers = [setTimeout(f, left(SLOW_MS)), setTimeout(f, left(FAIL_MS))];
    return () => { status.subs.delete(f); timers.forEach(clearTimeout); };
  }, []);
  return dataState();
}

/** Retry: the database engine and its downloads start afresh on a reload (the URL keeps every selection). */
export const retry = () => window.location.reload();
