// The one-time welcome for people who used the site at its old address
// (localStorage "find-jobs-moved": { state: "show" | "done", keys: [...] }).
// src/moved-in.js sets it when it takes in their old browser storage;
// components/WelcomeBack.jsx shows it and marks it done. FeedbackGate waits while it
// shows, so the two never open over each other.
import { useSyncExternalStore } from "react";

const KEY = "find-jobs-moved";

function read() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    return raw && typeof raw === "object" ? raw : null;
  } catch {
    return null;
  }
}

let snapshot = read();
const listeners = new Set();

export function useMoved() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => snapshot,
    () => null,
  );
}

export const welcomeShowing = (moved) => moved?.state === "show";

export function dismissWelcome() {
  snapshot = { ...snapshot, state: "done" };
  try { localStorage.setItem(KEY, JSON.stringify(snapshot)); } catch { /* shown again next visit */ }
  listeners.forEach((fn) => fn());
}

// What came across that's worth naming: of the keys moved-in.js took in, the ones that
// hold something (an empty saved list is not worth a mention).
const NAMED = [
  ["find-jobs-saved", "your saved jobs"],
  ["vc-directory-filters", "your saved filters"],
  ["vc-directory-seen", "the roles you've opened"],
];

export function carriedThings(keys = []) {
  return NAMED.filter(([k]) => {
    if (!keys.includes(k)) return false;
    try {
      const v = JSON.parse(localStorage.getItem(k));
      return Array.isArray(v) ? v.length > 0 : v && typeof v === "object" && Object.keys(v).length > 0;
    } catch {
      return false;
    }
  }).map(([, label]) => label);
}
