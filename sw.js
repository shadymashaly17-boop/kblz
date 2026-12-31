/* لمة — service worker
   بيخزّن صفحات اللعبة وأصولها أول مرة تتفتح، وبعد كده الموقع يفتح ويتلعب أوفلاين.
   ملاحظة مهمة عند النشر: لو غيّرت أي ملف من الموقع، زوّد VERSION هنا
   وزوّد «الإصدار» في index.html (ونفس الرقم في app2.js) عشان الكاش يتجدد. */
const VERSION = '100';
const CACHE = 'kblz-shell-v' + VERSION;
const PREFIX = 'kblz-shell-';
const root = new URL('./', self.registration.scope);

const toUrl = (p) => new URL(p, root).href;
const SHELL = [
  './',
  './index.html',
  './app.js',
  './app2.js',
  './sb-config.js',
  './sb.js',
  './mqtt-local.js',
  './quiz.html',
  './atobis.html',
  './sounds/meme/m01.mp3',
  './sounds/meme/m02.mp3',
  './sounds/meme/m03.mp3',
  './sounds/meme/m04.mp3',
  './sounds/meme/m05.mp3',
  './sounds/meme/m06.mp3',
  './sounds/meme/m07.mp3',
  './sounds/meme/m08.mp3',
  './sounds/meme/m09.mp3',
  './sounds/meme/m10.mp3',
  './sounds/meme/m11.mp3',
  './sounds/meme/m12.mp3',
  './sounds/meme/m13.mp3',
  './sounds/meme/m14.mp3',
  './sounds/meme/m15.mp3',
  './sounds/meme/m16.mp3',
  './sounds/meme/m17.mp3',
  './sounds/meme/m18.mp3',,
  './quiz.js',
  './quiz-data.js',
  './manifest.webmanifest',
  './7-kablz-bold.woff2'
].map(toUrl);

const NET_TIMEOUT = 4000;

function timed(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (r) => { clearTimeout(t); resolve(r); },
      (e) => { clearTimeout(t); reject(e); }
    );
  });
}

function keyFor(u) {
  const p = u.pathname;
  if (p === root.pathname || p === root.pathname + 'index.html') return root.href;
  return new URL(p, root).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (u) => {
      try {
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (res && (res.ok || res.type === 'opaque')) await cache.put(u, res);
      } catch (e) { /* الأصول اللي مش موجودة مش هتوقف التنزيل */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => k.indexOf(PREFIX) === 0 && k !== CACHE).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d.t === 'activate' || d.t === 'skipWaiting') self.skipWaiting();
});

/* الشبكة الأول (عشان أي تحديث يوصل فورًا)، والكاش هو الاحتياطي.
   أول ما الشبكة تفشل أو تتأخر، بنرد من الكاش فالصفحة تفتح أوفلاين. */
async function fromNetworkThenCache(request, key, timeoutMs) {
  const cache = await caches.open(CACHE);
  let network;
  try {
    network = timeoutMs ? await timed(fetch(request), timeoutMs) : await fetch(request);
    if (network && (network.ok || network.type === 'opaque')) {
      try { await cache.put(key, network.clone()); } catch (e) {}
      return network;
    }
  } catch (e) {
    network = null;
  }
  const cached = (await cache.match(key)) || (await cache.match(request, { ignoreSearch: true }));
  if (cached) return cached;
  if (network) return network;
  throw new Error('offline');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const u = new URL(request.url);
  if (u.origin !== root.origin) return;
  if (u.pathname.indexOf(root.pathname) !== 0) return;
  // سكربت السيرفس وركر نفسه عمره ما يتخزن — لازم يتقري من الشبكة
  if (u.pathname === root.pathname + 'sw.js') return;
  // طلبات فحص النسخة (cache:no-store) لازم تروح للشبكة زي ما هي
  if (request.cache === 'no-store' || request.cache === 'no-cache') return;

  event.respondWith((async () => {
    if (request.mode === 'navigate') {
      try {
        return await fromNetworkThenCache(request, keyFor(u), NET_TIMEOUT);
      } catch (e) {
        const cache = await caches.open(CACHE);
        const shell = await cache.match(root.href);
        if (shell) return shell;
        throw e;
      }
    }
    try {
      return await fromNetworkThenCache(request, keyFor(u), NET_TIMEOUT);
    } catch (e) {
      throw e;
    }
  })());
});
