'use strict';

// Bump this edition when shipping a new offline reading collection.
const PREFIX = 'eclipse-ame-reading-';
const CACHE = PREFIX + '2026-12-26-motif-kabyle-v13';

const PAGES = new Set([
  '/', '/en/', '/ar/',
  '/manifeste/', '/en/manifeste/', '/ar/manifeste/',
  '/editions/fr/', '/editions/ar/',
  '/en/editions/fr/', '/en/editions/ar/',
  '/ar/editions/fr/', '/ar/editions/ar/',
  '/nouveautes/', '/en/nouveautes/', '/ar/nouveautes/',
  '/fiche-presse.html', '/mentions-legales.html',
  '/pwa/install-fr.html', '/pwa/install-en.html', '/pwa/install-ar.html',
  '/pwa/offline-fr.html', '/pwa/offline-en.html', '/pwa/offline-ar.html'
]);
const ASSETS = new Set([
  '/manifest.webmanifest', '/pwa/register.js', '/pwa/pages.css',
  '/pwa/icons/icon-192.png', '/pwa/icons/icon-512.png',
  '/pwa/icons/icon-maskable-512.png', '/pwa/icons/apple-touch-icon.png',
  '/assets/favicon.svg', '/assets/monogramme.svg', '/assets/logo.svg',
  '/assets/couverture.webp', '/assets/couverture-intime-vertige.jpg', '/assets/couverture-kousouf-ar-2027.jpg',
  '/assets/social-paysage.png', '/assets/social-portrait.png', '/assets/motif-kabyle.css', '/assets/motif-kabyle-original.jpg'
]);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...PAGES, ...ASSETS].map((path) =>
      new Request(new URL(path, self.location.origin), {
        cache: 'reload', redirect: 'error', credentials: 'same-origin'
      })
    ));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

function readingPath(path) {
  if (PAGES.has(path)) return path;
  const normalized = path.endsWith('/index.html') ? path.slice(0, -10) : path + '/';
  return PAGES.has(normalized) ? normalized : null;
}

function offlinePath(path) {
  if (/^\/(?:en(?:\/|$)|pwa\/(?:install|offline)-en\.html$)/.test(path)) {
    return '/pwa/offline-en.html';
  }
  if (/^\/(?:ar(?:\/|$)|pwa\/(?:install|offline)-ar\.html$)/.test(path)) {
    return '/pwa/offline-ar.html';
  }
  return '/pwa/offline-fr.html';
}

async function networkOrReadingCopy(request, fallback, isNavigation) {
  // Online behaviour is unchanged: no rewriting of statuses and no runtime cache writes.
  try {
    return await fetch(request);
  } catch {
    const saved = await caches.match(fallback, {cacheName: CACHE});
    if (saved) return saved;
    if (isNavigation) {
      return new Response('Hors connexion / Offline / غير متصل', {
        status: 503,
        headers: {'Content-Type': 'text/plain; charset=utf-8'}
      });
    }
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Downloads and media keep their original network semantics, even when opened directly.
    if (/\.(?:pdf|mp4|ics|avif|webp|jpe?g|svg|png|js|css|xml|txt|webmanifest)$/i.test(url.pathname)) return;
    event.respondWith(networkOrReadingCopy(
      request, readingPath(url.pathname) ?? offlinePath(url.pathname), true
    ));
  } else if (!url.search && ASSETS.has(url.pathname)) {
    event.respondWith(networkOrReadingCopy(request, url.pathname, false));
  }
});
