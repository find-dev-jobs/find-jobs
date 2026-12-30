// Takes in what someone's browser kept for this site on its old address.
//
// deploy/pages-worker.mjs sends a person from an old host (jobs.ypatodkar.com) to the
// same page here with that browser storage packed into the fragment:
// #moved=<base64url JSON>, then "&" and the page's own fragment, if it had one.
//
// Not a module: vite.config.js inlines this at the top of every page's <head>, ahead
// of the theme and country scripts and the app, so all of them read the carried
// storage as if it had always been here. test/moved.test.js runs it as written.
//
// A key already set here wins: this browser may have used the new address since. The
// welcome (components/WelcomeBack.jsx) is shown once, and only to someone who brought
// something with them.
(function () {
  var h = location.hash;
  if (h.slice(0, 7) !== "#moved=") return;
  var rest = h.slice(7), at = rest.indexOf("&");
  var packed = at < 0 ? rest : rest.slice(0, at);
  var after = at < 0 ? "" : rest.slice(at + 1);
  // Off the address bar first, so a reload, a bookmark or a shared link never carries it.
  try { history.replaceState(history.state, "", location.pathname + location.search + (after ? "#" + after : "")); } catch (e) {}
  try {
    var bin = atob(packed.replace(/-/g, "+").replace(/_/g, "/"));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var data = JSON.parse(new TextDecoder().decode(bytes));
    var keys = [];
    for (var k in data) {
      if (!Object.prototype.hasOwnProperty.call(data, k) || typeof data[k] !== "string") continue;
      if (localStorage.getItem(k) == null) localStorage.setItem(k, data[k]);
      keys.push(k);
    }
    var WELCOME = "find-jobs-moved";
    if (keys.length && localStorage.getItem(WELCOME) == null) {
      localStorage.setItem(WELCOME, JSON.stringify({ state: "show", keys: keys }));
    }
  } catch (e) {}
})();
