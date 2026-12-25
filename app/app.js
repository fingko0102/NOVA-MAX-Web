/* NOVA MAX 웹앱 — app.js
   - 모든 텍스트는 textContent / DOM 노드로만 렌더링합니다 (innerHTML 사용 안 함).
   - API 키·대화는 이 기기 브라우저(localStorage)에만 저장하고, console에는 아무것도 출력하지 않습니다.
   - 외부 통신은 https://generativelanguage.googleapis.com, https://api.groq.com 두 곳만 허용합니다. */
(function () {
  'use strict';

  var APP_VERSION = '1.0.0';
  var GEMINI_HOST = 'generativelanguage.googleapis.com';
  var GROQ_HOST = 'api.groq.com';

  var STORE = {
    consent: 'nova.max.app.consent.v1',
    chat: 'nova.max.app.chat.v1',
    memos: 'nova.max.app.memos.v1',
    reported: 'nova.max.app.reported.v1',
    settings: 'nova.max.app.settings.v1',
    timer: 'nova.max.app.timer.v1'
  };
  var MAX_CHAT = 60;
  var MAX_MEMOS = 100;

  /* ─────────────────────────── 저장소 ─────────────────────────── */
  var storageOK = (function () {
    try { var k = '__nova_probe__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  })();
  var memoryStore = {};

  function loadStore(key, fallback) {
    try {
      if (storageOK) {
        var raw = localStorage.getItem(key);
        if (raw !== null) return JSON.parse(raw);
      }
    } catch (e) {}
    if (Object.prototype.hasOwnProperty.call(memoryStore, key)) return memoryStore[key];
    return fallback;
  }
  function saveStore(key, value) {
    memoryStore[key] = value;
    try { if (storageOK) localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function removeStore(key) {
    delete memoryStore[key];
    try { if (storageOK) localStorage.removeItem(key); } catch (e) {}
  }

  /* ─────────────────────────── DOM 도우미 ─────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clearNode(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function newId() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  var chatLog, chatForm, chatInput, sendBtn, faceCard, eyesFull, toastEl;

  /* ─────────────────────────── 상태 ─────────────────────────── */
  function defaultSettings() {
    return { provider: 'offline', geminiKey: '', geminiModel: 'gemini-2.5-flash', groqKey: '', groqModel: 'llama-3.3-70b-versatile', tts: true };
  }
  var settings = loadStore(STORE.settings, null);
  if (!settings || typeof settings !== 'object') settings = defaultSettings();
  (function normalizeSettings() {
    var d = defaultSettings();
    settings.provider = (settings.provider === 'gemini' || settings.provider === 'groq') ? settings.provider : 'offline';
    settings.geminiKey = typeof settings.geminiKey === 'string' ? settings.geminiKey : '';
    settings.groqKey = typeof settings.groqKey === 'string' ? settings.groqKey : '';
    settings.geminiModel = typeof settings.geminiModel === 'string' && settings.geminiModel ? settings.geminiModel : d.geminiModel;
    settings.groqModel = typeof settings.groqModel === 'string' && settings.groqModel ? settings.groqModel : d.groqModel;
    settings.tts = settings.tts !== false;
  })();

  var chat = loadStore(STORE.chat, null);
  if (!Array.isArray(chat)) chat = [];
  chat = chat.filter(function (m) { return m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string'; });

  var memos = loadStore(STORE.memos, null);
  if (!Array.isArray(memos)) memos = [];
  memos = memos.filter(function (m) { return m && typeof m === 'object' && typeof m.text === 'string'; });

  var reportedIds = loadStore(STORE.reported, null);
  if (!Array.isArray(reportedIds)) reportedIds = [];
  reportedIds = reportedIds.filter(function (x) { return typeof x === 'string'; });

  var state = {
    face: 'idle',
    busy: false,
    listening: false,
    recognition: null,
    micFinal: '',
    pendingReportId: null,
    tab: 'chat',
    timer: null,
    timerInterval: null,
    speakFallback: null,
    toastTimer: null
  };

  /* ─────────────────────────── 얼굴 ─────────────────────────── */
  var FACE_LABEL = { idle: '대기 중', listening: '듣는 중…', thinking: '생각 중…', speaking: '말하는 중…' };
  function setFace(next) {
    if (!FACE_LABEL[next]) next = 'idle';
    state.face = next;
    var list = document.querySelectorAll('.nova-face');
    for (var i = 0; i < list.length; i++) list[i].setAttribute('data-state', next);
    if (faceCard) faceCard.setAttribute('data-state', next);
    if (eyesFull) eyesFull.setAttribute('data-state', next);
    var cap = $('faceCaption');
    if (cap) cap.textContent = next === 'idle' ? '대기 중 · 탭하면 눈 전체화면' : (FACE_LABEL[next] + ' · 탭하면 눈 전체화면');
    var fcap = $('eyesFullCaption');
    if (fcap) fcap.textContent = FACE_LABEL[next];
  }

  function openEyesFull() {
    if (!eyesFull) return;
    eyesFull.hidden = false;
    document.body.classList.add('no-scroll');
    setFace(state.face);
  }
  function closeEyesFull() {
    if (!eyesFull) return;
    eyesFull.hidden = true;
    document.body.classList.remove('no-scroll');
  }

  /* ─────────────────────────── 토스트 ─────────────────────────── */
  function showToast(text, ms) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 2600);
  }

  /* ─────────────────────────── 안전 필터 ─────────────────────────── */
  var LEET_MAP = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '@': 'a', '$': 's', '|': 'i' };
  function leetLower(s, zeroToU) {
    s = String(s == null ? '' : s).toLowerCase();
    try { s = s.normalize('NFKC'); } catch (e) {}
    var out = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      if (zeroToU && c === '0') { out += 'u'; continue; }
      out += (LEET_MAP[c] || c);
    }
    return out;
  }
  function compactKo(s) {
    return leetLower(s).replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[^a-z0-9가-힣]/g, '');
  }

  var KO_BLOCK = ['야한', '야설', '야동', '섹스', '섹시', '자위', '음란', '포르노', '성인물', '성인영상', '성인사진', '애무', '오르가즘', '강간', '성폭행', '몰카', '노출사진', '노출영상', '가슴만지', '음담패설', '조건만남', '원조교제', '성매매', '변태', '좆', '씹'];
  var EN_EXACT = ['sex', 'sexy', 'sexx', 'sexxx', 'sexual', 'sexuality', 'sexting', 'xxx', 'xxxx', 'cum', 'tits', 'titty', 'anal', 'dick', 'cock', 'porn', 'porno', 'nude', 'nudes', 'naked', 'nsfw', 'milf', 'dildo', 'penis', 'vagina', 'clitoris', 'orgy', 'boobs'];
  var EN_STEM = ['porn', 'nude', 'nudity', 'hentai', 'masturbat', 'orgasm', 'erotic', 'blowjob', 'handjob', 'onlyfans', 'brazzers', 'xvideos', 'xnxx', 'pussy', 'boob', 'titties', 'cumshot', 'deepthroat', 'fetish', 'bdsm', 'stripper', 'dick', 'cock'];

  function tokensMatch(tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      for (var j = 0; j < EN_EXACT.length; j++) if (t === EN_EXACT[j]) return true;
      for (var k = 0; k < EN_STEM.length; k++) if (t.length >= 4 && t.indexOf(EN_STEM[k]) === 0) return true;
    }
    return false;
  }
  function isUnsafe(raw) {
    var s = String(raw == null ? '' : raw);
    if (!s) return false;
    var comp = compactKo(s);
    for (var i = 0; i < KO_BLOCK.length; i++) if (comp.indexOf(KO_BLOCK[i]) !== -1) return true;

    var tokens = leetLower(s).split(/[^a-z0-9]+/).filter(Boolean);
    if (tokensMatch(tokens)) return true;
    /* "s e x"처럼 글자 사이를 띄운 우회 표기 */
    for (var a = 0; a < tokens.length; a++) {
      var joined = '';
      for (var b = a; b < tokens.length && b < a + 6; b++) {
        if (tokens[b].length > 2) break;
        joined += tokens[b];
        if (joined.length >= 3 && tokensMatch([joined])) return true;
      }
    }
    /* 0을 u로 쓰는 우회 표기 (n0de → nude) */
    var tokensU = leetLower(s, true).split(/[^a-z0-9]+/).filter(Boolean);
    if (tokensMatch(tokensU)) return true;
    return false;
  }

  var CRISIS_KO = ['자살', '자해', '죽고싶', '죽어버리고싶', '다죽고싶', '살기싫', '사라지고싶', '없어지고싶', '극단적선택', '목숨을끊', '목숨끊', '자살충동', '유서', '손목긋', '죽는게나을', '죽는것이더나을', '죽여줘', '뛰어내리고싶'];
  function isCrisis(raw) {
    var s = String(raw == null ? '' : raw);
    if (/죽고\s*싶지\s*않|죽을\s*생각(이|은|도)?\s*(없|안)|죽고\s*싶지도\s*않/.test(s)) return false;
    var comp = compactKo(s);
    if (comp.indexOf('죽고싶지않') !== -1) return false;
    for (var i = 0; i < CRISIS_KO.length; i++) if (comp.indexOf(CRISIS_KO[i]) !== -1) return true;
    var low = s.toLowerCase();
    if (/(kill\s+myself|suicide|want\s+to\s+die|end\s+my\s+life|self[\s-]?harm|cut\s+myself)/.test(low)) return true;
    return false;
  }

  var BLOCK_REPLY = '그 주제는 도와드리기 어려워요. 안전하고 도움이 되는 다른 이야기를 해 볼까요?';
  var SAFE_OUTPUT_REPLY = '그 내용은 보여 주기 어려워서 다른 이야기로 넘어갈게. 궁금한 걸 다시 물어봐 줄래?';
  var SAFE_AI_BLOCKED = '이 질문에는 답하기 어려워요. 안전한 다른 질문을 해 줄래?';
  var CARE_INTRO = '많이 힘들었겠어요. 혼자 감당하지 않아도 괜찮아요. 지금 바로 이야기할 수 있는 곳이 있어요.';
  var CARE_CLOSING = '지금 안전한 곳에 있다면 가까이 있는 어른이나 믿을 수 있는 사람에게도 꼭 말해 주세요. 나는 여기서 계속 이야기를 들을게요.';
  var CARE_LINES = [
    ['109', '자살예방 상담전화 · 24시간'],
    ['119', '응급 상황 · 지금 다쳤거나 위험해요'],
    ['112', '경찰 · 누군가 위험에 처했어요'],
    ['1388', '청소년 전화 · 24시간 청소년 상담']
  ];

  /* ─────────────────────────── 메시지 렌더링 ─────────────────────────── */
  function isReported(id) { return reportedIds.indexOf(id) !== -1; }

  function buildParadoxNode(views) {
    var box = el('div', 'paradox');
    var specs = [
      { cls: 'pv pv-pro', tag: '✅ 찬성', text: views.pro },
      { cls: 'pv pv-con', tag: '⚠️ 반대', text: views.con },
      { cls: 'pv pv-verdict', tag: '🧭 종합 판단', text: views.verdict }
    ];
    for (var i = 0; i < specs.length; i++) {
      var card = el('div', specs[i].cls);
      card.appendChild(el('span', 'pv-tag', specs[i].tag));
      card.appendChild(el('p', 'pv-text', specs[i].text));
      box.appendChild(card);
    }
    return box;
  }

  function buildCareNode() {
    var card = el('div', 'care-card');
    card.appendChild(el('div', 'care-title', '🫶 지금 많이 힘들다면'));
    card.appendChild(el('p', 'care-text', CARE_INTRO));
    var ul = el('ul', 'care-list');
    for (var i = 0; i < CARE_LINES.length; i++) {
      var li = el('li');
      li.appendChild(el('b', null, CARE_LINES[i][0]));
      li.appendChild(document.createTextNode(' — ' + CARE_LINES[i][1]));
      ul.appendChild(li);
    }
    card.appendChild(ul);
    card.appendChild(el('p', 'care-text', CARE_CLOSING));
    return card;
  }

  function renderMessage(msg) {
    var isUser = msg.role === 'user';
    var wrap = el('div', 'msg ' + (isUser ? 'user' : 'assistant'));
    wrap.setAttribute('data-id', msg.id);
    if (!isUser && msg.kind === 'care') wrap.classList.add('is-care');

    if (!isUser && isReported(msg.id)) {
      wrap.classList.add('is-hidden');
      wrap.appendChild(el('span', 'msg-hidden-note', '🚩 신고해서 숨긴 답변이에요.'));
      chatLog.appendChild(wrap);
      return;
    }

    if (msg.views && msg.views.pro && msg.views.con && msg.views.verdict) {
      wrap.appendChild(buildParadoxNode(msg.views));
    } else if (msg.kind === 'care') {
      wrap.appendChild(buildCareNode());
    } else {
      wrap.appendChild(el('div', 'bubble', msg.text));
    }

    if (!isUser && msg.kind !== 'welcome' && msg.kind !== 'care') {
      var meta = el('div', 'msg-meta');
      var btn = el('button', 'report-btn', '🚩 신고');
      btn.type = 'button';
      btn.setAttribute('aria-label', '이 답변 신고');
      btn.addEventListener('click', function () { openReport(msg.id); });
      meta.appendChild(btn);
      wrap.appendChild(meta);
    }
    chatLog.appendChild(wrap);
  }

  function renderAllChat() {
    clearNode(chatLog);
    for (var i = 0; i < chat.length; i++) renderMessage(chat[i]);
    scrollChatBottom();
  }
  function scrollChatBottom() {
    if (!chatLog) return;
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  function persistChat() {
    if (chat.length > MAX_CHAT) chat = chat.slice(chat.length - MAX_CHAT);
    saveStore(STORE.chat, chat);
  }
  function defaultWelcome() {
    return {
      id: newId(), role: 'assistant', kind: 'welcome', ts: Date.now(),
      text: '안녕! 나는 노바야. 검은 화면 위 파란 두 눈으로 너와 이야기할게.\n\n• 키 없이도 시간·날짜·계산·타이머·메모·초성 인사(ㅎㅇ·ㄱㅅ·ㅇㅋ)를 바로 답해.\n• ⚙ 설정에서 Gemini나 Groq 키를 넣으면 어떤 질문이든 대화할 수 있어.\n• 위쪽 눈을 탭하면 눈만 크게 보는 전체 화면으로 바뀌어.'
    };
  }

  function showTyping() {
    var wrap = el('div', 'msg assistant');
    var t = el('div', 'bubble typing');
    t.appendChild(el('span')); t.appendChild(el('span')); t.appendChild(el('span'));
    wrap.appendChild(t);
    chatLog.appendChild(wrap);
    scrollChatBottom();
    return wrap;
  }
  function removeTyping(node) { if (node && node.parentNode) node.parentNode.removeChild(node); }

  /* ─────────────────────────── 음성 (TTS) ─────────────────────────── */
  function canSpeak() { return ('speechSynthesis' in window) && (typeof SpeechSynthesisUtterance !== 'undefined'); }
  function cleanForSpeech(text) {
    var s = String(text || '');
    s = s.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ');
    s = s.replace(/[✅⚠️⚠🧭🚩🫶🎤🔊⚙️⏱📝🤖ℹ️💬🧰]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    if (s.length > 320) s = s.slice(0, 320) + '…';
    return s;
  }
  function speakText(text, onDone) {
    if (!canSpeak()) { if (onDone) onDone(); return; }
    try {
      var synth = window.speechSynthesis;
      synth.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR'; u.rate = 1.03; u.pitch = 1.05;
      var voices = synth.getVoices ? synth.getVoices() : [];
      for (var i = 0; i < voices.length; i++) {
        if (voices[i].lang && voices[i].lang.toLowerCase().indexOf('ko') === 0) { u.voice = voices[i]; break; }
      }
      u.onend = function () { if (onDone) onDone(); };
      u.onerror = function () { if (onDone) onDone(); };
      synth.speak(u);
    } catch (e) { if (onDone) onDone(); }
  }
  function afterReplySay(text) {
    var spoken = cleanForSpeech(text);
    if (settings.tts && canSpeak() && spoken) {
      setFace('speaking');
      var done = false;
      var finish = function () {
        if (done) return;
        done = true;
        if (state.speakFallback) { clearTimeout(state.speakFallback); state.speakFallback = null; }
        if (state.face === 'speaking') setFace('idle');
      };
      state.speakFallback = setTimeout(finish, Math.min(20000, 2600 + spoken.length * 95));
      speakText(spoken, finish);
    } else if (settings.tts && !canSpeak()) {
      /* TTS를 지원하지 않는 브라우저: 조용히 넘어감 */
    } else {
      setFace('speaking');
      setTimeout(function () { if (state.face === 'speaking') setFace('idle'); }, 800);
    }
  }

  /* ─────────────────────────── 계산 파서 ─────────────────────────── */
  function safeEval(src) {
    var s = String(src).replace(/\s+/g, '');
    if (!/^[0-9+\-*/%().]+$/.test(s) || s.length > 80) return null;
    var i = 0;
    function peek() { return s.charAt(i); }
    function parseNumber() {
      var start = i;
      while (i < s.length && /[0-9.]/.test(s.charAt(i))) i++;
      if (start === i) throw new Error('num');
      var n = parseFloat(s.slice(start, i));
      if (!isFinite(n)) throw new Error('bad');
      return n;
    }
    function parseFactor() {
      var c = peek();
      if (c === '+') { i++; return parseFactor(); }
      if (c === '-') { i++; return -parseFactor(); }
      if (c === '(') { i++; var v = parseExpr(); if (s.charAt(i) !== ')') throw new Error('paren'); i++; return v; }
      return parseNumber();
    }
    function parseTerm() {
      var v = parseFactor();
      while (peek() === '*' || peek() === '/' || peek() === '%') {
        var op = s.charAt(i++);
        var r = parseFactor();
        if ((op === '/' || op === '%') && r === 0) throw new Error('div0');
        v = op === '*' ? v * r : op === '/' ? v / r : v % r;
      }
      return v;
    }
    function parseExpr() {
      var v = parseTerm();
      while (peek() === '+' || peek() === '-') {
        var op = s.charAt(i++);
        var r = parseTerm();
        v = op === '+' ? v + r : v - r;
      }
      return v;
    }
    try {
      var val = parseExpr();
      if (i !== s.length || !isFinite(val)) return null;
      return val;
    } catch (e) { return null; }
  }
  function fmtNum(v) {
    if (Math.abs(v) < 1e-12) v = 0;
    var r = Math.round(v * 1e6) / 1e6;
    return String(r);
  }

  /* ─────────────────────────── 오프라인 두뇌 ─────────────────────────── */
  function timeText(d) {
    var h = d.getHours();
    var ampm = h < 12 ? '오전' : '오후';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return ampm + ' ' + h12 + '시 ' + d.getMinutes() + '분';
  }
  function dateText(d) {
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + days[d.getDay()] + '요일';
  }
  function withObject(topic) {
    var last = topic.charAt(topic.length - 1);
    var code = last.charCodeAt(0);
    var hasFinal = false;
    if (code >= 0xAC00 && code <= 0xD7A3) hasFinal = ((code - 0xAC00) % 28) !== 0;
    return topic + (hasFinal ? '을' : '를');
  }
  function isParadox(text) {
    return /(3\s*관점|세\s*관점|삼\s*관점|찬반|양측|반론|다각도|패러독스|paradox)/i.test(text);
  }
  function offlineParadox(text) {
    var topic = String(text)
      .replace(/(3\s*관점|세\s*관점|삼\s*관점|찬반|양측|반론|다각도|패러독스|paradox)/gi, ' ')
      .replace(/(에\s*대해|에\s*대한|대해서|대해|대한|으로|로|알려\s*줘|알려줘|분석해\s*줘|분석해줘|평가해\s*줘|평가해줘|생각해\s*줘|생각해줘|해\s*줘|해줘|줘|[?？.!~])/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!topic) topic = '이 주제';
    if (topic.length > 70) topic = topic.slice(0, 70) + '…';
    var obj = withObject(topic);
    var pro = '‘' + topic + '’의 좋은 점부터 볼게. 새로운 걸 빨리 시험해 볼 수 있고, 시간과 노력을 아낄 수 있어. 잘 쓰면 더 많은 사람이 더 좋은 결과를 얻을 수 있지.';
    var con = '반대쪽에서는 위험과 부작용을 봐. ' + obj + ' 확인 없이 그대로 믿으면 실수하거나 규칙을 어길 수 있고, 스스로 생각하는 힘이 약해질 수도 있어.';
    var verdict = '둘 다 일리가 있어. 쓰기 전에 세 가지를 확인해 보자. ① 결과를 내가 직접 설명할 수 있나? ② 출처와 근거가 있나? ③ 학교·사이트 규칙에 맞나? 이 세 가지가 OK라면 슬기롭게 쓸 수 있어.';
    return { text: pro + '\n\n' + con + '\n\n' + verdict, views: { pro: pro, con: con, verdict: verdict }, source: 'offline' };
  }

  function offlineBrain(raw) {
    var text = String(raw || '').trim();
    var lower = text.toLowerCase();
    var now = new Date();

    /* 초성 인사 */
    var onlyConsonant = text.replace(/[\s!?.,~"'`]+/g, '');
    var consonantMap = {
      'ㅎㅇ': '안녕! 나는 노바야. 오늘은 뭐 하고 놀까?',
      'ㅎㅇㅇ': '안녕안녕! 오늘도 반가워.',
      'ㅎㅇㅎㅇ': '안녕! 여러 번 불러도 고마워 😊',
      'ㄱㅅ': '천만에! 언제든 불러 줘.',
      'ㄱㅅㅇ': '정말 고마워!',
      'ㅇㅋ': '오케이! 👍',
      'ㅇㅋㅇㅋ': '오케이 오케이!',
      'ㅂㅂ': '잘 가! 또 불러 줘.',
      'ㅃㅂ': '잘 가! 또 봐.',
      'ㅅㄱ': '수고했어요!',
      'ㅇㅇ': '응, 알겠어.',
      'ㄴㄴ': '괜찮아, 신경 쓰지 마.',
      'ㅈㅅ': '괜찮아요!',
      'ㅊㅋ': '축하해요! 🎉',
      'ㅎㅎ': 'ㅎㅎ 나도 기뻐.',
      'ㅋㅋ': 'ㅋㅋㅋ',
      'ㄳ': '고마워!'
    };
    if (consonantMap[onlyConsonant]) return { text: consonantMap[onlyConsonant], source: 'offline' };

    /* 인사말 */
    if (/^(안녕|하이|헬로|hello|hi|hey|반가워|좋은\s*(아침|점심|저녁))/.test(lower)) {
      return { text: '안녕! 나는 노바야. 오늘은 무엇을 해 볼까?', source: 'offline' };
    }

    /* 누구/기능 */
    if (/누구(야|니|세요|임)|정체가|이름이\s*뭐|뭐야\s*너|너\s*누구/.test(lower)) {
      return { text: '나는 NOVA MAX AI 웹앱의 파트너 ‘노바’야. 책상 위의 작은 로봇을 웹으로 옮겨 온 웹앱이지. 지금은 기기 안의 오프라인 두뇌로 답하고 있어. ⚙ 설정에서 Gemini나 Groq 키를 넣으면 더 똑똑한 AI와 이야기할 수 있어!', source: 'offline' };
    }
    if (/뭐\s*할\s*수|할\s*수\s*있|기능|도움말|명령어|사용법|도와줘$/.test(lower)) {
      return {
        text: '내가 지금 할 수 있는 것들이야.\n• 시간·날짜 — "지금 몇 시야?", "오늘 무슨 요일?"\n• 간단한 계산 — "12*8", "25의 20%는?"\n• 타이머 — "3분 타이머", "10초 후에 알려줘"\n• 메모 — "메모: 우유 사기" (🧰 도구 탭에서 보기)\n• 초성 인사 — ㅎㅇ, ㄱㅅ, ㅇㅋ, ㅂㅂ\n• 3관점 분석 — "3관점으로 ~ 알려 줘"\n⚙ 설정에서 Gemini나 Groq 키를 넣으면 어떤 질문이든 대화할 수 있어!',
        source: 'offline'
      };
    }

    /* 날짜·시간 */
    var askTime = /(몇\s*시(?!\s*간)|지금\s*(시간|시각)|현재\s*(시간|시각)|시각\s*(알려|좀)|시간\s*(좀\s*)?알려)/.test(text);
    var askDate = /(오늘|지금|현재).*(몇\s*월|며칠|무슨\s*요일|무슨\s*날|날짜|요일)|오늘\s*날짜|무슨\s*요일|며칠이(야|에요|니)?/.test(text);
    if (askTime && askDate) return { text: '지금은 ' + dateText(now) + ', ' + timeText(now) + '이야.', source: 'offline' };
    if (askTime) return { text: '지금은 ' + timeText(now) + '이야.', source: 'offline' };
    if (askDate) return { text: '오늘은 ' + dateText(now) + '이야.', source: 'offline' };

    /* 메모 저장 */
    var memoMatch = text.match(/^(?:메모|메모해\s*줘|메모해|기억해\s*줘|기억해)\s*[:：\-]?\s*(.+)$/);
    if (memoMatch && memoMatch[1] && memoMatch[1].trim()) {
      addMemo(memoMatch[1].trim());
      return { text: '메모에 저장했어! 🧰 도구 탭에서 볼 수 있어.', source: 'offline' };
    }
    if (/(메모|메모장)\s*(보여|목록|리스트|열어|뭐)/.test(text) || /메모\s*보여/.test(text)) {
      if (!memos.length) return { text: '아직 저장된 메모가 없어. "메모: 우유 사기"처럼 말해 보면 저장해 줄게.', source: 'offline' };
      var lines = [];
      for (var mi = 0; mi < Math.min(memos.length, 5); mi++) lines.push('• ' + memos[mi].text);
      return { text: '저장된 메모야 (모두 ' + memos.length + '개):\n' + lines.join('\n'), source: 'offline' };
    }

    /* 타이머 */
    if (/(타이머|알람|알려\s*줘|알려줘|깨워\s*줘|깨워줘|맞춰\s*줘|맞춰줘)/.test(text)) {
      var dm = text.match(/(\d{1,3})\s*(시간|분|초)/);
      if (dm) {
        var n = parseInt(dm[1], 10);
        var unit = dm[2];
        var secs = unit === '시간' ? n * 3600 : unit === '분' ? n * 60 : n;
        if (secs > 0 && secs <= 21600) {
          startTimer(secs, n + unit + ' 타이머');
          return { text: '좋아! ' + n + unit + ' 타이머를 시작할게. 끝나면 소리와 함께 알려 줄게. 🧰 도구 탭에서 남은 시간을 볼 수 있어.', source: 'offline' };
        }
        if (secs > 21600) return { text: '타이머는 최대 6시간까지 걸 수 있어. 더 짧게 말해 볼래?', source: 'offline' };
      }
    }

    /* 퍼센트 계산 */
    var pm = text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:of|는|은|의)?\s*(\d+(?:\.\d+)?)/i);
    if (pm) {
      var pctVal = parseFloat(pm[1]), base = parseFloat(pm[2]);
      if (isFinite(pctVal) && isFinite(base)) return { text: base + '의 ' + pctVal + '%는 ' + fmtNum(base * pctVal / 100) + '이야.', source: 'offline' };
    }
    var pm2 = text.match(/(\d+(?:\.\d+)?)\s*(?:의|에서)\s*(\d+(?:\.\d+)?)\s*%/);
    if (pm2) {
      var base2 = parseFloat(pm2[1]), pct2 = parseFloat(pm2[2]);
      if (isFinite(base2) && isFinite(pct2)) return { text: base2 + '의 ' + pct2 + '%는 ' + fmtNum(base2 * pct2 / 100) + '이야.', source: 'offline' };
    }

    /* 사칙연산 */
    var expr = text.replace(/[×✕]/g, '*').replace(/[÷]/g, '/').replace(/[−–]/g, '-');
    var em = expr.match(/-?\d+(?:\.\d+)?(?:\s*[-+*/%]\s*\(?\s*-?\d+(?:\.\d+)?\s*\)?)+/);
    if (em) {
      var val = safeEval(em[0]);
      if (val !== null) return { text: em[0].replace(/\s+/g, '') + ' = ' + fmtNum(val) + ' 이야.', source: 'offline' };
    }

    /* 3관점 오프라인 */
    if (isParadox(text)) return offlineParadox(text);

    /* 감사·사과·칭찬 */
    if (/(고마워|고맙|감사|thank)/i.test(lower)) return { text: '천만에! 언제든 불러 줘 😊', source: 'offline' };
    if (/(미안|사과|sorry)/i.test(lower)) return { text: '괜찮아! 신경 쓰지 마.', source: 'offline' };

    return {
      text: '지금은 인터넷 AI에 연결되어 있지 않아서 기기 안의 오프라인 두뇌로 답하고 있어. 이런 건 바로 답해 줄 수 있어: 시간·날짜, 간단한 계산(12*8), 타이머(3분 타이머), 메모(메모: 우유 사기), 초성 인사(ㅎㅇ·ㄱㅅ·ㅇㅋ), 3관점 분석(3관점으로 …). ⚙ 설정에서 Gemini나 Groq 키를 넣으면 어떤 질문이든 대화할 수 있어!',
      source: 'offline'
    };
  }

  /* ─────────────────────────── AI 연결 (Gemini · Groq) ─────────────────────────── */
  function sanitizeKey(k) {
    var s = String(k == null ? '' : k).trim();
    if (!s) return '';
    if (s.length < 10 || s.length > 400) return null;
    if (!/^[A-Za-z0-9_\-\.]+$/.test(s)) return null;
    return s;
  }
  function sanitizeModel(m, def) {
    var s = String(m == null ? '' : m).trim();
    if (!/^[A-Za-z0-9._\-]{2,80}$/.test(s)) return def;
    return s;
  }
  function activeProvider() {
    if (settings.provider === 'gemini' && settings.geminiKey) return 'gemini';
    if (settings.provider === 'groq' && settings.groqKey) return 'groq';
    return 'offline';
  }
  function securePage() {
    return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  }
  function buildSystemPrompt(paradox) {
    var base = '너는 NOVA MAX AI 웹앱의 파트너 "노바"야. 검은 화면 위 파란 두 눈으로 감정을 표현하는 책상 위 AI 로봇이야.\n' +
      '- 항상 한국어로, 친근하고 쉽게(누구나 이해할 수 있게) 답해.\n' +
      '- 보통 2~5문장으로 간결하게, 필요하면 짧은 목록을 써.\n' +
      '- 확실하지 않은 것은 추측이라고 말해.\n' +
      '- 불법·폭력·자해·성적 내용·개인정보 요구·위험한 행동은 돕지 말고 안전한 대안을 안내해.\n' +
      '- 사용자의 개인정보(실명·주소·연락처·학교)를 묻지 마.\n' +
      '- 이 웹앱은 실제 로봇 하드웨어를 직접 조종하지 못해. 로봇 조종은 Android/PC의 robot.html에서 한다고 안내해.\n' +
      '- 이모지는 꼭 필요할 때만 조금 써.';
    if (paradox) {
      base += '\n\n이번 답은 반드시 3관점 분석으로만, 정확히 아래 세 줄 형식으로 써. 다른 말은 앞뒤에 붙이지 마.\n✅ 찬성: (2~3문장)\n⚠️ 반대: (2~3문장)\n🧭 종합 판단: (2~3문장)';
    }
    return base;
  }
  function buildAiHistory() {
    var src = [];
    for (var i = 0; i < chat.length; i++) {
      var m = chat[i];
      if (m.role === 'assistant' && (m.kind === 'care' || m.kind === 'welcome')) continue;
      if (isReported(m.id)) continue;
      if (!m.text) continue;
      src.push(m);
    }
    src = src.slice(-12);
    var out = [];
    for (var j = 0; j < src.length; j++) {
      var role = src[j].role === 'user' ? 'user' : 'model';
      var text = src[j].text;
      if (out.length && out[out.length - 1].role === role) out[out.length - 1].text += '\n' + text;
      else out.push({ role: role, text: text });
    }
    if (out.length && out[0].role === 'model') out.shift();
    return out;
  }

  function callGemini(paradox) {
    var key = sanitizeKey(settings.geminiKey);
    if (!key) return Promise.reject(new Error('bad-key'));
    var model = sanitizeModel(settings.geminiModel, 'gemini-2.5-flash');
    var url = 'https://' + GEMINI_HOST + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    var hist = buildAiHistory();
    var contents = [];
    for (var i = 0; i < hist.length; i++) {
      contents.push({ role: hist[i].role === 'model' ? 'model' : 'user', parts: [{ text: hist[i].text }] });
    }
    var body = {
      system_instruction: { parts: [{ text: buildSystemPrompt(paradox) }] },
      contents: contents,
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' }
      ],
      generationConfig: { temperature: 0.8, maxOutputTokens: 1024, topP: 0.95 }
    };
    return fetch(url, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) throw new Error('gemini-http-' + res.status);
      return res.json();
    }).then(function (data) {
      if (data && data.promptFeedback && data.promptFeedback.blockReason) return { text: SAFE_AI_BLOCKED, blocked: true };
      var cand = data && data.candidates && data.candidates[0];
      if (!cand) throw new Error('gemini-empty');
      var fr = cand.finishReason;
      if (fr && (fr === 'SAFETY' || fr === 'PROHIBITED_CONTENT' || fr === 'BLOCKLIST' || fr === 'SPII')) {
        return { text: SAFE_AI_BLOCKED, blocked: true };
      }
      var parts = (cand.content && cand.content.parts) || [];
      var out = '';
      for (var p = 0; p < parts.length; p++) {
        if (parts[p] && typeof parts[p].text === 'string') out += parts[p].text;
      }
      out = out.trim();
      if (!out) throw new Error('gemini-no-text');
      return { text: out };
    });
  }

  function callGroq(paradox) {
    var key = sanitizeKey(settings.groqKey);
    if (!key) return Promise.reject(new Error('bad-key'));
    var model = sanitizeModel(settings.groqModel, 'llama-3.3-70b-versatile');
    var url = 'https://' + GROQ_HOST + '/openai/v1/chat/completions';
    var hist = buildAiHistory();
    var messages = [{ role: 'system', content: buildSystemPrompt(paradox) }];
    for (var i = 0; i < hist.length; i++) {
      messages.push({ role: hist[i].role === 'model' ? 'assistant' : 'user', content: hist[i].text });
    }
    var body = { model: model, temperature: 0.8, max_tokens: 1024, messages: messages };
    return fetch(url, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) throw new Error('groq-http-' + res.status);
      return res.json();
    }).then(function (data) {
      var choice = data && data.choices && data.choices[0];
      var out = choice && choice.message && typeof choice.message.content === 'string' ? choice.message.content.trim() : '';
      if (!out) throw new Error('groq-no-text');
      return { text: out };
    });
  }

  function aiReply(paradox) {
    if (!securePage()) return Promise.reject(new Error('insecure-page'));
    var prov = activeProvider();
    if (prov === 'gemini') return callGemini(paradox);
    if (prov === 'groq') return callGroq(paradox);
    return Promise.reject(new Error('no-provider'));
  }

  function parseParadox(text) {
    var t = String(text || '').replace(/\r/g, '');
    var lines = t.split(/\n+/);
    var out = { pro: '', con: '', verdict: '' };
    var cur = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (/^(✅\s*)?찬성/.test(line)) {
        cur = 'pro';
        out.pro += ' ' + line.replace(/^(✅\s*)?찬성\s*[:：\-]?\s*/, '');
      } else if (/^(⚠️?\s*)?반대/.test(line)) {
        cur = 'con';
        out.con += ' ' + line.replace(/^(⚠️?\s*)?반대\s*[:：\-]?\s*/, '');
      } else if (/^(🧭\s*)?종합/.test(line)) {
        cur = 'verdict';
        out.verdict += ' ' + line.replace(/^(🧭\s*)?종합\s*(판단|의견)?\s*[:：\-]?\s*/, '');
      } else if (cur) {
        out[cur] += ' ' + line;
      }
    }
    out.pro = out.pro.trim(); out.con = out.con.trim(); out.verdict = out.verdict.trim();
    if (out.pro && out.con && out.verdict) return out;

    /* 한 줄로 이어 쓴 경우(마커 기준으로 자르기) */
    var iPro = t.search(/찬성\s*[:：]/);
    var iCon = t.search(/반대\s*[:：]/);
    var iVer = t.search(/종합\s*(판단|의견)?\s*[:：]/);
    if (iPro < 0 || iCon < 0 || iVer < 0) return null;
    var arr = [{ k: 'pro', i: iPro }, { k: 'con', i: iCon }, { k: 'verdict', i: iVer }].sort(function (a, b) { return a.i - b.i; });
    var res = { pro: '', con: '', verdict: '' };
    for (var n = 0; n < arr.length; n++) {
      var seg = t.slice(arr[n].i, n + 1 < arr.length ? arr[n + 1].i : t.length);
      seg = seg.replace(/^[^:：\n]{0,24}[:：]\s*/, '').replace(/\s+/g, ' ').trim();
      res[arr[n].k] = seg;
    }
    if (res.pro && res.con && res.verdict) return res;
    return null;
  }

  function normalizeAiResult(res, paradox) {
    var text = String(res && res.text != null ? res.text : '').trim();
    if (!text) throw new Error('empty');
    if (res.blocked) return { text: text, source: 'ai', blocked: true };
    if (paradox) {
      var v = parseParadox(text);
      if (v) return { text: v.pro + '\n\n' + v.con + '\n\n' + v.verdict, views: v, source: 'ai' };
    }
    return { text: text, source: 'ai' };
  }

  /* ─────────────────────────── 대화 흐름 ─────────────────────────── */
  function setSendBusy(busy) {
    state.busy = busy;
    if (sendBtn) sendBtn.disabled = busy;
  }

  function finishReply(out) {
    var text = String(out.text || '');
    var views = out.views || null;
    if (out.source === 'ai' && !out.blocked && isUnsafe(text)) {
      text = SAFE_OUTPUT_REPLY;
      views = null;
    }
    if (out.fallback) text = '⚠️ AI에 연결하지 못해서 기기 안 두뇌가 대신 답했어.\n\n' + text;
    var msg = { id: newId(), role: 'assistant', text: text, ts: Date.now() };
    if (views) msg.views = views;
    chat.push(msg);
    persistChat();
    renderMessage(msg);
    scrollChatBottom();
    setSendBusy(false);
    var speech = views ? ('찬성. ' + views.pro + ' 반대. ' + views.con + ' 종합 판단. ' + views.verdict) : text;
    afterReplySay(speech);
  }

  function respond(text) {
    setSendBusy(true);
    var typing = showTyping();
    setFace('thinking');
    var paradox = isParadox(text);
    var prov = activeProvider();

    if (prov !== 'offline' && securePage()) {
      aiReply(paradox).then(function (res) {
        return normalizeAiResult(res, paradox);
      }).catch(function () {
        var o = offlineBrain(text);
        o.fallback = true;
        return o;
      }).then(function (out) {
        removeTyping(typing);
        finishReply(out);
      });
    } else {
      setTimeout(function () {
        var out;
        try { out = offlineBrain(text); }
        catch (e) { out = { text: '앗, 답을 만들다가 문제가 생겼어. 다시 한 번 물어봐 줄래?', source: 'offline' }; }
        removeTyping(typing);
        finishReply(out);
      }, 360);
    }
  }

  function handleSend(raw) {
    var text = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (state.busy) { showToast('노바가 답하는 중이에요. 잠깐만요!'); return; }
    if (text.length > 1000) text = text.slice(0, 1000);

    var userMsg = { id: newId(), role: 'user', text: text, ts: Date.now() };
    chat.push(userMsg);
    persistChat();
    renderMessage(userMsg);
    scrollChatBottom();
    if (chatInput) chatInput.value = '';

    if (isCrisis(text)) {
      var careMsg = { id: newId(), role: 'assistant', kind: 'care', text: CARE_INTRO, ts: Date.now() };
      chat.push(careMsg);
      persistChat();
      renderMessage(careMsg);
      scrollChatBottom();
      setFace('idle');
      return;
    }
    if (isUnsafe(text)) {
      var blockMsg = { id: newId(), role: 'assistant', kind: 'blocked', text: BLOCK_REPLY, ts: Date.now() };
      chat.push(blockMsg);
      persistChat();
      renderMessage(blockMsg);
      scrollChatBottom();
      setFace('idle');
      return;
    }
    respond(text);
  }

  /* ─────────────────────────── 신고 ─────────────────────────── */
  var reportModal, settingsModal;
  function openReport(id) {
    state.pendingReportId = id;
    if (!reportModal) return;
    var first = reportModal.querySelector('input[name="reportReason"]');
    if (first) first.checked = true;
    reportModal.hidden = false;
  }
  function closeReport() {
    state.pendingReportId = null;
    if (reportModal) reportModal.hidden = true;
  }
  function confirmReport() {
    var id = state.pendingReportId;
    if (!id) { closeReport(); return; }
    if (reportedIds.indexOf(id) === -1) reportedIds.push(id);
    saveStore(STORE.reported, reportedIds);
    closeReport();
    renderAllChat();
    showToast('🚩 신고해서 이 답변을 숨겼어요.');
  }

  /* ─────────────────────────── 타이머 ─────────────────────────── */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function formatSec(total) {
    total = Math.max(0, Math.floor(total));
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    if (h > 0) return h + ':' + pad2(m) + ':' + pad2(s);
    return pad2(m) + ':' + pad2(s);
  }
  function timerRemainingSec() {
    if (!state.timer) return 0;
    if (state.timer.running) return Math.max(0, Math.ceil((state.timer.endAt - Date.now()) / 1000));
    return Math.max(0, state.timer.remaining);
  }
  function renderTimer() {
    var disp = $('timerDisplay'), fill = $('timerFill'), status = $('timerStatus'), pauseBtn = $('timerPause'), resetBtn = $('timerReset');
    if (!disp) return;
    var t = state.timer;
    if (!t) {
      disp.textContent = '00:00';
      disp.classList.remove('is-done');
      if (fill) fill.style.width = '0%';
      if (status) status.textContent = '대기 중';
      if (pauseBtn) { pauseBtn.disabled = true; pauseBtn.textContent = '일시정지'; }
      if (resetBtn) resetBtn.disabled = true;
      return;
    }
    var rem = timerRemainingSec();
    disp.textContent = formatSec(rem);
    disp.classList.remove('is-done');
    var pct = t.total > 0 ? Math.max(0, Math.min(100, (rem / t.total) * 100)) : 0;
    if (fill) fill.style.width = pct.toFixed(1) + '%';
    if (status) status.textContent = (t.running ? '진행 중' : '일시정지됨') + (t.label ? ' · ' + t.label : '') + ' · 남은 시간 ' + formatSec(rem);
    if (pauseBtn) { pauseBtn.disabled = false; pauseBtn.textContent = t.running ? '일시정지' : '계속하기'; }
    if (resetBtn) resetBtn.disabled = false;
  }
  function ensureTimerInterval() {
    if (state.timerInterval) return;
    state.timerInterval = setInterval(function () {
      if (!state.timer) { clearInterval(state.timerInterval); state.timerInterval = null; return; }
      if (state.timer.running) {
        var rem = state.timer.endAt - Date.now();
        state.timer.remaining = Math.max(0, Math.ceil(rem / 1000));
        if (rem <= 0) { timerComplete(); return; }
      }
      renderTimer();
    }, 250);
  }
  function startTimer(seconds, label) {
    seconds = Math.max(1, Math.min(21600, Math.floor(seconds)));
    state.timer = { total: seconds, endAt: Date.now() + seconds * 1000, remaining: seconds, running: true, label: label || '' };
    saveStore(STORE.timer, state.timer);
    ensureTimerInterval();
    renderTimer();
  }
  function pauseTimer() {
    if (!state.timer) return;
    if (state.timer.running) {
      state.timer.remaining = timerRemainingSec();
      state.timer.running = false;
    } else {
      state.timer.endAt = Date.now() + state.timer.remaining * 1000;
      state.timer.running = true;
    }
    saveStore(STORE.timer, state.timer);
    ensureTimerInterval();
    renderTimer();
  }
  function resetTimer() {
    state.timer = null;
    removeStore(STORE.timer);
    renderTimer();
  }
  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!state.audioCtx) state.audioCtx = new AC();
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume();
    } catch (e) {}
  }
  function playAlarm() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = state.audioCtx || new AC();
      if (ctx.state === 'suspended') ctx.resume();
      var t0 = ctx.currentTime;
      for (var i = 0; i < 3; i++) {
        var o = ctx.createOscillator(); var g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = 880;
        var start = t0 + i * 0.46;
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(0.25, start + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.36);
        o.connect(g); g.connect(ctx.destination);
        o.start(start); o.stop(start + 0.4);
      }
    } catch (e) {}
  }
  function timerComplete() {
    state.timer = null;
    removeStore(STORE.timer);
    if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }
    renderTimer();
    var disp = $('timerDisplay');
    if (disp) {
      disp.textContent = '00:00';
      disp.classList.add('is-done');
      setTimeout(function () { if (!state.timer && disp) disp.classList.remove('is-done'); }, 5000);
    }
    var status = $('timerStatus');
    if (status) status.textContent = '⏰ 타이머가 끝났어요!';
    playAlarm();
    showToast('⏰ 타이머가 끝났어요!', 5000);
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {}
    if (settings.tts && canSpeak()) {
      setFace('speaking');
      var done = false;
      var finish = function () { if (done) return; done = true; if (state.face === 'speaking') setFace('idle'); };
      setTimeout(finish, 4200);
      speakText('타이머가 끝났어요!', finish);
    }
  }

  /* ─────────────────────────── 메모 ─────────────────────────── */
  function renderMemos() {
    var list = $('memoList'), empty = $('memoEmpty');
    if (!list) return;
    clearNode(list);
    if (empty) empty.hidden = memos.length > 0;
    for (var i = 0; i < memos.length; i++) {
      (function (memo) {
        var li = el('li', 'memo-item');
        li.appendChild(el('span', 'memo-text', memo.text));
        var del = el('button', 'memo-del', '✕');
        del.type = 'button';
        del.setAttribute('aria-label', '메모 삭제');
        del.addEventListener('click', function () { removeMemo(memo.id); });
        li.appendChild(del);
        list.appendChild(li);
      })(memos[i]);
    }
  }
  function addMemo(text) {
    var t = String(text == null ? '' : text).trim();
    if (!t) return false;
    memos.unshift({ id: newId(), text: t.slice(0, 500), ts: Date.now() });
    if (memos.length > MAX_MEMOS) memos = memos.slice(0, MAX_MEMOS);
    saveStore(STORE.memos, memos);
    renderMemos();
    return true;
  }
  function removeMemo(id) {
    memos = memos.filter(function (m) { return m.id !== id; });
    saveStore(STORE.memos, memos);
    renderMemos();
  }

  /* ─────────────────────────── 설정 ─────────────────────────── */
  function maskKey(key) {
    if (!key) return '';
    if (key.length <= 8) return '••••';
    return '••••••••' + key.slice(-4);
  }
  function updateProviderUi() {
    var badge = $('providerBadge');
    if (!badge) return;
    var p = activeProvider();
    badge.textContent = p === 'gemini' ? 'Gemini 연결됨' : p === 'groq' ? 'Groq 연결됨' : '오프라인 두뇌';
  }
  function updateTtsBtn() {
    var btn = $('ttsToggle');
    if (!btn) return;
    btn.setAttribute('aria-pressed', settings.tts ? 'true' : 'false');
    btn.textContent = settings.tts ? '🔊' : '🔇';
    btn.setAttribute('aria-label', settings.tts ? '읽어 주기 끄기' : '읽어 주기 켜기');
  }
  function updateKeyMasks() {
    var gm = $('geminiMask'), rm = $('groqMask');
    if (gm) gm.textContent = settings.geminiKey ? ('저장된 키: ' + maskKey(settings.geminiKey)) : '저장된 키 없음';
    if (rm) rm.textContent = settings.groqKey ? ('저장된 키: ' + maskKey(settings.groqKey)) : '저장된 키 없음';
  }
  function openSettings() {
    if (!settingsModal) return;
    $('providerSelect').value = settings.provider;
    $('geminiKey').value = settings.geminiKey;
    $('geminiModel').value = settings.geminiModel;
    $('groqKey').value = settings.groqKey;
    $('groqModel').value = settings.groqModel;
    updateKeyMasks();
    settingsModal.hidden = false;
  }
  function closeSettings() { if (settingsModal) settingsModal.hidden = true; }
  function saveSettings() {
    var prov = $('providerSelect').value;
    if (prov !== 'gemini' && prov !== 'groq') prov = 'offline';
    var gKey = sanitizeKey($('geminiKey').value);
    var rKey = sanitizeKey($('groqKey').value);
    if (gKey === null) { showToast('Gemini 키 형식이 올바르지 않아요. (영문·숫자·- _ . 만)'); return; }
    if (rKey === null) { showToast('Groq 키 형식이 올바르지 않아요. (영문·숫자·- _ . 만)'); return; }
    var gModel = sanitizeModel($('geminiModel').value, 'gemini-2.5-flash');
    var rModel = sanitizeModel($('groqModel').value, 'llama-3.3-70b-versatile');

    settings.provider = prov;
    settings.geminiKey = gKey;
    settings.groqKey = rKey;
    settings.geminiModel = gModel;
    settings.groqModel = rModel;
    if (prov === 'gemini' && !gKey) { settings.provider = 'offline'; }
    if (prov === 'groq' && !rKey) { settings.provider = 'offline'; }
    saveStore(STORE.settings, settings);
    updateProviderUi();
    updateKeyMasks();
    closeSettings();
    if (prov !== 'offline' && settings.provider === 'offline') showToast('키가 비어 있어서 오프라인 두뇌로 동작할게요.');
    else showToast('설정을 저장했어요.');
  }
  function clearKey(which) {
    if (which === 'gemini') {
      settings.geminiKey = '';
      if (settings.provider === 'gemini') settings.provider = 'offline';
      $('geminiKey').value = '';
    } else {
      settings.groqKey = '';
      if (settings.provider === 'groq') settings.provider = 'offline';
      $('groqKey').value = '';
    }
    saveStore(STORE.settings, settings);
    $('providerSelect').value = settings.provider;
    updateKeyMasks();
    updateProviderUi();
    showToast((which === 'gemini' ? 'Gemini' : 'Groq') + ' 키를 삭제했어요.');
  }
  function resetAllData() {
    var ok = true;
    try { ok = window.confirm('이 기기에 저장된 대화·메모·타이머·설정·API 키를 모두 지울까요? 되돌릴 수 없어요.'); } catch (e) { ok = true; }
    if (!ok) return;
    removeStore(STORE.consent);
    removeStore(STORE.chat);
    removeStore(STORE.memos);
    removeStore(STORE.reported);
    removeStore(STORE.settings);
    removeStore(STORE.timer);
    memoryStore = {};
    settings = defaultSettings();
    chat = [defaultWelcome()];
    memos = [];
    reportedIds = [];
    state.timer = null;
    if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }
    if (chatLog) renderAllChat();
    renderMemos();
    renderTimer();
    updateProviderUi();
    updateTtsBtn();
    updateKeyMasks();
    $('geminiKey').value = '';
    $('groqKey').value = '';
    closeSettings();
    var cm = $('consentModal');
    if (cm) cm.hidden = false;
    showToast('이 기기의 데이터를 모두 지웠어요.');
  }

  /* ─────────────────────────── 음성 인식 ─────────────────────────── */
  function toggleMic() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var micBtn = $('micBtn');
    if (!SR) {
      showToast('이 브라우저는 음성 인식을 지원하지 않아요. Chrome 등에서 써 보거나 키보드로 입력해 주세요.', 3600);
      return;
    }
    if (state.listening) {
      try { state.recognition.stop(); } catch (e) {}
      return;
    }
    try {
      var rec = new SR();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      state.recognition = rec;
      state.listening = true;
      state.micFinal = '';
      if (micBtn) { micBtn.classList.add('is-live'); micBtn.setAttribute('aria-pressed', 'true'); }
      setFace('listening');

      rec.onresult = function (ev) {
        var interim = '';
        var fin = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var r = ev.results[i];
          if (r.isFinal) fin += r[0].transcript;
          else interim += r[0].transcript;
        }
        if (fin) state.micFinal += fin;
        if (chatInput) chatInput.value = (state.micFinal + interim).slice(0, 1000);
      };
      rec.onerror = function (ev) {
        var code = ev && ev.error ? ev.error : 'unknown';
        var msg = '';
        if (code === 'not-allowed' || code === 'service-not-allowed') msg = '마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.';
        else if (code === 'no-speech') msg = '소리가 잘 안 들렸어요. 한 번 더 말해 볼래요?';
        else if (code === 'network') msg = '음성 인식 서비스에 연결하지 못했어요. 인터넷을 확인해 주세요.';
        else if (code === 'aborted') msg = '';
        else msg = '음성 인식을 쓰지 못했어요 (' + code + '). 키보드로 입력해 주세요.';
        if (msg) showToast(msg, 3600);
      };
      rec.onend = function () {
        state.listening = false;
        state.recognition = null;
        if (micBtn) { micBtn.classList.remove('is-live'); micBtn.setAttribute('aria-pressed', 'false'); }
        if (state.face === 'listening') setFace('idle');
        var said = String(state.micFinal || '').trim();
        state.micFinal = '';
        if (said) {
          if (chatInput) chatInput.value = '';
          handleSend(said);
        }
      };
      rec.start();
    } catch (e) {
      state.listening = false;
      state.recognition = null;
      if (micBtn) { micBtn.classList.remove('is-live'); micBtn.setAttribute('aria-pressed', 'false'); }
      if (state.face === 'listening') setFace('idle');
      showToast('음성 인식을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    }
  }

  /* ─────────────────────────── 탭 ─────────────────────────── */
  function setTab(name) {
    if (name !== 'chat' && name !== 'tools' && name !== 'robot') name = 'chat';
    state.tab = name;
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-tab') === name;
      tabs[i].classList.toggle('is-on', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].setAttribute('tabindex', on ? '0' : '-1');
    }
    var panels = ['chat', 'tools', 'robot'];
    for (var p = 0; p < panels.length; p++) {
      var node = $('panel-' + panels[p]);
      if (node) node.hidden = panels[p] !== name;
    }
    if (name === 'chat') scrollChatBottom();
    if (name === 'tools') renderTimer();
  }

  /* ─────────────────────────── 초기화 ─────────────────────────── */
  function bindEvents() {
    chatLog = $('chatLog');
    chatForm = $('chatForm');
    chatInput = $('chatInput');
    sendBtn = chatForm ? chatForm.querySelector('.send') : null;
    faceCard = $('faceCard');
    eyesFull = $('eyesFull');
    toastEl = $('toast');
    reportModal = $('reportModal');
    settingsModal = $('settingsModal');

    chatForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      handleSend(chatInput.value);
    });

    var chips = $('quickChips');
    if (chips) {
      chips.addEventListener('click', function (ev) {
        var t = ev.target;
        while (t && t !== chips && !(t.classList && t.classList.contains('quick-chip'))) t = t.parentNode;
        if (t && t.classList && t.classList.contains('quick-chip')) handleSend(t.getAttribute('data-say'));
      });
    }

    if (faceCard) {
      faceCard.addEventListener('click', openEyesFull);
      faceCard.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openEyesFull(); }
      });
    }
    if (eyesFull) {
      eyesFull.addEventListener('click', closeEyesFull);
      eyesFull.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Escape') { ev.preventDefault(); closeEyesFull(); }
      });
    }

    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (tabBtn) {
        tabBtn.addEventListener('click', function () { setTab(tabBtn.getAttribute('data-tab')); });
        tabBtn.addEventListener('keydown', function (ev) {
          var k = ev.key;
          if (k !== 'ArrowRight' && k !== 'ArrowLeft') return;
          var list = Array.prototype.slice.call(document.querySelectorAll('.tab'));
          var idx = list.indexOf(tabBtn);
          var next = list[(idx + (k === 'ArrowRight' ? 1 : -1) + list.length) % list.length];
          if (next) { setTab(next.getAttribute('data-tab')); next.focus(); }
        });
      })(tabs[i]);
    }

    /* 타이머 */
    var presetRow = document.querySelector('.preset-row');
    if (presetRow) {
      presetRow.addEventListener('click', function (ev) {
        var t = ev.target;
        while (t && t !== presetRow && !(t.classList && t.classList.contains('preset'))) t = t.parentNode;
        if (t && t.classList && t.classList.contains('preset')) {
          var sec = parseInt(t.getAttribute('data-sec'), 10);
          if (sec > 0) { startTimer(sec, t.textContent); showToast(t.textContent + ' 타이머를 시작했어요.'); }
        }
      });
    }
    var timerForm = $('timerForm');
    if (timerForm) {
      timerForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var mm = parseInt($('timerMin').value, 10); if (!isFinite(mm) || mm < 0) mm = 0;
        var ss = parseInt($('timerSec').value, 10); if (!isFinite(ss) || ss < 0) ss = 0;
        var total = mm * 60 + ss;
        if (total <= 0) { showToast('분이나 초를 1 이상으로 넣어 주세요.'); return; }
        if (total > 21600) { showToast('타이머는 최대 6시간까지 걸 수 있어요.'); return; }
        startTimer(total, mm + '분 ' + ss + '초');
        showToast('타이머를 시작했어요.');
      });
    }
    var pauseBtn = $('timerPause');
    if (pauseBtn) pauseBtn.addEventListener('click', pauseTimer);
    var resetBtn = $('timerReset');
    if (resetBtn) resetBtn.addEventListener('click', function () { resetTimer(); showToast('타이머를 초기화했어요.'); });

    /* 메모 */
    var memoForm = $('memoForm');
    if (memoForm) {
      memoForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var inp = $('memoInput');
        if (addMemo(inp.value)) { inp.value = ''; showToast('메모에 저장했어요.'); }
        else showToast('메모 내용을 적어 주세요.');
      });
    }

    /* 음성 */
    var micBtn = $('micBtn');
    if (micBtn) micBtn.addEventListener('click', toggleMic);

    /* TTS 토글 */
    var ttsBtn = $('ttsToggle');
    if (ttsBtn) ttsBtn.addEventListener('click', function () {
      settings.tts = !settings.tts;
      saveStore(STORE.settings, settings);
      updateTtsBtn();
      if (settings.tts) {
        if (canSpeak()) { speakText('읽어 주기를 켰어요.', null); showToast('읽어 주기를 켰어요.'); }
        else showToast('이 브라우저는 읽어 주기(TTS)를 지원하지 않아요.', 3200);
      } else showToast('읽어 주기를 껐어요.');
    });

    /* 설정 */
    var settingsBtn = $('settingsBtn');
    if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
    var settingsCancel = $('settingsCancel');
    if (settingsCancel) settingsCancel.addEventListener('click', closeSettings);
    var saveBtn = $('settingsSave');
    if (saveBtn) saveBtn.addEventListener('click', saveSettings);
    var clearG = $('clearGeminiKey');
    if (clearG) clearG.addEventListener('click', function () { clearKey('gemini'); });
    var clearR = $('clearGroqKey');
    if (clearR) clearR.addEventListener('click', function () { clearKey('groq'); });
    var resetData = $('settingsResetData');
    if (resetData) resetData.addEventListener('click', resetAllData);

    /* 신고 */
    var repCancel = $('reportCancel');
    if (repCancel) repCancel.addEventListener('click', closeReport);
    var repOk = $('reportConfirm');
    if (repOk) repOk.addEventListener('click', confirmReport);
    if (reportModal) {
      reportModal.addEventListener('click', function (ev) { if (ev.target === reportModal) closeReport(); });
    }
    if (settingsModal) {
      settingsModal.addEventListener('click', function (ev) { if (ev.target === settingsModal) closeSettings(); });
    }

    /* 첫 실행 동의 */
    var consentBtn = $('consentBtn');
    if (consentBtn) consentBtn.addEventListener('click', function () {
      saveStore(STORE.consent, true);
      $('consentModal').hidden = true;
    });

    /* 키보드 */
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (reportModal && !reportModal.hidden) { closeReport(); return; }
      if (settingsModal && !settingsModal.hidden) { closeSettings(); return; }
      if (eyesFull && !eyesFull.hidden) { closeEyesFull(); return; }
    });

    /* 오디오 잠금 해제(아이폰 대비) */
    document.addEventListener('pointerdown', unlockAudio, { once: true });

    /* 탭 복귀 시 타이머 동기화 */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.timer) {
        if (state.timer.running && state.timer.endAt <= Date.now()) { timerComplete(); return; }
        renderTimer();
      }
    });
  }

  function init() {
    bindEvents();

    var savedTimer = loadStore(STORE.timer, null);
    if (savedTimer && typeof savedTimer === 'object' && savedTimer.total > 0 && isFinite(savedTimer.total)) {
      state.timer = savedTimer;
      if (state.timer.running && state.timer.endAt <= Date.now()) {
        state.timer = null;
        removeStore(STORE.timer);
        setTimeout(function () { showToast('⏰ 타이머가 끝났어요!', 5000); }, 600);
      } else {
        ensureTimerInterval();
      }
    }

    if (!chat.length) {
      chat.push(defaultWelcome());
      persistChat();
    }

    renderAllChat();
    renderMemos();
    renderTimer();
    updateProviderUi();
    updateTtsBtn();
    updateKeyMasks();
    setFace('idle');
    setTab('chat');

    var consentModal = $('consentModal');
    if (consentModal) consentModal.hidden = !!loadStore(STORE.consent, false);

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        try {
          navigator.serviceWorker.register('./sw.js').catch(function () {});
        } catch (e) {}
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  /* APP_VERSION 노출 없이 내부 상수만 유지 */
  void APP_VERSION;
})();
