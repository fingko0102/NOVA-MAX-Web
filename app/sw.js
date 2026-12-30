/* NOVA MAX 웹앱 — 서비스 워커 (app/ 전용 범위)
   - app/ 안의 정적 셸(index.html · app.css · app.js · 아이콘)만 캐시합니다.
   - AI API(nova-max-api.fingko.workers.dev, generativelanguage.googleapis.com, api.groq.com, api.open-meteo.com)는
     외부 출처라 fetch 핸들러에서 절대 가로채지 않고 그대로 통과시킵니다.
     (/web-demo 대화 요청 · /tts 음성 요청 · /stt 받아쓰기 요청은 POST + no-store라 캐시에 남지 않고 항상 네트워크로 갑니다.
      Open-Meteo 실제 날씨 조회도 외부 출처라 통과시킵니다.)
   - 새 버전 배포 시 install에서 skipWaiting(), activate에서 이전 캐시 삭제 + clients.claim(). */
'use strict';

var VERSION = 'nova-max-app-shell-v13';
var SHELL_CACHE = VERSION;
var SHELL_ASSETS = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './season.css',
  './season.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

function scopePath() {
  try { return new URL(self.registration.scope).pathname; } catch (e) { return '/NOVA-MAX-Web/app/'; }
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      return Promise.all(SHELL_ASSETS.map(function (asset) {
        return cache.add(new Request(asset, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf('nova-max-app-') === 0 && key !== SHELL_CACHE) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  /* GET이 아니면(POST /web-demo·/tts 등) 가로채지 않고 그대로 네트워크로 */
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }

  /* 외부 출처(AI API — nova-max-api.fingko.workers.dev 포함)는 가로채지 않음 */
  if (url.origin !== self.location.origin) return;
  if (url.hostname === 'nova-max-api.fingko.workers.dev') return;
  if (!/^https?:$/.test(url.protocol)) return;
  if (req.headers && req.headers.has('range')) return;

  var SCOPE = scopePath();
  if (url.pathname.indexOf(SCOPE) !== 0) return;

  var rel = url.pathname.slice(SCOPE.length).toLowerCase();
  if (rel === 'sw.js') return;
  if (/\.(apk|aab|apks|xapk|zip|exe|dmg|msi|tar|gz|7z)$/.test(rel)) return;

  /* 페이지 이동: 네트워크 우선 → 오프라인이면 캐시한 셸 */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(SHELL_CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (cached) {
          if (cached) return cached;
          return caches.match('./index.html');
        });
      })
    );
    return;
  }

  /* 같은 출처 정적 셸: 네트워크 우선(배포 즉시 새 CSS·JS 반영) → 오프라인이면 캐시 */
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok && res.type === 'basic') {
        var copy = res.clone();
        caches.open(SHELL_CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        return new Response('', { status: 504, statusText: 'offline' });
      });
    })
  );
});
