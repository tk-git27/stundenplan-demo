'use strict';
/* Offline-Start: die Seite selbst (HTML, JS, CSS, Schrift) liegt zusätzlich im Browser.
   Erst Netz (damit Updates sofort ankommen), nach 4 s oder ohne Netz die gespeicherte Fassung.
   Daten (/api) laufen nie hierüber: die verwaltet app.js selbst. Nur unter HTTPS oder localhost aktiv. */
const CACHE = 'sportrhythmus-v1';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'icon.svg', 'manifest.webmanifest', 'fonts/barlow-condensed-600.woff2', 'demo.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
const timeout = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); p.then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); no(e); }); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || /\/(api|musik)\//.test(u.pathname) || u.pathname.endsWith('/sw.js')) return;
  const net = fetch(r).then(res => { if (res.ok && res.type === 'basic') { const c = res.clone(); caches.open(CACHE).then(k => k.put(r.mode === 'navigate' ? 'index.html' : r, c)); } return res; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(timeout(net, 4000).catch(() => caches.match(r.mode === 'navigate' ? 'index.html' : r, {ignoreSearch: true})
    .then(m => m || net)));
});
