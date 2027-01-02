// Whose saved jobs, saved filters and opened history this browser is holding
// (localStorage "find-jobs-records-owner"): an account's id, or nothing when a visitor
// made them while signed out. Only a visitor's own records may join the account that
// signs in next; lib/auth.js decides, and clears the rest.
const KEY = "find-jobs-records-owner";

function read() {
  try { return localStorage.getItem(KEY) || null; } catch { return null; }
}

let owner = read();
const listeners = new Set();

if (typeof window !== "undefined") {
  // A null key is the whole storage being cleared.
  addEventListener("storage", (e) => {
    if (e.key !== KEY && e.key !== null) return;
    owner = read();
    listeners.forEach((fn) => fn(owner));
  });
  // The Back button can bring a page back just as it was left, without the events it
  // missed: one from before a sign-out would still hold that account's records.
  addEventListener("pageshow", (e) => { if (e.persisted && read() !== owner) location.reload(); });
}

export const recordsOwner = () => owner;

export function setRecordsOwner(id) {
  owner = id || null;
  try {
    if (owner) localStorage.setItem(KEY, owner); else localStorage.removeItem(KEY);
  } catch { /* private mode: this page view only, as the records are */ }
}

/** Hear another tab sign in or out. */
export function onOwnerChangedElsewhere(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
