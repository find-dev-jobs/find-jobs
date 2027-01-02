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

function write(next) {
  snapshot = next;
  try { localStorage.setItem(KEY, JSON.stringify(snapshot)); } catch { /* shown again next visit */ }
  listeners.forEach((fn) => fn());
}

if (typeof window !== "undefined") {
  addEventListener("storage", (event) => {
    if (event.key !== KEY) return;
    snapshot = read();
    listeners.forEach((fn) => fn());
  });
}

export function dismissWelcome(approved = false) {
  const pending = snapshot?.accountImport;
  write({ ...snapshot, state: "done",
    ...(pending ? { accountImport: { ...pending, approved: approved === true } } : {}),
  });
}

// A signed-in session can start loading before WelcomeBack renders. Do not send
// carried lists until the visitor makes an explicit choice (closing means no).
export function waitForAccountImport() {
  if (!(welcomeShowing(snapshot) && snapshot.accountImport)) return Promise.resolve(snapshot?.accountImport);
  return new Promise((resolve) => {
    const done = () => {
      if (welcomeShowing(snapshot) && snapshot.accountImport) return;
      listeners.delete(done);
      resolve(snapshot?.accountImport);
    };
    listeners.add(done);
  });
}

// Preserve items saved on the new address: only the IDs actually carried over
// need consent. Also used by change listeners if an initial account fetch failed.
export function accountItems(kind, list, pending = snapshot?.accountImport) {
  if (!pending || pending.approved === true) return list;
  const imported = new Set(Array.isArray(pending[kind]) ? pending[kind] : []);
  return list.filter((item) => !imported.has(item.id));
}

export function finishAccountImport(pending) {
  if (!pending || snapshot?.accountImport !== pending) return;
  const { accountImport, ...next } = snapshot;
  write(next);
}

// What came across that's worth naming: of the keys moved-in.js took in, the ones that
// hold something, with how many (an empty saved list is not worth a mention).
const NAMED = [
  ["find-jobs-saved", "saved"],
  ["vc-directory-filters", "filters"],
  ["vc-directory-seen", "opened"],
];

export function carriedCounts(keys = []) {
  return NAMED.flatMap(([k, kind]) => {
    if (!keys.includes(k)) return [];
    try {
      const v = JSON.parse(localStorage.getItem(k));
      const count = Array.isArray(v) ? v.length : v && typeof v === "object" ? Object.keys(v).length : 0;
      return count > 0 ? [{ kind, count }] : [];
    } catch {
      return [];
    }
  });
}
