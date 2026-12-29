/* NOVA MAX AI — 가벼운 서비스 워커 (소개 홈페이지용)
   - 같은 출처(GitHub Pages)의 정적 셸만 캐시합니다.
   - APK/Release 다운로드(GitHub Releases, /releases/ 경로, .apk/.aab 등)와
     외부 API(Cloudflare Worker 등) 요청은 절대 가로채지 않습니다.
   - 새 버전을 배포하면 install에서 skipWaiting(), activate에서 이전 캐시를 지우고
     clients.claim()으로 바로 최신 셸을 씁니다. */
'use strict';

var VERSION = 'nova-max-web-shell-v2';
var SHELL_CACHE = VERSION;
var SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './assets/nova-max-wordmark.png'
];

function scopePath() {
  try { return new URL(self.registration.scope).pathname; } catch (e) { return '/NOVA-MAX-Web/'; }
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(function (cache) {
      /* 하나라도 실패해도 나머지는 캐시되도록 개별 요청으로 넣습니다. */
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
        if (key.indexOf('nova-max-web-') === 0 && key !== SHELL_CACHE) {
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
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (e) { return; }

  /* 외부 출처(API, GitHub Releases, 다른 사이트)는 손대지 않고 그대로 통과 */
  if (url.origin !== self.location.origin) return;
  if (!/^https?:$/.test(url.protocol)) return;
  if (req.headers && req.headers.has('range')) return;

  var SCOPE = scopePath();
  if (url.pathname.indexOf(SCOPE) !== 0) return;

  var rel = url.pathname.slice(SCOPE.length).toLowerCase();

  /* /app/ 아래의 독립 웹앱은 자체 서비스 워커가 맡습니다 */
  if (rel.indexOf('app/') === 0) return;  
   if (rel.indexOf('snap-2027/') === 0) return;
  /* 서비스 워커 스크립트 자체와 다운로드 파일은 캐시하지 않습니다 */
  if (rel === 'sw.js') return;
  if (rel.indexOf('/releases/') !== -1 || rel.indexOf('releases/') === 0) return;
  if (/\.(apk|aab|apks|xapk|zip|exe|dmg|msi|tar|gz|7z|mp4)$/.test(rel)) return;

  /* 페이지 이동: 네트워크 우선 → 실패(오프라인)하면 캐시한 셸 */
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
          if (rel === '' || rel === 'index.html') return caches.match('./index.html');
          return new Response('오프라인 상태입니다. 인터넷에 연결되면 다시 열 수 있어요.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
    );
    return;
  }

  /* 같은 출처 정적 파일: 캐시 우선 + 백그라운드에서 조용히 갱신 */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(SHELL_CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
        }
        return res;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
