/* NOVA MAX 웹앱 — app.js
   - 모든 텍스트는 textContent / DOM 노드로만 렌더링합니다 (innerHTML 사용 안 함).
   - API 키·대화는 이 기기 브라우저(localStorage)에만 저장하고, console에는 아무것도 출력하지 않습니다.
   - 외부 통신은 https://nova-max-api.fingko.workers.dev(NOVA MAX AI 기본 서버 · /web-demo · /link-preview · /tts · /stt), https://generativelanguage.googleapis.com, https://api.groq.com, https://api.open-meteo.com(실제 날씨) 네 곳만 허용합니다. */
(function () {
  'use strict';

  var APP_VERSION = '1.1.0';
  var NOVA_API_BASE = 'https://nova-max-api.fingko.workers.dev';
  var NOVA_DEMO_API = NOVA_API_BASE + '/web-demo';
  var NOVA_TTS_API = NOVA_API_BASE + '/tts';
  var NOVA_STT_API = NOVA_API_BASE + '/stt';
  var OPEN_METEO_API = 'https://api.open-meteo.com/v1/forecast';
  var GEMINI_HOST = 'generativelanguage.googleapis.com';
  var GROQ_HOST = 'api.groq.com';

  var STORE = {
    consent: 'nova.max.app.consent.v1',
    chat: 'nova.max.app.chat.v1',
    memos: 'nova.max.app.memos.v1',
    reported: 'nova.max.app.reported.v1',
    settings: 'nova.max.app.settings.v1',
    timer: 'nova.max.app.timer.v1',
    geo: 'nova.max.app.geo.v1'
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
    return { provider: 'nova', geminiKey: '', geminiModel: 'gemini-2.5-flash', groqKey: '', groqModel: 'llama-3.3-70b-versatile', tts: true, theme: 'auto' };
  }
  var settings = loadStore(STORE.settings, null);
  if (!settings || typeof settings !== 'object') settings = defaultSettings();
  (function normalizeSettings() {
    var d = defaultSettings();
    settings.provider = (settings.provider === 'nova' || settings.provider === 'offline' || settings.provider === 'gemini' || settings.provider === 'groq') ? settings.provider : 'nova';
    settings.geminiKey = typeof settings.geminiKey === 'string' ? settings.geminiKey : '';
    settings.groqKey = typeof settings.groqKey === 'string' ? settings.groqKey : '';
    settings.geminiModel = typeof settings.geminiModel === 'string' && settings.geminiModel ? settings.geminiModel : d.geminiModel;
    settings.groqModel = typeof settings.groqModel === 'string' && settings.groqModel ? settings.groqModel : d.groqModel;
    settings.tts = settings.tts !== false;
    settings.theme = (settings.theme === 'light' || settings.theme === 'dark') ? settings.theme : 'auto';
  })();

  /* ─────────────────────────── 테마 (자동 / 라이트 / 다크) ─────────────────────────── */
  var THEME_LABEL = { auto: '자동', light: '라이트', dark: '다크' };
  var THEME_COLOR = { dark: '#05070e', light: '#eef3fb' };
  function normalizeTheme(v) { return (v === 'light' || v === 'dark') ? v : 'auto'; }
  function resolvedTheme(setting) {
    if (setting === 'light' || setting === 'dark') return setting;
    try { if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) return 'light'; } catch (e) {}
    return 'dark';
  }
  function updateThemeUi() {
    var btn = document.getElementById('themeToggle');
    if (btn) {
      btn.setAttribute('aria-label', '테마 바꾸기 (지금: ' + THEME_LABEL[settings.theme] + ')');
      btn.setAttribute('title', '테마: ' + THEME_LABEL[settings.theme]);
    }
    var segs = document.querySelectorAll('[data-theme-choice]');
    for (var i = 0; i < segs.length; i++) {
      var on = segs[i].getAttribute('data-theme-choice') === settings.theme;
      segs[i].setAttribute('aria-checked', on ? 'true' : 'false');
      segs[i].classList.toggle('is-on', on);
    }
  }
  function applyTheme(setting) {
    settings.theme = normalizeTheme(setting);
    var res = resolvedTheme(settings.theme);
    try {
      var root = document.documentElement;
      root.setAttribute('data-theme', res);
      root.setAttribute('data-theme-setting', settings.theme);
    } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLOR[res]);
    var scheme = document.querySelector('meta[name="color-scheme"]');
    if (scheme) scheme.setAttribute('content', res);
    updateThemeUi();
  }
  function setTheme(setting, silent) {
    var next = normalizeTheme(setting);
    /* 테마를 바꿀 때 마이크·통화가 켜져 있으면 바로 닫는다 */
    if (state.callActive) endCall(true); else forceStopMic();
    applyTheme(next);
    saveStore(STORE.settings, settings);
    if (!silent) showToast('테마를 ' + THEME_LABEL[next] + '(으)로 바꿨어요.');
  }
  function cycleTheme() {
    var order = ['auto', 'light', 'dark'];
    var idx = order.indexOf(settings.theme);
    setTheme(order[(idx + 1) % order.length]);
  }
  function hookThemeMedia() {
    try {
      var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
      if (!mq) return;
      var onChange = function () { if (settings.theme === 'auto') applyTheme('auto'); };
      if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
      else if (typeof mq.addListener === 'function') mq.addListener(onChange);
    } catch (e) {}
  }
  applyTheme(settings.theme);

  var chat = loadStore(STORE.chat, null);
  if (!Array.isArray(chat)) chat = [];
  chat = chat.filter(function (m) { return m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string'; });
  /* 저장된 링크 미리보기: 끝난 상태(ok/error)만 유지(불러오는 중 상태가 새로고침 후 남지 않게) */
  for (var lpIdx = 0; lpIdx < chat.length; lpIdx++) {
    var lpSaved = chat[lpIdx].linkPreview;
    if (lpSaved && (typeof lpSaved !== 'object' || (lpSaved.status !== 'ok' && lpSaved.status !== 'error'))) delete chat[lpIdx].linkPreview;
  }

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
    speakToken: 0,
    speakTimer: null,
    speakChunkTimer: null,
    speakChunks: [],
    speakDone: null,
    speakText: '',
    serverAudio: null,
    serverChunks: [],
    serverPrefetch: [],
    serverObjectUrls: [],
    ttsVoices: [],
    voicesHooked: false,
    audioCtx: null,
    sharedAudio: null,
    audioUnlocked: false,
    ttsUnlocked: false,
    lastPlayError: null,
    micMode: '',
    micSession: 0,
    srFallback: false,
    callActive: false,
    callStatus: '',
    callSilenceTimer: null,
    callPollTimer: null,
    callAudioCtx: null,
    callLastSpokenCompact: '',
    callLastSentCompact: '',
    callListenNotBefore: 0,
    mediaRecorder: null,
    mediaStream: null,
    recChunks: [],
    recTimer: null,
    recDoUpload: false,
    recMime: '',
    recAudioCtx: null,
    recMeterTimer: null,
    recAnalyser: null,
    recStreamSource: null,
    recMeterBuf: null,
    recMeterActive: false,
    recMaxRms: 0,
    geoBusy: false,
    geoOn: false,
    sttBusy: false,
    weatherCache: {},
    alarmToken: 0,
    alarmNodes: null,
    alarmTimer: null,
    alarmActive: false,
    timerAlertTimer: null,
    toastTimer: null,
    ttsUnavailableNotified: false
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
    if (!eyesFull || !eyesFull.hidden) return;
    rememberFocus('eyesFull');
    eyesFull.hidden = false;
    document.body.classList.add('no-scroll');
    setFace(state.face);
    pushOverlayHistory();
    focusNode(eyesFull);
  }
  function closeEyesFull() {
    if (!eyesFull || eyesFull.hidden) return;
    eyesFull.hidden = true;
    document.body.classList.remove('no-scroll');
    popOverlayHistory();
    restoreFocus('eyesFull');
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
  var EN_STEM = ['porn', 'nude', 'nudity', 'hentai', 'masturbat', 'orgasm', 'erotic', 'blowjob', 'handjob', 'onlyfans', 'brazzers', 'xvideos', 'xnxx', 'pussy', 'boob', 'titties', 'cumshot', 'deepthroat', 'fetish', 'bdsm', 'stripper'];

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

  /** 말풍선 본문 DOM — innerHTML 없이 텍스트는 텍스트 노드, http/https URL만 안전한 <a> 로 바꾼다.
      줄바꿈은 .bubble 의 white-space:pre-wrap 으로 유지되고, 링크는 새 탭(target=_blank · noopener noreferrer nofollow). */
  function buildBubbleNode(text) {
    var bubble = el('div', 'bubble');
    var parts = splitSafeLinks(text);
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part.type === 'link') {
        var a = el('a', 'bubble-link', part.label);
        a.href = part.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer nofollow';
        bubble.appendChild(a);
      } else if (part.text) {
        bubble.appendChild(document.createTextNode(part.text));
      }
    }
    return bubble;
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
      wrap.appendChild(buildBubbleNode(msg.text));
    }

    /* 사용자 메시지에 링크 미리보기 카드(성공·불러오는 중·실패) */
    if (isUser) {
      var lpNode = buildLinkPreviewNode(msg);
      if (lpNode) wrap.appendChild(lpNode);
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
    scrollChatBottom(true);
  }
  /* instant=true: 첫 렌더·대화 복원 때는 CSS scroll-behavior:smooth 애니메이션을 건너뛰고 바로 맨 아래로
     (긴 대화 기록이 있는 기기에서 로드 때마다 화면이 부드럽게 훑고 내려가는 깜박임·리플로우를 막는다). */
  function scrollChatBottom(instant) {
    if (!chatLog) return;
    if (instant) {
      var prev = chatLog.style.scrollBehavior;
      chatLog.style.scrollBehavior = 'auto';
      chatLog.scrollTop = chatLog.scrollHeight;
      chatLog.style.scrollBehavior = prev;
      return;
    }
    chatLog.scrollTop = chatLog.scrollHeight;
  }
  function persistChat() {
    if (chat.length > MAX_CHAT) chat = chat.slice(chat.length - MAX_CHAT);
    saveStore(STORE.chat, chat);
  }
  function defaultWelcome() {
    return {
      id: newId(), role: 'assistant', kind: 'welcome', ts: Date.now(),
      text: '안녕! 나는 노바야. 검은 화면 위 파란 두 눈으로 너와 이야기할게.\n\n• 키 없이도 시간·날짜·계산·타이머·메모·초성 인사(ㅎㅇ·ㄱㅅ·ㅇㅋ)를 바로 답해.\n• 기본으로 연결된 NOVA MAX AI와 키 없이 바로 대화할 수 있어. ⚙ 설정에서 Gemini·Groq 키를 직접 넣을 수도 있어.\n• 위쪽 눈을 탭하면 눈만 크게 보는 전체 화면으로 바뀌어.'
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
  /* 깨짐(라디오 음질) 방지 원칙
     1) STT(SpeechRecognition)가 열려 있으면 오디오 세션이 통화 모드로 내려가므로 먼저 abort()하고 잠시 기다린다.
     2) cancel() 직후 바로 speak()하면 안드로이드 Chrome에서 첫 음절이 잘리거나 깨지므로 60ms 이상 기다린다.
     3) getVoices()는 비동기 로드 → voiceschanged를 기다리고, 한국어 고품질 음성만 고른다(타 언어 음성 금지).
     4) 이모지·마크다운·URL·기호를 제거하고 문장 단위로 나눠 읽는다. */
  var TTS_VOLUME = 0.85;
  var TTS_RATE = 1.0;
  var TTS_PITCH = 1.0;
  var TTS_MAX_CHUNK = 110;
  var TTS_MAX_TOTAL = 700;
  var TTS_CANCEL_DELAY_MS = 60;
  var TTS_STT_SILENCE_MS = 120;
  var TTS_CHUNK_GAP_MS = 70;
  var TTS_START_TIMEOUT_MS = 1500;
  var TTS_SERVER_MAX_CHARS = 400;   /* 워커 POST /tts 최대 문자 수 */
  var TTS_SERVER_TIMEOUT_MS = 20000; /* /tts 요청 타임아웃 */

  var EMOJI_RE = (function () {
    try {
      return new RegExp('[\\p{Extended_Pictographic}\\u{1F3FB}-\\u{1F3FF}\\u{FE0F}\\u{FE0E}\\u{200D}\\u{20E3}\\u{1F1E6}-\\u{1F1FF}\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}]', 'gu');
    } catch (e) {
      return /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu;
    }
  })();

  function canSpeak() { return ('speechSynthesis' in window) && (typeof SpeechSynthesisUtterance !== 'undefined'); }

  /* 아이폰(iPhone·iPad·iPadOS) 판별 — iOS Safari / 홈 화면 PWA 는 오디오·음성인식 제약이 다르다 */
  function isIOSDevice() {
    try {
      var ua = navigator.userAgent || '';
      if (/iPad|iPhone|iPod/.test(ua)) return true;
      return /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
    } catch (e) { return false; }
  }

  /* 안드로이드 TV 브라우저 등 TTS 엔진이 없거나 반응하지 않는 기기에서 한 번만 안내 */
  function notifyTtsUnavailable() {
    if (state.ttsUnavailableNotified) return;
    state.ttsUnavailableNotified = true;
    showToast('이 기기 브라우저는 말하기(TTS) 엔진이 없어 글자로 답해요.', 4200);
  }

  function cleanTextForSpeech(text) {
    var s = String(text == null ? '' : text);
    if (!s) return '';
    try { s = s.normalize('NFKC'); } catch (e) {}
    s = s.replace(/```[\s\S]*?```/g, ' ');
    s = s.replace(/`([^`]*)`/g, '$1');
    s = s.replace(/https?:\/\/[^\s<>"')]+/gi, ' ');
    s = s.replace(/www\.[^\s<>"')]+/gi, ' ');
    s = s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
    s = s.replace(/\*\*|__|~~/g, ' ');
    s = s.replace(/(^|\s)[*#>{}\-]{1,6}\s+/g, '$1 ');
    s = s.replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/gm, ' ');
    s = s.replace(/[|\\^<>\[\]{}]/g, ' ');
    s = s.replace(/[×✕]/g, ' 곱하기 ');
    s = s.replace(/[÷]/g, ' 나누기 ');
    s = s.replace(/(\d)\s*\*\s*(\d)/g, '$1 곱하기 $2');
    s = s.replace(/=/g, ' 는 ');
    s = s.replace(/&/g, ' 그리고 ');
    s = s.replace(/°/g, '도');
    s = s.replace(/[‘’‛′]/g, "'");
    s = s.replace(/[“”″]/g, '"');
    s = s.replace(EMOJI_RE, ' ');
    s = s.replace(/[•·●○◦▪▫■□▶▷◀◁→←↔⇒★☆♡♥✓✔✕✖※]/g, ' ');
    s = s.replace(/[—–―]/g, ', ');
    s = s.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '');
    s = s.replace(/\s*\n+\s*/g, '. ');
    s = s.replace(/([.!?])\s*\.+\s*/g, '$1 ');
    s = s.replace(/[^\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F a-zA-Z0-9.,!?%~+\-/:;'"()…]/g, ' ');
    s = s.replace(/\s+/g, ' ');
    s = s.replace(/\s+([,.!?])/g, '$1');
    s = s.replace(/\.\s*([.!?])/g, '$1');
    s = s.replace(/([,.!?])\1+/g, '$1');
    s = s.trim();
    if (s.length > TTS_MAX_TOTAL) {
      var cut = s.slice(0, TTS_MAX_TOTAL);
      var lastEnd = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
      if (lastEnd < TTS_MAX_TOTAL * 0.5) lastEnd = cut.lastIndexOf(' ');
      if (lastEnd > 0) cut = cut.slice(0, lastEnd + 1);
      s = cut.replace(/[\s,]+$/, '').trim();
    }
    return s;
  }

  function splitSpeechSentences(s) {
    var res = [], buf = '';
    for (var i = 0; i < s.length; i++) {
      var c = s.charAt(i);
      buf += c;
      if (c === '.' || c === '!' || c === '?' || c === '…' || c === '。' || c === '！' || c === '？') {
        while (i + 1 < s.length && /[.!?…。！？)"'”’\]]/.test(s.charAt(i + 1))) { buf += s.charAt(++i); }
        res.push(buf); buf = '';
      }
    }
    if (buf.trim()) res.push(buf);
    return res;
  }

  function splitLongSpeechPart(part, maxLen) {
    var out = [];
    part = part.trim();
    if (!part) return out;
    if (part.length <= maxLen) { out.push(part); return out; }
    var words = part.split(/\s+/);
    var cur = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (w.length > maxLen) {
        if (cur) { out.push(cur); cur = ''; }
        for (var k = 0; k < w.length; k += maxLen) out.push(w.slice(k, k + maxLen));
        continue;
      }
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= maxLen) cur += ' ' + w;
      else { out.push(cur); cur = w; }
    }
    if (cur) out.push(cur);
    return out;
  }

  function splitForSpeech(text, maxLen) {
    maxLen = maxLen || TTS_MAX_CHUNK;
    var s = cleanTextForSpeech(text);
    if (!s) return [];
    var sentences = splitSpeechSentences(s);
    var chunks = [];
    for (var i = 0; i < sentences.length; i++) {
      var parts = splitLongSpeechPart(sentences[i], maxLen);
      for (var j = 0; j < parts.length; j++) chunks.push(parts[j]);
    }
    return chunks;
  }

  function loadTtsVoices() {
    if (!canSpeak()) return [];
    try {
      var list = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      if (list && list.length) state.ttsVoices = Array.prototype.slice.call(list);
    } catch (e) {}
    return state.ttsVoices || [];
  }
  function hookVoiceEvents() {
    if (state.voicesHooked || !canSpeak()) return;
    state.voicesHooked = true;
    try {
      var synth = window.speechSynthesis;
      if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', loadTtsVoices);
      else synth.onvoiceschanged = loadTtsVoices;
    } catch (e) {}
    loadTtsVoices();
  }
  function speakWhenVoicesReady(cb) {
    var voices = loadTtsVoices();
    if (voices.length || !canSpeak()) { cb(); return; }
    /* TV 브라우저처럼 getVoices()가 아예 없거나 계속 비어 있는 경우에도 오래 기다리지 않고 기본 목소리로 시도한다 */
    try {
      if (typeof window.speechSynthesis.getVoices !== 'function') { cb(); return; }
    } catch (e) { cb(); return; }
    var done = false;
    var voiceReadyTimer = null;
    var finish = function () {
      if (done) return;
      done = true;
      try { window.speechSynthesis.removeEventListener('voiceschanged', finish); } catch (e) {}
      if (voiceReadyTimer) { clearTimeout(voiceReadyTimer); voiceReadyTimer = null; }
      loadTtsVoices();
      cb();
    };
    try {
      if (typeof window.speechSynthesis.addEventListener === 'function') window.speechSynthesis.addEventListener('voiceschanged', finish);
      else window.speechSynthesis.onvoiceschanged = finish;
    } catch (e) {}
    voiceReadyTimer = setTimeout(finish, 700);
  }

  function isKoreanVoice(v) {
    if (!v) return false;
    var lang = String(v.lang || '').toLowerCase().replace(/_/g, '-');
    var name = String(v.name || '');
    return lang === 'ko' || lang.indexOf('ko-') === 0 || /korean|한국|한글/i.test(name);
  }
  function koreanVoiceScore(v) {
    var lang = String(v.lang || '').toLowerCase().replace(/_/g, '-');
    var name = String(v.name || '');
    var score = 0;
    if (lang === 'ko-kr') score += 50;
    else if (lang.indexOf('ko') === 0) score += 30;
    /* 고품질 음성 우선: Enhanced · Premium · Siri · Yuna · Heami · Sora · Google */
    if (/enhanced|premium|neural|natural|고품질/i.test(name)) score += 60;
    if (/siri|yuna|heami|sora|유나|희미|소라/i.test(name)) score += 20;
    if (/google/i.test(name)) score += 35;
    if (v.localService) score += 6;
    if (v['default']) score += 1;
    return score;
  }
  function pickKoreanVoice(voices) {
    var best = null, bestScore = -1;
    if (!voices || !voices.length) return null;
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      if (!isKoreanVoice(v)) continue;
      var sc = koreanVoiceScore(v);
      if (sc > bestScore) { best = v; bestScore = sc; }
    }
    return best;
  }

  function clearSpeakTimers() {
    if (state.speakTimer) { clearTimeout(state.speakTimer); state.speakTimer = null; }
    if (state.speakChunkTimer) { clearTimeout(state.speakChunkTimer); state.speakChunkTimer = null; }
    if (state.speakFallback) { clearTimeout(state.speakFallback); state.speakFallback = null; }
  }
  /* 서버 /tts 오디오(Audio 요소·blob URL) 정리 — 공용 <audio> 1개를 재사용한다 */
  function stopServerAudio() {
    var a = state.sharedAudio;
    if (a) {
      try { a.onended = null; a.onerror = null; } catch (e) {}
      try { a.pause(); } catch (e) {}
      try { a.removeAttribute('src'); if (typeof a.load === 'function') a.load(); } catch (e) {}
    }
    state.serverAudio = null;
    state.lastPlayError = null;
    if (state.serverObjectUrls && state.serverObjectUrls.length) {
      for (var i = 0; i < state.serverObjectUrls.length; i++) {
        try { URL.revokeObjectURL(state.serverObjectUrls[i]); } catch (e) {}
      }
    }
    state.serverObjectUrls = [];
    state.serverChunks = [];
    state.serverPrefetch = [];
  }
  function stopSpeaking(silent) {
    state.speakToken++;
    clearSpeakTimers();
    state.speakChunks = [];
    state.speakDone = null;
    state.speakText = '';
    stopServerAudio();
    if (canSpeak()) {
      try {
        window.speechSynthesis.cancel();
        if (window.speechSynthesis.paused && window.speechSynthesis.resume) window.speechSynthesis.resume();
      } catch (e) {}
    }
    if (!silent && state.face === 'speaking') setFace('idle');
  }
  function finishSpeech(token) {
    if (state.speakToken !== token) return;
    var done = state.speakDone;
    state.speakDone = null;
    state.speakChunks = [];
    clearSpeakTimers();
    if (done) { try { done(); } catch (e) {} }
  }
  function startUtterance(token, chunks, index, voice) {
    if (state.speakToken !== token) return;
    var synth = window.speechSynthesis;
    var chunk = chunks[index];
    var u;
    try { u = new SpeechSynthesisUtterance(chunk); } catch (e) { finishSpeech(token); return; }
    u.lang = 'ko-KR';
    u.rate = TTS_RATE;
    u.pitch = TTS_PITCH;
    u.volume = TTS_VOLUME;
    /* Android TV 등 getVoices()가 비어 한국어 voice를 못 찾아도 바로 포기하지 않고
       u.lang='ko-KR' · u.voice=null(기본 목소리)로 synth.speak(u)를 1회 시도한다 */
    try { u.voice = voice || null; } catch (e2) {}

    var settled = false;
    var started = false;
    var startTimer = null;

    function next() {
      if (settled) return;
      settled = true;
      if (startTimer) { clearTimeout(startTimer); startTimer = null; }
      if (state.speakChunkTimer) { clearTimeout(state.speakChunkTimer); state.speakChunkTimer = null; }
      if (state.speakToken !== token) return;
      if (index + 1 < chunks.length && started) {
        state.speakTimer = setTimeout(function () {
          state.speakTimer = null;
          if (state.speakToken !== token) return;
          startUtterance(token, chunks, index + 1, voice);
        }, TTS_CHUNK_GAP_MS);
      } else {
        finishSpeech(token);
      }
    }
    function failStart() {
      if (settled || started) return;
      settled = true;
      if (startTimer) { clearTimeout(startTimer); startTimer = null; }
      if (state.speakChunkTimer) { clearTimeout(state.speakChunkTimer); state.speakChunkTimer = null; }
      try { window.speechSynthesis.cancel(); } catch (e) {}
      if (state.speakToken !== token) return;
      /* onstart가 1.5초 안에 안 오거나 시작 전 onerror → 서버 /tts 오디오로 자동 폴백 */
      if (index === 0 && state.speakText && scheduleServerSpeech(token, state.speakText, 0)) return;
      notifyTtsUnavailable();
      finishSpeech(token);
    }

    u.onstart = function () {
      started = true;
      if (startTimer) { clearTimeout(startTimer); startTimer = null; }
    };
    u.onend = next;
    u.onerror = function () { if (!started) failStart(); else next(); };
    /* onstart가 1.5초 안에 오지 않으면 TTS 엔진이 없는 기기로 보고 안전하게 onDone() 호출
       — iOS Safari 는 첫 발화 시작이 조금 느릴 수 있어 3.2초까지 기다린다 */
    if (index === 0) startTimer = setTimeout(failStart, isIOSDevice() ? 3200 : TTS_START_TIMEOUT_MS);
    /* onend가 오지 않는 기기 대비 워치독: 예상 길이의 1.8배 + 2.5초 */
    state.speakChunkTimer = setTimeout(next, Math.max(2500, chunk.length * 190 + 1500));
    try {
      if (synth.paused && synth.resume) synth.resume();
      synth.speak(u);
    } catch (e) { failStart(); }
  }
  /* ── 서버 TTS 폴백 (/tts) ──
     브라우저 speechSynthesis 가 없거나(Android TV 브라우저 등) 1.5초 안에 시작하지 못하면
     NOVA MAX AI 서버 /tts 에서 받은 오디오(WAV/MP3)를 재생한다.
     · 긴 답변은 400자 이하 묶음으로 나누고, 현재 묶음을 재생하는 동안 다음 묶음을 미리 받아 둔다.
     · 서버까지 실패한 경우에만 기존 1회 안내 토스트를 띄운다. */
  function serverSpeechChunks(text) {
    var cleaned = cleanTextForSpeech(text);
    if (!cleaned) return [];
    var sentences = splitSpeechSentences(cleaned);
    var out = [];
    var cur = '';
    for (var i = 0; i < sentences.length; i++) {
      var parts = splitLongSpeechPart(sentences[i], TTS_SERVER_MAX_CHARS);
      for (var j = 0; j < parts.length; j++) {
        var piece = parts[j];
        if (!piece) continue;
        if (cur && cur.length + 1 + piece.length <= TTS_SERVER_MAX_CHARS) cur += ' ' + piece;
        else { if (cur) out.push(cur); cur = piece; }
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  function fetchServerTtsBlob(chunk) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var controller = null;
      try { if (typeof AbortController !== 'undefined') controller = new AbortController(); } catch (e) { controller = null; }
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { if (controller) controller.abort(); } catch (e) {}
        reject(new Error('tts_timeout'));
      }, TTS_SERVER_TIMEOUT_MS);
      var opts = {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunk })
      };
      if (controller) opts.signal = controller.signal;
      var request;
      try { request = fetch(NOVA_TTS_API, opts); } catch (e) { request = Promise.reject(e); }
      request.then(function (res) {
        if (!res || !res.ok) throw new Error('tts_http_' + (res ? res.status : 0));
        return res.blob();
      }).then(function (blob) {
        if (settled) { reject(new Error('tts_cancelled')); return; }
        if (!blob || !blob.size) throw new Error('tts_empty');
        settled = true;
        clearTimeout(timer);
        resolve(blob);
      }).catch(function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  /* speechSynthesis 실패/미지원 시 같은 token 으로 서버 오디오 재생을 시작한다. */
  function scheduleServerSpeech(token, text, delay) {
    if (state.speakToken !== token) return false;
    var chunks = serverSpeechChunks(text);
    if (!chunks.length) return false;

    if (state.speakTimer) { clearTimeout(state.speakTimer); state.speakTimer = null; }
    if (state.speakChunkTimer) { clearTimeout(state.speakChunkTimer); state.speakChunkTimer = null; }
    state.speakChunks = [];
    stopServerAudio();
    state.serverChunks = chunks;
    state.serverPrefetch = [];
    state.serverObjectUrls = [];

    var prefetch = function (i) {
      if (i >= chunks.length || state.speakToken !== token) return;
      if (state.serverPrefetch[i]) return;
      var p = fetchServerTtsBlob(chunks[i]);
      p.catch(function () {});
      state.serverPrefetch[i] = p;
    };

    var failFirst = function () {
      if (state.speakToken !== token) return;
      var pe = state.lastPlayError;
      state.lastPlayError = null;
      if (pe && (pe.name === 'NotAllowedError' || pe.name === 'SecurityError')) {
        /* iOS 등이 사용자 제스처 없는 재생을 막은 경우 */
        showToast('소리를 들려면 화면을 한 번 탭해 주세요.', 3600);
      } else {
        notifyTtsUnavailable();
      }
      finishSpeech(token);
    };

    var playAt = function (i, blob) {
      if (state.speakToken !== token) return;
      if (!blob) { if (i === 0) failFirst(); else finishSpeech(token); return; }
      var url = null;
      try {
        url = URL.createObjectURL(blob);
        state.serverObjectUrls.push(url);
        /* 아이폰 대비: 매번 Audio 요소를 새로 만들지 않고 첫 사용자 제스처에서 열어 둔 공용 <audio> 의 src 만 바꿔 재생 */
        var audio = getSharedAudio();
        if (!audio) throw new Error('no_audio_element');
        state.serverAudio = audio;
        var next = function (failed) {
          if (state.speakToken !== token) return;
          try { audio.onended = null; audio.onerror = null; } catch (e) {}
          try { audio.pause(); } catch (e) {}
          try { URL.revokeObjectURL(url); } catch (e) {}
          if (state.serverAudio === audio) state.serverAudio = null;
          if (failed && i === 0) { failFirst(); return; }
          if (failed || i + 1 >= chunks.length) { finishSpeech(token); return; }
          prefetch(i + 1);
          state.serverPrefetch[i + 1].then(
            function (b) { playAt(i + 1, b); },
            function () { playAt(i + 1, null); }
          );
        };
        audio.onended = function () { next(false); };
        audio.onerror = function () { next(true); };
        try { audio.pause(); } catch (e) {}
        audio.src = url;
        try { audio.currentTime = 0; } catch (e) {}
        prefetch(i + 1);
        var played = audio.play();
        if (played && typeof played.catch === 'function') {
          played.catch(function (err) {
            state.lastPlayError = err || null;
            next(true);
          });
        }
      } catch (e) {
        if (i === 0) failFirst(); else finishSpeech(token);
      }
    };

    state.speakTimer = setTimeout(function () {
      state.speakTimer = null;
      if (state.speakToken !== token) return;
      prefetch(1);
      fetchServerTtsBlob(chunks[0]).then(
        function (blob) { playAt(0, blob); },
        function () { failFirst(); }
      );
    }, delay || 0);
    return true;
  }

  function speakText(text, onDone) {
    var ssChunks = canSpeak() ? splitForSpeech(text) : [];
    var serverText = cleanTextForSpeech(text);
    if (!ssChunks.length && !serverText) { if (onDone) { try { onDone(); } catch (e) {} } return; }

    /* 새 발화: 이전 발화와 예약 발화 모두 취소 */
    stopSpeaking(true);
    var token = state.speakToken;

    /* STT가 열려 있으면 오디오 세션이 통화(라디오) 모드로 고정되므로 먼저 완전히 끊는다 */
    var hadMic = abortRecognitionForAudio();
    var delay = hadMic ? TTS_STT_SILENCE_MS : TTS_CANCEL_DELAY_MS;

    state.speakDone = function () { if (onDone) { try { onDone(); } catch (e) {} } };

    /* speechSynthesis 자체가 없는 브라우저(Android TV 브라우저 등): 서버 /tts 오디오로 자동 폴백 */
    if (!ssChunks.length) {
      if (!scheduleServerSpeech(token, text, delay)) finishSpeech(token);
      return;
    }

    state.speakChunks = ssChunks;
    state.speakText = serverText;

    state.speakTimer = setTimeout(function () {
      state.speakTimer = null;
      if (state.speakToken !== token) return;
      speakWhenVoicesReady(function () {
        if (state.speakToken !== token) return;
        var voice = pickKoreanVoice(loadTtsVoices());
        try { if (window.speechSynthesis.paused && window.speechSynthesis.resume) window.speechSynthesis.resume(); } catch (e) {}
        startUtterance(token, ssChunks, 0, voice);
      });
    }, delay);
  }
  function afterReplySay(text, onDone) {
    var spoken = cleanTextForSpeech(text);
    /* 통화 에코 가드용: 방금 노바가 한 말(정규화) 기억 */
    state.callLastSpokenCompact = compactSttText(spoken || text);
    if (settings.tts && spoken) {
      setFace('speaking');
      if (state.callActive) setCallStatus('speaking');
      var done = false;
      var finish = function () {
        if (done) return;
        done = true;
        if (state.speakFallback) { clearTimeout(state.speakFallback); state.speakFallback = null; }
        if (state.face === 'speaking') setFace('idle');
        if (onDone) { try { onDone(); } catch (e) {} }
      };
      speakText(spoken, finish);
      if (!done) state.speakFallback = setTimeout(finish, Math.min(90000, 6000 + spoken.length * 140));
    } else {
      setFace('speaking');
      if (state.callActive) setCallStatus('speaking');
      setTimeout(function () { if (state.face === 'speaking') setFace('idle'); if (onDone) { try { onDone(); } catch (e) {} } }, 450);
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

  /* 오프라인 즉시 처리 명령 — 시간·날짜, 메모, 타이머, 계산. 해당 없으면 null. */
  function offlineCommand(text) {
    var now = new Date();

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

    return null;
  }

  function offlineBrain(raw) {
    var text = String(raw || '').trim();
    var lower = text.toLowerCase();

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
      return { text: '나는 NOVA MAX AI 웹앱의 파트너 ‘노바’야. 책상 위의 작은 로봇을 웹으로 옮겨 온 웹앱이지. 지금은 기기 안의 오프라인 두뇌로 답하고 있어. ⚙ 설정에서 NOVA MAX AI(기본 · 키 없음)로 바꾸면 바로 대화할 수 있어!', source: 'offline' };
    }
    if (/뭐\s*할\s*수|할\s*수\s*있|기능|도움말|명령어|사용법|도와줘$/.test(lower)) {
      return {
        text: '내가 지금 할 수 있는 것들이야.\n• 시간·날짜 — "지금 몇 시야?", "오늘 무슨 요일?"\n• 날씨 — "오늘 날씨 어때?", "내일 아침 몇 도야?" (Open-Meteo 실제 관측·예보)\n• 간단한 계산 — "12*8", "25의 20%는?"\n• 타이머 — "3분 타이머", "10초 후에 알려줘"\n• 메모 — "메모: 우유 사기" (🧰 도구 탭에서 보기)\n• 초성 인사 — ㅎㅇ, ㄱㅅ, ㅇㅋ, ㅂㅂ\n• 3관점 분석 — "3관점으로 ~ 알려 줘"\n⚙ 설정에서 기본 NOVA MAX AI(키 없음)로 대화하거나, Gemini·Groq 키를 직접 넣을 수도 있어!',
        source: 'offline'
      };
    }

    /* 날짜·시간 · 메모 · 타이머 · 계산 (오프라인 즉시 처리) */
    var cmd = offlineCommand(text);
    if (cmd) return cmd;

    /* 3관점 오프라인 */
    if (isParadox(text)) return offlineParadox(text);

    /* 감사·사과·칭찬 */
    if (/(고마워|고맙|감사|thank)/i.test(lower)) return { text: '천만에! 언제든 불러 줘 😊', source: 'offline' };
    if (/(미안|사과|sorry)/i.test(lower)) return { text: '괜찮아! 신경 쓰지 마.', source: 'offline' };

    return {
      text: '지금은 인터넷 AI에 연결되어 있지 않아서 기기 안의 오프라인 두뇌로 답하고 있어. 이런 건 바로 답해 줄 수 있어: 시간·날짜, 간단한 계산(12*8), 타이머(3분 타이머), 메모(메모: 우유 사기), 초성 인사(ㅎㅇ·ㄱㅅ·ㅇㅋ), 3관점 분석(3관점으로 …). ⚙ 설정에서 기본 NOVA MAX AI(키 없음)로 대화하거나 Gemini·Groq 키를 직접 넣을 수도 있어!',
      source: 'offline'
    };
  }

  /* ─────────────────────────── 실제 날씨 (Open-Meteo) ───────────────────────────
     오늘·내일·모레·내일 아침·몇 도 같은 질문은 Open-Meteo 실제 관측·예보를 받아 로컬에서 정리해 답한다.
     (AI 서버 /web-demo 는 '실제 날씨 데이터가 없다'는 지침으로 답하기 때문에 날씨만은 직접 답한다.) */
  var WEATHER_TIMEOUT_MS = 8000;
  var GEO_TIMEOUT_MS = 3500;
  var WEATHER_CACHE_MS = 10 * 60 * 1000;
  var WEATHER_CITIES = [
    { name: '서울', lat: 37.5665, lon: 126.9780 },
    { name: '부산', lat: 35.1796, lon: 129.0756 },
    { name: '대구', lat: 35.8714, lon: 128.6014 },
    { name: '인천', lat: 37.4563, lon: 126.7052 },
    { name: '광주', lat: 35.1595, lon: 126.8526 },
    { name: '대전', lat: 36.3504, lon: 127.3845 },
    { name: '울산', lat: 35.5384, lon: 129.3114 },
    { name: '세종', lat: 36.4800, lon: 127.2890 },
    { name: '수원', lat: 37.2636, lon: 127.0286 },
    { name: '청주', lat: 36.6424, lon: 127.4890 },
    { name: '천안', lat: 36.8151, lon: 127.1139 },
    { name: '제주', lat: 33.4996, lon: 126.5312 },
    { name: '강릉', lat: 37.7519, lon: 128.8761 },
    { name: '전주', lat: 35.8242, lon: 127.1480 },
    { name: '창원', lat: 35.2281, lon: 128.6811 },
    { name: '포항', lat: 36.0190, lon: 129.3435 },
    { name: '원주', lat: 37.3422, lon: 127.9202 },
    { name: '목포', lat: 34.8118, lon: 126.3922 },
    { name: '여수', lat: 34.7604, lon: 127.6622 },
    { name: '경주', lat: 35.8562, lon: 129.2247 },
    { name: '안동', lat: 36.5684, lon: 128.7294 }
  ];
  /* '비교·눈치·비밀…' 처럼 날씨와 상관없는 낱말을 먼저 지운다 */
  var WEATHER_EXCLUDE_RE = /(?:비교|비밀|비싸|비쌌|비용|비행|비율|비디오|비트|비누|비상|비명|비웃|비추천|비추|비방|비판|비즈니스|비서|비키니|비만|비타민|비닐|비료|비축|비중|비례|비슷|비어|비평|비켓|눈치|눈물|눈앞|눈빛|눈동자|눈썹|눈사람|눈가|눈밑|눈부신|눈부셔|눈을|눈에|눈으로|눈감)/g;

  function isWeatherQuery(raw) {
    var t = String(raw == null ? '' : raw).toLowerCase();
    if (!t) return false;
    if (/날씨|기온|몇\s*도|온도|영하|추워|추운|추울|더워|더운|더울|미세\s*먼지|초미세\s*먼지|강수|우산|weather/.test(t)) return true;
    if (/영상\s*(?:\d|권|도)/.test(t)) return true;
    var clean = t.replace(WEATHER_EXCLUDE_RE, ' ');
    if (/(?:^|[\s,.?!~"'()\[\]])비(?:가|는|를|도|와|야|요|올|오|온|옴|올까|오나|오니|올지|와서|왔|예보|소식)?(?=$|[\s,.?!~"'()\[\]])/.test(clean)) return true;
    if (/(?:^|[\s,.?!~"'()\[\]])눈(?:이|가|은|도|와|오|올|온|옴|올까|오나|오니|올지|와서|왔|예보|소식)?(?=$|[\s,.?!~"'()\[\]])/.test(clean)) return true;
    return false;
  }
  function findWeatherCity(text) {
    var t = String(text || '');
    var best = null;
    for (var i = 0; i < WEATHER_CITIES.length; i++) {
      var c = WEATHER_CITIES[i];
      if (t.indexOf(c.name) !== -1 && (!best || c.name.length > best.name.length)) best = c;
    }
    return best;
  }
  function weatherFocus(text) {
    var t = String(text || '');
    if (/(?:모레|모래)/.test(t)) return 'day3';
    if (/내일\s*(?:아침|오전|7\s*시|07\s*시|8\s*시|08\s*시)/.test(t)) return 'tomorrowMorning';
    if (/내일/.test(t)) return 'tomorrow';
    return 'all';
  }
  function weatherCodeText(code) {
    var c = Number(code);
    if (c === 0) return '맑음';
    if (c === 1) return '대체로 맑음';
    if (c === 2) return '구름 조금';
    if (c === 3) return '흐림';
    if (c === 45 || c === 48) return '안개';
    if (c === 51 || c === 53 || c === 55) return '이슬비';
    if (c === 56 || c === 57) return '어는 이슬비';
    if (c === 61) return '약한 비';
    if (c === 63) return '비';
    if (c === 65) return '강한 비';
    if (c === 66 || c === 67) return '어는 비';
    if (c === 71) return '약한 눈';
    if (c === 73) return '눈';
    if (c === 75) return '많은 눈';
    if (c === 77) return '눈 알갱이';
    if (c === 80 || c === 81 || c === 82) return '소나기';
    if (c === 85 || c === 86) return '눈 소나기';
    if (c === 95) return '뇌우';
    if (c === 96 || c === 99) return '뇌우(우박)';
    return '날씨 정보';
  }
  function tempText(v) {
    var n = Number(v);
    if (v === null || v === undefined || !isFinite(n)) return '-';
    n = Math.round(n * 10) / 10;
    return n + '°C';
  }
  function shortDateLabel(s) {
    var m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? (Number(m[1]) + '/' + Number(m[2])) : '';
  }
  function hourlyValueAt(hourly, dateStr, hour) {
    if (!hourly || !Array.isArray(hourly.time)) return null;
    var prefix = dateStr + 'T' + pad2(hour);
    var idx = -1;
    for (var i = 0; i < hourly.time.length; i++) {
      if (String(hourly.time[i]).slice(0, 13) === prefix) { idx = i; break; }
    }
    if (idx === -1) return null;
    var arr = hourly.temperature_2m;
    if (!arr || idx >= arr.length) return null;
    var v = Number(arr[idx]);
    return isFinite(v) ? v : null;
  }
  function buildWeatherReply(data, info, query) {
    var cur = data && data.current;
    var daily = data && data.daily;
    if (!cur || !daily || !Array.isArray(daily.time) || daily.time.length < 3) return null;
    var focus = weatherFocus(query);
    var tm = /^\d{4}-(\d{2})-(\d{2})T(\d{2})/.exec(String(cur.time || ''));
    var stamp = tm ? (Number(tm[1]) + '월 ' + Number(tm[2]) + '일 ' + Number(tm[3]) + '시') : '';
    var place = info && info.place ? info.place : '현재 위치';
    var lines = [];
    lines.push('📍 ' + place + ' · Open-Meteo 실제 관측·예보' + (stamp ? ' (' + stamp + ' 기준)' : ''));
    if (info && info.note) lines.push('ℹ️ ' + info.note);

    var feels = (cur.apparent_temperature !== undefined && cur.apparent_temperature !== null) ? ' · 체감 ' + tempText(cur.apparent_temperature) : '';
    lines.push('• 지금: ' + tempText(cur.temperature_2m) + ' · ' + weatherCodeText(cur.weather_code) + feels);

    var days = ['오늘', '내일', '모레'];
    for (var i = 0; i < 3; i++) {
      var seg = '• ' + days[i] + '(' + shortDateLabel(daily.time[i]) + '): 최고 ' + tempText(daily.temperature_2m_max && daily.temperature_2m_max[i]) + ' / 최저 ' + tempText(daily.temperature_2m_min && daily.temperature_2m_min[i]) + ' · ' + weatherCodeText(daily.weather_code && daily.weather_code[i]);
      var pp = daily.precipitation_probability_max ? Number(daily.precipitation_probability_max[i]) : NaN;
      if (isFinite(pp)) seg += ' · 강수확률 ' + Math.round(pp) + '%';
      if (i === 1) {
        var m = hourlyValueAt(data.hourly, daily.time[1], 7);
        if (m === null) m = hourlyValueAt(data.hourly, daily.time[1], 8);
        if (m !== null) seg += ' · 아침(7시) ' + tempText(m);
      }
      lines.push(seg);
    }
    if (focus === 'tomorrowMorning') {
      var m7 = hourlyValueAt(data.hourly, daily.time[1], 7);
      var m8 = hourlyValueAt(data.hourly, daily.time[1], 8);
      if (m7 !== null || m8 !== null) {
        lines.push('🌅 내일 아침은 ' + (m7 !== null ? '7시 ' + tempText(m7) : '') + (m7 !== null && m8 !== null ? ', ' : '') + (m8 !== null ? '8시 ' + tempText(m8) : '') + '이에요.');
      }
    }
    var wetDays = [];
    for (var d = 0; d < 3; d++) {
      var p = daily.precipitation_probability_max ? Number(daily.precipitation_probability_max[d]) : NaN;
      var code = Number(daily.weather_code && daily.weather_code[d]);
      var wet = (isFinite(p) && p >= 60) || (code >= 51 && code <= 67) || (code >= 71 && code <= 77) || (code >= 80 && code <= 86) || code >= 95;
      if (wet) wetDays.push(days[d]);
    }
    if (wetDays.length) lines.push('☔ ' + wetDays.join(', ') + '에는 비나 눈 소식이 있어요. 우산을 챙기면 좋겠어.');
    return lines.join('\n');
  }
  function fetchOpenMeteo(lat, lon) {
    var url = OPEN_METEO_API + '?latitude=' + encodeURIComponent(Number(lat).toFixed(4)) + '&longitude=' + encodeURIComponent(Number(lon).toFixed(4)) +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code' +
      '&hourly=temperature_2m,precipitation_probability' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=Asia%2FSeoul&forecast_days=3';
    return fetchWithTimeout(url, { method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store' }, WEATHER_TIMEOUT_MS).then(function (res) {
      if (!res || !res.ok) throw new Error('weather-http-' + (res ? res.status : 0));
      return res.json();
    });
  }
  function currentPosition(timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!navigator.geolocation) { reject(new Error('geo-unsupported')); return; }
      var done = false;
      var timer = setTimeout(function () { if (done) return; done = true; reject(new Error('geo-timeout')); }, timeoutMs + 600);
      try {
        navigator.geolocation.getCurrentPosition(function (pos) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          var c = pos && pos.coords;
          if (!c) { reject(new Error('geo-bad')); return; }
          saveGeoCache(c.latitude, c.longitude);
          resolve({ lat: c.latitude, lon: c.longitude });
        }, function (err) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          reject(new Error('geo-' + (err && err.code ? err.code : 'denied')));
        }, { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 600000 });
      } catch (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      }
    });
  }
  function resolveWeatherLocation(text) {
    var city = findWeatherCity(text);
    if (city) return Promise.resolve({ lat: city.lat, lon: city.lon, place: city.name, note: '' });
    return currentPosition(GEO_TIMEOUT_MS).then(function (p) {
      return { lat: p.lat, lon: p.lon, place: '현재 위치', note: '' };
    }, function () {
      var seoul = WEATHER_CITIES[0];
      return { lat: seoul.lat, lon: seoul.lon, place: '서울', note: '위치 권한이 없어서 서울 기준으로 조회했어.' };
    });
  }
  function answerWeather(query) {
    return resolveWeatherLocation(query).then(function (loc) {
      var key = loc.place + ':' + Number(loc.lat).toFixed(2) + ',' + Number(loc.lon).toFixed(2);
      var cached = state.weatherCache[key];
      var p;
      if (cached && (Date.now() - cached.ts) < WEATHER_CACHE_MS) {
        p = Promise.resolve(cached.data);
      } else {
        p = fetchOpenMeteo(loc.lat, loc.lon).then(function (data) {
          state.weatherCache[key] = { ts: Date.now(), data: data };
          return data;
        });
      }
      return p.then(function (data) {
        var reply = buildWeatherReply(data, loc, query);
        if (!reply) throw new Error('weather-empty');
        return { text: reply, source: 'weather' };
      });
    }).catch(function () {
      return { text: '해, 지금 날씨 정보를 가져오지 못했어. Open-Meteo 날씨 서버에 연결이 안 됐어. 잠시 뒤에 다시 물어봐 줄래? (인터넷 연결을 확인해 보면 좋아.)', source: 'weather', failed: true };
    });
  }

  /* ─────────────────── 내 위치(위도·경도) → /web-demo { lat, lon } 연동 ───────────────────
     · 페이지 로드·인사·타이핑만으로는 위치 권한을 절대 묻지 않는다(getCurrentPosition 자동 호출 0).
     · 사용자가 날씨 질문 등 직접 허용해서 얻은 좌표를 localStorage 에 캐시하고(최대 2시간),
       장소·길찾기·근처·날씨 질문이면 /web-demo 본문에 lat/lon 을 함께 보낸다(워커 OSRM 출발지).
     · 권한이 'granted'로 이미 허용된 브라우저에서만 짧게 조용히 새로 받고, 'prompt'/'unknown'이면
       캐시된 좌표만 쓴다 — 이 경로에서 권한 팝업을 띄우는 일은 없다. */
  var GEO_MESSAGE_TIMEOUT_MS = 2500;
  var GEO_CACHE_MAX_AGE_MS = 2 * 60 * 60 * 1000;
  var GEO_QUERY_RE = /(근처|주변|가까운|가까이|근방|인근|위치|주소|어떻게\s*가|어떻게\s*가요|가는\s*법|가는\s*길|가려면|길찾기|길\s*찾|경로|최단|대중교통|도보|걸어서|맛집|식당|음식점|카페|병원|약국|찜질방|사우나|한증막|목욕탕|주차장|호텔|모텔|마트|편의점|은행|정류장|지하철|전철|아파트|학교|공원|숙소|가게|상점|매장|날씨|기온|몇\s*도|온도|우산|강수|미세\s*먼지|초미세\s*먼지|weather)/;
  function validCoord(lat, lon) {
    var la = Number(lat), lo = Number(lon);
    return isFinite(la) && isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180;
  }
  function isGeoIntentQuery(text) { return GEO_QUERY_RE.test(String(text || '')); }
  function loadGeoCache() {
    var g = loadStore(STORE.geo, null);
    if (!g || typeof g !== 'object') return null;
    var lat = Number(g.lat), lon = Number(g.lon), ts = Number(g.ts);
    if (!validCoord(lat, lon) || !isFinite(ts)) return null;
    var age = Date.now() - ts;
    if (age < -60000 || age > GEO_CACHE_MAX_AGE_MS) return null;
    return { lat: lat, lon: lon, ts: ts };
  }
  function saveGeoCache(lat, lon) {
    if (!validCoord(lat, lon)) return;
    saveStore(STORE.geo, { lat: Math.round(Number(lat) * 1e5) / 1e5, lon: Math.round(Number(lon) * 1e5) / 1e5, ts: Date.now() });
  }
  /* Permissions API 는 팝업 없이 현재 권한 상태만 읽는다. 지원 안 하는 브라우저(Safari 등)는 'unknown'. */
  function geolocationPermissionState() {
    return new Promise(function (resolve) {
      var done = false;
      var finish = function (v) { if (done) return; done = true; resolve(v); };
      try {
        if (!navigator.permissions || typeof navigator.permissions.query !== 'function') { finish('unknown'); return; }
        var p = navigator.permissions.query({ name: 'geolocation' });
        if (!p || typeof p.then !== 'function') { finish('unknown'); return; }
        setTimeout(function () { finish('unknown'); }, 400);
        p.then(function (st) { finish(st && st.state ? st.state : 'unknown'); }, function () { finish('unknown'); });
      } catch (e) { finish('unknown'); }
    });
  }
  /** 장소·길찾기·근처·날씨 질문이면 함께 보낼 내 좌표 { lat, lon } — 없으면 null. */
  function resolveGeoForQuery(text) {
    if (!isGeoIntentQuery(text)) return Promise.resolve(null);
    var cached = loadGeoCache();
    return geolocationPermissionState().then(function (perm) {
      if (perm !== 'granted') return cached ? { lat: cached.lat, lon: cached.lon } : null;
      return currentPosition(GEO_MESSAGE_TIMEOUT_MS).then(function (p) {
        return { lat: p.lat, lon: p.lon };
      }, function () {
        return cached ? { lat: cached.lat, lon: cached.lon } : null;
      });
    });
  }

  /* ─────────────────── 원터치 위치 버튼 (#geoBtn) ───────────────────
     · 미허용 상태에서 탭하면 그때만 getCurrentPosition() 으로 권한을 요청한다(사용자 탭 = 유일한 권한 요청 경로).
       성공하면 STORE.geo 에 즉시 저장 + 토스트 + 버튼이 '📍 위치 ON' 으로 바뀐다.
     · 이미 캐시 좌표가 있으면 로드 시 바로 '📍 위치 ON' 표시(로드·인사·타이핑 시 getCurrentPosition 0 유지).
       ON 상태에서 탭하면 위치를 새로고침하고, 해제는 설정 패널의 '위치 연결 해제' 로 한다. */
  var GEO_BUTTON_TIMEOUT_MS = 12000;
  function geoButtonIsOn() { return !!loadGeoCache() || state.geoOn === true; }
  function updateGeoButton() {
    var on = geoButtonIsOn();
    var btn = $('geoBtn');
    if (btn) {
      btn.textContent = on ? '📍 위치 ON' : '📍 위치';
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('aria-label', on ? '내 위치 연결됨 — 탭하면 새로고침' : '내 위치 연결하기');
    }
    var note = $('geoNote');
    if (note) {
      note.textContent = loadGeoCache() ? '연결됨 — 길찾기·거리·날씨에 내 위치를 써요.' : (state.geoOn ? '연결됨' : '연결 안 됨 — 위치 버튼을 누르면 연결돼요.');
    }
  }
  function toggleGeoButton() {
    if (state.geoBusy) return;
    if (!navigator.geolocation) { showToast('이 브라우저는 위치를 지원하지 않아요.', 3200); return; }
    var wasOn = geoButtonIsOn();
    state.geoBusy = true;
    var btn = $('geoBtn');
    if (btn) btn.classList.add('is-busy');
    currentPosition(GEO_BUTTON_TIMEOUT_MS).then(function (p) {
      state.geoBusy = false;
      if (btn) btn.classList.remove('is-busy');
      saveGeoCache(p.lat, p.lon);
      state.geoOn = true;
      updateGeoButton();
      showToast(wasOn ? '위치를 새로고침했어요.' : '위치를 연결했어요! 이제 길찾기·거리·날씨를 알려 드릴게요.', 3600);
    }, function (err) {
      state.geoBusy = false;
      if (btn) btn.classList.remove('is-busy');
      var code = err && err.message;
      if (code === 'geo-1') showToast('위치 권한이 필요해요. 브라우저 설정에서 위치를 허용해 주세요.', 4200);
      else if (code === 'geo-2') showToast('지금은 위치를 찾을 수 없어요. 잠시 뒤 다시 시도해 주세요.', 3600);
      else if (code === 'geo-3' || code === 'geo-timeout') showToast('위치를 찾는 데 시간이 오래 걸려요. 다시 시도해 주세요.', 3600);
      else if (code === 'geo-unsupported') showToast('이 브라우저는 위치를 지원하지 않아요.', 3200);
      else showToast('위치를 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600);
    });
  }
  function clearGeoConnection() {
    removeStore(STORE.geo);
    state.geoOn = false;
    updateGeoButton();
    showToast('위치 연결을 해제했어요.', 2600);
  }

  /* ─────────────────────────── AI 연결 (NOVA MAX AI · Gemini · Groq) ─────────────────────────── */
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
    if (settings.provider === 'nova') return 'nova';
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
      '- 이모지는 꼭 필요할 때만 조금 써.\n' +
      '- 줏대 있는 팩트 답변: 사용자의 감정적 반발·압박·억지 주장·"그냥 맞다고 해" 같은 철회 요구만으로 검증된 사실이나 논리적 판단을 바꾸지 마. 그런 요청에는 "아니요, 지구는 둥글어."처럼 바른 사실을 차분하고 단호하게 말해.\n' +
      '- 민감하거나 논쟁적인 주제(성별·성정체성·정치·종교·역사 등)는 눈치 보며 피하거나 한쪽 구호만 반복하지 말고, 검증 가능한 사실(과학적·생물학적·법적 기준)과 관점(사회적·개인적 해석)을 명확히 나눠서 정직하고 차분하며 단호하게 답해.\n' +
      '- 어떤 주제에서도 비하·조롱·혐오·차별 표현 없이 중립적이고 정중한 태도를 지켜.\n' +
      '- 내 답에서 실제 오류가 확인되거나 정말 새로운 근거가 제시된 경우에만 근거를 밝히고 깔끔하게 정정해. 상대가 화를 내거나 우긴다는 이유만으로 정정하지 마.';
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

  /* NOVA MAX AI(/web-demo)에 보낼 최근 대화 기록 — 현재 보내는 메시지는 빼고 최대 8개 */
  function buildNovaHistory(currentText) {
    var src = [];
    for (var i = 0; i < chat.length; i++) {
      var m = chat[i];
      if (!m || typeof m.text !== 'string' || !m.text) continue;
      if (m.role === 'assistant' && (m.kind === 'care' || m.kind === 'welcome')) continue;
      if (isReported(m.id)) continue;
      if (i === chat.length - 1 && m.role === 'user' && m.text === currentText) continue;
      src.push(m);
    }
    src = src.slice(-8);
    var out = [];
    for (var j = 0; j < src.length; j++) {
      out.push({ role: src[j].role === 'user' ? 'user' : 'assistant', content: src[j].text });
    }
    return out;
  }

  function fetchWithTimeout(url, opts, ms) {
    return new Promise(function (resolve, reject) {
      var ctrl = null, timer = null, done = false;
      try {
        if (typeof AbortController !== 'undefined') { ctrl = new AbortController(); opts.signal = ctrl.signal; }
      } catch (e) {}
      timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('timeout'));
      }, ms || 25000);
      fetch(url, opts).then(function (res) {
        if (done) return;
        done = true; clearTimeout(timer); resolve(res);
      }, function (err) {
        if (done) return;
        done = true; clearTimeout(timer); reject(err);
      });
    });
  }

  /* ─────────────────────────── 링크 미리보기 (nova-max-api /link-preview) ───────────────────────────
     메시지에 http(s) URL이 있으면 첫 URL 1개를 서버에서 대신 읽어(제목·사이트명·설명) 카드로 보여 주고,
     /web-demo 로 보내는 메시지에 참고 정보를 함께 넘긴다. DOM은 textContent로만 만들고 링크는 http/https만 허용. */
  /* __LINK_PREVIEW_PURE_START__ */
  var LINK_PREVIEW_TIMEOUT_MS = 5000;
  var LINK_PREVIEW_MAX_URL = 2048;
  var WEB_DEMO_MAX_MESSAGE_CHARS = 500; /* 워커 /web-demo WEB_DEMO_MAX_INPUT_CHARS 와 동일 */
  var LINK_PREVIEW_TRAILING_PUNCT = /[.,!?;:'"`…。！？、｡]+$/;
  var LINK_PREVIEW_BRACKETS = [['(', ')'], ['[', ']'], ['{', '}'], ['（', '）'], ['【', '】'], ['「', '」'], ['『', '』']];

  function countChar(str, ch) {
    var n = 0;
    for (var i = 0; i < str.length; i++) if (str.charAt(i) === ch) n++;
    return n;
  }

  /** URL 끝에 붙은 문장 구두점과 짝이 안 맞는 닫는 괄호를 떼어 낸다. */
  function trimUrlTrailing(url) {
    var out = String(url || '');
    var prev;
    do {
      prev = out;
      out = out.replace(LINK_PREVIEW_TRAILING_PUNCT, '');
      var last = out.charAt(out.length - 1);
      for (var i = 0; i < LINK_PREVIEW_BRACKETS.length; i++) {
        var open = LINK_PREVIEW_BRACKETS[i][0], close = LINK_PREVIEW_BRACKETS[i][1];
        if (last === close && countChar(out, close) > countChar(out, open)) {
          out = out.slice(0, -1);
          break;
        }
      }
    } while (out !== prev);
    return out;
  }

  /** 안전한 http/https 절대 URL 문자열만 돌려준다. 아니면 ''. */
  function safeHttpUrl(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s || s.length > LINK_PREVIEW_MAX_URL) return '';
    try {
      var u = new URL(s);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      if (!u.hostname) return '';
      return u.href;
    } catch (e) { return ''; }
  }

  /** 메시지에서 첫 번째 http(s) URL 1개 추출(문장 끝 구두점·짝 안 맞는 닫는 괄호 제거). 없으면 null. */
  function extractFirstUrl(text) {
    var s = String(text == null ? '' : text);
    var m = /https?:\/\/[^\s<>"'`]+/i.exec(s);
    if (!m) return null;
    var url = trimUrlTrailing(m[0]);
    if (!safeHttpUrl(url)) return null;
    return url;
  }

  function cleanPreviewText(v, max) {
    var s = String(v == null ? '' : v);
    try { s = s.replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, ' '); } catch (e) {}
    s = s.replace(/\s+/g, ' ').trim();
    return s.slice(0, max);
  }

  /** /link-preview 응답 JSON → 표시·전송용 객체. ok!==true 거나 URL이 http(s)가 아니면 null. */
  function normalizeLinkPreview(data, fallbackUrl) {
    if (!data || data.ok !== true) return null;
    var url = safeHttpUrl(data.url) || safeHttpUrl(fallbackUrl);
    if (!url) return null;
    var hostname = cleanPreviewText(data.hostname, 80);
    if (!hostname) { try { hostname = new URL(url).hostname; } catch (e) { hostname = ''; } }
    return {
      status: 'ok',
      url: url,
      hostname: hostname,
      title: cleanPreviewText(data.title, 120) || hostname || url,
      description: cleanPreviewText(data.description, 280),
      siteName: cleanPreviewText(data.siteName, 60)
    };
  }

  /** /web-demo 에 함께 보낼 참고 블록 + 사용자 메시지. 워커 500자 제한에 맞춰 참고 블록을 줄인다(본문 우선). */
  function buildLinkPreviewMessage(text, preview) {
    var userText = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!preview || preview.status !== 'ok') return userText;
    var fields = {
      url: String(preview.url || ''),
      title: String(preview.title || ''),
      site: String(preview.siteName || preview.hostname || ''),
      desc: String(preview.description || '')
    };
    function compose(f) {
      var lines = ['사용자가 보낸 링크 미리보기 참고:', '- URL: ' + f.url];
      if (f.title) lines.push('- 제목: ' + f.title);
      if (f.site) lines.push('- 사이트: ' + f.site);
      if (f.desc) lines.push('- 설명: ' + f.desc);
      return lines.join('\n') + '\n\n' + userText;
    }
    var out = compose(fields);
    var order = ['desc', 'title', 'site', 'url'];
    for (var oi = 0; oi < order.length && out.length > WEB_DEMO_MAX_MESSAGE_CHARS; oi++) {
      var key = order[oi];
      var cur = fields[key];
      if (!cur) continue;
      var overflow = out.length - WEB_DEMO_MAX_MESSAGE_CHARS;
      var minLen = key === 'url' ? Math.min(cur.length, 24) : 0;
      fields[key] = cur.slice(0, Math.max(minLen, cur.length - overflow)).replace(/\s+$/, '');
      out = compose(fields);
    }
    if (out.length > WEB_DEMO_MAX_MESSAGE_CHARS) return userText;
    return out;
  }
  /* __LINK_PREVIEW_PURE_END__ */

  /* 메시지 글을 '글자 그대로' 조각과 '안전한 http(s) 링크' 조각으로 나눈다.
     말풍선은 innerHTML 없이 이 조각들로 DOM 노드를 만들어 렌더링한다(XSS 차단).
     · http/https 절대 URL 만 링크가 된다 — javascript: · data: · 상대경로 · ftp 는 글자 그대로 남는다.
     · 마크다운 [표시글](https://…) 은 표시글을 링크 이름으로, 일반 URL 은 URL 전체를 이름으로 쓴다.
     · URL 끝에 붙은 문장 구두점·짝 안 맞는 닫는 괄호는 링크에서 떼어 글자로 남긴다. */
  /* __LINK_SPLIT_PURE_START__ */
  function splitSafeLinks(raw) {
    var s = String(raw == null ? '' : raw);
    var out = [];
    if (!s) return out;
    var re = /\[([^\[\]\n]{1,120})\]\((https?:\/\/[^\s<>"'`]+)\)|https?:\/\/[^\s<>"'`]+/gi;
    var last = 0, m;
    while ((m = re.exec(s))) {
      var start = m.index, end = re.lastIndex, href = '', label = '';
      if (m[1] !== undefined && m[2] !== undefined) {
        href = safeHttpUrl(trimUrlTrailing(m[2]));
        label = m[1];
        if (!href) continue;
      } else {
        var trimmed = trimUrlTrailing(m[0]);
        href = safeHttpUrl(trimmed);
        if (!href) continue;
        end = start + trimmed.length;
        re.lastIndex = end;
        label = trimmed;
      }
      if (start > last) out.push({ type: 'text', text: s.slice(last, start) });
      out.push({ type: 'link', href: href, label: label });
      last = end;
    }
    if (last < s.length) out.push({ type: 'text', text: s.slice(last) });
    return out;
  }
  /* __LINK_SPLIT_PURE_END__ */

  function fetchLinkPreview(url) {
    var api = NOVA_API_BASE + '/link-preview?url=' + encodeURIComponent(url);
    return fetchWithTimeout(api, {
      method: 'GET', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    }, LINK_PREVIEW_TIMEOUT_MS).then(function (res) {
      if (!res.ok) throw new Error('link-http-' + res.status);
      return res.json();
    }).then(function (data) {
      var pv = normalizeLinkPreview(data, url);
      if (!pv) throw new Error('link-empty');
      return pv;
    });
  }

  /** 링크 미리보기 카드 DOM — innerHTML 금지, 모든 글자는 textContent, href는 http/https만. */
  function buildLinkPreviewNode(msg) {
    var raw = msg && msg.linkPreview;
    if (!raw || typeof raw !== 'object') return null;
    if (raw.status === 'loading') {
      var box = el('div', 'link-preview is-loading');
      box.appendChild(el('span', 'lp-state', '🔗 링크 미리보기를 불러오는 중…'));
      return box;
    }
    if (raw.status === 'error') {
      var errBox = el('div', 'link-preview is-error');
      errBox.appendChild(el('span', 'lp-state', '🔗 링크 미리보기를 불러오지 못했어'));
      return errBox;
    }
    if (raw.status !== 'ok') return null;
    /* 저장된 값(localStorage 포함)도 다시 검증한다 */
    var pv = normalizeLinkPreview({
      ok: true, url: raw.url, hostname: raw.hostname, title: raw.title,
      description: raw.description, siteName: raw.siteName
    }, raw.url);
    if (!pv) return null;
    var card = el('div', 'link-preview');
    var link = el('a', 'lp-link');
    link.href = pv.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer nofollow';
    var top = el('span', 'lp-top');
    top.appendChild(el('span', 'lp-badge', '링크 미리보기'));
    if (pv.siteName || pv.hostname) top.appendChild(el('span', 'lp-site', pv.siteName || pv.hostname));
    link.appendChild(top);
    link.appendChild(el('span', 'lp-title', pv.title));
    if (pv.hostname) link.appendChild(el('span', 'lp-host', pv.hostname));
    if (pv.description) link.appendChild(el('p', 'lp-desc', pv.description));
    card.appendChild(link);
    return card;
  }

  function findMessageNode(id) {
    if (!chatLog || !id) return null;
    var kids = chatLog.children;
    for (var i = 0; i < kids.length; i++) {
      if (kids[i] && kids[i].getAttribute && kids[i].getAttribute('data-id') === id) return kids[i];
    }
    return null;
  }

  function refreshLinkPreviewNode(msg) {
    var wrap = findMessageNode(msg && msg.id);
    if (!wrap) return;
    var old = wrap.querySelector ? wrap.querySelector('.link-preview') : null;
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var node = buildLinkPreviewNode(msg);
    if (node) wrap.appendChild(node);
    scrollChatBottom();
  }

  /* NOVA MAX AI 서버(nova-max-api) /web-demo — API 키는 브라우저 코드에 없다.
     geo 가 있으면 { message, history, lat, lon } 으로 보낸다(워커 v1.2.5+ 가 OSRM 길찾기 출발 좌표로 사용). */
  function callNova(text, history, geo) {
    var payload = { message: text, history: history || [] };
    if (geo && validCoord(geo.lat, geo.lon)) {
      payload.lat = Math.round(Number(geo.lat) * 1e5) / 1e5;
      payload.lon = Math.round(Number(geo.lon) * 1e5) / 1e5;
    }
    return fetchWithTimeout(NOVA_DEMO_API, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 25000).then(function (res) {
      if (res.status === 429) throw new Error('nova-429');
      if (!res.ok) throw new Error('nova-http-' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || data.ok !== true || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('nova-empty');
      return { text: data.reply.trim(), mood: data.mood || '', model: data.model || '' };
    });
  }

  /* 응답 mood → 기존 얼굴 표정(idle·listening·thinking·speaking)에만 안전하게 매핑 */
  var MOOD_FACE = {
    curious: 'thinking', think: 'thinking', thinking: 'thinking',
    happy: 'speaking', smile: 'speaking', excited: 'speaking', cheerful: 'speaking',
    sleepy: 'idle', sleep: 'idle', calm: 'idle', neutral: 'idle', sad: 'idle'
  };
  function applyMoodFace(mood) {
    var key = String(mood == null ? '' : mood).trim().toLowerCase();
    if (!key) return;
    if (!Object.prototype.hasOwnProperty.call(MOOD_FACE, key)) return;
    var next = MOOD_FACE[key];
    if (next && FACE_LABEL[next]) setFace(next);
  }

  function novaFallbackNote(err) {
    var code = String(err && err.message || '');
    if (code === 'nova-429') return '⚠️ 지금 NOVA MAX AI가 잠시 바빠서 기기 안 두뇌가 대신 답했어.';
    if (code === 'timeout') return '⚠️ NOVA MAX AI 응답이 늦어서 기기 안 두뇌가 대신 답했어.';
    return '⚠️ NOVA MAX AI에 연결하지 못해서 기기 안 두뇌가 대신 답했어.';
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
    var mood = (res && typeof res.mood === 'string') ? res.mood : '';
    if (res.blocked) return { text: text, source: 'ai', blocked: true, mood: mood };
    if (paradox) {
      var v = parseParadox(text);
      if (v) return { text: v.pro + '\n\n' + v.con + '\n\n' + v.verdict, views: v, source: 'ai', mood: mood };
    }
    return { text: text, source: 'ai', mood: mood };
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
    if (out.fallback) text = (out.fallbackNote || '⚠️ AI에 연결하지 못해서 기기 안 두뇌가 대신 답했어.') + '\n\n' + text;
    var msg = { id: newId(), role: 'assistant', text: text, ts: Date.now() };
    if (views) msg.views = views;
    chat.push(msg);
    persistChat();
    renderMessage(msg);
    scrollChatBottom();
    setSendBusy(false);
    if (out.mood) applyMoodFace(out.mood);
    var speech = views ? ('찬성. ' + views.pro + ' 반대. ' + views.con + ' 종합 판단. ' + views.verdict) : text;
    afterReplySay(speech, callAfterReply);
  }

  function runRespond(text, preview, paradox, prov, typing) {
    /* 실제 날씨 질문은 Open-Meteo 관측·예보로 바로 답한다 (AI가 '시뮬레이션'이라고 답하지 않게)
       링크 미리보기를 받아온 경우에는 링크 내용을 우선 이해하도록 AI로 보낸다. */
    if (securePage() && !paradox && !preview && isWeatherQuery(text)) {
      answerWeather(text).then(function (out) {
        removeTyping(typing);
        finishReply(out);
      });
      return;
    }

    if (prov === 'nova' && securePage()) {
      /* 오프라인 즉시 처리 명령(시간·계산·타이머·메모·3관점)은 먼저 로컬에서 답한다.
         링크 미리보기가 있으면 링크 내용을 이해해야 하므로 바로 AI로 보낸다. */
      var quick = preview ? null : offlineCommand(text);
      if (!quick && paradox && !preview) quick = offlineParadox(text);
      if (quick) {
        setTimeout(function () {
          removeTyping(typing);
          finishReply(quick);
        }, 220);
        return;
      }
      var novaMessage = preview ? buildLinkPreviewMessage(text, preview) : text;
      var novaHistory = buildNovaHistory(text);
      resolveGeoForQuery(text).then(function (geo) {
        return callNova(novaMessage, novaHistory, geo);
      }).then(function (res) {
        return normalizeAiResult(res, paradox);
      }).catch(function (err) {
        var o;
        try { o = offlineBrain(text); }
        catch (e) { o = null; }
        if (!o) o = { text: '앗, 답을 만들다가 문제가 생겼어. 다시 한 번 물어봐 줄래?', source: 'offline' };
        o.fallback = true;
        o.fallbackNote = novaFallbackNote(err);
        return o;
      }).then(function (out) {
        removeTyping(typing);
        finishReply(out);
      });
    } else if (prov !== 'offline' && securePage()) {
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

  function respond(text, userMsg) {
    setSendBusy(true);
    var typing = showTyping();
    setFace('thinking');
    var paradox = isParadox(text);
    var prov = activeProvider();
    var linkUrl = extractFirstUrl(text);

    if (linkUrl && userMsg) {
      /* 1) 먼저 '불러오는 중' 카드를 띄우고 2) /link-preview 호출(5초 타임아웃) 3) 성공/실패와 무관하게 대화 계속 */
      userMsg.linkPreview = { status: 'loading', url: linkUrl };
      refreshLinkPreviewNode(userMsg);
      fetchLinkPreview(linkUrl).then(function (pv) {
        userMsg.linkPreview = pv;
        persistChat();
        refreshLinkPreviewNode(userMsg);
        return pv;
      }, function () {
        userMsg.linkPreview = { status: 'error', url: linkUrl };
        persistChat();
        refreshLinkPreviewNode(userMsg);
        return null;
      }).then(function (pv) {
        runRespond(text, pv, paradox, prov, typing);
      });
      return;
    }
    runRespond(text, null, paradox, prov, typing);
  }

  function handleSend(raw) {
    var text = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (state.busy) { showToast('노바가 답하는 중이에요. 잠깐만요!'); return; }
    if (text.length > 1000) text = text.slice(0, 1000);

    /* 새 메시지를 보내면 이전 답변의 읽어 주기·알림음은 멈추고, 마이크도 즉시 강제로 끈다 */
    stopSpeaking();
    clearTimerAlert();
    forceStopMic();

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
      callAfterReply();
      return;
    }
    if (isUnsafe(text)) {
      var blockMsg = { id: newId(), role: 'assistant', kind: 'blocked', text: BLOCK_REPLY, ts: Date.now() };
      chat.push(blockMsg);
      persistChat();
      renderMessage(blockMsg);
      scrollChatBottom();
      setFace('idle');
      callAfterReply();
      return;
    }
    respond(text, userMsg);
  }

  /* ─────────────────────────── 신고 ─────────────────────────── */
  var reportModal, settingsModal;
  function openReport(id) {
    if (!reportModal || !reportModal.hidden) return;
    state.pendingReportId = id;
    if (state.callActive) endCall(true); else forceStopMic();
    rememberFocus('report');
    var first = reportModal.querySelector('input[name="reportReason"]');
    if (first) first.checked = true;
    reportModal.hidden = false;
    pushOverlayHistory();
    if (first) focusNode(first);
  }
  function closeReport() {
    state.pendingReportId = null;
    if (!reportModal || reportModal.hidden) return;
    reportModal.hidden = true;
    popOverlayHistory();
    restoreFocus('report');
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
    clearTimerAlert();
    renderTimer();
  }
  function clearTimerAlert() {
    if (state.timerAlertTimer) { clearTimeout(state.timerAlertTimer); state.timerAlertTimer = null; }
    stopAlarm();
  }

  /* 마이크(STT)가 열려 있으면 iOS·안드로이드 모두 오디오 세션이 통화(라디오) 모드로 내려간다.
     TTS·알림음 재생 전에 recognition을 핸들러까지 떼어 내고 abort()한다. */
  function abortRecognitionForAudio() {
    var active = !!(state.recognition || state.listening || state.micMode === 'rec' || state.mediaRecorder || state.mediaStream);
    forceStopMic();
    return active;
  }

  /* 마이크 완전 강제 종료 — SpeechRecognition·녹음(MediaRecorder)·MediaStream·20초 타이머를 모두 즉시 닫는다.
     마이크는 사용자가 마이크 버튼을 누를 때만 켜지고, 페이지 이탈·화면 가림·포커스 상실·모달·테마·탭 전환·전송 시 항상 끈다. */
  function forceStopMic() {
    /* 1) SpeechRecognition */
    var rec = state.recognition;
    state.recognition = null;
    state.listening = false;
    state.micFinal = '';
    if (rec) {
      try { rec.onresult = null; rec.onerror = null; rec.onend = null; } catch (e) {}
      try { rec.abort(); } catch (e) { try { rec.stop(); } catch (e2) {} }
    }
    /* 2) MediaRecorder + 스트림 + 타이머 (cancelRecorder 안에서 모두 처리·setMicLive(false)) */
    clearCallTimers();
    stopCallAudioGraph();
    cancelRecorder();
    if (state.face === 'listening') setFace('idle');
  }

  /* ─────────────────────────── 알림음 (WebAudio) ─────────────────────────── */
  /* 깨짐 방지: AudioContext 재사용 + latencyHint 'playback', 피크 0.18(클리핑 방지),
     선형 어택 + 지수 감쇠 + 0 끝맺음(팝/클릭 방지), sine만 사용, onended에서 노드 disconnect. */
  var ALARM_PEAK = 0.18;
  var ALARM_BEEPS = [0, 0.46, 0.92];
  function getAudioCtx() {
    if (state.audioCtx) return state.audioCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { state.audioCtx = new AC({ latencyHint: 'playback' }); }
    catch (e) {
      try { state.audioCtx = new AC(); } catch (e2) { state.audioCtx = null; }
    }
    return state.audioCtx;
  }
  function unlockAudio() {
    var ctx = getAudioCtx();
    if (!ctx) return;
    try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (e) {}
  }

  /* ── 아이폰(iOS Safari · PWA) 오디오 잠금 해제 ──
     iOS 는 사용자 제스처 밖에서 시작한 오디오(setTimeout 뒤 speechSynthesis·fetch 뒤 Audio.play)를 막는다.
     1) 0.01초 무음 WAV 를 공용 <audio> 로 재생했다가 바로 멈춰서 이 요소를 '열어 둔다'.
     2) 빈 발화를 가볍게 한 번 재생해 speechSynthesis 를 깨운다.
     3) 기존 WebAudio(AudioContext) 도 함께 resume 한다. */
  var SILENT_WAV_DATA_URL = 'data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

  function getSharedAudio() {
    if (state.sharedAudio) return state.sharedAudio;
    var a = null;
    try {
      a = new Audio();
      a.preload = 'auto';
      a.playsInline = true;
      try { a.setAttribute('playsinline', ''); a.setAttribute('webkit-playsinline', ''); } catch (e) {}
    } catch (e2) { a = null; }
    state.sharedAudio = a;
    return a;
  }
  function primeSpeechSynthesis() {
    if (state.ttsUnlocked || !canSpeak()) return;
    try {
      var synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) return;
      var u = new SpeechSynthesisUtterance(' ');
      u.lang = 'ko-KR';
      u.volume = 0;
      u.rate = 1;
      state.ttsUnlocked = true;
      synth.speak(u);
    } catch (e) {}
  }
  function unlockPlayback() {
    var a = getSharedAudio();
    if (a && !state.audioUnlocked) {
      try {
        a.src = SILENT_WAV_DATA_URL;
        var p = a.play();
        state.audioUnlocked = true;
        if (p && typeof p.then === 'function') {
          p.then(function () {
            try { if (!state.serverAudio) { a.pause(); a.currentTime = 0; } } catch (e) {}
          }, function () {});
        }
      } catch (e) {}
    }
    primeSpeechSynthesis();
    unlockAudio();
  }
  function stopAlarm() {
    state.alarmToken++;
    if (state.alarmTimer) { clearTimeout(state.alarmTimer); state.alarmTimer = null; }
    var nodes = state.alarmNodes || [];
    state.alarmNodes = null;
    state.alarmActive = false;
    for (var i = 0; i < nodes.length; i++) {
      try { if (nodes[i].stop) nodes[i].stop(0); } catch (e) {}
      try { if (nodes[i].disconnect) nodes[i].disconnect(); } catch (e) {}
    }
  }
  function playAlarm(onEnd) {
    var ctx = getAudioCtx();
    if (!ctx) { if (onEnd) { try { onEnd(); } catch (e) {} } return; }
    stopAlarm();
    var token = state.alarmToken;
    var finished = false;
    var finish = function () {
      if (finished) return;
      finished = true;
      if (state.alarmTimer) { clearTimeout(state.alarmTimer); state.alarmTimer = null; }
      if (state.alarmToken !== token) return;
      state.alarmActive = false;
      if (onEnd) { try { onEnd(); } catch (e) {} }
    };
    var start = function () {
      if (state.alarmToken !== token) return;
      try {
        var t0 = ctx.currentTime + 0.06;
        var nodes = [];
        var lastOsc = null;
        for (var i = 0; i < ALARM_BEEPS.length; i++) {
          var s = t0 + ALARM_BEEPS[i];
          var o = ctx.createOscillator();
          var g = ctx.createGain();
          o.type = 'sine';
          try { o.frequency.setValueAtTime(880, s); } catch (e1) { o.frequency.value = 880; }
          g.gain.setValueAtTime(0, s);
          g.gain.linearRampToValueAtTime(ALARM_PEAK, s + 0.035);
          g.gain.exponentialRampToValueAtTime(0.0001, s + 0.33);
          g.gain.linearRampToValueAtTime(0, s + 0.38);
          o.connect(g);
          g.connect(ctx.destination);
          o.start(s);
          o.stop(s + 0.4);
          nodes.push(o); nodes.push(g);
          lastOsc = o;
        }
        state.alarmNodes = nodes;
        state.alarmActive = true;
        lastOsc.onended = function () {
          if (state.alarmToken !== token) return;
          var list = state.alarmNodes || [];
          state.alarmNodes = null;
          for (var k = 0; k < list.length; k++) {
            try { if (list[k].disconnect) list[k].disconnect(); } catch (e) {}
          }
          finish();
        };
        state.alarmTimer = setTimeout(finish, 1900);
      } catch (e) { finish(); }
    };
    if (ctx.state === 'suspended' && ctx.resume) {
      var resumed = false;
      var go = function () { if (resumed) return; resumed = true; start(); };
      try {
        var p = ctx.resume();
        if (p && p.then) p.then(go, go); else go();
      } catch (e) { go(); }
      setTimeout(go, 350);
    } else {
      start();
    }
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
    showToast('⏰ 타이머가 끝났어요!', 5000);
    try { if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } catch (e) {}

    /* 이전 TTS·예약 알림을 정리하고, 마이크가 열려 있으면 먼저 끊은 뒤 120ms 기다렸다가 알림음 → TTS 순서로 재생 */
    stopSpeaking(true);
    clearTimerAlert();
    var speakAfterAlarm = settings.tts;
    setFace('speaking');
    var hadMic = abortRecognitionForAudio();
    var delay = hadMic ? TTS_STT_SILENCE_MS : 0;
    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      if (state.face === 'speaking') setFace('idle');
    };
    state.timerAlertTimer = setTimeout(function () {
      state.timerAlertTimer = null;
      playAlarm(function () {
        if (!speakAfterAlarm) { finish(); return; }
        var spoke = false;
        var guard = setTimeout(function () { if (!spoke) { spoke = true; finish(); } }, 12000);
        speakText('타이머가 끝났어요!', function () {
          if (spoke) return;
          spoke = true;
          clearTimeout(guard);
          finish();
        });
      });
    }, delay);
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
    badge.textContent = p === 'nova' ? 'NOVA MAX AI 연결됨' : p === 'gemini' ? 'Gemini 연결됨' : p === 'groq' ? 'Groq 연결됨' : '오프라인 두뇌';
  }
  function updateTtsBtn() {
    var btn = $('ttsToggle');
    if (!btn) return;
    btn.setAttribute('aria-pressed', settings.tts ? 'true' : 'false');
    btn.setAttribute('data-tts', settings.tts ? 'on' : 'off');
    btn.setAttribute('aria-label', settings.tts ? '읽어 주기 끄기' : '읽어 주기 켜기');
  }
  function updateKeyMasks() {
    var gm = $('geminiMask'), rm = $('groqMask'), pm = $('providerMask');
    if (gm) gm.textContent = settings.geminiKey ? ('저장된 키: ' + maskKey(settings.geminiKey)) : '저장된 키 없음';
    if (rm) rm.textContent = settings.groqKey ? ('저장된 키: ' + maskKey(settings.groqKey)) : '저장된 키 없음';
    if (pm) {
      var p = activeProvider();
      pm.textContent = p === 'nova' ? 'NOVA MAX AI (키 없이 바로)' : p === 'gemini' ? 'Google Gemini 사용 중' : p === 'groq' ? 'Groq 사용 중' : '오프라인 두뇌만 사용 중';
    }
  }
  function openSettings() {
    if (!settingsModal || !settingsModal.hidden) return;
    if (state.callActive) endCall(true); else forceStopMic();
    rememberFocus('settings');
    $('providerSelect').value = settings.provider;
    $('geminiKey').value = settings.geminiKey;
    $('geminiModel').value = settings.geminiModel;
    $('groqKey').value = settings.groqKey;
    $('groqModel').value = settings.groqModel;
    updateKeyMasks();
    updateThemeUi();
    updateGeoButton();
    settingsModal.hidden = false;
    pushOverlayHistory();
    focusNode($('providerSelect'));
  }
  function closeSettings() {
    if (!settingsModal || settingsModal.hidden) return;
    settingsModal.hidden = true;
    popOverlayHistory();
    restoreFocus('settings');
  }
  function saveSettings() {
    var prov = $('providerSelect').value;
    if (prov !== 'nova' && prov !== 'offline' && prov !== 'gemini' && prov !== 'groq') prov = 'nova';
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
    if ((prov === 'gemini' || prov === 'groq') && settings.provider === 'offline') showToast('키가 비어 있어서 오프라인 두뇌로 동작할게요.');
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
    removeStore(STORE.geo);
    state.geoOn = false;
    memoryStore = {};
    settings = defaultSettings();
    chat = [defaultWelcome()];
    memos = [];
    reportedIds = [];
    state.timer = null;
    applyTheme(settings.theme);
    if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }
    stopSpeaking(true);
    clearTimerAlert();
    if (chatLog) renderAllChat();
    renderMemos();
    renderTimer();
    updateProviderUi();
    updateTtsBtn();
    updateKeyMasks();
    updateGeoButton();
    $('geminiKey').value = '';
    $('groqKey').value = '';
    closeSettings();
    var cm = $('consentModal');
    if (cm) cm.hidden = false;
    showToast('이 기기의 데이터를 모두 지웠어요.');
  }

  /* ─────────────────────────── 음성 인식 ───────────────────────────
     1) SpeechRecognition(webkitSpeechRecognition) — 안드로이드 Chrome·데스크톱
     2) MediaRecorder 녹음 → POST https://nova-max-api.fingko.workers.dev/stt — iOS Safari·홈 화면 PWA 등
        (요청: raw audio/* 본문 + ?language=ko, 응답: {ok, text, provider, model, elapsed_ms})
     녹음 중 마이크 버튼을 다시 누르면 정지 후 업로드해 자동 전송한다. 최대 20초, 트랙은 항상 stop() 한다. */
  var STT_MAX_REC_MS = 20000;
  var STT_MAX_BYTES = 5 * 1024 * 1024;
  var STT_MIN_BYTES = 800;
  /* 무음 녹음 업로드 차단: 녹음 중 Analyser 로 잰 최대 RMS 가 이 값 미만이면 "말소리가 없었다" 로 보고 /stt 호출을 생략한다.
     (Analyser 가 없거나 실패한 기기는 기존처럼 /stt 로 보낸다.) */
  var STT_SILENT_RMS = 0.008;
  var STT_METER_INTERVAL_MS = 100;

  function isStandalonePWA() {
    try {
      if (window.navigator.standalone === true) return true;
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    } catch (e) {}
    return false;
  }
  function canRecordAudio() {
    return !!(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' && window.MediaRecorder);
  }
  /* iOS Safari 는 audio/mp4 우선, 그다음 webm 계열 */
  function pickRecorderMime() {
    if (!window.MediaRecorder || typeof window.MediaRecorder.isTypeSupported !== 'function') return '';
    var list = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
    for (var i = 0; i < list.length; i++) {
      try { if (window.MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) {}
    }
    return '';
  }
  function sttContentType(blobType) {
    var t = String(blobType || '').toLowerCase();
    if (t.indexOf('mp4') !== -1 || t.indexOf('m4a') !== -1 || t.indexOf('aac') !== -1) return 'audio/mp4';
    if (t.indexOf('webm') !== -1) return 'audio/webm';
    if (t.indexOf('ogg') !== -1 || t.indexOf('opus') !== -1) return 'audio/ogg';
    if (t.indexOf('mpeg') !== -1 || t.indexOf('mp3') !== -1) return 'audio/mpeg';
    if (t.indexOf('wav') !== -1) return 'audio/wav';
    return 'audio/mp4';
  }
  /* ── Whisper 무음/잡음 환각 필터 ──
     Whisper 가 무음·잡음에서 혼자 뱉는 방송/유튜브 문구('고맙습니다', '시청해 주셔서 감사합니다' 등)를
     공백·구두점을 뺀 전체 문장 일치로만 걸러 빈 문자열로 만든다.
     '고맙습니다 오늘 날씨'처럼 다른 내용이 붙은 정상 발화는 통과시킨다. */
  /* __STT_FILTER_PURE_START__ */
  var STT_HALLUCINATION_EXACT = [
    '고맙습니다', '감사합니다', '감사합니다감사합니다', '고맙습니다고맙습니다',
    '시청해주셔서감사합니다', '시청해주셔서감사해요', '시청해주셔서고맙습니다', '시청해주셔서감사',
    '구독과좋아요', '구독좋아요', '좋아요와구독', '좋아요구독', '구독과좋아요를부탁드립니다',
    '시청해주셔서감사합니다구독과좋아요', '구독과좋아요부탁드립니다',
    '다음영상에서만나요', '다음시간에만나요', '다음에또만나요', '다음영상에서봐요',
    '수고하셨습니다', '수고하셨습니다여러분', '수고많으셨습니다',
    '이시각세계였습니다', '이시각세계뉴스였습니다', '이시각뉴스였습니다',
    '뉴스입니다', '자막제공', '자막제공합니다', '자막제공해드립니다', '한글자막제공', '한국어자막제공',
    'mbc뉴스', 'kbs뉴스', 'sbs뉴스', 'jtbc뉴스', 'mbn뉴스', 'ytn뉴스', 'tv조선뉴스', '채널a뉴스', '연합뉴스',
    'mbc뉴스입니다', 'kbs뉴스입니다', 'sbs뉴스입니다', 'jtbc뉴스입니다',
    '광고를건너뛰십시오', '광고후계속됩니다',
    '김성현입니다', '이덕영입니다', '김민지입니다'
  ];
  var STT_HALLUCINATION_PATTERNS = [
    /^시청해주셔서(감사합니다|감사해요|고맙습니다|감사)$/,
    /^(끝까지)?(시청해주셔서|시청해|봐주셔서|들어주셔서)(감사합니다|감사해요|고맙습니다|감사)$/,
    /^(감사합니다|고맙습니다)(여러분|시청자여러분)?$/,
    /^수고하셨습니다(여러분)?$/,
    /^(구독과좋아요|구독좋아요|좋아요와구독|좋아요구독|구독과알림설정|알림설정과구독|구독좋아요알림설정|구독과좋아요알림설정)(를|이)?(부탁드립니다|부탁해요|눌러주세요|해주세요|눌러주시면감사하겠습니다)?$/,
    /^(구독|좋아요|알림설정)(와|과|하고|및)?(구독|좋아요|알림설정)+(을|를)?(부탁드립니다|부탁해요|부탁합니다|눌러주세요|해주세요|잊지마세요|추천해주세요)?$/,
    /^(구독|좋아요|알림설정)(을|를)?(부탁드립니다|부탁해요|부탁합니다|눌러주세요|눌러주시면감사하겠습니다|해주세요|잊지마세요)$/,
    /^(구독|알림설정|시청해주셔서)$/,
    /^다음(영상|시간|에피소드|화)에서(만나요|봐요|뵈요)$/,
    /^이시각(세계|뉴스)(였습니다|입니다)$/,
    /^(mbc|kbs|sbs|jtbc|mbn|tv조선|채널a|연합뉴스|연합|ytn|obs)뉴스(입니다|였습니다)?$/,
    /* 방송사 뉴스 앵커/기자 클로징 — 'MBC 뉴스 김성현입니다', 'KBS 뉴스 이민호입니다' 같은 패턴만 차단.
       '오늘 MBC 뉴스 봤어'·'MBC 뉴스에서 뭐 나왔어?' 처럼 서술·질문이 섞인 정상 발화는 통과. */
    /^(mbc|kbs|sbs|jtbc|ytn|tv조선|mbn|채널a|연합뉴스|연합|obs)뉴스[가-힣]{0,6}(입니다|였습니다)$/,
    /^뉴스[가-힣]{2,5}(입니다|였습니다)$/,
    /^(이덕영|김성현|김민지|박[가-힣]{2}|이[가-힣]{2})입니다$/,
    /^[가-힣]{2,4}(기자|앵커)(입니다|였습니다)$/,
    /^(한국어|한글|영어)?자막(제공|제공합니다|제공해드립니다|제공해요|달아주세요|부탁드립니다|있습니다|입니다)?$/,
    /^(뉴스입니다|자막제공)$/
  ];
  function compactSttText(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[^0-9a-z가-힣ㄱ-ㅎㅏ-ㅣ]/g, '');
  }
  function isSttHallucination(s) {
    var c = compactSttText(s);
    if (!c) return false;
    if (STT_HALLUCINATION_EXACT.indexOf(c) !== -1) return true;
    for (var i = 0; i < STT_HALLUCINATION_PATTERNS.length; i++) {
      if (STT_HALLUCINATION_PATTERNS[i].test(c)) return true;
    }
    return false;
  }
  function normalizeSttText(raw) {
    var s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    s = s.replace(/^[.\s…·,]+/, '').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim();
    if (!s || /^[.…!?,~]+$/.test(s)) return '';
    /* Whisper 무음/잡음 단독 환각은 '' → 호출부에서 "소리가 잘 안 들렸어요" 토스트(자동 전송 차단) */
    if (isSttHallucination(s)) return '';
    return s.slice(0, 1000);
  }
  /* __STT_FILTER_PURE_END__ */
  function sttErrorMessage(status, error) {
    if (status === 429 || error === 'rate_limited' || error === 'groq_rate_limited') return '음성 인식 요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.';
    if (error === 'too_large') return '녹음이 너무 길어요. 짧게 말해 주세요.';
    if (error === 'audio_required' || error === 'groq_bad_audio') return '녹음한 소리가 잘 안 들렸어요. 한 번 더 말해 볼래요?';
    if (status === 503 || error === 'stt_unavailable' || error === 'groq_auth_failed') return '지금은 음성 인식 서버를 쓸 수 없어요. 키보드로 입력해 주세요.';
    return '음성 인식을 쓰지 못했어요. 잠시 뒤 다시 시도해 주세요.';
  }
  function setMicLive(live, mode) {
    var micBtn = $('micBtn');
    if (micBtn) {
      micBtn.classList.toggle('is-live', !!live);
      micBtn.setAttribute('aria-pressed', live ? 'true' : 'false');
      micBtn.setAttribute('aria-label', live ? '음성 입력 끝내기' : '음성으로 말하기');
    }
    /* 마이크가 켜져 있을 때만 보이는 빨간 표시·문구 */
    var bar = $('micLive');
    if (bar) {
      bar.hidden = !live;
      if (live) {
        var isRec = mode === 'rec' || state.micMode === 'rec';
        bar.textContent = isRec ? '🔴 녹음 중… 마이크 켜짐 (다시 누르면 끝)' : '🔴 듣는 중… 마이크 켜짐 (다시 누르면 끝)';
      }
    }
    var micForm = $('chatForm');
    if (micForm) micForm.classList.toggle('is-mic-live', !!live);
  }
  function stopMediaStream() {
    var st = state.mediaStream;
    state.mediaStream = null;
    if (!st) return;
    try {
      var tracks = st.getTracks ? st.getTracks() : [];
      for (var i = 0; i < tracks.length; i++) { try { tracks[i].stop(); } catch (e) {} }
    } catch (e) {}
  }
  function clearRecTimer() {
    if (state.recTimer) { clearTimeout(state.recTimer); state.recTimer = null; }
  }
  /* 녹음 음량 계측(무음 환각 차단) — 통화 모드의 callAudioCtx 와 별도로 단일 녹음 전용 AudioContext 를 쓴다.
     iOS 는 사용자 탭 제스처 안에서 만들어 resume 해야 analyser 가 소리를 읽는다. */
  function ensureRecAudioCtx() {
    if (!state.recAudioCtx) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) state.recAudioCtx = new AC();
      } catch (e) { state.recAudioCtx = null; }
    }
    var ctx = state.recAudioCtx;
    if (ctx) { try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (e) {} }
    return ctx;
  }
  function sampleRecLevel() {
    var an = state.recAnalyser, buf = state.recMeterBuf;
    if (!an || !buf) return;
    try {
      an.getByteTimeDomainData(buf);
      var sum = 0;
      for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
      var rms = Math.sqrt(sum / buf.length);
      if (rms > state.recMaxRms) state.recMaxRms = rms;
    } catch (e) {}
  }
  function startRecMeter(stream) {
    state.recMeterActive = false;
    state.recMaxRms = 0;
    try {
      var actx = ensureRecAudioCtx();
      if (!actx || !actx.createAnalyser || !actx.createMediaStreamSource) return;
      var src = actx.createMediaStreamSource(stream);
      var an = actx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      state.recStreamSource = src;
      state.recAnalyser = an;
      state.recMeterBuf = new Uint8Array(an.fftSize);
      state.recMeterActive = true;
      sampleRecLevel();
      state.recMeterTimer = setInterval(sampleRecLevel, STT_METER_INTERVAL_MS);
    } catch (e) {
      state.recMeterActive = false;
      state.recAnalyser = null;
      state.recMeterBuf = null;
      state.recStreamSource = null;
    }
  }
  function stopRecMeter() {
    if (state.recMeterTimer) { clearInterval(state.recMeterTimer); state.recMeterTimer = null; }
    try { if (state.recStreamSource && state.recStreamSource.disconnect) state.recStreamSource.disconnect(); } catch (e) {}
    state.recStreamSource = null;
    state.recAnalyser = null;
    state.recMeterBuf = null;
    var ctx = state.recAudioCtx;
    if (ctx && !state.callActive) { try { if (ctx.state === 'running' && ctx.suspend) ctx.suspend(); } catch (e) {} }
  }
  /* 녹음 취소(업로드 안 함) — TTS·알림음 재생 전, 페이지 이탈 시에도 마이크를 닫는다 */
  function cancelRecorder() {
    state.recDoUpload = false;
    state.micSession = (state.micSession || 0) + 1;  /* 진행 중인 getUserMedia 응답도 무효화 */
    clearRecTimer();
    stopRecMeter();
    state.recMeterActive = false;
    state.recMaxRms = 0;
    var rec = state.mediaRecorder;
    state.mediaRecorder = null;
    state.recChunks = [];
    state.recMime = '';
    if (rec) {
      try { rec.onstop = null; rec.ondataavailable = null; rec.onerror = null; } catch (e) {}
      try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {}
    }
    stopMediaStream();
    if (state.micMode === 'rec') state.micMode = '';
    setMicLive(false);
    if (state.face === 'listening') setFace('idle');
  }
  function stopRecorder(upload) {
    state.recDoUpload = upload !== false;
    clearRecTimer();
    sampleRecLevel();
    var rec = state.mediaRecorder;
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); return; } catch (e) {}
    }
    if (rec) handleRecorderStop(rec);
    else cancelRecorder();
  }
  function handleRecorderStop(rec) {
    if (state.mediaRecorder !== rec) return; /* 이미 취소됨 */
    sampleRecLevel();
    var upload = state.recDoUpload !== false;
    var meterOK = state.recMeterActive === true;
    var maxRms = state.recMaxRms;
    state.recMeterActive = false;
    state.recMaxRms = 0;
    stopRecMeter();
    var chunks = state.recChunks || [];
    var mime = state.recMime || (rec && rec.mimeType) || 'audio/mp4';
    state.mediaRecorder = null;
    state.recChunks = [];
    state.recMime = '';
    state.micMode = '';
    clearRecTimer();
    stopMediaStream();
    setMicLive(false);
    if (state.face === 'listening') setFace('idle');
    if (!upload) return;
    /* 무음 녹음은 /stt 로 보내지 않는다 — Whisper 가 무음에서 방송·유튜브 문구를 지어내지 못하게 원천 차단 */
    if (meterOK && maxRms < STT_SILENT_RMS) { showToast('소리가 잘 안 들렸어요. 한 번 더 말해 볼래요?', 3400); return; }
    var blob = null;
    try { blob = new Blob(chunks, { type: mime }); } catch (e) { blob = null; }
    if (!blob || blob.size < STT_MIN_BYTES) { showToast('소리가 잘 안 들렸어요. 한 번 더 말해 볼래요?', 3400); return; }
    if (blob.size > STT_MAX_BYTES) { showToast('녹음이 너무 길어요. 20초 안으로 다시 말해 주세요.', 3400); return; }
    uploadStt(blob);
  }
  function startRecorder() {
    if (!canRecordAudio()) {
      showToast('이 브라우저는 마이크 녹음을 지원하지 않아요. 키보드로 입력해 주세요.', 3600);
      return;
    }
    stopSpeaking();
    clearTimerAlert();
    state.micMode = 'rec';
    state.recDoUpload = true;
    state.micSession = (state.micSession || 0) + 1;
    var session = state.micSession;
    state.recChunks = [];
    setMicLive(true, 'rec');
    setFace('listening');
    showToast('말씀해 주세요. 다 말하면 마이크를 다시 눌러 주세요.', 2800);
    /* iOS: 탭 제스처 안에서 AudioContext 를 만들고 깨워 둔다(무음 계측용 Analyser) */
    ensureRecAudioCtx();

    var ask = function (constraints) { return navigator.mediaDevices.getUserMedia(constraints); };
    var req;
    try { req = ask({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { req = Promise.reject(e); }
    req.catch(function () { return ask({ audio: true }); }).then(function (stream) {
      /* 그 사이 취소·강제 종료·새 녹음이 시작됐으면 늦게 도착한 스트림을 즉시 닫는다 */
      if (session !== state.micSession || state.micMode !== 'rec' || !state.recDoUpload) {
        try { var tr = stream.getTracks(); for (var t = 0; t < tr.length; t++) tr[t].stop(); } catch (e) {}
        return;
      }
      state.mediaStream = stream;
      var rec = null;
      var mime = pickRecorderMime();
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
      catch (e1) { try { rec = new MediaRecorder(stream); } catch (e2) { rec = null; } }
      if (!rec) { cancelRecorder(); showToast('녹음을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600); return; }
      state.mediaRecorder = rec;
      state.recMime = mime || rec.mimeType || 'audio/mp4';
      rec.ondataavailable = function (ev) {
        if (ev && ev.data && ev.data.size > 0 && state.mediaRecorder === rec) state.recChunks.push(ev.data);
      };
      rec.onerror = function () {
        if (state.mediaRecorder !== rec) return;
        cancelRecorder();
        showToast('녹음 중에 문제가 생겼어요. 다시 한 번 시도해 주세요.', 3600);
      };
      rec.onstop = function () { handleRecorderStop(rec); };
      try { rec.start(); }
      catch (e) { cancelRecorder(); showToast('녹음을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600); return; }
      /* 녹음 중 WebAudio Analyser 로 최대 음량(RMS)을 추적 — 무음이면 /stt 업로드 생략 */
      startRecMeter(stream);
      clearRecTimer();
      state.recTimer = setTimeout(function () {
        state.recTimer = null;
        if (state.mediaRecorder === rec && rec.state !== 'inactive') stopRecorder(true);
      }, STT_MAX_REC_MS);
    }, function (err) {
      state.micMode = '';
      state.recDoUpload = false;
      stopRecMeter();
      state.recMeterActive = false;
      state.recMaxRms = 0;
      setMicLive(false);
      if (state.face === 'listening') setFace('idle');
      var name = err && err.name ? String(err.name) : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') showToast('마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.', 4200);
      else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') showToast('마이크를 찾지 못했어요. 기기에 마이크가 있는지 확인해 주세요.', 3600);
      else if (name === 'NotReadableError') showToast('마이크를 다른 앱이 쓰고 있어요. 잠시 뒤 다시 시도해 주세요.', 3600);
      else showToast('마이크를 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600);
    });
  }
  function uploadStt(blob) {
    if (state.sttBusy) { showToast('아직 앞의 말을 글로 바꾸는 중이에요.'); if (state.callActive) scheduleCallNextListen(400); return; }
    if (state.busy) { showToast('노바가 답하는 중이에요. 잠깐만요!'); if (state.callActive) scheduleCallNextListen(400); return; }
    state.sttBusy = true;
    setFace('thinking');
    showToast('말씀을 글로 바꾸는 중이에요…', 4000);
    return fetchWithTimeout(NOVA_STT_API + '?language=ko', {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': sttContentType(blob.type) },
      body: blob
    }, 30000).then(function (res) {
      return res.json().then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      }, function () {
        return { status: res.status, ok: res.ok, data: null };
      });
    }).then(function (r) {
      state.sttBusy = false;
      if (state.face === 'thinking') setFace('idle');
      if (r.ok && r.data && r.data.ok === true) {
        /* Whisper 무음 환각 필터(통화 모드에도 동일 적용) */
        var said = normalizeSttText(r.data.text);
        if (!said) {
          if (!state.callActive) showToast('소리가 잘 안 들렸어요. 한 번 더 말해 볼래요?', 3400);
          if (state.callActive) scheduleCallNextListen(CALL_IDLE_RESTART_MS);
          return;
        }
        if (chatInput) chatInput.value = '';
        /* 통화 모드에서는 callSendTurn 안의 에코 가드(방금 노바가 한 말·짧은 발화·중복)를 거친다 */
        if (state.callActive) callSendTurn(said); else handleSend(said);
        return;
      }
      showToast(sttErrorMessage(r.status, r.data && r.data.error), 4200);
      if (state.callActive) scheduleCallNextListen(400);
    }, function (err) {
      state.sttBusy = false;
      if (state.face === 'thinking') setFace('idle');
      var code = err && err.message;
      if (code === 'timeout') showToast('음성을 글로 바꾸는 데 시간이 너무 오래 걸려요. 다시 시도해 주세요.', 4000);
      else showToast('음성 인식 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', 4000);
      if (state.callActive) scheduleCallNextListen(400);
    });
  }

  /* ─────────────────────────── 실시간 통화 모드 ───────────────────────────
     사용자가 통화 버튼/마이크 버튼을 명시적으로 한 번 탭했을 때만 시작한다(그 전에는 마이크 완전 OFF).
     듣기(STT) → 1.5초 조용하면 자동 전송 → /web-demo 응답 → /tts(또는 speechSynthesis) 재생 →
     재생이 끝나면 자동으로 다시 듣기(연속 대화 루프). 같은 버튼 다시 탭·통화 종료 버튼·
     pagehide·visibilitychange(hidden)·blur·모달·탭 전환·테마 변경 시 즉시 마이크를 완전히 끈다. */
  var CALL_SILENCE_MS = 1500;      /* 말을 멈추고 이만큼 조용하면 자동 전송 */
  var CALL_MAX_REC_MS = 15000;     /* 한 번에 듣는 최대 길이 */
  var CALL_IDLE_RESTART_MS = 250;  /* 무음/환각이면 잠시 뒤 다시 듣기 */
  var CALL_VOLUME_THRESHOLD = 0.012;
  var CALL_MIN_SPEECH_FRAMES = 3;  /* VAD: 100ms 간격 3프레임(≈300ms) 이상 이어서 음량이 있어야 말로 인정 */
  var CALL_TTS_COOLDOWN_MS = 700;  /* TTS 종료 뒤 다시 듣기까지 대기(에코·잔향 방지) */
  var CALL_MIN_TRANSCRIPT_LEN = 3; /* 3글자 미만 자동 전송 금지 */

  /* iOS: 사용자 탭 제스처 안에서 AudioContext를 만들고 resume 해 둔다(getUserMedia 와 함께 오디오 세션 잠금 해제) */
  function ensureCallAudioCtx() {
    if (!state.callAudioCtx) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) state.callAudioCtx = new AC();
      } catch (e) { state.callAudioCtx = null; }
    }
    var ctx = state.callAudioCtx;
    if (ctx) { try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (e) {} }
    return ctx;
  }
  /* 지금 TTS·알림음이 실제로 재생 중인가 — 재생 중에는 절대 마이크를 열지 않는다 */
  function isAudioSpeaking() {
    try { var s = window.speechSynthesis; if (s && (s.speaking || s.pending)) return true; } catch (e) {}
    var a = state.serverAudio;
    if (a) { try { if (!a.paused && !a.ended && !a.error) return true; } catch (e) {} }
    if (state.speakDone) return true;
    if (state.alarmActive) return true;
    return false;
  }
  /* 통화 자동 전송 에코 가드: ①3글자 미만 ②직전 전송과 같은 문장 ③방금 노바가 한 말과
     포함 관계 또는 2글자 겹침 60% 이상(전사 오류 허용)이면 자동 전송하지 않고 다시 듣는다. */
  function callTranscriptIsEcho(said) {
    var c = compactSttText(said);
    if (!c) return true;
    if (c.length < CALL_MIN_TRANSCRIPT_LEN) return true;
    if (c === state.callLastSentCompact) return true;
    var l = state.callLastSpokenCompact || '';
    if (l.length >= 3) {
      if (l.indexOf(c) !== -1) return true;
      if (l.length >= 4 && c.indexOf(l) !== -1) return true;
      if (c.length >= 5 && l.length >= 5) {
        var set = {}, i, hit = 0, total = 0;
        for (i = 0; i < l.length - 1; i++) set[l.substr(i, 2)] = 1;
        for (i = 0; i < c.length - 1; i++) { total++; if (set[c.substr(i, 2)]) hit++; }
        if (total > 0 && hit / total >= 0.6) return true;
      }
    }
    return false;
  }

  function clearCallTimers() {
    if (state.callSilenceTimer) { clearTimeout(state.callSilenceTimer); state.callSilenceTimer = null; }
    if (state.callPollTimer) { clearTimeout(state.callPollTimer); state.callPollTimer = null; }
  }
  function stopCallAudioGraph() {
    /* 통화 중에는 AudioContext 를 유지한다(다음 턴 analyser 재사용, iOS resume 잠금 방지).
       통화 종료(endCall: callActive=false 뒤 forceStopMic) 때만 suspend 한다. */
    if (state.callActive) return;
    try { if (state.callAudioCtx && state.callAudioCtx.state === 'running' && state.callAudioCtx.suspend) state.callAudioCtx.suspend(); } catch (e) {}
  }
  function setCallUi(active, status, hint) {
    var panel = $('callPanel');
    if (panel) panel.hidden = !active;
    var txt = $('callStatusText');
    if (txt) txt.textContent = status || '';
    var hintEl = $('callHint');
    if (hintEl && hint !== undefined) hintEl.textContent = hint || '';
    var callBtn = $('callBtn');
    if (callBtn) {
      callBtn.classList.toggle('is-on', !!active);
      callBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      callBtn.setAttribute('aria-label', active ? '실시간 통화 종료' : '실시간 통화 시작');
    }
    document.body.classList.toggle('is-call-active', !!active);
  }
  function setCallStatus(kind) {
    state.callStatus = kind;
    var label = kind === 'dialing' ? '발신 중…' : kind === 'listening' ? '듣는 중…' : kind === 'thinking' ? '생각 중…' : kind === 'speaking' ? '말하는 중…' : '통화 중';
    var hint = kind === 'listening' ? '말을 멈추면 1.5초 뒤 자동으로 보내요. 마이크가 켜져 있어요.' :
      kind === 'thinking' ? '노바가 답을 생각하고 있어요. 잠시만요.' :
      kind === 'speaking' ? '노바가 말하는 중이에요. 끝나면 다시 들을게요.' :
      kind === 'dialing' ? '통화를 연결하는 중이에요…' : '';
    setCallUi(true, label, hint);
  }
  function toggleCall() {
    if (state.callActive) { endCall(); return; }
    startCall();
  }
  function startCall() {
    if (state.callActive) return;
    if (state.busy || state.sttBusy) { showToast('노바가 답하는 중이에요. 잠깐만요!', 2200); return; }
    stopSpeaking(true);
    clearTimerAlert();
    state.callActive = true;
    state.callStatus = 'dialing';
    state.callLastSpokenCompact = '';
    state.callLastSentCompact = '';
    state.callListenNotBefore = 0;
    setCallStatus('dialing');
    clearCallTimers();
    /* 사용자 탭 제스처 안에서 즉시 AudioContext·getUserMedia 를 연다.
       iOS Safari 는 setTimeout 뒤 getUserMedia 를 제스처 밖 호출로 보고 실패/정지시킬 수 있다. */
    ensureCallAudioCtx();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var useRecorder = isIOSDevice() || isStandalonePWA() || !SR || state.srFallback === true;
    if (useRecorder && canRecordAudio()) {
      startCallRecorderTurn();
    } else if (SR) {
      state.callPollTimer = setTimeout(function () { state.callPollTimer = null; if (state.callActive) callListenTurn(); }, 200);
    } else {
      endCall(true);
      showToast('이 브라우저는 음성 인식을 지원하지 않아요. 키보드로 입력해 주세요.', 3600);
    }
  }
  function endCall(silent) {
    var was = state.callActive;
    state.callActive = false;
    state.callStatus = '';
    clearCallTimers();
    forceStopMic();
    stopSpeaking(true);
    setCallUi(false, '', '');
    if (was && !silent) showToast('통화를 종료했어요.', 1800);
  }
  function callAfterReply() {
    if (!state.callActive) return;
    /* TTS 종료 직후의 잔향·에코가 마이크로 들어가지 않게 700ms 기다렸다가 다시 듣는다 */
    state.callListenNotBefore = Date.now() + CALL_TTS_COOLDOWN_MS;
    scheduleCallNextListen(CALL_TTS_COOLDOWN_MS);
  }
  function scheduleCallNextListen(delay) {
    clearCallTimers();
    if (!state.callActive) return;
    state.callPollTimer = setTimeout(function () { state.callPollTimer = null; if (state.callActive) callListenTurn(); }, delay === undefined ? CALL_IDLE_RESTART_MS : delay);
  }
  function callSendTurn(said) {
    if (!state.callActive) return;
    if (state.busy) { scheduleCallNextListen(300); return; }
    if (callTranscriptIsEcho(said)) { scheduleCallNextListen(CALL_IDLE_RESTART_MS); return; }
    state.callLastSentCompact = compactSttText(said);
    clearCallTimers();
    setCallStatus('thinking');
    handleSend(said);
  }
  function callListenTurn() {
    if (!state.callActive) return;
    if (state.busy || state.sttBusy) { scheduleCallNextListen(300); return; }
    if (state.callListenNotBefore && Date.now() < state.callListenNotBefore) { scheduleCallNextListen(state.callListenNotBefore - Date.now()); return; }
    if (isAudioSpeaking()) { scheduleCallNextListen(250); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var useRecorder = isIOSDevice() || isStandalonePWA() || !SR || state.srFallback === true;
    if (useRecorder && canRecordAudio()) { startCallRecorderTurn(); return; }
    if (SR) { startCallSpeechTurn(SR); return; }
    endCall(true);
    showToast('이 브라우저는 음성 인식을 지원하지 않아요. 키보드로 입력해 주세요.', 3600);
  }

  /* 통화 듣기 ① SpeechRecognition: 결과가 멈추고 1.5초 조용하면 stop() → onend → 자동 전송 → 다시 듣기 */
  function startCallSpeechTurn(SR) {
    setCallStatus('listening');
    stopSpeaking();
    clearTimerAlert();
    var session = (state.micSession || 0) + 1;
    state.micSession = session;
    var fellBack = false;
    try {
      var rec = new SR();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      state.recognition = rec;
      state.listening = true;
      state.micFinal = '';
      setMicLive(true, 'sr');
      setFace('listening');
      var armSilence = function () {
        if (state.callSilenceTimer) clearTimeout(state.callSilenceTimer);
        state.callSilenceTimer = setTimeout(function () {
          state.callSilenceTimer = null;
          if (!state.callActive || state.recognition !== rec) return;
          if (String(state.micFinal || '').trim()) { try { rec.stop(); } catch (e) {} }
        }, CALL_SILENCE_MS);
      };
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
        if (String(state.micFinal || interim || '').trim()) armSilence();
      };
      rec.onerror = function (ev) {
        var code = ev && ev.error ? ev.error : 'unknown';
        if ((code === 'service-not-allowed' || code === 'network' || code === 'language-not-supported') && canRecordAudio()) {
          fellBack = true;
          return;
        }
        if (code === 'aborted' || code === 'no-speech') return; /* 통화 중엔 조용히 다음 듣기로 */
        var msg = '';
        if (code === 'not-allowed' || code === 'service-not-allowed') msg = '마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.';
        else if (code === 'network') msg = '음성 인식 서비스에 연결하지 못했어요. 인터넷을 확인해 주세요.';
        else msg = '음성 인식을 쓰지 못했어요 (' + code + '). 키보드로 입력해 주세요.';
        if (msg) showToast(msg, 3600);
        if (code === 'not-allowed' || code === 'service-not-allowed') { endCall(true); }
      };
      rec.onend = function () {
        if (session !== state.micSession) return;
        if (state.callSilenceTimer) { clearTimeout(state.callSilenceTimer); state.callSilenceTimer = null; }
        state.listening = false;
        state.recognition = null;
        setMicLive(false);
        if (state.face === 'listening') setFace('idle');
        var said = normalizeSttText(String(state.micFinal || ''));
        state.micFinal = '';
        if (!state.callActive) return;
        if (fellBack) state.srFallback = true;
        if (said) { callSendTurn(said); return; }
        scheduleCallNextListen(fellBack ? 60 : CALL_IDLE_RESTART_MS);
      };
      rec.start();
    } catch (e) {
      if (session === state.micSession) {
        state.listening = false;
        state.recognition = null;
        state.micFinal = '';
        setMicLive(false);
        if (state.face === 'listening') setFace('idle');
      }
      if (canRecordAudio()) { state.srFallback = true; scheduleCallNextListen(60); }
      else { endCall(true); showToast('음성 인식을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600); }
    }
  }

  /* 통화 듣기 ② MediaRecorder (iOS Safari·홈 화면 PWA·SR 실패 기기): WebAudio로 음량을 재어
     1.5초 조용하면 자동으로 녹음을 끝내 /stt 로 보낸다. 말소리가 없었으면 업로드 없이 다시 듣는다. */
  function startCallRecorderTurn() {
    if (!canRecordAudio()) { endCall(true); showToast('이 브라우저는 마이크 녹음을 지원하지 않아요. 키보드로 입력해 주세요.', 3600); return; }
    if (state.callStatus !== 'dialing') setCallStatus('dialing');
    stopSpeaking();
    clearTimerAlert();
    ensureCallAudioCtx();
    state.micMode = 'rec';
    state.recDoUpload = true;
    state.micSession = (state.micSession || 0) + 1;
    var session = state.micSession;
    state.recChunks = [];
    state.recSpeechSeen = false;
    var ask = function (c) { return navigator.mediaDevices.getUserMedia(c); };
    var req;
    try { req = ask({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { req = Promise.reject(e); }
    req.catch(function () { return ask({ audio: true }); }).then(function (stream) {
      if (session !== state.micSession || state.micMode !== 'rec' || !state.recDoUpload || !state.callActive) {
        try { var tr = stream.getTracks(); for (var t = 0; t < tr.length; t++) tr[t].stop(); } catch (e) {}
        return;
      }
      state.mediaStream = stream;
      var rec = null;
      var mime = pickRecorderMime();
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
      catch (e1) { try { rec = new MediaRecorder(stream); } catch (e2) { rec = null; } }
      if (!rec) { cancelRecorder(); endCall(true); showToast('녹음을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600); return; }
      state.mediaRecorder = rec;
      state.recMime = mime || rec.mimeType || 'audio/mp4';
      rec.ondataavailable = function (ev) {
        if (ev && ev.data && ev.data.size > 0 && state.mediaRecorder === rec) state.recChunks.push(ev.data);
      };
      rec.onerror = function () {
        if (state.mediaRecorder !== rec) return;
        cancelRecorder();
        if (state.callActive) { endCall(true); showToast('녹음 중에 문제가 생겼어요. 다시 한 번 시도해 주세요.', 3600); }
      };
      rec.onstop = function () { handleCallRecorderStop(rec, session); };
      try { rec.start(); } catch (e) { cancelRecorder(); endCall(true); showToast('녹음을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600); return; }
      setCallStatus('listening');
      setMicLive(true, 'rec');
      setFace('listening');

      /* 음량 감지(WebAudio Analyser) — 실패해도 최대 길이(CALL_MAX_REC_MS)에서 자동 종료 */
      var analyser = null, buf = null;
      try {
        var actx = ensureCallAudioCtx();
        if (actx) {
          var src = actx.createMediaStreamSource(stream);
          analyser = actx.createAnalyser();
          analyser.fftSize = 1024;
          src.connect(analyser);
          buf = new Uint8Array(analyser.fftSize);
        }
      } catch (e) { analyser = null; }
      var startedAt = Date.now();
      var silenceSince = 0;
      var loudRun = 0;
      clearCallTimers();
      state.callPollTimer = setInterval(function () {
        if (!state.callActive || state.mediaRecorder !== rec) return;
        var rms = 0;
        if (analyser && buf) {
          try {
            analyser.getByteTimeDomainData(buf);
            var sum = 0;
            for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; sum += v * v; }
            rms = Math.sqrt(sum / buf.length);
          } catch (e) { rms = 0; }
        }
        if (rms > CALL_VOLUME_THRESHOLD) {
          loudRun++;
          if (loudRun >= CALL_MIN_SPEECH_FRAMES) state.recSpeechSeen = true; /* 일정 시간 이상 이어져야 말로 인정 */
          silenceSince = 0;
        } else {
          loudRun = 0;
          if (state.recSpeechSeen) {
            if (!silenceSince) silenceSince = Date.now();
            if (Date.now() - silenceSince >= CALL_SILENCE_MS) { stopCallRecorder(rec); return; }
          }
        }
        if (Date.now() - startedAt >= CALL_MAX_REC_MS) stopCallRecorder(rec);
      }, 100);
    }, function (err) {
      if (state.micMode === 'rec') state.micMode = '';
      state.recDoUpload = false;
      setMicLive(false);
      if (state.face === 'listening') setFace('idle');
      var name = err && err.name ? String(err.name) : '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') showToast('마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.', 4200);
      else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') showToast('마이크를 찾지 못했어요. 기기에 마이크가 있는지 확인해 주세요.', 3600);
      else showToast('마이크를 켜지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600);
      if (state.callActive) endCall(true);
    });
  }
  function stopCallRecorder(rec) {
    if (!rec || state.mediaRecorder !== rec) return;
    state.recDoUpload = state.recSpeechSeen === true;
    clearCallTimers();
    if (rec.state !== 'inactive') { try { rec.stop(); return; } catch (e) {} }
    handleCallRecorderStop(rec, state.micSession);
  }
  function handleCallRecorderStop(rec, session) {
    if (state.mediaRecorder !== rec) return;
    var upload = state.recDoUpload !== false;
    var chunks = state.recChunks || [];
    var mime = state.recMime || (rec && rec.mimeType) || 'audio/mp4';
    state.mediaRecorder = null;
    state.recChunks = [];
    state.recMime = '';
    state.micMode = '';
    clearCallTimers();
    stopCallAudioGraph();
    stopMediaStream();
    setMicLive(false);
    if (state.face === 'listening') setFace('idle');
    if (!state.callActive) return;
    if (!upload) { scheduleCallNextListen(); return; }
    var blob = null;
    try { blob = new Blob(chunks, { type: mime }); } catch (e) { blob = null; }
    if (!blob || blob.size < STT_MIN_BYTES || blob.size > STT_MAX_BYTES) { scheduleCallNextListen(); return; }
    setCallStatus('thinking');
    uploadStt(blob);
  }

  /* 마이크 버튼 = 단일 음성 입력(한 번 말하기) 전용. 통화 모드(#callBtn)와 완전히 분리한다.
     누르면 녹음/듣기 시작 → 다시 누르면 정지·전사 → 1회 전송 → 마이크 완전 OFF(자동 재듣기 없음).
     통화가 이미 켜져 있으면 통화를 종료하고 마이크를 끈다. */
  function toggleMic() {
    if (state.callActive) { endCall(); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (state.micMode === 'rec') { stopRecorder(true); return; }
    if (state.listening) {
      try { if (state.recognition) state.recognition.stop(); } catch (e) {}
      return;
    }
    /* 아이폰(iOS Safari · 홈 화면 PWA)은 SpeechRecognition 이 불안정하므로 녹음 → /stt 로 간다.
       SpeechRecognition 이 실패한 뒤에는 다음 '마이크 버튼 누름'부터 녹음 방식을 쓴다(자동 시작 없음). */
    var preferRecorder = isIOSDevice() || isStandalonePWA() || !SR || state.srFallback === true;
    if (preferRecorder) {
      if (canRecordAudio()) { startRecorder(); return; }
      if (!SR) {
        showToast('이 브라우저는 음성 인식을 지원하지 않아요. Chrome 등에서 써 보거나 키보드로 입력해 주세요.', 3600);
        return;
      }
      /* 녹음도 안 되면 SpeechRecognition 이라도 시도 */
    }
    startSpeechRecognition(SR);
  }

  function startSpeechRecognition(SR) {
    if (!SR) {
      showToast('이 브라우저는 음성 인식을 지원하지 않아요. Chrome 등에서 써 보거나 키보드로 입력해 주세요.', 3600);
      return;
    }
    /* 마이크를 여는 동안 TTS·알림음이 겹치지 않게 먼저 멈춘다 */
    stopSpeaking();
    clearTimerAlert();
    var fellBack = false;
    var session = (state.micSession || 0) + 1;
    state.micSession = session;
    try {
      var rec = new SR();
      rec.lang = 'ko-KR';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      state.recognition = rec;
      state.listening = true;
      state.micFinal = '';
      setMicLive(true, 'sr');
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
        if ((code === 'service-not-allowed' || code === 'network' || code === 'language-not-supported') && canRecordAudio()) {
          fellBack = true;
          return; /* onend 에서 녹음 방식 안내(자동 시작하지 않음) */
        }
        var msg = '';
        if (code === 'not-allowed' || code === 'service-not-allowed') msg = '마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.';
        else if (code === 'no-speech') msg = '소리가 잘 안 들렸어요. 한 번 더 말해 볼까요?';
        else if (code === 'network') msg = '음성 인식 서비스에 연결하지 못했어요. 인터넷을 확인해 주세요.';
        else if (code === 'aborted') msg = '';
        else msg = '음성 인식을 쓰지 못했어요 (' + code + '). 키보드로 입력해 주세요.';
        if (msg) showToast(msg, 3600);
      };
      rec.onend = function () {
        if (session !== state.micSession) return; /* 강제 종료·취소된 세션의 늦은 onend 는 무시 */
        state.listening = false;
        state.recognition = null;
        setMicLive(false);
        if (state.face === 'listening') setFace('idle');
        var said = String(state.micFinal || '').trim();
        state.micFinal = '';
        if (said) {
          if (chatInput) chatInput.value = '';
          handleSend(said);
          return;
        }
        if (fellBack && canRecordAudio()) {
          /* 자동으로 마이크를 다시 열지 않는다 — 사용자가 마이크 버튼을 다시 누를 때만 녹음 방식으로 */
          state.srFallback = true;
          showToast('음성 인식이 안 돼서 자동으로 마이크를 켜지 않았어. 마이크 버튼을 다시 누르면 녹음 방식으로 들을게.', 4200);
        }
      };
      rec.start();
    } catch (e) {
      if (session === state.micSession) {
        state.listening = false;
        state.recognition = null;
        setMicLive(false);
        if (state.face === 'listening') setFace('idle');
      }
      /* 여기서도 녹음을 자동 시작하지 않는다 */
      if (canRecordAudio()) {
        state.srFallback = true;
        showToast('음성 인식을 시작하지 못했어. 마이크 버튼을 다시 누르면 녹음 방식으로 들을게.', 4200);
      } else {
        showToast('음성 인식을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.', 3600);
      }
    }
  }

  /* ─────────────────────────── 탭 ─────────────────────────── */
  function setTab(name) {
    if (name !== 'chat' && name !== 'tools' && name !== 'robot') name = 'chat';
    /* 탭을 옮기면 진행 중인 마이크·통화는 즉시 닫는다 */
    if (state.callActive) endCall(true); else forceStopMic();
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

  /* ─────────────────────────── 리모콘(D-Pad) · 키보드 포커스 이동 ─────────────────────────── */
  var MODAL_IDS = ['consentModal', 'reportModal', 'settingsModal'];
  var focusReturn = {};
  var overlayHistoryPushed = false;

  function visibleModal() {
    for (var i = 0; i < MODAL_IDS.length; i++) {
      var m = $(MODAL_IDS[i]);
      if (m && !m.hidden) return m;
    }
    return null;
  }
  function isFocusableVisible(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.disabled) return false;
    if (node.hidden) return false;
    if (node.getAttribute && node.getAttribute('aria-hidden') === 'true') return false;
    if (node.closest && node.closest('[hidden]')) return false;
    var rects = node.getClientRects();
    if (!rects || !rects.length) return false;
    var r = rects[0];
    if (r.width < 2 || r.height < 2) return false;
    var cs;
    try { cs = window.getComputedStyle(node); } catch (e) { return true; }
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') return false;
    return true;
  }
  /* 리모콘 D-Pad가 이동할 수 있는 현재 화면의 포커스 가능 요소 목록.
     모달이 열려 있으면 그 모달 안으로만 한정하고, 눈 영역(#faceCard·#eyesFull)은
     방향키 이동 대상에서 뺀다(Tab으로는 닿는다). */
  function dpadCandidates(modal) {
    var root = modal || document;
    var nodes = root.querySelectorAll('button, a[href], input, select, textarea, [tabindex]');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.getAttribute('data-dpad') === 'skip') continue;
      if (!modal) {
        if (n.id === 'faceCard' || n.id === 'eyesFull') continue;
        if (n.closest && n.closest('#eyesFull')) continue;
        if (n.closest && n.closest('.modal')) continue;
      }
      var ti = n.getAttribute('tabindex');
      if (ti !== null && parseInt(ti, 10) < 0 && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(n.tagName)) continue;
      if (!isFocusableVisible(n)) continue;
      out.push(n);
    }
    return out;
  }
  function focusNode(node) {
    if (!node) return false;
    try { node.focus({ preventScroll: true }); }
    catch (e) { try { node.focus(); } catch (e2) { return false; } }
    try { if (node.scrollIntoView) node.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e3) {}
    return true;
  }
  function rememberFocus(key) {
    var a = document.activeElement;
    focusReturn[key] = (a && a !== document.body && a !== document.documentElement) ? a : null;
  }
  function restoreFocus(key) {
    var target = focusReturn[key];
    focusReturn[key] = null;
    if (!target) return;
    if (!document.contains(target)) return;
    if (!isFocusableVisible(target)) return;
    focusNode(target);
  }
  /* Android TV 리모콘 Back(브라우저 뒤로가기)으로 모달·전체화면 눈을 먼저 닫기 위한 히스토리 가드 */
  function pushOverlayHistory() {
    if (overlayHistoryPushed) return;
    try {
      if (window.history && history.pushState) {
        history.pushState({ novaOverlay: 1 }, '');
        overlayHistoryPushed = true;
      }
    } catch (e) {}
  }
  function popOverlayHistory() {
    if (!overlayHistoryPushed) return;
    overlayHistoryPushed = false;
    try { history.back(); } catch (e) {}
  }
  /* 현재 포커스에서 방향(dir)으로 가장 가까운 요소를 공간 거리 기반으로 찾는다.
     같은 줄/열에 겹치면 수직(수평) 거리를 거의 무시하고, 어긋나면 크게 가산한다. */
  function findSpatial(current, dir, candidates) {
    var cr = current && current.getBoundingClientRect ? current.getBoundingClientRect() : null;
    if (!cr || (!cr.width && !cr.height)) {
      var cx0 = window.innerWidth / 2, cy0 = window.innerHeight / 2;
      cr = { left: cx0, right: cx0, top: cy0, bottom: cy0, width: 0, height: 0 };
    }
    var cx = (cr.left + cr.right) / 2, cy = (cr.top + cr.bottom) / 2;
    var best = null, bestScore = Infinity;
    for (var i = 0; i < candidates.length; i++) {
      var n = candidates[i];
      if (n === current) continue;
      var r = n.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      var nx = (r.left + r.right) / 2, ny = (r.top + r.bottom) / 2;
      var dx = nx - cx, dy = ny - cy;
      var primary, perp, overlap;
      if (dir === 'right') {
        if (dx <= 1) continue;
        primary = dx;
        overlap = Math.min(cr.bottom, r.bottom) - Math.max(cr.top, r.top);
        perp = Math.abs(dy);
      } else if (dir === 'left') {
        if (dx >= -1) continue;
        primary = -dx;
        overlap = Math.min(cr.bottom, r.bottom) - Math.max(cr.top, r.top);
        perp = Math.abs(dy);
      } else if (dir === 'down') {
        if (dy <= 1) continue;
        primary = dy;
        overlap = Math.min(cr.right, r.right) - Math.max(cr.left, r.left);
        perp = Math.abs(dx);
      } else {
        if (dy >= -1) continue;
        primary = -dy;
        overlap = Math.min(cr.right, r.right) - Math.max(cr.left, r.left);
        perp = Math.abs(dx);
      }
      var aligned = overlap > 0;
      var score = primary + perp * (aligned ? 0.18 : 2.6);
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best;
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
        if (!t || t === chips) return;
        if (t.id === 'geoBtn') { toggleGeoButton(); return; }
        handleSend(t.getAttribute('data-say'));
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

    /* 탭: 방향키 포커스 이동은 아래 공통 D-Pad 핸들러가 공간 이동으로 처리하고,
       Enter/클릭으로 전환한다(탭 자체 keydown 핸들러는 중복 이동을 막기 위해 두지 않음). */
    var tabs = document.querySelectorAll('.tab');
    for (var i = 0; i < tabs.length; i++) {
      (function (tabBtn) {
        tabBtn.addEventListener('click', function () { setTab(tabBtn.getAttribute('data-tab')); });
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

    /* 음성·실시간 통화 */
    var micBtn = $('micBtn');
    if (micBtn) micBtn.addEventListener('click', toggleMic);
    var callBtn = $('callBtn');
    if (callBtn) callBtn.addEventListener('click', toggleCall);
    var callEndBtn = $('callEndBtn');
    if (callEndBtn) callEndBtn.addEventListener('click', function () { endCall(); });

    /* TTS 토글 */
    var ttsBtn = $('ttsToggle');
    if (ttsBtn) ttsBtn.addEventListener('click', function () {
      settings.tts = !settings.tts;
      saveStore(STORE.settings, settings);
      updateTtsBtn();
      if (settings.tts) {
        speakText('읽어 주기를 켰어요.', null);
        showToast('읽어 주기를 켰어요.');
      } else { stopSpeaking(); showToast('읽어 주기를 껐어요.'); }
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
    var geoRefresh = $('geoRefreshBtn');
    if (geoRefresh) geoRefresh.addEventListener('click', function () { toggleGeoButton(); });
    var geoClear = $('geoClearBtn');
    if (geoClear) geoClear.addEventListener('click', clearGeoConnection);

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

    /* 키보드 · 리모콘(D-Pad) — 방향키 공간 이동, Enter 실행/전송, Escape·Back 닫기 */
    document.addEventListener('keydown', function (ev) {
      if (ev.defaultPrevented) return;
      var key = ev.key;
      var active = document.activeElement;
      var tag = active && active.tagName ? active.tagName : '';
      var type = active && active.type ? String(active.type).toLowerCase() : '';
      var overlayOpen = (reportModal && !reportModal.hidden) || (settingsModal && !settingsModal.hidden) || (eyesFull && !eyesFull.hidden);
      var isBack = key === 'Escape' || key === 'GoBack' || key === 'BrowserBack' || key === 'Back' || ev.keyCode === 27 || ev.keyCode === 461 || ev.keyCode === 10009;
      if (!isBack && key === 'Backspace' && overlayOpen && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') isBack = true;

      /* Escape / Android TV Back: 열려 있는 모달·전체화면 눈을 먼저 닫는다 */
      if (isBack) {
        if (reportModal && !reportModal.hidden) { ev.preventDefault(); closeReport(); return; }
        if (settingsModal && !settingsModal.hidden) { ev.preventDefault(); closeSettings(); return; }
        if (eyesFull && !eyesFull.hidden) { ev.preventDefault(); closeEyesFull(); return; }
        return;
      }

      var modal = visibleModal();

      /* 전체화면 눈: 포커스는 눈에 두고 방향키로 빠져나가지 않게 */
      if (eyesFull && !eyesFull.hidden) {
        if (key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Tab') {
          ev.preventDefault();
          if (document.activeElement !== eyesFull) focusNode(eyesFull);
        }
        return;
      }

      /* Tab: 모달 안에서만 순환하도록 가둔다 */
      if (key === 'Tab') {
        if (!modal) return;
        var scoped = dpadCandidates(modal);
        if (!scoped.length) return;
        var idx = scoped.indexOf(active);
        var step = ev.shiftKey ? -1 : 1;
        var nextTab = idx === -1 ? (ev.shiftKey ? scoped.length - 1 : 0) : (idx + step + scoped.length) % scoped.length;
        ev.preventDefault();
        focusNode(scoped[nextTab]);
        return;
      }

      /* Enter: 버튼·탭·칩은 클릭 실행, 입력창에서는 메시지 즉시 전송 */
      if (key === 'Enter') {
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
        if (active === eyesFull || active === faceCard) return; /* 자체 핸들러가 처리 */
        if (tag === 'BUTTON' || tag === 'A' || tag === 'SELECT' || tag === 'TEXTAREA') return; /* 브라우저 기본 동작 */
        if (tag === 'INPUT') {
          if (active === chatInput) {
            if (ev.shiftKey) return; /* 예외는 기존 동작 유지 */
            ev.preventDefault();
            handleSend(chatInput.value);
          }
          return; /* 다른 입력창은 폼 기본 동작 유지 */
        }
        if (active && active.getAttribute && active.getAttribute('role') === 'button') {
          ev.preventDefault();
          active.click();
        }
        return;
      }

      /* 방향키: 리모콘 D-Pad 공간 이동 (입력창 좌우 커서 이동·숫자·드롭다운은 건드리지 않음) */
      var dir = key === 'ArrowLeft' ? 'left' : key === 'ArrowRight' ? 'right' : key === 'ArrowUp' ? 'up' : key === 'ArrowDown' ? 'down' : null;
      if (!dir) return;
      if (ev.shiftKey || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (tag === 'INPUT') {
        if (type === 'number' || type === 'range' || type === 'checkbox') return;
        if (dir === 'left' || dir === 'right') return;
        /* 텍스트 입력은 위/아래만, 라디오는 위/아래로 라디오 사이를 옮기며 선택 */
      }

      var candidates = dpadCandidates(modal);
      if (!candidates.length) return;

      var current = active && active.nodeType === 1 && active !== document.body && active !== document.documentElement ? active : null;
      var inList = current ? candidates.indexOf(current) !== -1 : false;

      /* 페이지 진입 직후·포커스 없음: D-Pad ↓ 한 번이면 입력창으로 바로 */
      if (!current && dir === 'down' && chatInput && isFocusableVisible(chatInput)) {
        ev.preventDefault();
        focusNode(chatInput);
        return;
      }

      var next = findSpatial(inList || current ? current : null, dir, candidates);
      if (!next) {
        if (!current) { ev.preventDefault(); focusNode(candidates[0]); }
        return;
      }
      ev.preventDefault();
      /* 라디오 사이 이동: 포커스가 옮겨간 라디오를 바로 선택 */
      if (next.tagName === 'INPUT' && next.type === 'radio' && next.name &&
          active && active.tagName === 'INPUT' && active.type === 'radio' && active.name === next.name) {
        try { next.checked = true; } catch (e) {}
      }
      focusNode(next);
    });

    /* Android TV 리모콘 Back = 브라우저 뒤로가기(popstate) → 열린 오버레이 닫기 */
    window.addEventListener('popstate', function () {
      if (!overlayHistoryPushed) return;
      overlayHistoryPushed = false;
      if (reportModal && !reportModal.hidden) { closeReport(); return; }
      if (settingsModal && !settingsModal.hidden) { closeSettings(); return; }
      if (eyesFull && !eyesFull.hidden) { closeEyesFull(); return; }
    });

    /* 오디오 잠금 해제(아이폰 대비) — 첫 사용자 제스처에서 공용 <audio>·speechSynthesis·WebAudio 를 모두 깨운다 */
    var releaseAudioLock = function () { unlockPlayback(); };
    try {
      document.addEventListener('pointerdown', releaseAudioLock, { passive: true });
      document.addEventListener('touchstart', releaseAudioLock, { passive: true });
      document.addEventListener('click', releaseAudioLock, { passive: true });
      document.addEventListener('keydown', releaseAudioLock);
    } catch (e) {
      document.addEventListener('pointerdown', releaseAudioLock);
    }

    /* 테마 전환 버튼(상단 바) · 설정 시트의 자동/라이트/다크 3단 버튼 */
    var themeBtn = $('themeToggle');
    if (themeBtn) themeBtn.addEventListener('click', cycleTheme);
    var themeChoices = document.querySelectorAll('[data-theme-choice]');
    for (var tc = 0; tc < themeChoices.length; tc++) {
      (function (segBtn) {
        segBtn.addEventListener('click', function () { setTheme(segBtn.getAttribute('data-theme-choice')); });
      })(themeChoices[tc]);
    }

    /* 페이지를 떠나거나 화면이 가려지거나 포커스를 잃으면 TTS·알림음·마이크를 정리 */
    window.addEventListener('pagehide', function () { stopSpeaking(true); clearTimerAlert(); if (state.callActive) endCall(true); else forceStopMic(); });
    window.addEventListener('blur', function () { if (state.callActive) endCall(true); else forceStopMic(); });

    /* 탭 복귀 시 타이머 동기화 / 화면이 가려지면 마이크·통화 즉시 종료 */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (state.callActive) endCall(true); else forceStopMic(); return; }
      if (state.timer) {
        if (state.timer.running && state.timer.endAt <= Date.now()) { timerComplete(); return; }
        renderTimer();
      }
    });
  }

  function init() {
    bindEvents();
    hookVoiceEvents();
    hookThemeMedia();
    applyTheme(settings.theme);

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
    updateGeoButton();
    setFace('idle');
    setTab('chat');

    var consentModal = $('consentModal');
    if (consentModal) {
      consentModal.hidden = !!loadStore(STORE.consent, false);
      if (!consentModal.hidden) {
        var consentBtn = $('consentBtn');
        if (consentBtn) focusNode(consentBtn);
      }
    }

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
