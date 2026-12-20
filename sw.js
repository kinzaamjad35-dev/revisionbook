// Offline support: app shell + shared data cached on first visit; tutor-only AQA data (papers/questions/spec JSON) and images/PDFs are cached only when a device actually loads them, so student devices never download AQA content.
const V = '20261220135000';
const SHELL = ["./", "index.html", "deck.css", "icon.png", "manifest.webmanifest", "styles.css", "icons.css", "js/brand.js", "js/ui.js", "fonts/inter-latin-wght-normal.woff2", "fonts/inter-latin-ext-wght-normal.woff2", "fonts/newsreader-latin-wght-normal.woff2", "codes.json", "js/lock.js", "js/ai.js", "js/core.js", "js/deck.js", "js/main.js", "js/ai-badges.js", "js/tour.js", "js/account.js", "js/admin.js", "js/screens-a.js", "js/screens-b.js", "js/screens-c.js", "js/originals.js", "js/banks.js", "js/study.js", "js/web-api.js", "vendor/katex/contrib/auto-render.min.js", "vendor/katex/katex-swap.min.css", "vendor/katex/katex.min.css", "vendor/katex/katex.min.js", "vendor/marked.js", "vendor/math.js", "vendor/katex/fonts/KaTeX_AMS-Regular.woff2", "vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2", "vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2", "vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2", "vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2", "vendor/katex/fonts/KaTeX_Main-Bold.woff2", "vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2", "vendor/katex/fonts/KaTeX_Main-Italic.woff2", "vendor/katex/fonts/KaTeX_Main-Regular.woff2", "vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2", "vendor/katex/fonts/KaTeX_Math-Italic.woff2", "vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2", "vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2", "vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2", "vendor/katex/fonts/KaTeX_Script-Regular.woff2", "vendor/katex/fonts/KaTeX_Size1-Regular.woff2", "vendor/katex/fonts/KaTeX_Size2-Regular.woff2", "vendor/katex/fonts/KaTeX_Size3-Regular.woff2", "vendor/katex/fonts/KaTeX_Size4-Regular.woff2", "vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2", "data/videos.json", "data/original_questions.json", "data/original_papers.json", "data/edition.json", "data/spec_student.json"];
self.addEventListener('install', e => { e.waitUntil(caches.open('nms-shell-' + V).then(c => Promise.all(SHELL.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('nms-shell-') && k !== 'nms-shell-' + V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // account API answers are per-person: never cache them
  if (/\/api\//.test(u.pathname)) return;
  // codes.json (access-code hashes): always try the network first, bypassing the HTTP cache,
  // so revoked codes take effect as soon as a device is online; fall back to the cached copy offline.
  if (/\/codes\.json$/.test(u.pathname)) {
    e.respondWith(fetch(u.origin + u.pathname, { cache: 'no-store' }).then(r => { if (r.ok) { const cl = r.clone(); caches.open('nms-shell-' + V).then(c => c.put('./codes.json', cl)); } return r; }).catch(() => caches.match('./codes.json')));
    return;
  }
  if (/\/data\/(qimg|pdfs|original\/qimg|original\/pdfs)\//.test(u.pathname)) {
    e.respondWith(caches.open('nms-files').then(async c => { const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; const r = await fetch(e.request); if (r.ok && r.status === 200) c.put(e.request, r.clone()); return r; }));
    return;
  }
  // network first for the shell (so updates arrive), cache fallback when offline
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cl = r.clone(); caches.open('nms-shell-' + V).then(c => c.put(e.request, cl)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
