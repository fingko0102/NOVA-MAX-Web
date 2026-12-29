/* NOVA MAX 웹앱 — 시즌 자동 전환 (한국 시간 KST 기준 · 날짜가 바뀌면 새로고침만으로 자동 적용)
   - 1월 1일~3일: 새해 배너 + 잔잔한 금빛 불꽃놀이
   - 2월 22일: 개발자 생일 배너 + 색종이
   - 4월 1일: YESVA MAX AI (만우절 · 4월 2일 0시 자동 복귀)
   - 평상시: 아무 변화 없음
   - 미리보기: ?season=newyear | birthday | aprilfools | default
   CSP(script-src 'self' · style-src 'self') 안에서 동작하도록 외부 파일로 두며 innerHTML을 쓰지 않는다. */
(function () {
  'use strict';
  var ALLOWED = { newyear: 1, birthday: 1, aprilfools: 1, 'default': 1 };

  function kstNow() {
    try {
      var s = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
      if (m) return { y: +m[1], m: +m[2], d: +m[3] };
    } catch (e) {}
    var n = new Date();
    return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() };
  }

  function detect() {
    var now = kstNow();
    var q = '';
    try { q = new URLSearchParams(location.search).get('season') || ''; } catch (e) {}
    if (q && ALLOWED[q]) {
      var y = (q === 'newyear' && now.m === 12) ? now.y + 1 : now.y;
      return { id: q, year: y };
    }
    if (now.m === 1 && now.d <= 3) return { id: 'newyear', year: now.y };
    if (now.m === 2 && now.d === 22) return { id: 'birthday', year: now.y };
    if (now.m === 4 && now.d === 1) return { id: 'aprilfools', year: now.y };
    return { id: 'default', year: now.y };
  }

  var season = detect();
  if (season.id === 'default') return;

  var root = document.documentElement;
  root.setAttribute('data-season', season.id);
  root.classList.add('season-' + season.id);

  var TEXT = {
    newyear: '🎉 ' + season.year + ' 새해 복 많이 받으세요!',
    birthday: '🎂 오늘은 NOVA를 만든 개발자 생일이에요! 같이 축하해 주세요!',
    aprilfools: '😄 Happy April Fools! 오늘은 YESVA MAX AI — NO 말고 YES로 답해 드려요'
  };
  var banner = document.getElementById('seasonBanner');
  if (banner) {
    banner.setAttribute('data-season', season.id);
    banner.textContent = TEXT[season.id];
    banner.hidden = false;
  }

  function applyAprilFools() {
    if (season.id !== 'aprilfools') return;
    document.title = document.title.replace('NOVA MAX', 'YESVA MAX AI');
    var nameEl = document.querySelector('.brand-text strong');
    if (nameEl) nameEl.textContent = 'YESVA MAX AI';
    var subEl = document.querySelector('.brand-text span');
    if (subEl) subEl.textContent = subEl.textContent.replace('NOVA Lab', 'YESVA Lab');
  }

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function startFx() {
    var cv = document.getElementById('seasonFx');
    if (!cv || reduceMotion) return;
    if (season.id !== 'newyear' && season.id !== 'birthday') return;
    var ctx = cv.getContext && cv.getContext('2d');
    if (!ctx) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var W = 0, H = 0;
    function resize() {
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);
    cv.hidden = false;

    var colors = season.id === 'newyear'
      ? ['#FFD76A', '#FFC44D', '#FFE9A8', '#FFB347', '#FFF3C4']
      : ['#FF6B9D', '#FFD23F', '#5ED3FF', '#B388FF', '#7CFFB2'];
    var parts = [];
    var dust = [];
    var conf = [];
    var bursts = season.id === 'newyear'
      ? [{ at: 250, x: 0.24, y: 0.30 }, { at: 1300, x: 0.76, y: 0.24 }, { at: 2400, x: 0.52, y: 0.40 }]
      : [];
    var i, bi = 0, confCount = 0, confNext = 0;

    if (season.id === 'newyear') {
      for (i = 0; i < 26; i++) {
        dust.push({ x: Math.random() * W, y: Math.random() * H * 0.85, r: 0.8 + Math.random() * 1.4, ph: Math.random() * 6.28, sp: 1.2 + Math.random() * 2.4 });
      }
    }

    function burst(x, y) {
      var scale = Math.max(0.55, Math.min(1.25, Math.min(W, H) / 720));
      var n = 40;
      for (var k = 0; k < n; k++) {
        var a = (Math.PI * 2 * k) / n + Math.random() * 0.2;
        var sp = (70 + Math.random() * 130) * scale;
        parts.push({
          x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 0, max: 0.85 + Math.random() * 0.75,
          size: 1.3 + Math.random() * 1.5,
          color: colors[(Math.random() * colors.length) | 0]
        });
      }
    }

    function spawnConfetti() {
      return {
        bx: Math.random() * W, x: 0, y: -14 - Math.random() * 60,
        vy: 70 + Math.random() * 110, amp: 10 + Math.random() * 26,
        sw: 1.4 + Math.random() * 2.2, ph: Math.random() * 6.28,
        rot: Math.random() * 6.28, vr: -3 + Math.random() * 6,
        w: 5 + Math.random() * 5, h: 3 + Math.random() * 3.6,
        age: 0, color: colors[(Math.random() * colors.length) | 0]
      };
    }

    var t = 0, last = 0;

    function finish() {
      ctx.clearRect(0, 0, W, H);
      cv.hidden = true;
      window.removeEventListener('resize', resize);
    }

    function frame(now) {
      if (!last) last = now;
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      t += dt;
      var alive = false;
      var i;
      ctx.clearRect(0, 0, W, H);

      if (season.id === 'newyear') {
        while (bi < bursts.length && t * 1000 >= bursts[bi].at) {
          burst(bursts[bi].x * W, bursts[bi].y * H);
          bi++;
        }
        if (t < 7) {
          alive = true;
          var fade = Math.min(1, t / 0.5) * Math.max(0, Math.min(1, (7 - t) / 1.5));
          ctx.fillStyle = '#FFE29A';
          for (i = 0; i < dust.length; i++) {
            var d = dust[i];
            var tw = 0.5 + 0.5 * Math.sin(t * d.sp + d.ph);
            ctx.globalAlpha = (0.25 + 0.6 * tw) * fade;
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.r, 0, 6.2832);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        for (i = parts.length - 1; i >= 0; i--) {
          var p = parts[i];
          p.life += dt;
          if (p.life >= p.max) { parts.splice(i, 1); continue; }
          alive = true;
          p.vy += 95 * dt;
          p.vx *= 0.985;
          p.vy *= 0.985;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          var a = Math.pow(1 - p.life / p.max, 1.4);
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * a), 0, 6.2832);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (season.id === 'birthday') {
        while (confCount < 84 && t >= confNext) {
          conf.push(spawnConfetti());
          confCount++;
          confNext = t + 0.018 + Math.random() * 0.016;
        }
        if (confCount < 84) alive = true;
        for (i = conf.length - 1; i >= 0; i--) {
          var c = conf[i];
          c.age += dt;
          c.y += c.vy * dt;
          c.rot += c.vr * dt;
          c.x = c.bx + Math.sin(c.age * c.sw + c.ph) * c.amp;
          if (c.y > H + 24) { conf.splice(i, 1); continue; }
          alive = true;
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(c.rot);
          ctx.globalAlpha = Math.min(1, c.age * 4) * Math.max(0, Math.min(1, (H + 24 - c.y) / 90));
          ctx.fillStyle = c.color;
          ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * (0.5 + 0.5 * Math.abs(Math.cos(c.age * 3 + c.ph))));
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      }

      if (alive) window.requestAnimationFrame(frame);
      else finish();
    }

    window.requestAnimationFrame(frame);
  }

  function boot() {
    applyAprilFools();
    startFx();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
