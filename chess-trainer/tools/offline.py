"""Make the offline versions. Run it after the data or the page changed.
  dist/chess-trainer-offline.html   one file with everything inside (engine too), to save on a device and open there
  public/sw.js                      lets a hosted copy open without a connection once it has been visited"""
import base64, glob, gzip, json, os, re
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); P = os.path.join(ROOT, 'public')
rd = lambda f, m='r': open(os.path.join(P, f), m, **({} if 'b' in m else dict(encoding='utf8'))).read()
WORKER, WASM = 'vendor/stockfish-19-lite-single.js', 'vendor/stockfish-19-lite-single.wasm'

SHIM = """(() => {
  const el = document.getElementById('pack'), un = b => new Response(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip')));
  const [data, js, wasm] = el.textContent.trim().split('\\n'); el.remove(); let worker;
  // a page opened from disk may not share memory links with its worker, so the engine travels inside the worker's own text
  const ready = Promise.all([un(data).json(), un(js).text()]).then(([d, j]) => {
    const pre = `self.fetch = async () => new Response(new Blob([Uint8Array.from(atob("${wasm}"), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip')), { headers: { 'Content-Type': 'application/wasm' } });\\n`;
    worker = URL.createObjectURL(new Blob([pre, j], { type: 'text/javascript' })) + '#engine.wasm'; return d; });
  window.fetch = async u => { const d = await ready; return u in d ? new Response(d[u]) : new Response('', { status: 404 }); };
  const W = window.Worker; window.Worker = function () { return new W(worker); };
  window.OFFLINE = true;
})();"""

SW = """/* Written by tools/offline.py. A fresh copy when the network answers within three seconds, otherwise the saved one. */
const FILES = %s, NAME = 'chess-trainer';
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin && !/fonts\\.g(oogleapis|static)\\.com$/.test(u.hostname)) return;
  e.respondWith((async () => {
    const c = await caches.open(NAME), saved = await c.match(e.request, { ignoreSearch: true }), net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (!saved) return net; net.catch(() => {}); return Promise.race([net.catch(() => saved), new Promise(ok => setTimeout(ok, 3000, saved))]);
  })());
});
"""

if __name__ == '__main__':
    z = lambda b: base64.b64encode(gzip.compress(b, 9, mtime=0)).decode()
    data = {f'data/{os.path.basename(f)}': open(f, encoding='utf8').read() for f in sorted(glob.glob(os.path.join(P, 'data/*.json')))}
    h = rd('index.html'); h = re.sub(r'<link rel="(icon|apple-touch-icon|manifest)"[^>]*>\n?|<link[^>]*fonts\.g[^>]*>\n?', '', h)
    h = h.replace('<link rel="stylesheet" href="style.css">', f"<style>{rd('style.css')}</style>")
    pack = '\n'.join([z(json.dumps(data, ensure_ascii=False).encode()), z(rd(WORKER, 'rb')), z(rd(WASM, 'rb'))]); first = True
    def script(m):
        global first
        s = '<script>' + rd(m[1]).replace('</script', '<\\/script') + '</script>'
        if first: first = False; s = f'<script type="text/plain" id="pack">{pack}</script>\n<script>{SHIM}</script>\n' + s
        return s
    h = re.sub(r'<script src="([^"]+)"></script>', script, h); assert 'src="' not in re.sub(r'<script.*?</script>', '', h, flags=re.S)
    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True); o = os.path.join(ROOT, 'dist/chess-trainer-offline.html'); open(o, 'w', encoding='utf8').write(h); print(o, round(os.path.getsize(o) / 1e6, 1), 'MB')
    files = ['./'] + sorted(os.path.relpath(os.path.join(d, f), P) for d, _, fs in os.walk(P) for f in fs if f not in ('sw.js', 'index.html'))
    open(os.path.join(P, 'sw.js'), 'w').write(SW % json.dumps(files)); print(len(files), 'files for sw.js')
