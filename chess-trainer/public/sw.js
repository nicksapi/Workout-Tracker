/* Written by tools/offline.py. A fresh copy when the network answers within three seconds, otherwise the saved one. */
const FILES = ["./", "app.js", "data/coach-ala.json", "data/coach-caro.json", "data/coach-fre.json", "data/coach-kid.json", "data/coach-kn.json", "data/coach-off.json", "data/coach-qgd.json", "data/coach-sca.json", "data/coach-sch.json", "data/coach-sco.json", "data/coach-sic.json", "data/coach.json", "data/index.json", "data/threats.json", "data/trees-0.json", "data/trees-1.json", "data/trees-10.json", "data/trees-11.json", "data/trees-12.json", "data/trees-13.json", "data/trees-14.json", "data/trees-15.json", "data/trees-2.json", "data/trees-3.json", "data/trees-4.json", "data/trees-5.json", "data/trees-6.json", "data/trees-7.json", "data/trees-8.json", "data/trees-9.json", "data/trend.json", "data/win.json", "engine.js", "explain.js", "icon-180.png", "icon-512.png", "icon.svg", "insight.js", "manifest.webmanifest", "pieces.js", "rival.js", "style.css", "vendor/chess.js", "vendor/stockfish-19-lite-single.js", "vendor/stockfish-19-lite-single.wasm", "vendor/stockfish-LICENSE.txt"], NAME = 'chess-trainer';
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin && !/fonts\.g(oogleapis|static)\.com$/.test(u.hostname)) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME), saved = await c.match(e.request, { ignoreSearch: true }), net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return net; net.catch(() => {}); return Promise.race([net.catch(() => saved), new Promise(ok => setTimeout(ok, 3000, saved))]);
  })());
});
