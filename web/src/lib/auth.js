// Google sign-in, and keeping a signed-in account in step with this browser, as auth.js.
//
// The button and the token come from Google Identity Services. The token goes to
// POST api/auth/google, which verifies it and answers with a session cookie the page
// cannot read (HttpOnly), so nothing here ever holds a credential.
//
// Signing in sends what this browser already had (opened jobs, saved filters, saved
// jobs) with the token, and the account's merged copy comes back. While signed in, each
// change is copied to the account, and a page load pulls the account's copy.
//
// From sign-in on, the records in this browser are the account's (lib/owner.js says
// whose). Signing out clears them, so the next person to sign in on a shared computer
// neither sees them nor gets them added to their own account.
import { useSyncExternalStore } from "react";
import { seenStore } from "./seen.js";
import { presets } from "./presets.js";
import { saved, savedItems } from "./saved.js";
import { onOwnerChangedElsewhere, recordsOwner, setRecordsOwner } from "./owner.js";
import { adoptName, visitorId } from "./visitor.js";

const API = "api";
const GSI = "https://accounts.google.com/gsi/client";

// { ready, enabled, account, signInOpen, error }
let state = { ready: false, enabled: false, account: null, signInOpen: false, error: "" };
const listeners = new Set();
const accountListeners = new Set();
function set(patch) {
  const before = state.account;
  state = { ...state, ...patch };
  if (state.account !== before) accountListeners.forEach((fn) => fn(state.account));
  listeners.forEach((fn) => fn());
}

/** Hear sign-in and sign-out (before React redraws); returns an unsubscribe. */
export function onAccountChange(fn) {
  accountListeners.add(fn);
  return () => accountListeners.delete(fn);
}

export function useAuth() {
  start();
  return useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, () => state);
}
export const currentAccount = () => state.account;

export async function call(path, init) {
  const res = await fetch(API + path, { cache: "no-store", ...init });
  let data = null;
  try { data = await res.json(); } catch { /* handled below */ }
  if (!res.ok) throw Object.assign(new Error((data && data.error) || "Sign-in is unavailable right now."), { status: res.status });
  return data;
}
export const json = (method, body) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

// ---- Google Identity Services -------------------------------------------------
let clientId = null;
let gsi = null;
function loadGsi() {
  if (!gsi) {
    gsi = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = GSI;
      s.async = true;
      s.onload = () => {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (r) => onCredential(r.credential),
          ux_mode: "popup",
          auto_select: false,
          cancel_on_tap_outside: true,
          itp_support: true,
        });
        resolve(window.google.accounts.id);
      };
      s.onerror = () => { gsi = null; reject(new Error("Google sign-in could not load.")); };
      document.head.appendChild(s);
    });
  }
  return gsi;
}

const systemDark = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
export const buttonTheme = () => ((document.documentElement.dataset.theme || (systemDark && systemDark.matches ? "dark" : "light")) === "dark" ? "outline_dark" : "outline");

/** Subscribe to the theme Google's button should follow; returns an unsubscribe. */
export function onButtonThemeChange(fn) {
  const mo = new MutationObserver(fn);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  systemDark && systemDark.addEventListener("change", fn);
  return () => { mo.disconnect(); systemDark && systemDark.removeEventListener("change", fn); };
}

/** Draw Google's button into `el`. Resolves once drawn; rejects if GIS cannot load. */
export async function renderGoogleButton(el, options) {
  const id = await loadGsi();
  if (!el.isConnected) return;
  el.innerHTML = "";
  id.renderButton(el, { theme: buttonTheme(), size: "large", text: "signin_with", shape: "rectangular", logo_alignment: "left", ...options });
}

// ---- signing in and out -------------------------------------------------------
// Goes up whenever who is signed in may have changed, so an answer to an earlier
// question ("who am I?", "what does this account hold?") is dropped, not applied.
let turn = 0;

let signingIn = false;
async function onCredential(credential) {
  if (signingIn) return;
  signingIn = true;
  try {
    // Only what was made while signed out goes along. Records still marked as an
    // account's are already on that account, and this may be somebody else.
    const local = recordsOwner() ? {} : { seen: seenStore.all(), filters: presets.all(), saved: savedItems() };
    const r = await call("/auth/google", json("POST", { credential, visitor: visitorId(), ...local }));
    turn++;
    claimRecords(r.account.id);
    applySync(r.sync);
    signedIn(r.account);
  } catch (err) {
    set({ error: err.message || "Sign-in failed. Please try again." });
    dispatchEvent(new CustomEvent("auth-error", { detail: err.message }));
  } finally {
    signingIn = false;
  }
}

function signedIn(account) {
  if (account && account.name) adoptName(account.name);
  set({ account, signInOpen: account ? false : state.signInOpen, error: "" });
}

export async function signOut() {
  turn++;
  // A job saved a moment ago may still be waiting to go up, and is about to be cleared.
  await sendPending();
  try { await call("/auth/logout", json("POST", {})); } catch { /* the cookie is cleared either way */ }
  cancelPending();
  clearRecords();
  setRecordsOwner(null);
  try { if (window.google && window.google.accounts) window.google.accounts.id.disableAutoSelect(); } catch { /* fine */ }
  set({ account: null });
}

/** Sign-in is asked for only once the visitor chooses to upload a resume. */
export function requestResumeSignIn() {
  if (state.account) return;
  set({ signInOpen: true, error: "" });
}
export const closeResumeSignIn = () => set({ signInOpen: false, error: "" });

// ---- keeping the account in step ---------------------------------------------
function clearRecords() {
  seenStore.clear();
  syncingIn = true;
  try {
    presets.replaceAll([]);
    saved.replaceAll([]);
  } finally {
    syncingIn = false;
  }
}

// The records here are this account's from now on. Another account's go first. The
// owner is written before the account's records are, so a page closed in between never
// leaves them looking like a visitor's.
function claimRecords(id) {
  const owner = recordsOwner();
  if (owner && owner !== id) {
    cancelPending();
    clearRecords();
  }
  setRecordsOwner(id);
}

let syncingIn = false;
function applySync(sync) {
  if (!sync) return;
  syncingIn = true;
  try {
    if (sync.seen) seenStore.merge(sync.seen);
    if (Array.isArray(sync.filters)) presets.replaceAll(sync.filters);
    if (Array.isArray(sync.saved)) saved.replaceAll(sync.saved);
  } finally {
    syncingIn = false;
  }
}

// Changes waiting to be copied to the account: path -> { timer, send }.
const pending = new Map();
let seenBatch = {};

function sendSoon(path, ms, send) {
  if (pending.has(path)) clearTimeout(pending.get(path).timer);
  const timer = setTimeout(() => { pending.delete(path); send().catch(() => { /* the next page load reconciles */ }); }, ms);
  pending.set(path, { timer, send });
}
function cancelPending() {
  pending.forEach(({ timer }) => clearTimeout(timer));
  pending.clear();
  seenBatch = {};
}
async function sendPending() {
  const sends = [...pending.values()].map(({ timer, send }) => { clearTimeout(timer); return send(); });
  pending.clear();
  await Promise.allSettled(sends);
}

const sendSaved = () => call("/sync/saved", json("PUT", { items: savedItems() }));
const sendFilters = () => call("/sync/filters", json("PUT", { items: presets.all() }));
function sendSeen() {
  const seen = seenBatch;
  seenBatch = {};
  return call("/sync/seen", json("POST", { seen }));
}

if (typeof window !== "undefined") {
  // Opened jobs go up in small batches: a burst of clicks is one request.
  addEventListener("seen-change", (e) => {
    if (!state.account || syncingIn || !e.detail) return;
    seenBatch[e.detail.id] = e.detail.ts;
    sendSoon("/sync/seen", 1500, sendSeen);
  });
  addEventListener("saved-change", () => {
    if (state.account && !syncingIn) sendSoon("/sync/saved", 600, sendSaved);
  });
  addEventListener("presets-change", () => {
    if (state.account && !syncingIn) sendSoon("/sync/filters", 600, sendFilters);
  });

  // Another tab signed in or out. The session cookie is shared, so anything waiting
  // here would go to whoever is signed in now: drop it, and ask the server who that is.
  onOwnerChangedElsewhere((owner) => {
    if (!started || owner === (state.account ? state.account.id : null)) return;
    cancelPending();
    set({ account: null });
    started = load();
  });
}

// ---- start ------------------------------------------------------------------
// Only once a page shows something that needs it (the account button, the resume
// card): the investor directory and About never ask the server who you are.
let started = null;
export function start() {
  if (!started) started = load();
  return started;
}
async function load() {
  const mine = ++turn;
  let account = null, answered = false;
  try {
    clientId = (await call("/auth/config")).clientId;
    account = (await call("/auth/me")).account;
    answered = true;
  } catch {
    // A static host has no /api/auth: sign-in is simply not offered.
    clientId = null;
  }
  if (mine !== turn) return state.account;
  if (account) {
    claimRecords(account.id);
    try {
      const sync = await call("/sync");
      if (mine !== turn) return state.account;
      applySync(sync);
      // First load after this browser saved filters or jobs while the account had none.
      if (sync.filters === null && presets.all().length) sendFilters().catch(() => {});
      if (sync.saved === null && savedItems().length) sendSaved().catch(() => {});
    } catch { /* history sync is a convenience; the page works without it */ }
    if (mine !== turn) return state.account;
  } else if (answered && recordsOwner()) {
    // The session ran out, which is signing out too. (Not when the server could not be
    // reached: that says nothing about who is signed in.)
    clearRecords();
    setRecordsOwner(null);
  }
  set({ ready: true, enabled: !!clientId });
  signedIn(account);
  return account;
}
