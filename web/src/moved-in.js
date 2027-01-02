import { browserDataValidation } from "./lib/browser-data.js";
import { MAX_FRAGMENT } from "../../deploy/pages-worker.mjs";

// Takes in what someone's browser kept for this site on its old address.
//
// deploy/pages-worker.mjs sends a person from an old host (jobs.ypatodkar.com) to the
// same page here with that browser storage packed into the fragment:
// #moved=<base64url JSON>, then "&" and the page's own fragment, if it had one.
//
// vite.config.js inlines the self-contained receiver function at every page's <head>, ahead
// of the theme and country scripts and the app, so all of them read the carried
// storage as if it had always been here. test/moved.test.js runs it as written.
//
// A key already set here wins: this browser may have used the new address since. The
// welcome (components/WelcomeBack.jsx) is shown once, and only to someone who brought
// something with them.
function receiveMove(validate, max) {
  var h = location.hash;
  if (h.slice(0, 7) !== "#moved=") return;
  var rest = h.slice(7), at = rest.indexOf("&");
  var packed = at < 0 ? rest : rest.slice(0, at);
  var after = at < 0 ? "" : rest.slice(at + 1);
  // Off the address bar first, so a reload, a bookmark or a shared link never carries it.
  try { history.replaceState(history.state, "", location.pathname + location.search + (after ? "#" + after : "")); } catch (e) {}
  try {
    if (packed.length > max) return;
    var bin = atob(packed.replace(/-/g, "+").replace(/_/g, "/"));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    var keys = [];
    for (var k of Object.keys(data)) {
      try {
        // Preserve the new address's existing preference, including a value
        // another tab may already have written.
        if (localStorage.getItem(k) != null) continue;
        var value = validate.storageValue(k, data[k]);
        if (value === null) continue;
        localStorage.setItem(k, value);
        if (localStorage.getItem(k) === value) keys.push(k);
      } catch (e) { /* a blocked or full store must not prevent the move */ }
    }
    var WELCOME = "find-jobs-moved";
    if (keys.length && localStorage.getItem(WELCOME) == null) {
      localStorage.setItem(WELCOME, JSON.stringify({ state: "show", keys: keys }));
    }
  } catch (e) {}
}

export function movedInScript() {
  return `(${receiveMove.toString()})( (${browserDataValidation.toString()})(), ${MAX_FRAGMENT});`
    .split("\n").filter(line => !/^\s*\/\//.test(line)).join("\n");
}
