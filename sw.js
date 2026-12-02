// Guarda o quiz no tablet para continuar funcionando se a internet cair.
const CACHE = 'quiz-acbr-v3';
const BASE = [
  './',
  'index.html',
  'config.json',
  'manifest.json',
  'assets/estilo.css',
  'assets/comum.js',
  'assets/quiz.js',
  'assets/icone-192.png',
  'assets/icone-512.png',
  'assets/acbr-branco.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

async function primeiroRede(req) {
  const cache = await caches.open(CACHE);
  try {
    const resp = await fetch(req);
    if (resp.ok) cache.put(req, resp.clone());
    return resp;
  } catch (e) {
    const guardada = await cache.match(req, { ignoreSearch: true });
    if (guardada) return guardada;
    throw e;
  }
}

async function primeiroCache(req) {
  const cache = await caches.open(CACHE);
  const guardada = await cache.match(req);
  if (guardada) return guardada;
  const resp = await fetch(req);
  if (resp.ok || resp.type === 'opaque') cache.put(req, resp.clone());
  return resp;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.github.com') return;
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(primeiroCache(req));
    return;
  }
  // Rede primeiro: a configuracao nova publicada no GitHub aparece no proximo recarregamento.
  if (url.origin === self.location.origin) e.respondWith(primeiroRede(req));
});
