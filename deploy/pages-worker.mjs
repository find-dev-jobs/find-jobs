// Runs in front of every Cloudflare Pages request (dist/_worker.js; _routes.json in
// scripts/build.js says which paths reach it).
//
// Three jobs:
//
// 1. Same-origin API forwarding keeps the account cookie first party. Description
//    shards and every other static route remain with Pages' asset server.
//
// 2. The site lives at find-dev-jobs.org. The hosts it was served from before, and
//    www, send people there, keeping the path and query. Crawlers and anything that
//    isn't a page get a plain 301, so search engines move the old URLs over.
//    A person opening a page on an old host gets a tiny page instead, which reads what
//    this site kept in their browser there (saved jobs, saved filters, opened roles,
//    theme, country) and carries it to the new address in the URL fragment. Browser
//    storage belongs to one host, so without this a redirect would leave all of it
//    behind. The new site takes it in before anything else runs (web/src/moved-in.js)
//    and welcomes them back (components/WelcomeBack.jsx). The fragment never reaches a
//    server.
//
// 3. Old investor links, firm.html?id=…, go to that investor's own page (firmPage).
const API_ORIGIN = 'https://v7ogkcujy5bcq6hhyygjrs6v5y0xygut.lambda-url.us-east-1.on.aws';
const API_ROUTE = /^\/api\/(auth|sync|resumes|match|company-suggestions)(\/|$)/;

export const CANONICAL_HOST = 'find-dev-jobs.org';
// Hosts people used before the move: their browser storage for this site is there.
export const OLD_HOSTS = new Set(['jobs.ypatodkar.com', 'find-jobs-cf5.pages.dev']);
const REDIRECT_HOSTS = new Set([...OLD_HOSTS, 'www.find-dev-jobs.org']);

// Crawlers and link-preview fetchers: they follow a 301 and never run the page script.
const NOT_A_PERSON = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|linkedin|whatsapp|telegram|discord|slack|curl|wget|python|httpclient/i;

// Longest fragment the carry page will build. Every current browser takes a URL far
// longer; this keeps well inside the least generous. Opened-role history is what can
// grow past it, and is trimmed to its newest entries to fit.
export const MAX_FRAGMENT = 64000;

// firm.html?id=… (and /firm?id=…) moved to the investor's own page, /<id>-portfolio-jobs
// (scripts/landing.js), which search engines can index one by one. Any other query
// the link carried comes along.
export function firmPage(url) {
  if (url.pathname !== '/firm' && url.pathname !== '/firm.html') return null;
  const id = url.searchParams.get('id') || '';
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  const rest = new URLSearchParams(url.search);
  rest.delete('id');
  const qs = rest.toString();
  return `${url.origin}/${id}-portfolio-jobs${qs ? '?' + qs : ''}${url.hash}`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Before the redirect: a tab left open on an old host still saves and signs out
    // there, with the cookie it has.
    if (API_ROUTE.test(url.pathname)) return forward(request, url);
    if (REDIRECT_HOSTS.has(url.hostname)) return moved(request, url);
    const firm = firmPage(url);
    if (firm) return Response.redirect(firm, 301);
    return env.ASSETS.fetch(request);
  },
};

function moved(request, url) {
  const target = `https://${CANONICAL_HOST}${url.pathname}${url.search}`;
  const ua = request.headers.get('user-agent') || '';
  const page = request.method === 'GET' && (request.headers.get('accept') || '').includes('text/html');
  if (!OLD_HOSTS.has(url.hostname) || !page || NOT_A_PERSON.test(ua)) {
    return new Response(null, { status: 301, headers: { location: target } });
  }
  return new Response(carryPage(target), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      link: `<${target}>; rel="canonical"`,
    },
  });
}

// The script is the function below, as written; test/moved.test.js runs it.
export function carry(target, location, localStorage, encode, max) {
  const data = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      data[k] = localStorage.getItem(k);
    }
  } catch (e) { /* storage blocked: go without it */ }
  let hash = location.hash;
  if (Object.keys(data).length) {
    let packed = encode(JSON.stringify(data));
    let seen = null;
    try { seen = JSON.parse(data['vc-directory-seen']); } catch (e) { /* not there */ }
    if (seen && typeof seen === 'object') {
      let ids = Object.keys(seen).sort((a, b) => seen[b] - seen[a]);
      while (packed.length > max && ids.length) {
        ids = ids.slice(0, Math.floor(ids.length / 2));
        const kept = {};
        ids.forEach((id) => { kept[id] = seen[id]; });
        data['vc-directory-seen'] = JSON.stringify(kept);
        packed = encode(JSON.stringify(data));
      }
    }
    if (packed.length <= max) hash = '#moved=' + packed + (hash ? '&' + hash.slice(1) : '');
  }
  location.replace(target + hash);
}
// UTF-8, then base64url: the fragment stays plain ASCII with nothing to escape.
export function encode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function carryPage(target) {
  const href = target.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Find Jobs is now Find Dev Jobs, at find-dev-jobs.org</title>
<link rel="canonical" href="${href}">
<noscript><meta http-equiv="refresh" content="0; url=${href}"></noscript>
<script>
${encode.toString()}
${carry.toString()}
var store = null;
try { store = window.localStorage; } catch (e) { /* blocked: carry() goes without it */ }
carry(${JSON.stringify(target).replace(/</g, '\\u003c')}, location, store, encode, ${MAX_FRAGMENT});
</script>
<style>body{font:15px/1.5 system-ui,sans-serif;margin:3rem auto;max-width:32rem;padding:0 1rem}</style>
</head>
<body>
<p>Find Jobs is now Find Dev Jobs, at <a href="${href}">find-dev-jobs.org</a>.</p>
</body>
</html>`;
}

async function forward(request, url) {
  const headers = new Headers(request.headers);
  headers.delete('host');
  if (url.pathname === '/api/company-suggestions') {
    headers.delete('cloudfront-viewer-country');
    if (request.cf?.country) headers.set('cloudfront-viewer-country', request.cf.country);
  }
  headers.set('x-forwarded-proto', 'https');
  try {
    const target = new URL(url.pathname + url.search, API_ORIGIN);
    return await fetch(target, { method: request.method, headers, body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body, redirect: 'manual' });
  } catch {
    return Response.json({ error: 'The account service is temporarily unavailable. Please try again.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
