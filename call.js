/* NOVA Call Link — call.js
   - 링크 하나로 설치 없이 여는 AI 대화 · 실시간 통역 음성 통화 화면입니다.
   - 모든 텍스트는 textContent / DOM 노드로만 그립니다.
   - API 키·설정은 이 기기 브라우저(localStorage)에만 저장하고, console에는 아무것도 출력하지 않습니다.
   - 외부 통신은 https://nova-max-api.fingko.workers.dev(NOVA AI), https://generativelanguage.googleapis.com, https://api.groq.com 세 곳만 허용합니다.
   - API 키는 주소(URL)에 절대 넣지 않으며, 주소에 키가 들어오면 안전하게 지웁니다. */
(function () {
  'use strict';

  var PAGE_VERSION = '1.1.0';
  var NOVA_API_BASE = 'https://nova-max-api.fingko.workers.dev';
  var CALL_TRANSLATE_API = NOVA_API_BASE + '/call-translate';
  var WEB_DEMO_API = NOVA_API_BASE + '/web-demo';
  var GEMINI_HOST = 'generativelanguage.googleapis.com';
  var GROQ_HOST = 'api.groq.com';
  var STORE = {
    settings: 'nova.call.settings.v1',
    link: 'nova.call.link.v1',
    reported: 'nova.call.reported.v1'
  };
  var MAX_NAME = 24;
  var MAX_TEXT = 300;
  var MAX_LOG = 60;
  var MAX_URL = 300;

  /* ─────────────────────────── 저장소 ─────────────────────────── */
  var storageOK = (function () {
    try { var k = '__nova_call_probe__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; }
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
  function clearNode(node) { while (node && node.firstChild) node.removeChild(node.firstChild); }
  function newId() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  /* ─────────────────────────── 언어 ─────────────────────────── */
  var LANGS = {
    'ko-KR': { label: '한국어', short: 'KO', voiceRe: /korean|한국|한글/i, hintRe: /siri|yuna|heami|sora|유나|희미|소라/i },
    'en-US': { label: 'English', short: 'EN', voiceRe: /english|영어/i, hintRe: /samantha|alex|jenny|aria|guy|google us english|siri/i },
    'ja-JP': { label: '日本語', short: 'JA', voiceRe: /japanese|日本語|일본/i, hintRe: /kyoko|nanami|haruka|otoya|siri/i },
    'zh-CN': { label: '中文 (简体)', short: 'ZH', voiceRe: /chinese|中文|중국/i, hintRe: /ting-?ting|xiaoxiao|yaoyao|huihui|kangkang|siri/i },
    'es-ES': { label: 'Español', short: 'ES', voiceRe: /spanish|español|스페인/i, hintRe: /monica|paulina|jorge|siri/i }
  };
  var LANG_ORDER = ['ko-KR', 'en-US', 'ja-JP', 'zh-CN', 'es-ES'];

  function langKey(code) {
    var c = String(code || 'ko-KR');
    return LANGS[c] ? c.slice(0, 2) : 'ko';
  }
  function langLabel(code) { return LANGS[code] ? LANGS[code].label : String(code || ''); }
  function langShort(code) { return LANGS[code] ? LANGS[code].short : String(code || '').toUpperCase(); }
  function defaultOtherLang(code) { return code === 'ko-KR' ? 'en-US' : 'ko-KR'; }
  function sanitizeLang(v, fallback) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return fallback;
    if (LANGS[s]) return s;
    var low = s.toLowerCase().replace(/_/g, '-');
    for (var code in LANGS) {
      if (!Object.prototype.hasOwnProperty.call(LANGS, code)) continue;
      if (code.toLowerCase() === low) return code;
    }
    var base = low.split('-')[0];
    for (var code2 in LANGS) {
      if (!Object.prototype.hasOwnProperty.call(LANGS, code2)) continue;
      if (code2.toLowerCase().split('-')[0] === base) return code2;
    }
    return fallback;
  }

  /* ─────────────────────────── 입력 정리 · URL 파라미터 ─────────────────────────── */
  function sanitizeDisplayName(v) {
    var s = String(v == null ? '' : v);
    if (!s) return '';
    try { s = s.normalize('NFKC'); } catch (e) {}
    s = s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g, '');
    s = s.replace(/https?:\/\/\S+/gi, ' ');
    s = s.replace(/<[^>]*>/g, ' ');
    s = s.replace(/[<>&"'`\\{}\[\]()]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    if (s.length > MAX_NAME) s = s.slice(0, MAX_NAME).trim();
    return s;
  }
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
  function maskKey(k) {
    var s = String(k || '');
    if (!s) return '';
    if (s.length <= 10) return '••••••';
    return s.slice(0, 4) + '…' + s.slice(-4);
  }

  var KEY_NAME_RE = /(key|token|secret|auth|gemini|groq|api[-_]?key|password|passwd|credential)/i;
  var KEY_VALUE_RE = /(AIza[0-9A-Za-z_\-]{12,}|gsk_[0-9A-Za-z_\-]{12,}|sk-[0-9A-Za-z_\-]{16,}|ghp_[0-9A-Za-z]{20,}|xoxb-[0-9A-Za-z\-]{20,})/;
  function looksLikeKeyValue(v) {
    var s = String(v == null ? '' : v).trim();
    if (!s) return false;
    if (KEY_VALUE_RE.test(s)) return true;
    return /^(AIza|gsk_|sk-|ghp_|xoxb-)/.test(s);
  }

  /* 링크 파라미터: from(보낸 사람 표시 이름) · lang(보낸 사람 언어) · to(받는 사람=여는 사람 언어) · greet
     그 밖의 파라미터와 키처럼 보이는 값은 절대 사용하지 않고 주소에서 지웁니다. */
  function parseCallParams(search) {
    var out = { openerLang: null, senderLang: null, fromName: '', greet: 'none', fromLink: false, stripped: [] };
    var sp;
    try { sp = new URLSearchParams(search || ''); } catch (e) { return out; }
    var keys = [];
    sp.forEach(function (v, k) { keys.push(k); });
    var lang = null, to = null;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = sp.get(k);
      var allowed = (k === 'v' || k === 'from' || k === 'lang' || k === 'to' || k === 'greet');
      var keyish = KEY_NAME_RE.test(k) || looksLikeKeyValue(v);
      if (!allowed || keyish) {
        if (keyish) out.stripped.push(k);
        continue;
      }
      if (k === 'from') out.fromName = sanitizeDisplayName(v);
      else if (k === 'lang') lang = sanitizeLang(v, null);
      else if (k === 'to') to = sanitizeLang(v, null);
      else if (k === 'greet') out.greet = (v === 'hello' || v === 'friendly' || v === 'formal') ? v : 'none';
    }
    if (to) {
      out.openerLang = to;
      out.senderLang = (lang && lang !== to) ? lang : null;
    } else if (lang) {
      out.openerLang = lang;
      out.senderLang = null;
    }
    out.fromLink = !!(out.openerLang || out.fromName || out.greet !== 'none');
    return out;
  }

  function cleanQueryFromParsed(parsed) {
    var q = new URLSearchParams();
    if (parsed.fromName) q.set('from', parsed.fromName);
    if (parsed.senderLang) q.set('lang', parsed.senderLang);
    if (parsed.openerLang) q.set('to', parsed.openerLang);
    if (parsed.greet && parsed.greet !== 'none') q.set('greet', parsed.greet);
    return q.toString();
  }

  /* 내 Call Link 만들기 — API 키·토큰 같은 값은 어떤 경우에도 URL에 넣지 않습니다. */
  function buildCallLink(opts) {
    opts = opts || {};
    var base = (location.origin && location.origin !== 'null')
      ? location.origin + location.pathname
      : String(location.href || '').split('?')[0].split('#')[0];
    var q = new URLSearchParams();
    q.set('v', '1');
    var name = sanitizeDisplayName(opts.name);
    if (name) q.set('from', name);
    var lang = sanitizeLang(opts.lang, 'ko-KR');
    var to = sanitizeLang(opts.to, 'en-US');
    if (to === lang) to = defaultOtherLang(lang);
    q.set('lang', lang);
    q.set('to', to);
    if (opts.greet === 'hello' || opts.greet === 'friendly' || opts.greet === 'formal') q.set('greet', opts.greet);
    var url = base + '?' + q.toString();
    if (url.length > MAX_URL) { q.delete('from'); url = base + '?' + q.toString(); }
    if (url.length > MAX_URL) { q.delete('greet'); url = base + '?' + q.toString(); }
    return url;
  }

  /* ─────────────────────────── 안전 필터 (app.js와 같은 규칙) ─────────────────────────── */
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

  /* ─────────────────────────── 다국어 문구 ─────────────────────────── */
  var TEXTS = {
    chat_err: {
      ko: '잠시 연결이 원활하지 않아요. 다시 말씀해 주세요.',
      en: 'The connection is a little unstable right now. Please tell me again.',
      ja: 'いま接続が不安定です。もう一度話しかけてください。',
      zh: '现在连接不太顺畅，请再说一次。',
      es: 'La conexión no va bien ahora mismo. Dímelo otra vez, por favor.'
    },
    block: {
      ko: '그 주제는 도와드리기 어려워요. 안전하고 도움이 되는 다른 이야기를 해 볼까요?',
      en: "I can't help with that topic. Shall we talk about something safe and helpful?",
      ja: 'その話題はお手伝いできません。安全で役に立つ別の話をしましょうか？',
      zh: '这个话题我帮不上忙。我们聊点安全又有帮助的话题吧？',
      es: 'No puedo ayudar con ese tema. ¿Hablamos de algo seguro y útil?'
    },
    safe_out: {
      ko: '그 내용은 보여 주기 어려워서 다른 이야기로 넘어갈게. 궁금한 걸 다시 말해 줄래?',
      en: "That response isn't something I can share, so let's move on. What would you like to say again?",
      ja: 'その内容はお見せできないので、別の話に進みますね。もう一度言ってください。',
      zh: '这个内容不方便展示，我们换个话题吧。请再说一次你想说的。',
      es: 'Ese contenido no lo puedo mostrar. Pasemos a otro tema. ¿Me lo dices otra vez?'
    },
    safe_ai: {
      ko: '이 말에는 통역하기 어려워요. 안전한 다른 말을 해 줄래?',
      en: "I can't translate this one. Could you say something else that's safe?",
      ja: 'これは通訳できません。安全な別のことを言ってください。',
      zh: '这句话我不方便翻译。请换一句安全的话吧。',
      es: 'Esto no lo puedo traducir. ¿Me dices algo seguro?'
    },
    err_net: {
      ko: '잠시 연결이 원활하지 않아요. 다시 말씀해 주세요.',
      en: 'The connection is a little unstable right now. Please say that again.',
      ja: 'いま接続が不安定です。もう一度言ってください。',
      zh: '现在连接不太顺畅，请再说一次。',
      es: 'La conexión no va bien ahora mismo. Repítelo, por favor.'
    },
    err_auth: {
      ko: 'API 키가 맞지 않거나 권한이 없어요. ⚙ 설정에서 키를 다시 확인해 주세요.',
      en: 'The API key is wrong or has no permission. Please check the key in ⚙ Settings.',
      ja: 'APIキーが違うか権限がありません。⚙設定でキーを確認してください。',
      zh: 'API 密钥不正确或没有权限。请在 ⚙ 设置里检查密钥。',
      es: 'La clave de API es incorrecta o no tiene permiso. Revísala en ⚙ Ajustes.'
    },
    err_quota: {
      ko: '잠시 연결이 원활하지 않아요. 잠깐 뒤 다시 말씀해 주세요.',
      en: 'The connection is a little unstable right now. Please try again in a moment.',
      ja: 'いま接続が不安定です。少し待ってからもう一度話してください。',
      zh: '现在连接不太顺畅，请稍后再试一次。',
      es: 'La conexión no va bien ahora mismo. Inténtalo de nuevo en un momento.'
    },
    care_say: {
      ko: '많이 힘들었겠어요. 혼자 감당하지 않아도 괜찮아요. 지금 바로 이야기할 수 있는 곳이 있어요. 자살예방 상담 전화 109, 응급 119, 경찰 112, 청소년 상담 1388.',
      en: 'I am really sorry you are going through this. You do not have to handle it alone. In Korea, call 109 for suicide prevention counseling, 119 for emergencies, 112 for police, or 1388 for youth counseling.',
      ja: 'つらい状況ですね。一人で抱えなくても大丈夫です。韓国では自殺予防相談 109、緊急 119、警察 112、青少年相談 1388 に電話できます。',
      zh: '一定很难受吧。你不需要一个人扛着。在韩国可以拨打自杀预防咨询 109、紧急 119、警察 112、青少年咨询 1388。',
      es: 'Lo siento mucho por lo que estás pasando. No tienes que enfrentarlo solo. En Corea puedes llamar al 109 (prevención del suicidio), 119 (emergencias), 112 (policía) o 1388 (ayuda a jóvenes).'
    }
  };
  function pickText(bucket, langCode) {
    var k = langKey(langCode);
    return bucket[k] || bucket.en || bucket.ko || '';
  }

  var CARE_LINES = [
    ['109', '자살예방 상담전화 · 24시간'],
    ['119', '응급 상황 · 지금 다쳤거나 위험해요'],
    ['112', '경찰 · 누군가 위험에 처했어요'],
    ['1388', '청소년 전화 · 24시간 청소년 상담']
  ];

  /* ─────────────────────────── 인사말 ─────────────────────────── */
  var GREETINGS = {
    hello: {
      ko: '안녕하세요! AI 통역 통화가 연결됐어요. 편하게 말을 걸어 주세요.',
      en: 'Hello! Your AI interpreter call is connected. Say anything, anytime.',
      ja: 'こんにちは！AI通訳通話がつながりました。気軽に話しかけてください。',
      zh: '你好！AI 翻译通话已接通，随时开口说话吧。',
      es: '¡Hola! La llamada con intérprete de IA está conectada. Habla cuando quieras.'
    },
    friendly: {
      ko: '안녕! 나는 노바야. 말을 걸어 주면 바로 통역해 줄게!',
      en: "Hey! I'm Nova. Say something and I'll interpret it right away!",
      ja: 'やあ！ノバだよ。話しかけてくれたらすぐに通訳するね！',
      zh: '嗨！我是诺瓦，你说话我就马上帮你翻译！',
      es: '¡Hey! Soy Nova. Dime algo y lo traduzco al instante.'
    },
    formal: {
      ko: '안녕하세요. AI 통역 통화를 시작하겠습니다. 말씀해 주시면 통역해 드리겠습니다.',
      en: 'Hello. Your AI interpretation call has begun. Please speak whenever you are ready.',
      ja: 'こんにちは。AI通訳通話を始めます。お話しいただいた内容を通訳いたします。',
      zh: '您好。AI 翻译通话现在开始，请讲话，我会为您翻译。',
      es: 'Buenos días. Comienza la llamada de interpretación con IA. Hable cuando desee.'
    }
  };

  /* ─────────────────────────── 빠른 표현 칩 데이터 (5개 언어) ─────────────────────────── */
  var PHRASES = [
    { id: 'hello', ko: '안녕하세요', en: 'Hello', ja: 'こんにちは', zh: '你好', es: 'Hola', alt: { ko: ['안녕', '하이'], en: ['hi', 'hey'], ja: ['やあ'], zh: ['您好'], es: ['buenas'] } },
    { id: 'thanks', ko: '감사합니다', en: 'Thank you', ja: 'ありがとうございます', zh: '谢谢', es: 'Gracias', alt: { ko: ['고마워요', '고마워'], en: ['thanks', 'thank you so much'], ja: ['ありがとう'], zh: ['谢谢你'], es: ['muchas gracias'] } },
    { id: 'nice', ko: '만나서 반가워요', en: 'Nice to meet you', ja: 'はじめまして', zh: '很高兴认识你', es: 'Mucho gusto', alt: { ko: ['만나서 반갑습니다', '반가워요'], en: ['nice to meet you too'], ja: ['よろしくお願いします'], zh: ['很高兴见到你'], es: ['encantado', 'encantada'] } },
    { id: 'name', ko: '이름이 뭐예요?', en: 'What is your name?', ja: 'お名前は何ですか？', zh: '你叫什么名字？', es: '¿Cómo te llamas?', alt: { ko: ['이름이 뭐야?', '성함이 어떻게 되세요?'], en: ["what's your name?", 'what is your name'], ja: ['お名前は？'], zh: ['你叫什么？'], es: ['¿cómo se llama?'] } },
    { id: 'howru', ko: '잘 지내요?', en: 'How are you?', ja: 'お元気ですか？', zh: '你好吗？', es: '¿Cómo estás?', alt: { ko: ['잘 지냈어요?', '어떻게 지내세요?'], en: ["how's it going?", 'how are you doing'], ja: ['元気ですか？'], zh: ['你最近怎么样？'], es: ['¿qué tal?'] } },
    { id: 'yes', ko: '네', en: 'Yes', ja: 'はい', zh: '是的', es: 'Sí', alt: { ko: ['응', '네 맞아요'], en: ['yeah', 'yep'], ja: ['ええ'], zh: ['对'], es: ['sí, claro'] } },
    { id: 'no', ko: '아니요', en: 'No', ja: 'いいえ', zh: '不', es: 'No', alt: { ko: ['아니', '아뇨'], en: ['nope'], ja: ['いや'], zh: ['不是'], es: ['no, gracias'] } },
    { id: 'sorry', ko: '죄송합니다', en: "I'm sorry", ja: 'すみません', zh: '对不起', es: 'Lo siento', alt: { ko: ['미안해요', '미안합니다'], en: ['sorry'], ja: ['ごめんなさい'], zh: ['抱歉'], es: ['perdón'] } },
    { id: 'toilet', ko: '화장실이 어디예요?', en: 'Where is the restroom?', ja: 'トイレはどこですか？', zh: '洗手间在哪里？', es: '¿Dónde está el baño?', alt: { ko: ['화장실 어디예요?', '화장실 어디야?'], en: ['where is the bathroom?', 'where is the toilet?'], ja: ['お手洗いはどこですか？'], zh: ['厕所在哪里？'], es: ['¿dónde está el servicio?'] } },
    { id: 'price', ko: '얼마예요?', en: 'How much is it?', ja: 'いくらですか？', zh: '多少钱？', es: '¿Cuánto cuesta?', alt: { ko: ['얼마야?', '가격이 얼마예요?'], en: ['how much?'], ja: ['いくら？'], zh: ['多少钱呢？'], es: ['¿cuánto es?'] } },
    { id: 'help', ko: '도와주세요', en: 'Please help me', ja: '助けてください', zh: '请帮帮我', es: 'Ayúdeme, por favor', alt: { ko: ['도와줘요'], en: ['help me please', 'help'], ja: ['助けて'], zh: ['帮帮我'], es: ['ayuda, por favor'] } },
    { id: 'water', ko: '물 한 잔 주세요', en: 'A glass of water, please', ja: '水を一杯ください', zh: '请给我一杯水', es: 'Un vaso de agua, por favor', alt: { ko: ['물 주세요', '물 좀 주세요'], en: ['water please'], ja: ['お水をください'], zh: ['请给我水'], es: ['agua, por favor'] } },
    { id: 'delicious', ko: '맛있어요', en: "It's delicious", ja: 'おいしいです', zh: '很好吃', es: 'Está delicioso', alt: { ko: ['맛있어', '너무 맛있어요'], en: ['delicious', 'yummy'], ja: ['おいしい'], zh: ['很好吃呀'], es: ['delicioso'] } },
    { id: 'where', ko: '여기가 어디예요?', en: 'Where am I?', ja: 'ここはどこですか？', zh: '这是哪里？', es: '¿Dónde estoy?', alt: { ko: ['여기 어디예요?'], en: ['where is this?'], ja: ['ここはどこ？'], zh: ['这是哪儿？'], es: ['¿qué lugar es este?'] } },
    { id: 'slowly', ko: '천천히 말해 주세요', en: 'Please speak slowly', ja: 'ゆっくり話してください', zh: '请说慢一点', es: 'Habla más despacio, por favor', alt: { ko: ['천천히 말해줘요'], en: ['please speak slowly', 'slowly please'], ja: ['ゆっくりお願いします'], zh: ['请慢一点说'], es: ['más despacio, por favor'] } },
    { id: 'dontknow', ko: '잘 모르겠어요', en: "I don't understand", ja: 'わかりません', zh: '我不明白', es: 'No entiendo', alt: { ko: ['모르겠어요', '이해가 안 돼요'], en: ["i don't get it"], ja: ['分かりません'], zh: ['听不懂'], es: ['no comprendo'] } },
    { id: 'bye', ko: '안녕히 가세요', en: 'Goodbye', ja: 'さようなら', zh: '再见', es: 'Adiós', alt: { ko: ['잘 가요', '바이바이'], en: ['bye', 'see you'], ja: ['じゃあね', 'バイバイ'], zh: ['拜拜'], es: ['hasta luego', 'chao'] } },
    { id: 'weather', ko: '오늘 날씨가 좋아요', en: 'The weather is nice today', ja: '今日はいい天気ですね', zh: '今天天气很好', es: 'Hace buen tiempo hoy', alt: { ko: ['날씨 좋다', '오늘 날씨 좋네요'], en: ['nice weather today'], ja: ['いい天気ですね'], zh: ['今天天气不错'], es: ['hoy hace buen tiempo'] } },
    { id: 'welcome', ko: '환영합니다', en: 'Welcome', ja: 'ようこそ', zh: '欢迎', es: 'Bienvenido', alt: { ko: ['환영해요'], en: ['welcome!'], ja: ['いらっしゃいませ'], zh: ['欢迎光临'], es: ['bienvenidos'] } },
    { id: 'love', ko: '사랑해요', en: 'I love you', ja: '愛してる', zh: '我爱你', es: 'Te quiero', alt: { ko: ['사랑해'], en: ['love you'], ja: ['大好きです'], zh: ['我爱你呀'], es: ['te amo'] } }
  ];
  var PHRASE_BY_ID = {};
  (function () { for (var i = 0; i < PHRASES.length; i++) PHRASE_BY_ID[PHRASES[i].id] = PHRASES[i]; })();
  var CHIP_IDS = ['hello', 'thanks', 'nice', 'name', 'howru', 'toilet', 'price', 'help'];

  /* ─────────────────────────── 상태 ─────────────────────────── */
  function defaultSettings() {
    return { provider: 'nova', geminiKey: '', geminiModel: 'gemini-2.5-flash', groqKey: '', groqModel: 'llama-3.3-70b-versatile', voiceOn: true, subtitleOn: true };
  }
  var settings = loadStore(STORE.settings, null);
  if (!settings || typeof settings !== 'object') settings = defaultSettings();

  var state = {
    mode: 'chat',
    reqSeq: 0,
    chatLog: [],
    chatHistory: [],
    face: 'idle',
    side: 'me',
    myLang: 'ko-KR',
    partnerLang: 'en-US',
    fromName: '',
    greet: 'none',
    fromLink: false,
    greetSpeech: '',
    callActive: true,
    callStart: Date.now(),
    lastDuration: '00:00',
    callTimerId: null,
    busy: false,
    muted: false,
    voiceOn: true,
    subtitleOn: true,
    listening: false,
    recognition: null,
    micFinal: '',
    log: [],
    aiTurns: [],
    reported: {},
    reportTargetId: null,
    linkPrefs: { name: '', greet: 'none' },
    currentLink: '',
    speakToken: 0,
    speakTimer: null,
    speakChunkTimer: null,
    speakFallback: null,
    speakDone: null,
    ttsVoices: [],
    voicesHooked: false,
    toastTimer: null
  };

  /* DOM */
  var providerBadge, linkBtn, settingsBtn, linkBanner, linkBannerText, greetPlayBtn,
    tabChat, tabTranslate, langBar,
    myLangSelect, swapLangBtn, partnerLangSelect, stage, mainFace, statusText, callTimer, turnIndicator,
    subtitleCard, subRowA, subTagA, subTextA, subRowB, subTagB, subTextB,
    quickChips, callLog, textForm, textInput, muteBtn, voiceBtn, micBtn, subBtn, endBtn,
    endModal, endStat, endCloseBtn, endLinkBtn, endAgainBtn,
    reportModal, reportReasons, reportCancel, reportConfirm,
    settingsModal, providerSelect, geminiKey, geminiMask, geminiModel, clearGeminiKey,
    groqKey, groqMask, groqModel, clearGroqKey, settingsCancel, settingsSave,
    linkModal, linkName, linkMyLang, linkPartnerLang, linkGreet, linkUrlText, copyLinkBtn, openLinkBtn, qrCanvas, qrNote, linkCloseBtn,
    toastEl;

  function cacheDom() {
    providerBadge = $('providerBadge');
    linkBtn = $('linkBtn'); settingsBtn = $('settingsBtn');
    linkBanner = $('linkBanner'); linkBannerText = $('linkBannerText'); greetPlayBtn = $('greetPlayBtn');
    tabChat = $('tabChat'); tabTranslate = $('tabTranslate'); langBar = $('langBar');
    myLangSelect = $('myLangSelect'); swapLangBtn = $('swapLangBtn'); partnerLangSelect = $('partnerLangSelect');
    stage = $('stage'); mainFace = $('mainFace'); statusText = $('statusText'); callTimer = $('callTimer'); turnIndicator = $('turnIndicator');
    subtitleCard = $('subtitleCard'); subRowA = $('subRowA'); subTagA = $('subTagA'); subTextA = $('subTextA');
    subRowB = $('subRowB'); subTagB = $('subTagB'); subTextB = $('subTextB');
    quickChips = $('quickChips'); callLog = $('callLog'); textForm = $('textForm'); textInput = $('textInput');
    muteBtn = $('muteBtn'); voiceBtn = $('voiceBtn'); micBtn = $('micBtn'); subBtn = $('subBtn'); endBtn = $('endBtn');
    endModal = $('endModal'); endStat = $('endStat'); endCloseBtn = $('endCloseBtn'); endLinkBtn = $('endLinkBtn'); endAgainBtn = $('endAgainBtn');
    reportModal = $('reportModal'); reportReasons = $('reportReasons'); reportCancel = $('reportCancel'); reportConfirm = $('reportConfirm');
    settingsModal = $('settingsModal'); providerSelect = $('providerSelect');
    geminiKey = $('geminiKey'); geminiMask = $('geminiMask'); geminiModel = $('geminiModel'); clearGeminiKey = $('clearGeminiKey');
    groqKey = $('groqKey'); groqMask = $('groqMask'); groqModel = $('groqModel'); clearGroqKey = $('clearGroqKey');
    settingsCancel = $('settingsCancel'); settingsSave = $('settingsSave');
    linkModal = $('linkModal'); linkName = $('linkName'); linkMyLang = $('linkMyLang'); linkPartnerLang = $('linkPartnerLang');
    linkGreet = $('linkGreet'); linkUrlText = $('linkUrlText'); copyLinkBtn = $('copyLinkBtn'); openLinkBtn = $('openLinkBtn');
    qrCanvas = $('qrCanvas'); qrNote = $('qrNote'); linkCloseBtn = $('linkCloseBtn');
    toastEl = $('toast');
  }

  /* ─────────────────────────── 토스트 ─────────────────────────── */
  function showToast(text, ms) {
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 2600);
  }

  /* ─────────────────────────── 얼굴 · 상태 ─────────────────────────── */
  var FACE_LABEL = { idle: '대기 중', listening: '듣는 중…', thinking: '생각 중…', speaking: '말하는 중…' };
  function updateStatus() {
    if (!statusText) return;
    var t;
    if (!state.callActive) t = '통화 종료 · 다시 걸기';
    else if (state.face !== 'idle') t = FACE_LABEL[state.face];
    else if (state.muted) t = '음소거됨 · 탭해서 말하기';
    else t = '대기 중 · 탭해서 말하기';
    statusText.textContent = t;
  }
  function setFace(next) {
    if (!FACE_LABEL[next]) next = 'idle';
    state.face = next;
    var list = document.querySelectorAll('.nova-face');
    for (var i = 0; i < list.length; i++) list[i].setAttribute('data-state', next);
    if (stage) stage.setAttribute('data-state', next);
    if (document.body) document.body.setAttribute('data-state', next);
    updateStatus();
  }

  function currentSpeakerLang() { return state.side === 'me' ? state.myLang : state.partnerLang; }
  function currentOtherLang() { return state.side === 'me' ? state.partnerLang : state.myLang; }

  function partnerLabel() { return state.fromName ? (state.fromName + '님') : '상대'; }

  function updateTurnUI() {
    if (turnIndicator) {
      if (state.mode === 'chat') {
        turnIndicator.textContent = '노바와 자유롭게 이야기해 보세요 · 한국어';
      } else {
        turnIndicator.textContent = state.side === 'me'
          ? ('지금 차례: 내가 말해요 · ' + langLabel(state.myLang))
          : ('지금 차례: ' + partnerLabel() + '가 말해요 · ' + langLabel(state.partnerLang));
      }
    }
    renderChips();
  }

  var CHAT_CHIPS = ['안녕 노바!', '오늘 브리핑해 줘', '로봇 움직여 봐', '너는 누구야?'];
  function renderChips() {
    if (!quickChips) return;
    clearNode(quickChips);
    if (state.mode === 'chat') {
      for (var c = 0; c < CHAT_CHIPS.length; c++) {
        var cb = el('button', 'quick-chip', CHAT_CHIPS[c]);
        cb.type = 'button';
        cb.setAttribute('data-chat-chip', CHAT_CHIPS[c]);
        quickChips.appendChild(cb);
      }
      return;
    }
    var k = langKey(currentSpeakerLang());
    for (var i = 0; i < CHIP_IDS.length; i++) {
      var p = PHRASE_BY_ID[CHIP_IDS[i]];
      if (!p) continue;
      var b = el('button', 'quick-chip', p[k] || p.en);
      b.type = 'button';
      b.setAttribute('data-phrase', p.id);
      quickChips.appendChild(b);
    }
  }

  function syncToggleUI() {
    if (muteBtn) muteBtn.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    if (voiceBtn) voiceBtn.setAttribute('aria-pressed', state.voiceOn ? 'true' : 'false');
    if (subBtn) subBtn.setAttribute('aria-pressed', state.subtitleOn ? 'true' : 'false');
    if (micBtn) micBtn.disabled = !!state.muted || !state.callActive;
    if (subtitleCard) subtitleCard.hidden = !state.subtitleOn;
  }
  function syncLangUI() {
    if (myLangSelect) myLangSelect.value = state.myLang;
    if (partnerLangSelect) partnerLangSelect.value = state.partnerLang;
  }

  /* ─────────────────────────── 자막 ─────────────────────────── */
  function updateSubtitle(srcLang, srcText, dstLang, dstText) {
    if (subTagA) subTagA.textContent = langShort(srcLang);
    if (subTextA) {
      subTextA.classList.remove('is-placeholder');
      subTextA.textContent = srcText || '';
    }
    if (subRowB && subTextB && subTagB) {
      if (dstText) {
        subTagB.textContent = langShort(dstLang);
        subTextB.textContent = dstText;
        subRowB.hidden = false;
      } else {
        subTextB.textContent = '';
        subRowB.hidden = true;
      }
    }
  }
  function resetSubtitlePlaceholder() {
    if (!subTextA) return;
    if (state.mode === 'chat') {
      subTagA.textContent = '나';
      subTextA.classList.add('is-placeholder');
      subTextA.textContent = '마이크를 누르거나 아래에 글로 써서 노바에게 말을 걸어 보세요.';
    } else {
      subTagA.textContent = langShort(currentSpeakerLang());
      subTextA.classList.add('is-placeholder');
      subTextA.textContent = '마이크를 누르거나 아래에 글로 써서 말을 걸어 보세요.';
    }
    if (subRowB) subRowB.hidden = true;
    if (subTextB) subTextB.textContent = '';
  }
  function updateChatSubtitle(userText, botText) {
    if (subTagA) subTagA.textContent = '나';
    if (subTextA) {
      subTextA.classList.remove('is-placeholder');
      subTextA.textContent = userText || '';
    }
    if (subRowB && subTextB && subTagB) {
      if (botText) {
        subTagB.textContent = 'NOVA';
        subTextB.textContent = botText;
        subRowB.hidden = false;
      } else {
        subTextB.textContent = '';
        subRowB.hidden = true;
      }
    }
  }
  function restoreSubtitleForMode() {
    if (state.mode === 'chat') {
      var lastUser = '', lastBot = '';
      for (var i = 0; i < state.chatLog.length; i++) {
        var c = state.chatLog[i];
        if (c.role === 'user') { lastUser = c.text; lastBot = ''; }
        else if (c.role === 'bot') { lastBot = c.text; }
      }
      if (lastUser || lastBot) { updateChatSubtitle(lastUser, lastBot); return; }
    } else {
      for (var j = state.log.length - 1; j >= 0; j--) {
        var e = state.log[j];
        if (e.kind === 'exchange' || e.kind === 'greet') { updateSubtitle(e.srcLang, e.srcText, e.dstLang, e.dstText); return; }
      }
    }
    resetSubtitlePlaceholder();
  }

  /* ─────────────────────────── 대화 기록 ─────────────────────────── */
  function trimLog() { if (state.log.length > MAX_LOG) state.log = state.log.slice(state.log.length - MAX_LOG); }
  function trimChatLog() { if (state.chatLog.length > MAX_LOG) state.chatLog = state.chatLog.slice(state.chatLog.length - MAX_LOG); }

  function buildCareCard() {
    var card = el('div', 'care-card');
    card.appendChild(el('div', 'care-title', '🫶 지금 많이 힘들다면'));
    card.appendChild(el('p', null, '혼자 감당하지 않아도 괜찮아요. 지금 바로 이야기할 수 있는 곳이 있어요.'));
    var ul = el('ul', 'care-list');
    for (var i = 0; i < CARE_LINES.length; i++) {
      var li = el('li');
      li.appendChild(el('b', null, CARE_LINES[i][0]));
      li.appendChild(document.createTextNode(' — ' + CARE_LINES[i][1]));
      ul.appendChild(li);
    }
    card.appendChild(ul);
    card.appendChild(el('p', null, '가까이 있는 어른이나 믿을 수 있는 사람에게도 꼭 말해 주세요.'));
    return card;
  }

  function buildTurnNode(e) {
    var wrap = el('div', 'turn');

    if (e.kind === 'greet') {
      var gb = el('div', 'bubble reply');
      gb.appendChild(el('span', 'bubble-tag', '🔗 인사말 · ' + langShort(e.srcLang)));
      gb.appendChild(el('span', 'bubble-text', e.srcText));
      if (e.dstText) gb.appendChild(el('span', 'bubble-back', langShort(e.dstLang) + ' · ' + e.dstText));
      wrap.appendChild(gb);
      return wrap;
    }

    var srcLabel = langShort(e.srcLang) + ' · ' + (e.side === 'me' ? '내 말' : (state.fromName ? state.fromName + '님 말' : '상대 말'));
    var bSrc = el('div', 'bubble src');
    bSrc.appendChild(el('span', 'bubble-tag', srcLabel));
    bSrc.appendChild(el('span', 'bubble-text', e.srcText));
    wrap.appendChild(bSrc);

    if (e.kind === 'care') {
      wrap.appendChild(buildCareCard());
      return wrap;
    }

    if (state.reported[e.id]) {
      wrap.appendChild(el('div', 'bubble-hidden', '🚩 신고해서 숨긴 답변이에요.'));
      return wrap;
    }

    var replyTag = langShort(e.dstLang) + ' · ' + (e.ok ? '통역' : '안내') + (e.source === 'ai' ? ' · AI' : '');
    var bReply = el('div', 'bubble ' + (e.ok ? 'reply' : 'same'));
    bReply.appendChild(el('span', 'bubble-tag', replyTag));
    bReply.appendChild(el('span', 'bubble-text', e.dstText || ''));
    if (e.backText) bReply.appendChild(el('span', 'bubble-back', '↩ ' + langShort(e.srcLang) + ' · ' + e.backText));
    wrap.appendChild(bReply);

    if (e.source === 'ai') {
      var meta = el('div', 'turn-meta');
      var rb = el('button', 'report-btn', '🚩 신고');
      rb.type = 'button';
      rb.setAttribute('aria-label', '이 답변 신고');
      rb.setAttribute('data-report-id', e.id);
      meta.appendChild(rb);
      wrap.appendChild(meta);
    }
    return wrap;
  }

  function buildChatNode(e) {
    var wrap = el('div', 'turn');
    if (e.role === 'user') {
      var bu = el('div', 'bubble src');
      bu.appendChild(el('span', 'bubble-tag', '🗣️ 나'));
      bu.appendChild(el('span', 'bubble-text', e.text));
      wrap.appendChild(bu);
      return wrap;
    }
    if (state.reported[e.id]) {
      wrap.appendChild(el('div', 'bubble-hidden', '🚩 신고해서 숨긴 답변이에요.'));
      return wrap;
    }
    var bb = el('div', 'bubble ' + (e.ok === false ? 'same' : 'reply'));
    bb.appendChild(el('span', 'bubble-tag', e.ok === false ? 'NOVA · 안내' : 'NOVA · AI'));
    bb.appendChild(el('span', 'bubble-text', e.text || ''));
    wrap.appendChild(bb);
    if (e.ok !== false) {
      var meta = el('div', 'turn-meta');
      var rb = el('button', 'report-btn', '🚩 신고');
      rb.type = 'button';
      rb.setAttribute('aria-label', '이 답변 신고');
      rb.setAttribute('data-report-id', e.id);
      meta.appendChild(rb);
      wrap.appendChild(meta);
    }
    return wrap;
  }

  function renderLog() {
    if (!callLog) return;
    clearNode(callLog);
    if (state.mode === 'chat') {
      if (!state.chatLog.length) {
        callLog.appendChild(el('p', 'log-empty', '아직 나눈 대화가 없어요. 마이크를 누르거나 빠른 칩을 눌러 노바와 이야기해 보세요.'));
        return;
      }
      for (var c = 0; c < state.chatLog.length; c++) callLog.appendChild(buildChatNode(state.chatLog[c]));
      callLog.scrollTop = callLog.scrollHeight;
      return;
    }
    if (!state.log.length) {
      callLog.appendChild(el('p', 'log-empty', '아직 주고받은 말이 없어요. 마이크를 누르거나 빠른 표현을 눌러 시작해 보세요.'));
      return;
    }
    for (var i = 0; i < state.log.length; i++) callLog.appendChild(buildTurnNode(state.log[i]));
    callLog.scrollTop = callLog.scrollHeight;
  }

  /* ─────────────────────────── 음성 (TTS) ─────────────────────────── */
  /* 깨짐(라디오 음질) 방지 원칙
     1) STT가 열려 있으면 오디오 세션이 통화 모드로 내려가므로 먼저 abort()하고 120ms 기다린다.
     2) cancel() 직후 바로 speak()하면 첫 음절이 깨지므로 60ms 이상 기다린다.
     3) getVoices()는 비동기 로드 → voiceschanged를 기다리고, 그 언어의 고품질 음성만 고른다.
     4) 이모지·마크다운·URL·기호를 제거하고 문장 단위로 나눠 읽는다. */
  var TTS_VOLUME = 0.85;
  var TTS_RATE = 1.0;
  var TTS_PITCH = 1.0;
  var TTS_MAX_CHUNK = 110;
  var TTS_MAX_TOTAL = 700;
  var TTS_CANCEL_DELAY_MS = 60;
  var TTS_STT_SILENCE_MS = 120;
  var TTS_CHUNK_GAP_MS = 70;

  var EMOJI_RE = (function () {
    try {
      return new RegExp('[\\p{Extended_Pictographic}\\u{1F3FB}-\\u{1F3FF}\\u{FE0F}\\u{FE0E}\\u{200D}\\u{20E3}\\u{1F1E6}-\\u{1F1FF}\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}]', 'gu');
    } catch (e) {
      return /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{FE0E}\u{200D}\u{20E3}\u{1F1E6}-\u{1F1FF}]/gu;
    }
  })();

  function canSpeak() { return ('speechSynthesis' in window) && (typeof SpeechSynthesisUtterance !== 'undefined'); }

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
    s = s.replace(/=/g, ' 는 ');
    s = s.replace(/&/g, ' 그리고 ');
    s = s.replace(/[‘’‛′]/g, "'");
    s = s.replace(/[“”″]/g, '"');
    s = s.replace(EMOJI_RE, ' ');
    s = s.replace(/[•·●○◦▪▫■□▶▷◀◁→←↔⇒★☆♡♥✓✔✕✖※]/g, ' ');
    s = s.replace(/[—–―]/g, ', ');
    s = s.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '');
    s = s.replace(/\s*\n+\s*/g, '. ');
    s = s.replace(/([.!?])\s*\.+\s*/g, '$1 ');
    /* 한국어·영어·일본어·중국어·스페인어 문자를 남기고 나머지 기호는 공백으로 */
    s = s.replace(/[^\u00C0-\u024F\u00A1\u00BF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7A3\u1100-\u11FF\u3130-\u318F a-zA-Z0-9.,!?%~+\-/:;'"()…]/g, ' ');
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
    var done = false;
    var finish = function () {
      if (done) return;
      done = true;
      try { window.speechSynthesis.removeEventListener('voiceschanged', finish); } catch (e) {}
      loadTtsVoices();
      cb();
    };
    try {
      if (typeof window.speechSynthesis.addEventListener === 'function') window.speechSynthesis.addEventListener('voiceschanged', finish);
      else window.speechSynthesis.onvoiceschanged = finish;
    } catch (e) {}
    setTimeout(finish, 700);
  }

  function isLangVoice(v, code) {
    if (!v) return false;
    var lang = String(v.lang || '').toLowerCase().replace(/_/g, '-');
    var base = code.toLowerCase().split('-')[0];
    var name = String(v.name || '');
    var cfg = LANGS[code];
    return lang === code.toLowerCase() || lang.indexOf(base) === 0 || (cfg && cfg.voiceRe.test(name));
  }
  function langVoiceScore(v, code) {
    var lang = String(v.lang || '').toLowerCase().replace(/_/g, '-');
    var want = code.toLowerCase();
    var base = want.split('-')[0];
    var name = String(v.name || '');
    var cfg = LANGS[code];
    var score = 0;
    if (lang === want) score += 50;
    else if (lang.indexOf(base) === 0) score += 30;
    if (/enhanced|premium|neural|natural|고품질/i.test(name)) score += 60;
    if (cfg && cfg.hintRe.test(name)) score += 20;
    if (/google/i.test(name)) score += 35;
    if (v.localService) score += 6;
    if (v['default']) score += 1;
    return score;
  }
  function pickVoice(voices, code) {
    var best = null, bestScore = -1;
    if (!voices || !voices.length) return null;
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      if (!isLangVoice(v, code)) continue;
      var sc = langVoiceScore(v, code);
      if (sc > bestScore) { best = v; bestScore = sc; }
    }
    return best;
  }

  function clearSpeakTimers() {
    if (state.speakTimer) { clearTimeout(state.speakTimer); state.speakTimer = null; }
    if (state.speakChunkTimer) { clearTimeout(state.speakChunkTimer); state.speakChunkTimer = null; }
  }
  function stopSpeaking(silent) {
    state.speakToken++;
    clearSpeakTimers();
    if (state.speakFallback) { clearTimeout(state.speakFallback); state.speakFallback = null; }
    state.speakDone = null;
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
    clearSpeakTimers();
    if (done) { try { done(); } catch (e) {} }
  }
  function startUtterance(token, chunks, index, voice, langCode) {
    if (state.speakToken !== token) return;
    var synth = window.speechSynthesis;
    var chunk = chunks[index];
    var u;
    try { u = new SpeechSynthesisUtterance(chunk); } catch (e) { finishSpeech(token); return; }
    u.lang = langCode;
    u.rate = TTS_RATE;
    u.pitch = TTS_PITCH;
    u.volume = TTS_VOLUME;
    if (voice) { try { u.voice = voice; } catch (e) {} }
    var settled = false;
    function next() {
      if (settled) return;
      settled = true;
      if (state.speakChunkTimer) { clearTimeout(state.speakChunkTimer); state.speakChunkTimer = null; }
      if (state.speakToken !== token) return;
      if (index + 1 < chunks.length) {
        state.speakTimer = setTimeout(function () {
          state.speakTimer = null;
          if (state.speakToken !== token) return;
          startUtterance(token, chunks, index + 1, voice, langCode);
        }, TTS_CHUNK_GAP_MS);
      } else {
        finishSpeech(token);
      }
    }
    u.onend = next;
    u.onerror = next;
    /* onend가 오지 않는 기기 대비 워치독 */
    state.speakChunkTimer = setTimeout(next, Math.max(2500, chunk.length * 190 + 1500));
    try { synth.speak(u); } catch (e) { next(); }
  }
  function speakText(text, langCode, onDone) {
    if (!canSpeak()) { if (onDone) { try { onDone(); } catch (e) {} } return; }
    var chunks = splitForSpeech(text);
    if (!chunks.length) { if (onDone) { try { onDone(); } catch (e) {} } return; }

    stopSpeaking(true);
    var token = state.speakToken;

    /* STT가 열려 있으면 오디오 세션이 통화(라디오) 모드로 고정되므로 먼저 완전히 끊는다 */
    var hadMic = abortRecognitionForAudio();
    var delay = hadMic ? TTS_STT_SILENCE_MS : TTS_CANCEL_DELAY_MS;

    state.speakDone = function () { if (onDone) { try { onDone(); } catch (e) {} } };

    state.speakTimer = setTimeout(function () {
      state.speakTimer = null;
      if (state.speakToken !== token) return;
      speakWhenVoicesReady(function () {
        if (state.speakToken !== token) return;
        var voice = pickVoice(loadTtsVoices(), langCode);
        try { if (window.speechSynthesis.paused && window.speechSynthesis.resume) window.speechSynthesis.resume(); } catch (e) {}
        startUtterance(token, chunks, 0, voice, langCode);
      });
    }, delay);
  }

  /* 마이크(STT)가 열려 있으면 오디오 세션이 통화(라디오) 모드로 내려간다.
     TTS 재생 전에 recognition을 핸들러까지 떼어 내고 abort()한다. */
  function abortRecognitionForAudio() {
    var active = !!(state.recognition || state.listening);
    var rec = state.recognition;
    state.recognition = null;
    state.listening = false;
    state.micFinal = '';
    if (micBtn) { micBtn.classList.remove('is-live'); micBtn.setAttribute('aria-pressed', 'false'); }
    if (rec) {
      try { rec.onresult = null; rec.onerror = null; rec.onend = null; } catch (e) {}
      try { rec.abort(); } catch (e) { try { rec.stop(); } catch (e2) {} }
    }
    if (state.face === 'listening') setFace('idle');
    return active;
  }

  function speakReply(text, langCode) {
    var spoken = cleanTextForSpeech(text);
    if (state.voiceOn && canSpeak() && spoken) {
      setFace('speaking');
      var done = false;
      var finish = function () {
        if (done) return;
        done = true;
        if (state.speakFallback) { clearTimeout(state.speakFallback); state.speakFallback = null; }
        if (state.face === 'speaking') setFace('idle');
      };
      speakText(spoken, langCode, finish);
      if (!done) state.speakFallback = setTimeout(finish, Math.min(60000, 4500 + spoken.length * 140));
    } else if (state.voiceOn && !canSpeak()) {
      setFace('idle');
    } else {
      /* 음성 꺼짐: 자막으로만 보여 주고 잠깐 말하는 표정 */
      setFace('speaking');
      setTimeout(function () { if (state.face === 'speaking') setFace('idle'); }, 600);
    }
  }

  /* ─────────────────────────── AI 연결 (NOVA AI · Gemini · Groq) ─────────────────────────── */
  function activeProvider() {
    if (settings.provider === 'gemini' && settings.geminiKey) return 'gemini';
    if (settings.provider === 'groq' && settings.groqKey) return 'groq';
    return 'nova';
  }
  function securePage() {
    return location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  }
  function saveSettingsStore() { saveStore(STORE.settings, settings); }

  function updateProviderBadge() {
    if (!providerBadge) return;
    var p = activeProvider();
    providerBadge.textContent = p === 'gemini' ? '내 키 · Gemini' : (p === 'groq' ? '내 키 · Groq' : '실시간 연결');
    providerBadge.classList.add('is-live');
  }
  function updateKeyMasks() {
    if (geminiMask) geminiMask.textContent = settings.geminiKey ? ('저장된 키: ' + maskKey(settings.geminiKey)) : '저장된 키 없음';
    if (groqMask) groqMask.textContent = settings.groqKey ? ('저장된 키: ' + maskKey(settings.groqKey)) : '저장된 키 없음';
  }

  function buildInterpreterPrompt(speakerLang, otherLang) {
    var sp = LANGS[speakerLang] || LANGS['ko-KR'];
    var ot = LANGS[otherLang] || LANGS['en-US'];
    return '너는 "노바"야. 링크 하나로 여는 실시간 AI 통역 통화에서 통역을 돕는 파트너야.\n' +
      '지금 화자: ' + sp.label + ' (' + speakerLang + ')\n' +
      '통역 상대: ' + ot.label + ' (' + otherLang + ')\n' +
      '규칙:\n' +
      '1. 화자가 한 말을 ' + ot.label + '로 자연스럽고 짧게 통역해.\n' +
      '2. 필요하면 ' + ot.label + '로 짧고 친근한 한 문장 반응을 덧붙여도 돼.\n' +
      '3. 반드시 아래 두 줄 형식으로만 답해. 다른 설명은 앞뒤에 붙이지 마.\n' +
      'PARTNER: (' + ot.label + '로 쓴 통역과 짧은 반응)\n' +
      'MINE: (PARTNER 줄을 ' + sp.label + '로 다시 옮긴 번역)\n' +
      '4. 불법·폭력·자해·성적 내용·개인정보 요구는 돕지 말고 안전하게 안내해.\n' +
      '5. 상대의 실명·주소·연락처를 묻지 마. 이모지는 쓰지 마.';
  }
  function buildGeminiContents(text, speakerLang) {
    var contents = [];
    var turns = state.aiTurns.slice(-6);
    for (var i = 0; i < turns.length; i++) {
      var t = turns[i];
      contents.push({ role: 'user', parts: [{ text: '[' + t.speakerLang + '] ' + t.src }] });
      contents.push({ role: 'model', parts: [{ text: 'PARTNER: ' + t.partner + (t.mine ? '\nMINE: ' + t.mine : '') }] });
    }
    contents.push({ role: 'user', parts: [{ text: '[' + speakerLang + '] ' + text }] });
    return contents;
  }
  function buildGroqMessages(systemPrompt, text, speakerLang) {
    var messages = [{ role: 'system', content: systemPrompt }];
    var turns = state.aiTurns.slice(-6);
    for (var i = 0; i < turns.length; i++) {
      var t = turns[i];
      messages.push({ role: 'user', content: '[' + t.speakerLang + '] ' + t.src });
      messages.push({ role: 'assistant', content: 'PARTNER: ' + t.partner + (t.mine ? '\nMINE: ' + t.mine : '') });
    }
    messages.push({ role: 'user', content: '[' + speakerLang + '] ' + text });
    return messages;
  }

  function fetchWithTimeout(url, opts, ms) {
    return new Promise(function (resolve, reject) {
      var ctrl = null, timer = null;
      try {
        if (typeof AbortController !== 'undefined') {
          ctrl = new AbortController();
          opts.signal = ctrl.signal;
        }
      } catch (e) {}
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('timeout'));
      }, ms || 30000);
      fetch(url, opts).then(function (res) {
        clearTimeout(timer);
        resolve(res);
      }, function (err) {
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function callGemini(systemPrompt, contents) {
    var key = sanitizeKey(settings.geminiKey);
    if (!key) return Promise.reject(new Error('bad-key'));
    var model = sanitizeModel(settings.geminiModel, 'gemini-2.5-flash');
    var url = 'https://' + GEMINI_HOST + '/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
    var body = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: contents,
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_LOW_AND_ABOVE' }
      ],
      generationConfig: { temperature: 0.7, maxOutputTokens: 1024, topP: 0.95 }
    };
    return fetchWithTimeout(url, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body)
    }, 30000).then(function (res) {
      if (!res.ok) throw new Error('gemini-http-' + res.status);
      return res.json();
    }).then(function (data) {
      if (data && data.promptFeedback && data.promptFeedback.blockReason) return { blocked: true };
      var cand = data && data.candidates && data.candidates[0];
      if (!cand) throw new Error('gemini-empty');
      var fr = cand.finishReason;
      if (fr && (fr === 'SAFETY' || fr === 'PROHIBITED_CONTENT' || fr === 'BLOCKLIST' || fr === 'SPII')) return { blocked: true };
      var parts = (cand.content && cand.content.parts) || [];
      var out = '';
      for (var i = 0; i < parts.length; i++) {
        if (parts[i] && typeof parts[i].text === 'string') out += parts[i].text;
      }
      out = out.trim();
      if (!out) throw new Error('gemini-no-text');
      return { text: out };
    });
  }

  function callGroq(systemPrompt, messages) {
    var key = sanitizeKey(settings.groqKey);
    if (!key) return Promise.reject(new Error('bad-key'));
    var model = sanitizeModel(settings.groqModel, 'llama-3.3-70b-versatile');
    var url = 'https://' + GROQ_HOST + '/openai/v1/chat/completions';
    var body = { model: model, temperature: 0.7, max_tokens: 1024, messages: messages };
    return fetchWithTimeout(url, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
      body: JSON.stringify(body)
    }, 30000).then(function (res) {
      if (!res.ok) throw new Error('groq-http-' + res.status);
      return res.json();
    }).then(function (data) {
      var choice = data && data.choices && data.choices[0];
      var out = choice && choice.message && typeof choice.message.content === 'string' ? choice.message.content.trim() : '';
      if (!out) throw new Error('groq-no-text');
      return { text: out };
    });
  }

  function addPart(a, b) { b = String(b || '').trim(); return a ? (a + ' ' + b) : b; }
  function cleanAiLine(s) {
    s = String(s || '').trim();
    s = s.replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '');
    s = s.replace(/^\*+|\*+$/g, '').trim();
    return s;
  }
  function parseInterpreterOutput(text) {
    var t = String(text == null ? '' : text).replace(/\r/g, '').trim();
    var partner = '', mine = '', cur = '';
    var lines = t.split(/\n+/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (/^PARTNER\s*[:：]/i.test(line)) { cur = 'partner'; partner = addPart(partner, line.replace(/^PARTNER\s*[:：]\s*/i, '')); }
      else if (/^MINE\s*[:：]/i.test(line)) { cur = 'mine'; mine = addPart(mine, line.replace(/^MINE\s*[:：]\s*/i, '')); }
      else if (cur === 'partner') partner = addPart(partner, line);
      else if (cur === 'mine') mine = addPart(mine, line);
      else partner = addPart(partner, line);
    }
    partner = cleanAiLine(partner);
    mine = cleanAiLine(mine);
    if (!partner && mine) { partner = mine; mine = ''; }
    return { partner: partner, mine: mine };
  }

  /* NOVA AI 서버(nova-max-api) 번역 — API 키는 브라우저 코드에 없다. */
  function callNovaTranslate(text, speakerLang, otherLang) {
    return fetchWithTimeout(CALL_TRANSLATE_API, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text, from: speakerLang, to: otherLang })
    }, 25000).then(function (res) {
      if (res.status === 429) throw new Error('nova-429');
      if (!res.ok) throw new Error('nova-http-' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || data.ok !== true || typeof data.translation !== 'string') throw new Error('nova-empty');
      var out = cleanAiLine(data.translation);
      if (!out) throw new Error('nova-empty');
      return { text: out, provider: data.provider || 'nova', model: data.model || '' };
    });
  }

  /* NOVA AI 서버(nova-max-api) /web-demo — 노바와의 실제 대화 */
  function chatWithNova(text) {
    var history = state.chatHistory.slice(-8);
    return fetchWithTimeout(WEB_DEMO_API, {
      method: 'POST', mode: 'cors', credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text, history: history })
    }, 25000).then(function (res) {
      if (res.status === 429) throw new Error('nova-429');
      if (!res.ok) throw new Error('nova-http-' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || data.ok !== true || typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('nova-empty');
      return { text: data.reply.trim(), mood: data.mood || '', model: data.model || '' };
    });
  }

  function aiTranslate(text, speakerLang, otherLang) {
    if (!securePage()) return Promise.reject(new Error('insecure-page'));
    var prov = activeProvider();
    if (prov === 'nova') {
      return callNovaTranslate(text, speakerLang, otherLang).then(function (res) {
        return { ok: true, dst: res.text, back: '', source: 'ai' };
      });
    }
    var prompt = buildInterpreterPrompt(speakerLang, otherLang);
    var p;
    if (prov === 'gemini') p = callGemini(prompt, buildGeminiContents(text, speakerLang));
    else p = callGroq(prompt, buildGroqMessages(prompt, text, speakerLang));
    return p.then(function (res) {
      if (res && res.blocked) return { ok: false, dst: pickText(TEXTS.safe_ai, speakerLang), back: '', source: 'ai' };
      var parsed = parseInterpreterOutput(res.text);
      var partner = parsed.partner || parsed.mine;
      if (!partner) throw new Error('ai-empty');
      return { ok: true, dst: partner, back: (parsed.partner && parsed.mine) ? parsed.mine : '', source: 'ai' };
    });
  }

  function aiErrorText(err, speakerLang) {
    var code = String(err && err.message || '');
    if (code === 'bad-key' || code.indexOf('-401') !== -1 || code.indexOf('-403') !== -1) return pickText(TEXTS.err_auth, speakerLang);
    if (code.indexOf('-429') !== -1) return pickText(TEXTS.err_quota, speakerLang);
    return pickText(TEXTS.err_net, speakerLang);
  }

  /* ─────────────────────────── 통화 흐름 ─────────────────────────── */
  function addCareTurn(side, speakerLang, text) {
    var entry = { id: newId(), kind: 'care', side: side, srcLang: speakerLang, dstLang: speakerLang, srcText: text, dstText: '', backText: '', ok: true, source: 'rule', ts: Date.now() };
    state.log.push(entry);
    trimLog();
    renderLog();
    updateSubtitle(speakerLang, text, speakerLang, '');
    speakReply(pickText(TEXTS.care_say, speakerLang), speakerLang);
  }

  function addBlockedTurn(side, speakerLang, text) {
    var reply = pickText(TEXTS.block, speakerLang);
    var entry = { id: newId(), kind: 'exchange', side: side, srcLang: speakerLang, dstLang: speakerLang, srcText: text, dstText: reply, backText: '', ok: false, source: 'rule', ts: Date.now() };
    state.log.push(entry);
    trimLog();
    renderLog();
    updateSubtitle(speakerLang, text, speakerLang, reply);
    speakReply(reply, speakerLang);
  }

  function handleUserText(raw) {
    if (!state.callActive) { showToast('통화가 끝났어요. 통화 종료 창에서 "다시 걸기"를 눌러 주세요.'); return; }
    var text = String(raw == null ? '' : raw).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
    if (state.busy) { showToast('노바가 생각 중이에요. 잠시만요.'); return; }

    var side = state.side;
    var speakerLang = side === 'me' ? state.myLang : state.partnerLang;
    var otherLang = side === 'me' ? state.partnerLang : state.myLang;

    stopSpeaking(true);
    if (state.listening) abortRecognitionForAudio();

    if (isCrisis(text)) { addCareTurn(side, speakerLang, text); return; }
    if (isUnsafe(text)) { addBlockedTurn(side, speakerLang, text); return; }

    var seq = state.reqSeq;
    var entry = { id: newId(), kind: 'exchange', side: side, srcLang: speakerLang, dstLang: otherLang, srcText: text, dstText: '', backText: '', ok: true, source: 'ai', ts: Date.now() };
    state.log.push(entry);
    trimLog();
    renderLog();
    updateSubtitle(speakerLang, text, otherLang, '');
    setFace('thinking');
    state.busy = true;

    aiTranslate(text, speakerLang, otherLang).then(function (r) { r.source = 'ai'; return r; }).then(function (res) {
      if (seq !== state.reqSeq) return;
      state.busy = false;
      var out = String(res && res.dst != null ? res.dst : '').trim();
      var ok = !!(res && res.ok !== false);
      if (ok && isUnsafe(out)) { out = pickText(TEXTS.safe_out, speakerLang); res.back = ''; ok = false; }
      if (!out) { out = pickText(TEXTS.safe_out, speakerLang); ok = false; }
      entry.dstText = out;
      entry.backText = (res && res.back) ? String(res.back) : '';
      entry.source = res.source || 'ai';
      entry.ok = ok;
      if (!ok) entry.dstLang = speakerLang;
      renderLog();
      updateSubtitle(entry.srcLang, entry.srcText, entry.dstLang, entry.dstText);
      if (ok && entry.source === 'ai') {
        state.aiTurns.push({ speakerLang: speakerLang, otherLang: otherLang, src: text, partner: entry.dstText, mine: entry.backText });
        if (state.aiTurns.length > 8) state.aiTurns = state.aiTurns.slice(-8);
      }
      if (ok) setSide(side === 'me' ? 'partner' : 'me');
      speakReply(entry.dstText, entry.dstLang);
    }).catch(function (err) {
      if (seq !== state.reqSeq) return;
      state.busy = false;
      entry.dstText = aiErrorText(err, speakerLang);
      entry.backText = '';
      entry.ok = false;
      entry.source = 'error';
      entry.dstLang = speakerLang;
      renderLog();
      updateSubtitle(entry.srcLang, entry.srcText, entry.dstLang, entry.dstText);
      setFace('idle');
    });
  }

  /* AI 대화 탭: 노바와 직접 대화 (POST /web-demo) */
  function handleChatText(raw) {
    if (!state.callActive) { showToast('통화가 끝났어요. 통화 종료 창에서 "다시 걸기"를 눌러 주세요.'); return; }
    var text = String(raw == null ? '' : raw).replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
    if (state.busy) { showToast('노바가 생각 중이에요. 잠시만요.'); return; }

    stopSpeaking(true);
    if (state.listening) abortRecognitionForAudio();

    var seq = state.reqSeq;
    if (isCrisis(text)) {
      var careLine = pickText(TEXTS.care_say, 'ko-KR');
      state.chatLog.push({ id: newId(), role: 'user', text: text, ts: Date.now() });
      state.chatLog.push({ id: newId(), role: 'bot', text: careLine, ok: true, source: 'rule', ts: Date.now() });
      trimChatLog();
      renderLog();
      updateChatSubtitle(text, careLine);
      speakReply(careLine, 'ko-KR');
      return;
    }
    if (isUnsafe(text)) {
      var blockLine = pickText(TEXTS.block, 'ko-KR');
      state.chatLog.push({ id: newId(), role: 'user', text: text, ts: Date.now() });
      state.chatLog.push({ id: newId(), role: 'bot', text: blockLine, ok: false, source: 'rule', ts: Date.now() });
      trimChatLog();
      renderLog();
      updateChatSubtitle(text, blockLine);
      speakReply(blockLine, 'ko-KR');
      return;
    }

    state.chatLog.push({ id: newId(), role: 'user', text: text, ts: Date.now() });
    trimChatLog();
    renderLog();
    updateChatSubtitle(text, '');
    setFace('thinking');
    state.busy = true;

    chatWithNova(text).then(function (res) {
      if (seq !== state.reqSeq) return;
      state.busy = false;
      var out = res && res.text ? String(res.text).trim() : '';
      var ok = !!out;
      if (ok && isUnsafe(out)) { out = pickText(TEXTS.safe_out, 'ko-KR'); ok = false; }
      if (!out) out = pickText(TEXTS.chat_err, 'ko-KR');
      state.chatLog.push({ id: newId(), role: 'bot', text: out, ok: ok, source: ok ? 'ai' : 'error', ts: Date.now() });
      trimChatLog();
      if (ok) {
        state.chatHistory.push({ role: 'user', content: text });
        state.chatHistory.push({ role: 'assistant', content: out });
        if (state.chatHistory.length > 16) state.chatHistory = state.chatHistory.slice(-16);
      }
      renderLog();
      updateChatSubtitle(text, out);
      speakReply(out, 'ko-KR');
    }).catch(function (err) {
      if (seq !== state.reqSeq) return;
      state.busy = false;
      var msg = pickText(TEXTS.chat_err, 'ko-KR');
      state.chatLog.push({ id: newId(), role: 'bot', text: msg, ok: false, source: 'error', ts: Date.now() });
      trimChatLog();
      renderLog();
      updateChatSubtitle(text, msg);
      setFace('idle');
    });
  }

  function routeUserText(raw) {
    if (state.mode === 'chat') handleChatText(raw);
    else handleUserText(raw);
  }

  function setSide(side) {
    state.side = side === 'partner' ? 'partner' : 'me';
    updateTurnUI();
  }

  /* ─────────────────────────── 통화 타이머 · 종료 ─────────────────────────── */
  function formatDuration(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    return (h > 0 ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(s);
  }
  function stopCallTimer() {
    if (state.callTimerId) { clearInterval(state.callTimerId); state.callTimerId = null; }
  }
  function startCallTimer() {
    stopCallTimer();
    state.callStart = Date.now();
    if (callTimer) callTimer.textContent = '00:00';
    state.callTimerId = setInterval(function () {
      if (!state.callActive) return;
      if (callTimer) callTimer.textContent = formatDuration(Date.now() - state.callStart);
    }, 500);
  }
  function countTurns() {
    var n = 0;
    for (var i = 0; i < state.log.length; i++) if (state.log[i].kind === 'exchange') n++;
    for (var c = 0; c < state.chatLog.length; c++) if (state.chatLog[c].role === 'user') n++;
    return n;
  }
  function openEndModal(durationText) {
    if (endStat) endStat.textContent = '통화 시간 ' + (durationText || '00:00') + ' · 주고받은 문장 ' + countTurns() + '개';
    openModal(endModal);
  }
  function endCall() {
    if (!state.callActive) { openEndModal(state.lastDuration); return; }
    abortRecognitionForAudio();
    stopSpeaking(true);
    state.callActive = false;
    state.busy = false;
    stopCallTimer();
    state.lastDuration = formatDuration(Date.now() - state.callStart);
    document.body.classList.add('call-ended');
    setFace('idle');
    syncToggleUI();
    openEndModal(state.lastDuration);
  }
  function restartCall() {
    closeModal(endModal);
    abortRecognitionForAudio();
    stopSpeaking(true);
    state.reqSeq += 1;
    state.callActive = true;
    state.busy = false;
    state.side = 'me';
    state.log = [];
    state.aiTurns = [];
    state.chatLog = [];
    state.chatHistory = [];
    document.body.classList.remove('call-ended');
    renderLog();
    updateTurnUI();
    resetSubtitlePlaceholder();
    startCallTimer();
    setFace('idle');
    syncToggleUI();
  }

  /* ─────────────────────────── 음성 인식 (STT) ─────────────────────────── */
  function toggleMic() {
    if (!state.callActive) { openEndModal(state.lastDuration); return; }
    if (state.muted) { showToast('음소거 중이에요. 음소거를 끄면 말할 수 있어요.'); return; }
    if (state.busy) { showToast('노바가 생각 중이에요. 잠시만요.'); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      showToast('이 브라우저는 음성 인식을 지원하지 않아요. 아래 입력칸에 글로 써 주세요.', 3800);
      try { textInput.focus(); } catch (e) {}
      return;
    }
    if (state.listening) { try { state.recognition.stop(); } catch (e) {} return; }

    stopSpeaking(true);
    var speakerLang = state.mode === 'chat' ? 'ko-KR' : currentSpeakerLang();
    var otherLang = state.mode === 'chat' ? 'ko-KR' : currentOtherLang();
    var rec;
    try { rec = new SR(); } catch (e) { showToast('음성 인식을 시작하지 못했어요. 글로 입력해 주세요.'); return; }
    rec.lang = speakerLang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    state.recognition = rec;
    state.listening = true;
    state.micFinal = '';
    if (micBtn) { micBtn.classList.add('is-live'); micBtn.setAttribute('aria-pressed', 'true'); }
    setFace('listening');

    rec.onresult = function (ev) {
      var interim = '', fin = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) fin += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (fin) state.micFinal += fin;
      var show = (state.micFinal + interim).trim();
      if (show) {
        if (state.mode === 'chat') updateChatSubtitle(show.slice(0, MAX_TEXT), '');
        else updateSubtitle(speakerLang, show.slice(0, MAX_TEXT), otherLang, '');
      }
    };
    rec.onerror = function (ev) {
      var code = ev && ev.error ? ev.error : 'unknown';
      var msg = '';
      if (code === 'not-allowed' || code === 'service-not-allowed') msg = '마이크 권한이 필요해요. 브라우저 설정에서 마이크를 허용해 주세요.';
      else if (code === 'no-speech') msg = '소리가 잘 안 들렸어요. 한 번 더 말해 볼래요?';
      else if (code === 'network') msg = '음성 인식 서비스에 연결하지 못했어요. 인터넷을 확인해 주세요.';
      else if (code === 'language-not-supported') msg = '이 언어는 음성 인식을 지원하지 않아요. 아래에 글로 입력해 주세요.';
      else if (code !== 'aborted') msg = '음성 인식을 쓰지 못했어요 (' + code + '). 글로 입력해 주세요.';
      if (msg) showToast(msg, 3600);
    };
    rec.onend = function () {
      var was = state.recognition === rec;
      state.listening = false;
      state.recognition = null;
      if (micBtn) { micBtn.classList.remove('is-live'); micBtn.setAttribute('aria-pressed', 'false'); }
      if (state.face === 'listening') setFace('idle');
      var said = String(state.micFinal || '').trim();
      state.micFinal = '';
      if (was && said) {
        if (textInput) textInput.value = '';
        routeUserText(said);
      }
    };
    try {
      rec.start();
    } catch (e) {
      state.listening = false;
      state.recognition = null;
      if (micBtn) { micBtn.classList.remove('is-live'); micBtn.setAttribute('aria-pressed', 'false'); }
      if (state.face === 'listening') setFace('idle');
      showToast('음성 인식을 시작하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
    }
  }

  /* ─────────────────────────── 모달 ─────────────────────────── */
  function openModal(m) { if (m) m.hidden = false; }
  function closeModal(m) { if (m) m.hidden = true; }
  function closeTopModal() {
    var list = [reportModal, settingsModal, linkModal, endModal];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && !list[i].hidden) { closeModal(list[i]); if (list[i] === reportModal) state.reportTargetId = null; return true; }
    }
    return false;
  }

  /* ─────────────────────────── 설정 ─────────────────────────── */
  function openSettings() {
    if (providerSelect) providerSelect.value = settings.provider;
    if (geminiModel) geminiModel.value = settings.geminiModel;
    if (groqModel) groqModel.value = settings.groqModel;
    if (geminiKey) geminiKey.value = '';
    if (groqKey) groqKey.value = '';
    updateKeyMasks();
    if (providerSelect) providerSelect.value = settings.provider;
    openModal(settingsModal);
  }
  function saveSettings() {
    var prov = providerSelect ? providerSelect.value : 'nova';
    if (prov !== 'gemini' && prov !== 'groq') prov = 'nova';
    var gKeyIn = geminiKey ? geminiKey.value.trim() : '';
    var rKeyIn = groqKey ? groqKey.value.trim() : '';
    var gKey = gKeyIn ? sanitizeKey(gKeyIn) : (settings.geminiKey || '');
    var rKey = rKeyIn ? sanitizeKey(rKeyIn) : (settings.groqKey || '');
    if (gKey === null) { showToast('Gemini 키 형식이 올바르지 않아요. (영문·숫자·- _ . 만)'); return; }
    if (rKey === null) { showToast('Groq 키 형식이 올바르지 않아요. (영문·숫자·- _ . 만)'); return; }
    settings.geminiKey = gKey || '';
    settings.groqKey = rKey || '';
    settings.geminiModel = sanitizeModel(geminiModel ? geminiModel.value : '', 'gemini-2.5-flash');
    settings.groqModel = sanitizeModel(groqModel ? groqModel.value : '', 'llama-3.3-70b-versatile');
    var note = '';
    if (prov === 'gemini' && !settings.geminiKey) { prov = 'nova'; note = ' Gemini 키가 없어서 NOVA AI 실시간 연결로 저장했어요.'; }
    if (prov === 'groq' && !settings.groqKey) { prov = 'nova'; note = ' Groq 키가 없어서 NOVA AI 실시간 연결로 저장했어요.'; }
    settings.provider = prov;
    saveSettingsStore();
    if (geminiKey) geminiKey.value = '';
    if (groqKey) groqKey.value = '';
    updateKeyMasks();
    updateProviderBadge();
    closeModal(settingsModal);
    var p = activeProvider();
    var base = p === 'gemini' ? '설정을 저장했어요. Gemini AI 통역이 켜졌어요.' : (p === 'groq' ? '설정을 저장했어요. Groq AI 통역이 켜졌어요.' : '설정을 저장했어요. NOVA AI 실시간 연결로 동작해요.');
    showToast(base + note, 3200);
  }
  function clearKey(which) {
    if (which === 'gemini') {
      settings.geminiKey = '';
      if (settings.provider === 'gemini') settings.provider = 'nova';
      if (geminiKey) geminiKey.value = '';
    } else {
      settings.groqKey = '';
      if (settings.provider === 'groq') settings.provider = 'nova';
      if (groqKey) groqKey.value = '';
    }
    saveSettingsStore();
    updateKeyMasks();
    updateProviderBadge();
    if (providerSelect) providerSelect.value = settings.provider;
    showToast((which === 'gemini' ? 'Gemini' : 'Groq') + ' 키를 삭제했어요.', 2800);
  }

  /* ─────────────────────────── 내 Call Link 만들기 ─────────────────────────── */
  function openLink() {
    if (linkName) linkName.value = state.linkPrefs.name || '';
    if (linkMyLang) linkMyLang.value = state.myLang;
    if (linkPartnerLang) {
      var p = state.partnerLang;
      if (p === state.myLang) p = defaultOtherLang(state.myLang);
      linkPartnerLang.value = p;
    }
    if (linkGreet) linkGreet.value = (state.linkPrefs.greet === 'hello' || state.linkPrefs.greet === 'friendly' || state.linkPrefs.greet === 'formal') ? state.linkPrefs.greet : 'none';
    refreshLinkOutput();
    openModal(linkModal);
  }
  function refreshLinkOutput() {
    if (!linkUrlText) return;
    var name = sanitizeDisplayName(linkName ? linkName.value : '');
    var my = sanitizeLang(linkMyLang ? linkMyLang.value : '', 'ko-KR');
    var to = sanitizeLang(linkPartnerLang ? linkPartnerLang.value : '', defaultOtherLang(my));
    if (to === my) to = defaultOtherLang(my);
    var greet = (linkGreet && (linkGreet.value === 'hello' || linkGreet.value === 'friendly' || linkGreet.value === 'formal')) ? linkGreet.value : 'none';
    var url = buildCallLink({ name: name, lang: my, to: to, greet: greet });
    state.currentLink = url;
    linkUrlText.textContent = url;
    if (openLinkBtn) openLinkBtn.setAttribute('href', url);
    drawQr(url);
    state.linkPrefs = { name: name, greet: greet };
    saveStore(STORE.link, state.linkPrefs);
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.className = 'sr-only';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function copyCurrentLink() {
    var url = state.currentLink || (linkUrlText ? linkUrlText.textContent : '');
    if (!url) return;
    var done = function (ok) {
      showToast(ok ? '📋 Call Link를 복사했어요!' : '복사가 안 됐어요. 링크를 길게 눌러 직접 복사해 주세요.', ok ? 2600 : 3800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(fallbackCopy(url)); });
    } else {
      done(fallbackCopy(url));
    }
  }

  /* ─────────────────────────── 신고 ─────────────────────────── */
  function openReport(id) {
    state.reportTargetId = id;
    openModal(reportModal);
  }
  function confirmReport() {
    var id = state.reportTargetId;
    state.reportTargetId = null;
    closeModal(reportModal);
    if (!id) return;
    state.reported[id] = true;
    var ids = Object.keys(state.reported);
    if (ids.length > 60) { delete state.reported[ids[0]]; }
    saveStore(STORE.reported, Object.keys(state.reported));
    if (state.face === 'speaking') { stopSpeaking(true); setFace('idle'); }
    renderLog();
    showToast('🚩 신고해서 이 답변을 숨겼어요.');
  }

  /* ─────────────────────────── QR 코드 (외부 API 없음 · 모델 2 · 바이트 모드 · ECC M · 버전 1~10) ─────────────────────────── */
  var QR_ECC_M = [null,
    { ec: 10, blocks: [[1, 16]] },
    { ec: 16, blocks: [[1, 28]] },
    { ec: 26, blocks: [[1, 44]] },
    { ec: 18, blocks: [[2, 32]] },
    { ec: 24, blocks: [[2, 43]] },
    { ec: 16, blocks: [[4, 27]] },
    { ec: 18, blocks: [[4, 31]] },
    { ec: 22, blocks: [[2, 38], [2, 39]] },
    { ec: 22, blocks: [[3, 36], [2, 37]] },
    { ec: 26, blocks: [[4, 43], [1, 44]] }
  ];
  var QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

  function qrGfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xFF;
  }
  function qrRsDivisor(degree) {
    var res = [];
    for (var i = 0; i < degree - 1; i++) res.push(0);
    res.push(1);
    var root = 1;
    for (var a = 0; a < degree; a++) {
      for (var j = 0; j < res.length; j++) {
        res[j] = qrGfMul(res[j], root);
        if (j + 1 < res.length) res[j] ^= res[j + 1];
      }
      root = qrGfMul(root, 2);
    }
    return res;
  }
  function qrRsRemainder(data, divisor) {
    var res = [];
    for (var i = 0; i < divisor.length; i++) res.push(0);
    for (var k = 0; k < data.length; k++) {
      var factor = data[k] ^ res.shift();
      res.push(0);
      for (var j = 0; j < divisor.length; j++) res[j] ^= qrGfMul(divisor[j], factor);
    }
    return res;
  }
  function qrUtf8(text) {
    if (typeof TextEncoder !== 'undefined') {
      try { return Array.prototype.slice.call(new TextEncoder().encode(text)); } catch (e) {}
    }
    var out = [], s = unescape(encodeURIComponent(text));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function qrEncode(text) {
    var str = String(text == null ? '' : text);
    var bytes = qrUtf8(str);
    var ver = 0, totalData = 0;
    for (var v = 1; v <= 10; v++) {
      var info = QR_ECC_M[v], cap = 0;
      for (var g = 0; g < info.blocks.length; g++) cap += info.blocks[g][0] * info.blocks[g][1];
      var headerBits = 4 + (v <= 9 ? 8 : 16);
      var maxBytes = Math.floor((cap * 8 - headerBits) / 8);
      if (bytes.length <= maxBytes) { ver = v; totalData = cap; break; }
    }
    if (!ver) return null;
    var ecInfo = QR_ECC_M[ver];

    var bits = [];
    function pushBits(val, len) { for (var b = len - 1; b >= 0; b--) bits.push((val >>> b) & 1); }
    pushBits(4, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (var bi = 0; bi < bytes.length; bi++) pushBits(bytes[bi], 8);
    var maxBits = totalData * 8;
    for (var t = 0; t < 4 && bits.length < maxBits; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var dataCw = [];
    for (var p = 0; p < bits.length; p += 8) {
      var byteVal = 0;
      for (var q = 0; q < 8; q++) byteVal = (byteVal << 1) | bits[p + q];
      dataCw.push(byteVal);
    }
    var padBytes = [0xEC, 0x11], pi = 0;
    while (dataCw.length < totalData) { dataCw.push(padBytes[pi & 1]); pi++; }

    var divisor = qrRsDivisor(ecInfo.ec);
    var blocks = [], off = 0;
    for (var gg = 0; gg < ecInfo.blocks.length; gg++) {
      var cnt = ecInfo.blocks[gg][0], dcw = ecInfo.blocks[gg][1];
      for (var c = 0; c < cnt; c++) {
        var chunk = dataCw.slice(off, off + dcw);
        off += dcw;
        blocks.push({ data: chunk, ec: qrRsRemainder(chunk, divisor) });
      }
    }
    var allCw = [], maxD = 0;
    for (var b2 = 0; b2 < blocks.length; b2++) if (blocks[b2].data.length > maxD) maxD = blocks[b2].data.length;
    for (var di = 0; di < maxD; di++) for (var b3 = 0; b3 < blocks.length; b3++) if (di < blocks[b3].data.length) allCw.push(blocks[b3].data[di]);
    for (var ei = 0; ei < ecInfo.ec; ei++) for (var b4 = 0; b4 < blocks.length; b4++) allCw.push(blocks[b4].ec[ei]);

    var size = ver * 4 + 17;
    var modules = new Uint8Array(size * size);
    var isFunc = new Uint8Array(size * size);
    function setFunc(x, y, dark) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      isFunc[y * size + x] = 1;
      modules[y * size + x] = dark ? 1 : 0;
    }

    function drawFinder(cx, cy) {
      for (var dy = -1; dy <= 7; dy++) {
        for (var dx = -1; dx <= 7; dx++) {
          var x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          var dark = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 &&
            (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
          setFunc(x, y, dark);
        }
      }
    }
    drawFinder(0, 0);
    drawFinder(size - 7, 0);
    drawFinder(0, size - 7);

    for (var ti = 8; ti < size - 8; ti++) {
      setFunc(6, ti, ti % 2 === 0);
      setFunc(ti, 6, ti % 2 === 0);
    }

    var pos = QR_ALIGN[ver];
    for (var ai = 0; ai < pos.length; ai++) {
      for (var aj = 0; aj < pos.length; aj++) {
        var acx = pos[ai], acy = pos[aj];
        if (isFunc[acy * size + acx]) continue;
        for (var ady = -2; ady <= 2; ady++) {
          for (var adx = -2; adx <= 2; adx++) {
            setFunc(acx + adx, acy + ady, Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
          }
        }
      }
    }

    if (ver >= 7) {
      var remV = ver;
      for (var iv = 0; iv < 12; iv++) remV = (remV << 1) ^ ((remV >>> 11) * 0x1F25);
      var bitsV = (ver << 12) | remV;
      for (var i6 = 0; i6 < 18; i6++) {
        var bitV = (bitsV >>> i6) & 1;
        var a6 = size - 11 + (i6 % 3), b6 = Math.floor(i6 / 3);
        setFunc(a6, b6, bitV);
        setFunc(b6, a6, bitV);
      }
    }

    function drawFormat(mask) {
      var data = (0 << 3) | mask; /* ECC M = 00 */
      var rem = data;
      for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bitsF = ((data << 10) | rem) ^ 0x5412;
      function gb(v2, idx) { return (v2 >>> idx) & 1; }
      for (var i2 = 0; i2 <= 5; i2++) setFunc(8, i2, gb(bitsF, i2));
      setFunc(8, 7, gb(bitsF, 6));
      setFunc(8, 8, gb(bitsF, 7));
      setFunc(7, 8, gb(bitsF, 8));
      for (var i3 = 9; i3 < 15; i3++) setFunc(14 - i3, 8, gb(bitsF, i3));
      for (var i4 = 0; i4 < 8; i4++) setFunc(size - 1 - i4, 8, gb(bitsF, i4));
      for (var i5 = 8; i5 < 15; i5++) setFunc(8, size - 15 + i5, gb(bitsF, i5));
      setFunc(8, size - 8, true); /* 항상 검은 모듈 */
    }
    drawFormat(0);

    var bitIdx = 0, totalBits = allCw.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x2 = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y2 = upward ? size - 1 - vert : vert;
          if (!isFunc[y2 * size + x2] && bitIdx < totalBits) {
            modules[y2 * size + x2] = (allCw[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
        }
      }
    }

    function maskBit(mask, x, y) {
      switch (mask) {
        case 0: return (x + y) % 2 === 0;
        case 1: return y % 2 === 0;
        case 2: return x % 3 === 0;
        case 3: return (x + y) % 3 === 0;
        case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
        case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
        case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
        case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      }
      return false;
    }
    function applyMask(mask) {
      for (var y = 0; y < size; y++) {
        for (var x = 0; x < size; x++) {
          if (isFunc[y * size + x]) continue;
          if (maskBit(mask, x, y)) modules[y * size + x] ^= 1;
        }
      }
    }
    function penalty() {
      var score = 0, x, y, run;
      /* 규칙 1: 같은 색 5칸 이상 연속 */
      for (y = 0; y < size; y++) {
        run = 1;
        for (x = 1; x < size; x++) {
          if (modules[y * size + x] === modules[y * size + x - 1]) run++;
          else { if (run >= 5) score += run - 2; run = 1; }
        }
        if (run >= 5) score += run - 2;
      }
      for (x = 0; x < size; x++) {
        run = 1;
        for (y = 1; y < size; y++) {
          if (modules[y * size + x] === modules[(y - 1) * size + x]) run++;
          else { if (run >= 5) score += run - 2; run = 1; }
        }
        if (run >= 5) score += run - 2;
      }
      /* 규칙 2: 2×2 같은 색 블록 */
      for (y = 0; y < size - 1; y++) {
        for (x = 0; x < size - 1; x++) {
          var c0 = modules[y * size + x];
          if (c0 === modules[y * size + x + 1] && c0 === modules[(y + 1) * size + x] && c0 === modules[(y + 1) * size + x + 1]) score += 3;
        }
      }
      /* 규칙 3: 1:1:3:1:1 + 흰 4칸 패턴 */
      var P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
      function matchAt(getter, start) {
        var a1 = true, a2 = true;
        for (var k = 0; k < 11; k++) {
          var mv = getter(start + k);
          if (mv !== P1[k]) a1 = false;
          if (mv !== P2[k]) a2 = false;
        }
        return (a1 ? 1 : 0) + (a2 ? 1 : 0);
      }
      for (y = 0; y < size; y++) {
        for (var sx = 0; sx + 11 <= size; sx++) {
          score += 40 * matchAt((function (row) { return function (i) { return modules[row * size + i]; }; })(y), sx);
        }
      }
      for (x = 0; x < size; x++) {
        for (var sy = 0; sy + 11 <= size; sy++) {
          score += 40 * matchAt((function (col) { return function (i) { return modules[i * size + col]; }; })(x), sy);
        }
      }
      /* 규칙 4: 검은 칸 비율 */
      var dark = 0;
      for (var m = 0; m < modules.length; m++) if (modules[m]) dark++;
      var total = size * size;
      var k4 = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      if (k4 > 0) score += k4 * 10;
      return score;
    }

    var bestMask = 0, bestScore = Infinity;
    for (var mk = 0; mk < 8; mk++) {
      applyMask(mk);
      drawFormat(mk);
      var sc = penalty();
      if (sc < bestScore) { bestScore = sc; bestMask = mk; }
      applyMask(mk);
    }
    applyMask(bestMask);
    drawFormat(bestMask);
    return { size: size, version: ver, mask: bestMask, modules: modules };
  }

  function drawQr(text) {
    if (!qrCanvas) return;
    try {
      var qr = qrEncode(text);
      if (!qr) {
        if (qrNote) qrNote.textContent = '링크가 너무 길어 QR을 만들 수 없어요. 링크를 복사해 주세요.';
        return;
      }
      var margin = 4, total = qr.size + margin * 2;
      var scale = Math.max(2, Math.floor(392 / total));
      var px = total * scale;
      qrCanvas.width = px;
      qrCanvas.height = px;
      var ctx = qrCanvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, px, px);
      ctx.fillStyle = '#05070E';
      for (var y = 0; y < qr.size; y++) {
        for (var x = 0; x < qr.size; x++) {
          if (qr.modules[y * qr.size + x]) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
        }
      }
      if (qrNote) qrNote.textContent = 'QR 코드는 외부 API 없이 이 기기에서 바로 만들어요. (QR 버전 ' + qr.version + ')';
    } catch (e) {
      if (qrNote) qrNote.textContent = 'QR을 만들지 못했어요. 링크를 복사해 주세요.';
    }
  }

  /* ─────────────────────────── 언어 변경 · 토글 ─────────────────────────── */
  function onLangChanged() {
    if (state.listening) abortRecognitionForAudio();
    stopSpeaking(true);
    syncLangUI();
    updateTurnUI();
    if (state.face === 'idle') updateStatus();
  }
  function onMyLangChange() {
    var next = sanitizeLang(myLangSelect ? myLangSelect.value : '', 'ko-KR');
    if (next === state.partnerLang) {
      var prev = state.myLang;
      state.myLang = next;
      state.partnerLang = (prev && prev !== next) ? prev : defaultOtherLang(next);
    } else {
      state.myLang = next;
    }
    onLangChanged();
  }
  function onPartnerLangChange() {
    var next = sanitizeLang(partnerLangSelect ? partnerLangSelect.value : '', 'en-US');
    if (next === state.myLang) {
      var prev = state.partnerLang;
      state.partnerLang = next;
      state.myLang = (prev && prev !== next) ? prev : defaultOtherLang(next);
    } else {
      state.partnerLang = next;
    }
    onLangChanged();
  }
  function swapLangs() {
    var t = state.myLang;
    state.myLang = state.partnerLang;
    state.partnerLang = t;
    onLangChanged();
    showToast('⇄ 언어를 맞바꿨어요. 이제 내 언어는 ' + langLabel(state.myLang) + '예요.');
  }
  function toggleMute() {
    state.muted = !state.muted;
    if (state.muted) abortRecognitionForAudio();
    syncToggleUI();
    updateStatus();
    showToast(state.muted ? '🔇 마이크를 음소거했어요.' : '🎤 음소거를 풀었어요. 이제 말할 수 있어요.');
  }
  function toggleVoice() {
    state.voiceOn = !state.voiceOn;
    settings.voiceOn = state.voiceOn;
    saveSettingsStore();
    if (!state.voiceOn) {
      stopSpeaking(true);
      if (state.face === 'speaking') setFace('idle');
    }
    syncToggleUI();
    showToast(state.voiceOn ? '🔊 음성 통역을 켰어요.' : '🔇 음성 통역을 껐어요. 자막으로 볼 수 있어요.');
  }
  function toggleSubtitle() {
    state.subtitleOn = !state.subtitleOn;
    settings.subtitleOn = state.subtitleOn;
    saveSettingsStore();
    syncToggleUI();
    showToast(state.subtitleOn ? '💬 자막을 켰어요.' : '💬 자막을 숨겼어요.');
  }

  /* ─────────────────────────── 초기화 · 적용 ─────────────────────────── */
  function loadStateFromStore() {
    var d = defaultSettings();
    settings.provider = (settings.provider === 'gemini' || settings.provider === 'groq') ? settings.provider : 'nova';
    var gk = sanitizeKey(settings.geminiKey); settings.geminiKey = gk || '';
    var rk = sanitizeKey(settings.groqKey); settings.groqKey = rk || '';
    settings.geminiModel = sanitizeModel(settings.geminiModel, d.geminiModel);
    settings.groqModel = sanitizeModel(settings.groqModel, d.groqModel);
    settings.voiceOn = settings.voiceOn !== false;
    settings.subtitleOn = settings.subtitleOn !== false;
    if (settings.provider === 'gemini' && !settings.geminiKey) settings.provider = 'nova';
    if (settings.provider === 'groq' && !settings.groqKey) settings.provider = 'nova';
    state.voiceOn = settings.voiceOn;
    state.subtitleOn = settings.subtitleOn;

    var rep = loadStore(STORE.reported, null);
    if (Array.isArray(rep)) {
      for (var i = 0; i < rep.length; i++) if (typeof rep[i] === 'string') state.reported[rep[i]] = true;
    }
    var lp = loadStore(STORE.link, null);
    if (lp && typeof lp === 'object') {
      state.linkPrefs.name = sanitizeDisplayName(lp.name || '');
      state.linkPrefs.greet = (lp.greet === 'hello' || lp.greet === 'friendly' || lp.greet === 'formal') ? lp.greet : 'none';
    }
  }

  function populateSelects() {
    var sels = [myLangSelect, partnerLangSelect, linkMyLang, linkPartnerLang];
    for (var s = 0; s < sels.length; s++) {
      var sel = sels[s];
      if (!sel) continue;
      clearNode(sel);
      for (var i = 0; i < LANG_ORDER.length; i++) {
        var code = LANG_ORDER[i];
        var opt = document.createElement('option');
        opt.value = code;
        opt.textContent = LANGS[code].label + ' (' + LANGS[code].short + ')';
        sel.appendChild(opt);
      }
    }
  }

  function applyCallParams() {
    var parsed = parseCallParams(location.search);
    if (parsed.openerLang) state.myLang = parsed.openerLang;
    if (parsed.senderLang && parsed.senderLang !== state.myLang) state.partnerLang = parsed.senderLang;
    if (state.partnerLang === state.myLang) state.partnerLang = defaultOtherLang(state.myLang);
    state.fromName = parsed.fromName || '';
    state.greet = parsed.greet || 'none';
    state.fromLink = !!parsed.fromLink;

    /* 주소창에는 안전한 파라미터만 남기고, 키처럼 보이는 값은 지웁니다 */
    var clean = cleanQueryFromParsed(parsed);
    var want = clean ? ('?' + clean) : '';
    if (location.search && location.search !== want) {
      try { history.replaceState(null, '', location.pathname + want); } catch (e) {}
    }
    return parsed;
  }

  function showBanner() {
    if (!linkBanner) return;
    var txt;
    if (state.fromName) {
      txt = state.fromName + '님이 보낸 Call Link예요 · ' + state.fromName + '님은 ' + langLabel(state.partnerLang) + '로 말해요';
    } else {
      txt = 'Call Link로 연결됐어요 · 내 언어 ' + langLabel(state.myLang) + ' · 상대 언어 ' + langLabel(state.partnerLang);
    }
    linkBannerText.textContent = txt;
    linkBanner.hidden = false;
  }

  function applyGreeting() {
    if (state.greet === 'none' || !GREETINGS[state.greet]) return;
    var g = GREETINGS[state.greet];
    var entry = {
      id: newId(), kind: 'greet', side: 'partner',
      srcLang: state.myLang, dstLang: state.partnerLang,
      srcText: g[langKey(state.myLang)] || g.en,
      dstText: g[langKey(state.partnerLang)] || g.en,
      backText: '', ok: true, source: 'greet', ts: Date.now()
    };
    state.greetSpeech = entry.srcText;
    state.log.push(entry);
    renderLog();
    updateSubtitle(entry.srcLang, entry.srcText, entry.dstLang, entry.dstText);
    if (greetPlayBtn) greetPlayBtn.hidden = false;
  }

  function registerServiceWorker() {
    try {
      if (!('serviceWorker' in navigator)) return;
      if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    } catch (e) {}
  }

  /* ─────────────────────────── 모드 탭 (AI 대화 · 실시간 통역) ─────────────────────────── */
  function syncModeUI() {
    var isChat = state.mode !== 'translate';
    if (tabChat) {
      tabChat.classList.toggle('is-active', isChat);
      tabChat.setAttribute('aria-selected', isChat ? 'true' : 'false');
    }
    if (tabTranslate) {
      tabTranslate.classList.toggle('is-active', !isChat);
      tabTranslate.setAttribute('aria-selected', isChat ? 'false' : 'true');
    }
    if (langBar) langBar.hidden = isChat;
    if (document.body) document.body.setAttribute('data-mode', isChat ? 'chat' : 'translate');
  }
  function setMode(next) {
    next = next === 'translate' ? 'translate' : 'chat';
    if (state.mode === next) return;
    state.mode = next;
    state.reqSeq += 1;
    abortRecognitionForAudio();
    stopSpeaking(true);
    state.busy = false;
    if (state.face !== 'idle') setFace('idle');
    syncModeUI();
    restoreSubtitleForMode();
    updateTurnUI();
    renderLog();
    updateStatus();
  }

  /* ─────────────────────────── 이벤트 ─────────────────────────── */
  function onStageActivate() {
    if (!state.callActive) { openEndModal(state.lastDuration); return; }
    toggleMic();
  }

  function bindEvents() {
    if (tabChat) tabChat.addEventListener('click', function () { setMode('chat'); });
    if (tabTranslate) tabTranslate.addEventListener('click', function () { setMode('translate'); });
    if (settingsBtn) settingsBtn.addEventListener('click', openSettings);
    if (linkBtn) linkBtn.addEventListener('click', openLink);
    if (settingsCancel) settingsCancel.addEventListener('click', function () { closeModal(settingsModal); });
    if (settingsSave) settingsSave.addEventListener('click', saveSettings);
    if (clearGeminiKey) clearGeminiKey.addEventListener('click', function () { clearKey('gemini'); });
    if (clearGroqKey) clearGroqKey.addEventListener('click', function () { clearKey('groq'); });

    if (linkCloseBtn) linkCloseBtn.addEventListener('click', function () { closeModal(linkModal); });
    if (linkName) linkName.addEventListener('input', refreshLinkOutput);
    if (linkMyLang) linkMyLang.addEventListener('change', function () {
      var my = sanitizeLang(linkMyLang.value, 'ko-KR');
      if (linkPartnerLang && sanitizeLang(linkPartnerLang.value, 'en-US') === my) linkPartnerLang.value = defaultOtherLang(my);
      refreshLinkOutput();
    });
    if (linkPartnerLang) linkPartnerLang.addEventListener('change', function () {
      var to = sanitizeLang(linkPartnerLang.value, 'en-US');
      if (linkMyLang && sanitizeLang(linkMyLang.value, 'ko-KR') === to) linkMyLang.value = defaultOtherLang(to);
      refreshLinkOutput();
    });
    if (linkGreet) linkGreet.addEventListener('change', refreshLinkOutput);
    if (copyLinkBtn) copyLinkBtn.addEventListener('click', copyCurrentLink);

    if (myLangSelect) myLangSelect.addEventListener('change', onMyLangChange);
    if (partnerLangSelect) partnerLangSelect.addEventListener('change', onPartnerLangChange);
    if (swapLangBtn) swapLangBtn.addEventListener('click', swapLangs);

    if (stage) {
      stage.addEventListener('click', onStageActivate);
      stage.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onStageActivate(); }
      });
    }
    if (micBtn) micBtn.addEventListener('click', function (ev) { ev.stopPropagation(); toggleMic(); });

    if (muteBtn) muteBtn.addEventListener('click', toggleMute);
    if (voiceBtn) voiceBtn.addEventListener('click', toggleVoice);
    if (subBtn) subBtn.addEventListener('click', toggleSubtitle);
    if (endBtn) endBtn.addEventListener('click', endCall);

    if (endCloseBtn) endCloseBtn.addEventListener('click', function () { closeModal(endModal); });
    if (endAgainBtn) endAgainBtn.addEventListener('click', restartCall);
    if (endLinkBtn) endLinkBtn.addEventListener('click', function () { closeModal(endModal); openLink(); });

    if (reportCancel) reportCancel.addEventListener('click', function () { state.reportTargetId = null; closeModal(reportModal); });
    if (reportConfirm) reportConfirm.addEventListener('click', confirmReport);

    if (quickChips) quickChips.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== quickChips && !(t.getAttribute && (t.getAttribute('data-phrase') || t.getAttribute('data-chat-chip')))) t = t.parentNode;
      if (t && t !== quickChips && t.getAttribute) {
        var chatVal = t.getAttribute('data-chat-chip');
        if (chatVal) { routeUserText(chatVal); return; }
        var p = PHRASE_BY_ID[t.getAttribute('data-phrase')];
        if (p) routeUserText(p[langKey(currentSpeakerLang())] || p.en);
      }
    });

    if (callLog) callLog.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== callLog && !(t.getAttribute && t.getAttribute('data-report-id'))) t = t.parentNode;
      if (t && t !== callLog && t.getAttribute) openReport(t.getAttribute('data-report-id'));
    });

    if (textForm) textForm.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var v = textInput ? textInput.value : '';
      if (textInput) textInput.value = '';
      routeUserText(v);
    });

    if (greetPlayBtn) greetPlayBtn.addEventListener('click', function () {
      if (!state.greetSpeech) return;
      if (!state.voiceOn) { showToast('음성이 꺼져 있어요. 🔊 음성을 켜면 들을 수 있어요.'); return; }
      speakReply(state.greetSpeech, state.myLang);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') closeTopModal();
    });
  }

  /* ─────────────────────────── 시작 ─────────────────────────── */
  function init() {
    cacheDom();
    populateSelects();
    loadStateFromStore();
    var parsed = applyCallParams();
    if (parsed.fromLink) state.mode = 'translate';
    syncModeUI();
    syncLangUI();
    syncToggleUI();
    updateProviderBadge();
    updateKeyMasks();
    hookVoiceEvents();
    updateTurnUI();
    renderLog();
    resetSubtitlePlaceholder();
    startCallTimer();
    setFace('idle');
    bindEvents();
    if (parsed.fromLink) showBanner();
    applyGreeting();
    registerServiceWorker();
    if (parsed.stripped.length) {
      setTimeout(function () {
        showToast('🔒 주소에 있던 API 키는 안전하게 지웠어요. 키는 ⚙ 설정에서만 넣어 주세요.', 4200);
      }, 400);
    }
  }

  /* 테스트·검증용 읽기 전용 도우미 (비밀값 없음) */
  try {
    window.NovaCallLink = Object.freeze({
      version: PAGE_VERSION,
      isUnsafe: isUnsafe,
      isCrisis: isCrisis,
      sanitizeLang: sanitizeLang,
      sanitizeDisplayName: sanitizeDisplayName,
      sanitizeKey: sanitizeKey,
      sanitizeModel: sanitizeModel,
      maskKey: maskKey,
      looksLikeKeyValue: looksLikeKeyValue,
      parseCallParams: parseCallParams,
      buildCallLink: buildCallLink,
      parseInterpreterOutput: parseInterpreterOutput,
      buildInterpreterPrompt: buildInterpreterPrompt,
      qrEncode: qrEncode,
      qrToText: function (text) {
        var qr = qrEncode(text);
        if (!qr) return '';
        var rows = [];
        for (var y = 0; y < qr.size; y++) {
          var r = '';
          for (var x = 0; x < qr.size; x++) r += qr.modules[y * qr.size + x] ? '1' : '0';
          rows.push(r);
        }
        return rows.join('\n');
      },
      getState: function () {
        return {
          mode: state.mode,
          myLang: state.myLang, partnerLang: state.partnerLang, side: state.side, face: state.face,
          callActive: state.callActive, busy: state.busy, provider: activeProvider(), logCount: state.log.length,
          chatCount: state.chatLog.length,
          voiceOn: state.voiceOn, subtitleOn: state.subtitleOn, muted: state.muted,
          fromName: state.fromName, greet: state.greet, fromLink: state.fromLink,
          currentLink: state.currentLink, reported: Object.keys(state.reported).length
        };
      }
    });
  } catch (e) {}

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
