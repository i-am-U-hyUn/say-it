/* SAY·IT — TR-01 · pocket speaking translator
   Type → translate (MyMemory free API, optional BYOK AI) → speak (Web Speech API). */
(function () {
  'use strict';

  var LANGS = window.SAYIT_LANGS;
  var ORDER = window.SAYIT_LANG_ORDER;
  var CATS = window.SAYIT_CATEGORIES;
  var PHRASES = window.SAYIT_PHRASES;

  function $(id) { return document.getElementById(id); }

  var LS_SET = 'sayit.settings.v1';
  var LS_HIST = 'sayit.history.v1';

  var DEFAULTS = {
    theme: 'light',
    src: 'ko',
    tgt: 'en',
    rate: 1,
    autoSpeak: true,
    voices: {},
    provider: 'none',
    keys: { openai: '', gemini: '' },
    models: { openai: 'gpt-4o-mini', gemini: 'gemini-2.5-flash' },
    tone: 'natural',
    cat: 'daily'
  };

  var PLACEHOLDERS = {
    ko: '하고 싶은 말을 적으면 바로 번역돼요',
    en: 'Type what you want to say — it translates as you type',
    ja: '言いたいことを入力すると、すぐに翻訳されます',
    zh: '输入想说的话，马上帮你翻译',
    es: 'Escribe lo que quieres decir — se traduce al instante',
    fr: 'Écrivez ce que vous voulez dire — la traduction est instantanée',
    de: 'Schreib, was du sagen willst — es wird sofort übersetzt'
  };

  var TONE_LABEL = { natural: '자연스럽게', polite: '정중하게', business: '비즈니스', casual: '캐주얼' };
  var TONE_PROMPT = {
    natural: 'Tone: natural, idiomatic, easy to say out loud.',
    polite: 'Tone: polite and courteous, appropriate for speaking to a stranger or an elder.',
    business: 'Tone: concise, professional business register.',
    casual: 'Tone: casual and friendly, as between close friends.'
  };

  var ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.2 5.3v13.4L19 12z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.4"/><path d="M15.5 8.5V6.9A2.4 2.4 0 0 0 13.1 4.5H6.9A2.4 2.4 0 0 0 4.5 6.9v6.2a2.4 2.4 0 0 0 2.4 2.4h1.6"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };

  /* ───────────── state ───────────── */

  function loadJSON(key, fb) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fb;
      var o = JSON.parse(raw);
      return o && typeof o === 'object' ? o : fb;
    } catch (e) { return fb; }
  }

  var settings = Object.assign({}, DEFAULTS, loadJSON(LS_SET, {}));
  settings.keys = Object.assign({}, DEFAULTS.keys, settings.keys || {});
  settings.models = Object.assign({}, DEFAULTS.models, settings.models || {});
  settings.voices = settings.voices && typeof settings.voices === 'object' ? settings.voices : {};
  if (!LANGS[settings.src]) settings.src = 'ko';
  if (!LANGS[settings.tgt]) settings.tgt = 'en';
  if (settings.src === settings.tgt) settings.tgt = settings.src === 'ko' ? 'en' : 'ko';
  settings.rate = Number(settings.rate);
  if ([0.75, 1, 1.25].indexOf(settings.rate) < 0) settings.rate = 1;
  if (settings.provider !== 'openai' && settings.provider !== 'gemini') settings.provider = 'none';
  if (!TONE_LABEL[settings.tone]) settings.tone = 'natural';
  if (!CATS.some(function (c) { return c.id === settings.cat; })) settings.cat = 'daily';
  settings.autoSpeak = settings.autoSpeak !== false;

  var history = loadJSON(LS_HIST, []);
  if (!Array.isArray(history)) history = [];
  history = history.filter(function (h) { return h && typeof h.text === 'string' && typeof h.translation === 'string' && LANGS[h.src] && LANGS[h.tgt]; });

  function saveSettings() { try { localStorage.setItem(LS_SET, JSON.stringify(settings)); } catch (e) {} }
  function saveHistory() { try { localStorage.setItem(LS_HIST, JSON.stringify(history.slice(0, 50))); } catch (e) {} }

  var memo = new Map();          // in-session translation cache (saves free quota)
  var current = null;            // { text, translation, src, tgt, source, tone }
  var errorLed = null;           // { state, label } shown when idle after a failure
  var reqSeq = 0, translating = false;
  var debounceTimer = null, autoSpeakTimer = null, commitTimer = null;
  var langOpenFor = null;
  var toastTimer = null, clearConfirmTimer = null;
  var voices = [];
  var voicesSignature = '';
  var speaking = false, speakSession = 0, watchdog = null;
  var presentOpen = false;

  var el = {
    app: $('app'), led: $('led'), ledLabel: $('ledLabel'),
    srcBtn: $('srcBtn'), srcCode: $('srcCode'), srcName: $('srcName'),
    tgtBtn: $('tgtBtn'), tgtCode: $('tgtCode'), tgtName: $('tgtName'),
    swapBtn: $('swapBtn'), langPop: $('langPop'),
    input: $('input'), clearBtn: $('clearBtn'), charCount: $('charCount'), inputLangLabel: $('inputLangLabel'),
    outCard: $('outCard'), outLang: $('outLang'), eq: $('eq'), badge: $('badge'), outText: $('outText'),
    notice: $('notice'), noticeTitle: $('noticeTitle'), noticeText: $('noticeText'), noticeActions: $('noticeActions'),
    replayBtn: $('replayBtn'), copyBtn: $('copyBtn'), presentBtn: $('presentBtn'),
    speakBtn: $('speakBtn'), speakLabel: $('speakLabel'), autoBtn: $('autoBtn'), speedSeg: $('speedSeg'),
    chipTabs: $('chipTabs'), chipTrack: $('chipTrack'),
    historyBtn: $('historyBtn'), historyCount: $('historyCount'), historyScrim: $('historyScrim'),
    historySheet: $('historySheet'), clearHistoryBtn: $('clearHistoryBtn'), historyCloseBtn: $('historyCloseBtn'),
    histCountLabel: $('histCountLabel'), histList: $('histList'), histEmpty: $('histEmpty'),
    themeBtn: $('themeBtn'), settingsBtn: $('settingsBtn'), settingsScrim: $('settingsScrim'),
    settingsSheet: $('settingsSheet'), settingsCloseBtn: $('settingsCloseBtn'),
    voiceLangLabel: $('voiceLangLabel'), voiceSelect: $('voiceSelect'), voiceTestBtn: $('voiceTestBtn'), voiceHint: $('voiceHint'),
    providerSelect: $('providerSelect'), byokFields: $('byokFields'), apiKeyInput: $('apiKeyInput'),
    modelInput: $('modelInput'), toneSeg: $('toneSeg'), byokTestBtn: $('byokTestBtn'), byokClearBtn: $('byokClearBtn'), byokStatus: $('byokStatus'),
    present: $('present'), presentLang: $('presentLang'), presentClose: $('presentClose'), presentSrc: $('presentSrc'),
    presentWrap: $('presentWrap'), presentText: $('presentText'), presentEq: $('presentEq'),
    presentReplay: $('presentReplay'), presentReplayLabel: $('presentReplayLabel'),
    toast: $('toast'), themeColor: $('themeColor')
  };

  /* ───────────── small helpers ───────────── */

  function normText(s) {
    return String(s).toLowerCase().normalize('NFC')
      .replace(/[\s.,!?。、，！？…'"“”‘’`~·:;()\[\]\-–—]/g, '');
  }

  var phraseIndex = null;
  function buildPhraseIndex() {
    phraseIndex = {};
    PHRASES.forEach(function (p) {
      ORDER.forEach(function (code) { phraseIndex[code + '|' + normText(p[code])] = p; });
    });
  }
  function findPhrase(text, src, tgt) {
    if (!phraseIndex) buildPhraseIndex();
    var p = phraseIndex[src + '|' + normText(text)];
    return p ? p[tgt] : null;
  }

  var decTa = document.createElement('textarea');
  function decodeEntities(s) { decTa.innerHTML = s; return decTa.value; }
  function byteLen(s) { return new TextEncoder().encode(s).length; }

  function fmtTime(ts) {
    var d = new Date(ts || Date.now());
    var now = new Date();
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    return sameDay ? (hh + ':' + mm) : ((d.getMonth() + 1) + '/' + d.getDate() + ' ' + hh + ':' + mm);
  }

  function sourceLabel(item) {
    if (!item) return '';
    if (item.source === 'mymemory') return 'MYMEMORY';
    if (item.source === 'phrase') return '내장 표현집';
    if (item.source === 'openai') return 'OPENAI · ' + (TONE_LABEL[item.tone] || TONE_LABEL.natural);
    if (item.source === 'gemini') return 'GEMINI · ' + (TONE_LABEL[item.tone] || TONE_LABEL.natural);
    return 'SAY·IT';
  }

  function showToast(msg, ms) {
    clearTimeout(toastTimer);
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 2200);
  }

  function setLed(state, label) {
    el.led.dataset.state = state;
    el.ledLabel.textContent = label || 'READY';
  }

  function refreshLed() {
    if (speaking) { setLed('speak', 'SPEAKING'); return; }
    if (translating) { setLed('busy', 'WORKING'); return; }
    if (errorLed) { setLed(errorLed.state, errorLed.label); return; }
    setLed('ready', 'READY');
  }

  function updateEq() {
    el.eq.classList.toggle('on', speaking);
    el.presentEq.classList.toggle('on', speaking);
    el.present.classList.toggle('is-speaking', speaking);
    el.presentReplayLabel.textContent = speaking ? '멈추기' : '다시 듣기';
    document.body.classList.toggle('is-speaking', speaking);
  }

  /* ───────────── theme ───────────── */

  function applyTheme() {
    var dark = settings.theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (el.themeColor) el.themeColor.setAttribute('content', dark ? '#141517' : '#E8E6E1');
    var scheme = document.querySelector('meta[name="color-scheme"]');
    if (scheme) scheme.setAttribute('content', dark ? 'dark' : 'light');
    el.themeBtn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
  }

  /* ───────────── language bar ───────────── */

  function renderLangUI() {
    var s = LANGS[settings.src], t = LANGS[settings.tgt];
    el.srcCode.textContent = s.code; el.srcName.textContent = s.name;
    el.tgtCode.textContent = t.code; el.tgtName.textContent = t.name;
    el.inputLangLabel.textContent = s.name;
    el.outLang.textContent = t.label;
    el.presentLang.textContent = t.label;
    el.voiceLangLabel.textContent = t.label;
    el.input.setAttribute('lang', s.tag);
    el.input.placeholder = PLACEHOLDERS[settings.src] || PLACEHOLDERS.ko;
    el.autoBtn.setAttribute('aria-checked', settings.autoSpeak ? 'true' : 'false');
    el.speedSeg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', Number(b.dataset.rate) === settings.rate);
    });
  }

  function openLangPop(which) {
    if (langOpenFor === which) { closeLangPop(); return; }
    langOpenFor = which;
    var cur = which === 'src' ? settings.src : settings.tgt;
    el.langPop.innerHTML = '';
    ORDER.forEach(function (code, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lang-opt' + (code === cur ? ' on' : '');
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', code === cur ? 'true' : 'false');
      var c = document.createElement('span'); c.className = 'lang-code'; c.textContent = LANGS[code].code;
      var n = document.createElement('span'); n.className = 'name'; n.textContent = LANGS[code].name;
      var tk = document.createElement('span'); tk.className = 'tick';
      b.append(c, n, tk);
      b.addEventListener('click', function () { pickLang(which, code); });
      el.langPop.append(b);
      if (code === cur) b.dataset.first = String(i);
    });
    el.langPop.hidden = false;
    el.srcBtn.setAttribute('aria-expanded', which === 'src' ? 'true' : 'false');
    el.tgtBtn.setAttribute('aria-expanded', which === 'tgt' ? 'true' : 'false');
  }

  function closeLangPop() {
    langOpenFor = null;
    el.langPop.hidden = true;
    el.srcBtn.setAttribute('aria-expanded', 'false');
    el.tgtBtn.setAttribute('aria-expanded', 'false');
  }

  function pickLang(which, code) {
    if (which === 'src') {
      if (code === settings.src) { closeLangPop(); return; }
      if (code === settings.tgt) settings.tgt = settings.src;
      settings.src = code;
    } else {
      if (code === settings.tgt) { closeLangPop(); return; }
      if (code === settings.src) settings.src = settings.tgt;
      settings.tgt = code;
    }
    saveSettings();
    closeLangPop();
    renderLangUI();
    renderChips();
    renderVoiceSelect();
    onPairChanged();
  }

  function swapLangs() {
    var s = settings.src; settings.src = settings.tgt; settings.tgt = s;
    saveSettings();
    renderLangUI();
    renderChips();
    renderVoiceSelect();
    el.swapBtn.classList.add('spin');
    setTimeout(function () { el.swapBtn.classList.remove('spin'); }, 380);
    onPairChanged();
  }

  function onPairChanged() {
    cancelAutoSpeak();
    clearTimeout(debounceTimer);
    clearTimeout(commitTimer);
    stopSpeech();
    var text = el.input.value.replace(/\r/g, '').trim();
    if (text) {
      runTranslate({ autoSpeak: true });
    } else {
      reqSeq++; translating = false;
      clearResult();
    }
  }

  /* ───────────── quick phrases ───────────── */

  function renderChipTabs() {
    el.chipTabs.innerHTML = '';
    CATS.forEach(function (cat) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      var on = settings.cat === cat.id;
      b.className = on ? 'on' : '';
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.textContent = cat.name;
      b.addEventListener('click', function () {
        if (settings.cat === cat.id) return;
        settings.cat = cat.id; saveSettings();
        renderChipTabs(); renderChips();
        el.chipTrack.scrollLeft = 0;
      });
      el.chipTabs.append(b);
    });
  }

  function renderChips() {
    el.chipTrack.innerHTML = '';
    PHRASES.filter(function (p) { return p.cat === settings.cat; }).forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = p[settings.src];
      b.setAttribute('lang', LANGS[settings.src].tag);
      b.addEventListener('click', function () {
        stopSpeech();
        cancelAutoSpeak();
        clearTimeout(debounceTimer);
        clearTimeout(commitTimer);
        el.input.value = p[settings.src];
        updateComposer();
        b.classList.add('flash');
        setTimeout(function () { b.classList.remove('flash'); }, 240);
        runTranslate({ fromPhrase: true, forceSpeak: true });
      });
      el.chipTrack.append(b);
    });
  }

  /* ───────────── composer ───────────── */

  function autoGrow() {
    var t = el.input;
    t.style.height = 'auto';
    var h = Math.max(76, Math.min(t.scrollHeight, 136));
    t.style.height = h + 'px';
  }

  function updateComposer() {
    var v = el.input.value;
    el.clearBtn.hidden = v.length === 0;
    autoGrow();
    if (v.length >= 200) {
      el.charCount.hidden = false;
      el.charCount.textContent = v.length + ' / 1000';
    } else {
      el.charCount.hidden = true;
    }
  }

  /* ───────────── result rendering ───────────── */

  function setActionsEnabled(on) {
    el.replayBtn.disabled = !on;
    el.copyBtn.disabled = !on;
    el.presentBtn.disabled = !on;
  }

  function fitOutText() {
    var t = el.outText;
    if (!t || t.dataset.state !== 'ok') { if (t) t.style.fontSize = ''; return; }
    t.style.fontSize = '';
    var base = parseFloat(window.getComputedStyle(t).fontSize) || 30;
    var budget = Math.max(150, Math.min(window.innerHeight * 0.34, 330));
    var size = base, guard = 0;
    while (guard < 40 && size > 14 && t.getBoundingClientRect().height > budget) {
      size = Math.max(14, size * 0.92);
      t.style.fontSize = size + 'px';
      guard++;
    }
  }

  function clearResult() {
    current = null;
    errorLed = null;
    translating = false;
    el.outCard.classList.remove('is-loading');
    el.notice.hidden = true;
    el.outText.hidden = false;
    el.outText.dataset.state = 'empty';
    el.outText.style.fontSize = '';
    el.outText.textContent = '번역 결과가 여기에 나타납니다';
    el.outLang.textContent = LANGS[settings.tgt].label;
    el.badge.textContent = 'MYMEMORY';
    setActionsEnabled(false);
    refreshLed();
  }

  function applyResult(r) {
    current = r;
    errorLed = null;
    translating = false;
    el.outCard.classList.remove('is-loading');
    el.notice.hidden = true;
    el.outText.hidden = false;
    el.outText.dataset.state = 'ok';
    el.outText.textContent = r.translation;
    el.outText.setAttribute('lang', LANGS[r.tgt].tag);
    el.outLang.textContent = LANGS[r.tgt].label;
    el.badge.textContent = sourceLabel(r);
    setActionsEnabled(true);
    fitOutText();
    refreshLed();
    scheduleCommit(1500);
  }

  function renderNotice(title, text, actions) {
    el.noticeTitle.textContent = title;
    el.noticeText.textContent = text;
    el.noticeActions.innerHTML = '';
    (actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      if (a.primary) b.className = 'primary';
      b.textContent = a.label;
      b.addEventListener('click', a.fn);
      el.noticeActions.append(b);
    });
  }

  function showError(kind, info) {
    current = null;
    translating = false;
    clearTimeout(commitTimer);
    el.outCard.classList.remove('is-loading');
    el.outText.hidden = true;
    el.notice.hidden = false;
    el.badge.textContent = '—';
    setActionsEnabled(false);

    var title, text, actions;
    if (kind === 'quota') {
      errorLed = { state: 'warn', label: 'LIMIT' };
      title = '오늘 무료 번역 한도를 다 썼어요';
      text = '무료 공개 번역(MyMemory)의 하루 글자 한도가 찼어요. 내일 다시 열리고, 지금은 아래 표현 칩을 쓰거나 내 AI 키를 넣으면 바로 이어서 쓸 수 있어요.';
      actions = [
        { label: '내 AI 키 넣기', primary: true, fn: openSettings },
        { label: '표현 칩 보기', fn: focusChips }
      ];
    } else if (kind === 'offline') {
      errorLed = { state: 'error', label: 'NO LINK' };
      title = '연결이 안 돼요';
      text = '인터넷이 끊겨 있거나 번역 서버에 닿지 않아요. 아래 표현 칩은 오프라인에서도 그대로 말할 수 있어요.';
      actions = [{ label: '다시 시도', primary: true, fn: retryNow }];
    } else {
      errorLed = { state: 'error', label: 'ERROR' };
      title = '번역 서버가 잠시 응답하지 않아요';
      text = '잠시 뒤 다시 시도해 주세요. 아래 표현 칩은 그대로 쓸 수 있어요.';
      actions = [
        { label: '다시 시도', primary: true, fn: retryNow },
        { label: '표현 칩 보기', fn: focusChips }
      ];
    }
    renderNotice(title, text, actions);
    refreshLed();
  }

  function retryNow() {
    runTranslate({ autoSpeak: true });
  }

  function focusChips() {
    var first = el.chipTrack.querySelector('.chip');
    if (first) {
      first.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      first.classList.add('flash');
      setTimeout(function () { first.classList.remove('flash'); }, 600);
    }
  }

  /* ───────────── translation pipeline ───────────── */

  function hasByok() {
    var p = settings.provider;
    return (p === 'openai' || p === 'gemini') && String(settings.keys[p] || '').trim().length > 0;
  }

  function fetchWithTimeout(url, options, ms) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, ms);
    var opts = Object.assign({}, options || {}, { signal: ctrl.signal });
    return fetch(url, opts).then(function (res) { clearTimeout(timer); return res; },
      function (err) { clearTimeout(timer); throw err; });
  }

  function mmChunks(text) {
    var lines = String(text).split(/\n+/);
    var chunks = [];
    lines.forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var units = line.match(/[^.!?。！？…]+[.!?。！？…]*\s*/g) || [line];
      var buf = '';
      units.forEach(function (u) {
        if (byteLen(buf + u) > 450 && buf) { chunks.push(buf.trim()); buf = ''; }
        if (byteLen(u) > 450) {
          var words = u.split(' ');
          var w = '';
          words.forEach(function (part) {
            var cand = w ? w + ' ' + part : part;
            if (byteLen(cand) > 450 && w) { chunks.push(w.trim()); w = part; } else { w = cand; }
          });
          buf = w;
        } else {
          buf += u;
        }
      });
      if (buf.trim()) chunks.push(buf.trim());
    });
    return chunks.length ? chunks : [String(text).trim()];
  }

  function joinTranslated(parts, tgt) {
    var sep = (tgt === 'ja' || tgt === 'zh') ? '' : ' ';
    return parts.join(sep);
  }

  function mymemoryTranslate(text, src, tgt) {
    var sl = LANGS[src].mm, tl = LANGS[tgt].mm;
    var chunks = mmChunks(text);
    var out = [];
    var i = 0;

    function next() {
      if (i >= chunks.length) return Promise.resolve(joinTranslated(out, tgt));
      var chunk = chunks[i++];
      var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(chunk) +
                '&langpair=' + encodeURIComponent(sl + '|' + tl);
      return fetchWithTimeout(url, { method: 'GET', cache: 'no-store' }, 9000)
        .catch(function () { var e = new Error('network'); e.kind = 'offline'; throw e; })
        .then(function (res) {
          return res.json().catch(function () { return null; }).then(function (data) {
            return { res: res, data: data };
          });
        })
        .then(function (r) {
          var res = r.res, data = r.data;
          var tr = data && data.responseData && data.responseData.translatedText;
          var status = data && data.responseStatus;
          var warning = (typeof tr === 'string' && /MYMEMORY WARNING/i.test(tr)) ||
                        (data && data.responseDetails && /MYMEMORY WARNING/i.test(data.responseDetails)) ||
                        (data && data.quotaFinished === true);
          if (res.status === 429 || status === 429 || warning) {
            var q = new Error('quota'); q.kind = 'quota'; throw q;
          }
          if (!res.ok || status !== 200 || typeof tr !== 'string' || !tr.trim()) {
            var s = new Error('server'); s.kind = 'server'; throw s;
          }
          out.push(decodeEntities(tr).trim());
          return next();
        });
    }
    return next();
  }

  function buildPrompt(src, tgt, tone) {
    return 'You are the translation engine inside SAY·IT, a pocket speaking translator.\n' +
      'Translate the user\'s text from ' + LANGS[src].en + ' to ' + LANGS[tgt].en + '.\n' +
      'Translate the meaning, not word for word, so the result sounds right when read aloud. ' +
      (TONE_PROMPT[tone] || TONE_PROMPT.natural) + '\n' +
      'Output only the translated text: no quotation marks, no explanations, no romanization, no notes.\n' +
      'Keep names, numbers, and units as they are. If the input is a word or a fragment, translate it naturally.';
  }

  function cleanAI(s) {
    s = String(s || '').trim();
    if (s.length > 1 && /^["“'「『](.*)["”'」』]$/s.test(s)) s = s.slice(1, -1).trim();
    return s;
  }

  function netWrap(e) {
    if (e && e.kind) return e;
    var er = new Error('network'); er.kind = 'offline'; return er;
  }

  function aiTranslate(text, src, tgt, tone, provider, key, model) {
    var sys = buildPrompt(src, tgt, tone);

    if (provider === 'openai') {
      var om = model || 'gpt-4o-mini';
      return fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({
          model: om, temperature: 0.2,
          messages: [{ role: 'system', content: sys }, { role: 'user', content: text }]
        })
      }, 25000).catch(function (e) { throw netWrap(e); })
        .then(function (res) {
          if (!res.ok) {
            return res.json().catch(function () { return null; }).then(function (j) {
              var er = new Error('openai'); er.status = res.status;
              er.detail = (j && j.error && j.error.message) || ('HTTP ' + res.status);
              throw er;
            });
          }
          return res.json();
        })
        .then(function (j) {
          var out = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          out = cleanAI(out);
          if (!out) { var er = new Error('empty'); er.status = 0; er.detail = '빈 응답'; throw er; }
          return out;
        });
    }

    if (provider === 'gemini') {
      var gm = model || 'gemini-2.5-flash';
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(gm) + ':generateContent?key=' + encodeURIComponent(key);
      return fetchWithTimeout(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: [{ role: 'user', parts: [{ text: text }] }],
          generationConfig: { temperature: 0.2 }
        })
      }, 25000).catch(function (e) { throw netWrap(e); })
        .then(function (res) {
          if (!res.ok) {
            return res.json().catch(function () { return null; }).then(function (j) {
              var er = new Error('gemini'); er.status = res.status;
              er.detail = (j && j.error && j.error.message) || ('HTTP ' + res.status);
              throw er;
            });
          }
          return res.json();
        })
        .then(function (j) {
          var cand = j && j.candidates && j.candidates[0];
          var out = cand && cand.content && cand.content.parts
            ? cand.content.parts.map(function (p) { return p.text || ''; }).join('') : '';
          out = cleanAI(out);
          if (!out) { var er = new Error('empty'); er.status = 0; er.detail = '빈 응답 (모델명이나 안전 필터를 확인해 주세요)'; throw er; }
          return out;
        });
    }

    return Promise.reject(new Error('no provider'));
  }

  function mymemoryPath(text, src, tgt, baseKey) {
    return mymemoryTranslate(text, src, tgt).then(function (out) {
      memo.set(baseKey, { text: out });
      return { text: out, source: 'mymemory', tone: null };
    }).catch(function (err) {
      var hit = findPhrase(text, src, tgt);
      if (hit) return { text: hit, source: 'phrase', tone: null };
      throw err;
    });
  }

  function translateText(text, src, tgt, seq) {
    var baseKey = 'mm|' + src + '>' + tgt + '|' + text;
    var prov = hasByok() ? settings.provider : null;
    var tone = settings.tone;

    if (prov) {
      var aiKey = prov + '|' + tone + '|' + src + '>' + tgt + '|' + text;
      if (memo.has(aiKey)) return Promise.resolve({ text: memo.get(aiKey).text, source: prov, tone: tone });
      var key = String(settings.keys[prov] || '').trim();
      var model = String(settings.models[prov] || '').trim();
      return aiTranslate(text, src, tgt, tone, prov, key, model).then(function (out) {
        memo.set(aiKey, { text: out });
        return { text: out, source: prov, tone: tone };
      }).catch(function (err) {
        if (seq !== reqSeq) throw err;
        return mymemoryPath(text, src, tgt, baseKey).then(function (res) {
          res.aiError = 'AI 번역에 실패해 기본 번역으로 대신했어요' + (err && err.status ? ' (' + err.status + ')' : '');
          return res;
        });
      });
    }

    if (memo.has(baseKey)) return Promise.resolve({ text: memo.get(baseKey).text, source: 'mymemory', tone: null });
    return mymemoryPath(text, src, tgt, baseKey);
  }

  function runTranslate(opts) {
    opts = opts || {};
    var text = el.input.value.replace(/\r/g, '').trim();
    if (!text) { clearResult(); return; }

    var src = settings.src, tgt = settings.tgt;
    cancelAutoSpeak();
    clearTimeout(debounceTimer);
    clearTimeout(commitTimer);

    if (opts.fromPhrase) {
      var hit = findPhrase(text, src, tgt);
      if (hit) {
        reqSeq++;
        applyResult({ text: text, translation: hit, src: src, tgt: tgt, source: 'phrase', tone: null });
        speakCurrent();
        return;
      }
    }

    var seq = ++reqSeq;
    translating = true;
    errorLed = null;
    el.outCard.classList.add('is-loading');
    refreshLed();

    translateText(text, src, tgt, seq).then(function (res) {
      if (seq !== reqSeq) return;
      if (res.aiError) showToast(res.aiError, 2800);
      applyResult({ text: text, translation: res.text, src: src, tgt: tgt, source: res.source, tone: res.tone || null });
      if (opts.forceSpeak) speakCurrent();
      else scheduleAutoSpeak();
    }).catch(function (err) {
      if (seq !== reqSeq) return;
      if (err && err.name === 'AbortError') return;
      var kind = err && err.kind ? err.kind : 'offline';
      if (kind === 'ai') kind = 'server';
      showError(kind, err);
    });
  }

  /* ───────────── auto speak & commit ───────────── */

  function cancelAutoSpeak() {
    if (autoSpeakTimer) { clearTimeout(autoSpeakTimer); autoSpeakTimer = null; }
  }

  function scheduleAutoSpeak() {
    cancelAutoSpeak();
    if (!settings.autoSpeak) { scheduleCommit(1500); return; }
    autoSpeakTimer = setTimeout(function () {
      autoSpeakTimer = null;
      if (!current) return;
      var text = el.input.value.replace(/\r/g, '').trim();
      if (current.text !== text || current.src !== settings.src || current.tgt !== settings.tgt) return;
      speakCurrent();
    }, 780);
    scheduleCommit(1600);
  }

  function scheduleCommit(ms) {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(function () { commitTimer = null; commitNow(); }, ms);
  }

  function commitNow() {
    clearTimeout(commitTimer); commitTimer = null;
    if (!current || !current.translation) return;
    var top = history[0];
    if (top && top.src === current.src && top.tgt === current.tgt && top.text === current.text) {
      top.translation = current.translation;
      top.source = current.source;
      top.tone = current.tone;
    } else {
      history.unshift({
        id: String(Date.now()) + Math.random().toString(36).slice(2, 7),
        src: current.src, tgt: current.tgt,
        text: current.text, translation: current.translation,
        source: current.source, tone: current.tone,
        time: Date.now()
      });
      if (history.length > 50) history.length = 50;
    }
    saveHistory();
    renderHistory();
  }

  /* ───────────── history sheet ───────────── */

  function makeHistBtn(label, icon, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = icon;
    b.addEventListener('click', fn);
    return b;
  }

  function renderHistory() {
    el.historyCount.hidden = history.length === 0;
    el.historyCount.textContent = history.length > 99 ? '99+' : String(history.length);
    el.histCountLabel.textContent = history.length ? '(' + history.length + ')' : '';
    el.histEmpty.hidden = history.length > 0;
    el.clearHistoryBtn.hidden = history.length === 0;
    resetClearConfirm();
    el.histList.innerHTML = '';
    history.forEach(function (item) {
      var li = document.createElement('li');
      li.className = 'hist-item';

      var body = document.createElement('div');
      body.className = 'hist-body';
      var s = document.createElement('p'); s.className = 'hist-src'; s.textContent = item.text;
      var o = document.createElement('p'); o.className = 'hist-out'; o.textContent = item.translation;
      o.setAttribute('lang', LANGS[item.tgt].tag);
      var m = document.createElement('p'); m.className = 'hist-meta';
      m.textContent = LANGS[item.src].code + ' → ' + LANGS[item.tgt].code + ' · ' + fmtTime(item.time) + ' · ' + sourceLabel(item);
      body.append(s, o, m);

      var acts = document.createElement('div');
      acts.className = 'hist-actions';
      acts.append(
        makeHistBtn('다시 듣기', ICON.play, function () {
          stopSpeech();
          speakText(item.translation, item.tgt);
        }),
        makeHistBtn('복사', ICON.copy, function () { copyText(item.translation); }),
        makeHistBtn('삭제', ICON.x, function () { deleteHistory(item.id); })
      );

      li.append(body, acts);
      el.histList.append(li);
    });
  }

  function deleteHistory(id) {
    history = history.filter(function (h) { return h.id !== id; });
    saveHistory();
    renderHistory();
  }

  function resetClearConfirm() {
    clearTimeout(clearConfirmTimer);
    el.clearHistoryBtn.textContent = '전체 삭제';
    el.clearHistoryBtn.dataset.armed = '';
  }

  function clearAllHistory() {
    if (!history.length) return;
    if (el.clearHistoryBtn.dataset.armed !== '1') {
      el.clearHistoryBtn.dataset.armed = '1';
      el.clearHistoryBtn.textContent = '한 번 더 누르면 삭제';
      clearConfirmTimer = setTimeout(resetClearConfirm, 2600);
      return;
    }
    history = [];
    saveHistory();
    renderHistory();
    showToast('기록을 모두 지웠어요');
  }

  /* ───────────── speech synthesis ───────────── */

  function voicesFor(lang) {
    var def = LANGS[lang];
    var list = voices.filter(function (v) {
      var l = String(v.lang || '').replace('_', '-').toLowerCase();
      if (l.indexOf(def.tag.toLowerCase()) === 0) return true;
      return def.match.some(function (h) { return l === h || l.indexOf(h) === 0; });
    });
    if (lang === 'zh') {
      list.sort(function (a, b) {
        var sc = function (v) { return /^zh.*(cn|hans)/i.test(String(v.lang || '').replace('_', '-')) ? 0 : 1; };
        return sc(a) - sc(b);
      });
    }
    return list;
  }

  function scoreVoice(v, lang) {
    var tag = LANGS[lang].tag.toLowerCase();
    var l = String(v.lang || '').replace('_', '-').toLowerCase();
    var s = 0;
    if (l === tag) s += 4;
    if (l.split('-')[0] === tag.split('-')[0]) s += 1;
    if (v.default) s += 1;
    if (v.localService) s += 2;
    return s;
  }

  function pickVoice(lang) {
    var list = voicesFor(lang);
    if (!list.length) return null;
    var saved = settings.voices[lang];
    if (saved) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].voiceURI === saved || list[i].name === saved) return list[i];
      }
    }
    var best = list[0], bs = -1;
    list.forEach(function (v) {
      var sc = scoreVoice(v, lang);
      if (sc > bs) { bs = sc; best = v; }
    });
    return best;
  }

  function loadVoices(force) {
    var list = [];
    if ('speechSynthesis' in window) {
      try { list = window.speechSynthesis.getVoices() || []; } catch (e) { list = []; }
    }
    voices = list;
    var sig = list.map(function (v) { return v.voiceURI || v.name; }).join('|');
    if (force || sig !== voicesSignature) {
      voicesSignature = sig;
      renderVoiceSelect();
    }
  }

  function renderVoiceSelect() {
    var lang = settings.tgt;
    el.voiceLangLabel.textContent = LANGS[lang].label;
    var list = voicesFor(lang);
    el.voiceSelect.innerHTML = '';
    var auto = document.createElement('option');
    auto.value = '';
    auto.textContent = '자동 (기기에 맞는 목소리)';
    el.voiceSelect.append(auto);
    list.forEach(function (v) {
      var o = document.createElement('option');
      o.value = v.voiceURI || v.name;
      o.textContent = v.name + (v.localService ? '' : ' · 온라인');
      el.voiceSelect.append(o);
    });
    var saved = settings.voices[lang] || '';
    var found = false;
    for (var i = 0; i < el.voiceSelect.options.length; i++) {
      if (el.voiceSelect.options[i].value === saved) { found = true; break; }
    }
    el.voiceSelect.value = found ? saved : '';
    el.voiceSelect.disabled = list.length === 0;

    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      el.voiceHint.textContent = '이 브라우저는 음성 읽기를 지원하지 않아요. Chrome·Edge·삼성 인터넷에서 열어 주세요.';
      el.voiceTestBtn.disabled = true;
    } else if (list.length === 0) {
      el.voiceHint.textContent = '이 기기에서 ' + LANGS[lang].name + ' 목소리를 찾지 못했어요. 기본 음성으로 읽어 보거나 Chrome·Edge에서 다시 열어 보세요.';
      el.voiceTestBtn.disabled = true;
    } else {
      el.voiceHint.textContent = '지금 ' + list.length + '개 목소리를 쓸 수 있어요. 고른 목소리는 언어별로 기억됩니다.';
      el.voiceTestBtn.disabled = false;
    }
  }

  function initSpeech() {
    if (!('speechSynthesis' in window)) { renderVoiceSelect(); return; }
    loadVoices(true);
    try {
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', function () { loadVoices(); });
      } else {
        window.speechSynthesis.onvoiceschanged = function () { loadVoices(); };
      }
    } catch (e) {}
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      loadVoices();
      if (voices.length || tries > 12) clearInterval(iv);
    }, 400);
  }

  function hardSplit(s, max) {
    var words = String(s).split(' ');
    var out = [], buf = '';
    words.forEach(function (w) {
      var cand = buf ? buf + ' ' + w : w;
      if (cand.length > max && buf) { out.push(buf); buf = w; } else { buf = cand; }
    });
    if (buf) out.push(buf);
    return out;
  }

  function speechChunks(text) {
    var t = String(text).replace(/\s+/g, ' ').trim();
    if (!t) return [];
    if (t.length <= 180) return [t];
    var parts = t.match(/[^.!?。！？…;]+[.!?。！？…;]*\s*/g) || [t];
    var out = [], buf = '';
    parts.forEach(function (p) {
      p = p.trim();
      if (!p) return;
      if ((buf + ' ' + p).length > 180 && buf) { out.push(buf); buf = ''; }
      if (p.length > 180) {
        hardSplit(p, 170).forEach(function (s) { out.push(s); });
      } else {
        buf = buf ? buf + ' ' + p : p;
      }
    });
    if (buf) out.push(buf);
    return out.length ? out : [t];
  }

  function speakText(text, langCode) {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      showToast('이 브라우저는 음성 읽기를 지원하지 않아요');
      return;
    }
    var chunks = speechChunks(text);
    if (!chunks.length) return;

    var synth = window.speechSynthesis;
    try { synth.cancel(); } catch (e) {}
    var session = ++speakSession;
    clearTimeout(watchdog);
    speaking = true;
    refreshLed();
    updateEq();

    var voice = pickVoice(langCode);
    var langTag = voice && voice.lang ? voice.lang : LANGS[langCode].tag;
    var rate = Number(settings.rate) || 1;
    var idx = 0;

    function finish() {
      if (session !== speakSession) return;
      clearTimeout(watchdog);
      speaking = false;
      refreshLed();
      updateEq();
    }

    function speakNext() {
      if (session !== speakSession) return;
      if (idx >= chunks.length) { finish(); return; }
      var chunk = chunks[idx++];
      var u = new SpeechSynthesisUtterance(chunk);
      if (voice) u.voice = voice;
      u.lang = langTag;
      u.rate = rate;
      u.pitch = 1;
      u.volume = 1;
      u.onstart = function () { if (session !== speakSession) return; speaking = true; refreshLed(); updateEq(); };
      u.onend = function () { if (session !== speakSession) return; clearTimeout(watchdog); speakNext(); };
      u.onerror = function (ev) {
        if (session !== speakSession) return;
        var code = ev && ev.error;
        if (code === 'interrupted' || code === 'canceled') { finish(); return; }
        finish();
        showToast('음성 엔진이 읽지 못했어요 (' + (code || 'error') + ')', 2600);
      };
      try {
        if (synth.paused) synth.resume();
        synth.speak(u);
      } catch (e) {
        finish();
        showToast('음성 엔진이 읽지 못했어요', 2600);
        return;
      }
      clearTimeout(watchdog);
      var expected = Math.max(8000, Math.round(chunk.length * 270 / rate) + 6000);
      var myIdx = idx;
      watchdog = setTimeout(function () {
        if (session !== speakSession || idx !== myIdx) return;
        try { synth.cancel(); } catch (e) {}
        finish();
      }, expected);
    }

    /* Chrome drops an utterance fired in the same tick as cancel(); give it a breath. */
    setTimeout(function () { if (session === speakSession) speakNext(); }, 60);
  }

  function stopSpeech() {
    speakSession++;
    clearTimeout(watchdog);
    if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    if (speaking) { speaking = false; refreshLed(); updateEq(); }
  }

  function speakCurrent() {
    if (!current || !current.translation) {
      showToast('먼저 말할 내용을 적어 주세요');
      return;
    }
    commitNow();
    speakText(current.translation, current.tgt);
  }

  function onSpeakBtn() {
    if (speaking) { stopSpeech(); return; }
    var text = el.input.value.replace(/\r/g, '').trim();
    if (!text) { showToast('먼저 말할 내용을 적어 주세요'); el.input.focus(); return; }
    if (current && current.text === text && current.src === settings.src && current.tgt === settings.tgt) {
      speakCurrent();
    } else {
      runTranslate({ forceSpeak: true });
    }
  }

  /* ───────────── copy ───────────── */

  function copyText(t) {
    if (!t) return;
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = t;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      showToast(ok ? '복사했어요' : '복사가 안 돼요 — 길게 눌러 선택해 주세요');
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(t).then(function () { showToast('복사했어요'); }, fallback);
    } else {
      fallback();
    }
  }

  /* ───────────── present mode (show to them) ───────────── */

  function fitPresent() {
    if (!presentOpen) return;
    var wrap = el.presentWrap, txt = el.presentText;
    var vw = window.innerWidth, vh = window.innerHeight;
    var landscape = vw > vh;
    var size = landscape ? Math.min(vw * 0.072, vh * 0.30) : Math.min(vw * 0.105, vh * 0.135);
    size = Math.max(24, Math.min(size, 140));
    txt.style.fontSize = size + 'px';
    var availH = wrap.clientHeight - 4;
    var availW = wrap.clientWidth - 4;
    var guard = 0;
    var rect = txt.getBoundingClientRect();
    var overW = function () { return txt.scrollWidth > txt.clientWidth + 1; };
    while (guard < 80 && size > 13 && (rect.height > availH || overW())) {
      size = Math.max(13, size * 0.92);
      txt.style.fontSize = size + 'px';
      rect = txt.getBoundingClientRect();
      guard++;
    }
  }

  function openPresent() {
    if (!current || !current.translation) { showToast('먼저 번역할 말을 적어 주세요'); return; }
    commitNow();
    el.presentLang.textContent = LANGS[current.tgt].label;
    el.presentSrc.textContent = current.text;
    el.presentText.textContent = current.translation;
    el.presentText.setAttribute('lang', LANGS[current.tgt].tag);
    el.present.hidden = false;
    presentOpen = true;
    document.documentElement.classList.add('lock');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        el.present.classList.add('show');
        fitPresent();
      });
    });
    speakCurrent();
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        var pr = document.documentElement.requestFullscreen();
        if (pr && typeof pr.catch === 'function') pr.catch(function () {});
      }
    } catch (e) {}
    try { el.presentClose.focus({ preventScroll: true }); } catch (e) {}
  }

  function closePresent() {
    if (!presentOpen) return;
    presentOpen = false;
    stopSpeech();
    el.present.classList.remove('show');
    document.documentElement.classList.remove('lock');
    setTimeout(function () { if (!presentOpen) el.present.hidden = true; }, 190);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        var pr = document.exitFullscreen();
        if (pr && typeof pr.catch === 'function') pr.catch(function () {});
      }
    } catch (e) {}
  }

  /* ───────────── sheets ───────────── */

  function openSheet(sheet, scrim, onOpen) {
    if (typeof onOpen === 'function') onOpen();
    scrim.hidden = false;
    sheet.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('lock');
    requestAnimationFrame(function () {
      scrim.classList.add('show');
      sheet.classList.add('open');
    });
  }

  function closeSheet(sheet, scrim) {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('show');
    setTimeout(function () {
      if (!sheet.classList.contains('open')) scrim.hidden = true;
      if (!document.querySelector('.sheet.open') && !presentOpen) document.documentElement.classList.remove('lock');
    }, 240);
  }

  function openHistory() {
    resetClearConfirm();
    renderHistory();
    openSheet(el.historySheet, el.historyScrim);
  }
  function closeHistory() { closeSheet(el.historySheet, el.historyScrim); }

  function syncSettingsUI() {
    el.providerSelect.value = settings.provider;
    el.byokFields.hidden = settings.provider === 'none';
    if (settings.provider !== 'none') {
      el.apiKeyInput.value = settings.keys[settings.provider] || '';
      el.apiKeyInput.placeholder = settings.provider === 'gemini' ? 'AIza…' : 'sk-…';
      el.modelInput.value = settings.models[settings.provider] || '';
    }
    el.toneSeg.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.tone === settings.tone);
    });
    el.byokStatus.textContent = '';
  }

  function openSettings() {
    closeLangPop();
    stopSpeech();
    syncSettingsUI();
    renderVoiceSelect();
    openSheet(el.settingsSheet, el.settingsScrim);
  }
  function closeSettings() { closeSheet(el.settingsSheet, el.settingsScrim); if (el.byokStatus) el.byokStatus.textContent = ''; }

  function testByok() {
    var prov = settings.provider;
    if (prov === 'none') return;
    var key = String(settings.keys[prov] || '').trim();
    if (!key) { el.byokStatus.textContent = '키를 먼저 넣어 주세요.'; return; }
    var tgt = settings.tgt === 'ko' ? 'en' : settings.tgt;
    var model = String(settings.models[prov] || '').trim();
    el.byokStatus.textContent = '확인 중…';
    el.byokTestBtn.disabled = true;
    aiTranslate('안녕하세요', 'ko', tgt, settings.tone, prov, key, model).then(function (out) {
      el.byokStatus.textContent = '연결됐어요 — “' + out + '”';
    }).catch(function (err) {
      var msg = err && err.detail ? err.detail : (err && err.kind === 'offline' ? 'AI 서버에 닿지 못했어요. API 키가 틀렸거나 브라우저에서 연결이 막혔어요.' : '응답이 없어요');
      if (err && err.status) msg = err.status + ' · ' + msg;
      el.byokStatus.textContent = '연결 실패 — ' + msg;
    }).then(function () {
      el.byokTestBtn.disabled = false;
    });
  }

  /* ───────────── events ───────────── */

  function bindEvents() {
    el.srcBtn.addEventListener('click', function () { openLangPop('src'); });
    el.tgtBtn.addEventListener('click', function () { openLangPop('tgt'); });
    el.swapBtn.addEventListener('click', swapLangs);

    document.addEventListener('pointerdown', function (e) {
      if (langOpenFor && e.target && !(e.target.closest && e.target.closest('.langbar'))) closeLangPop();
    });

    el.input.addEventListener('input', function () {
      updateComposer();
      cancelAutoSpeak();
      clearTimeout(commitTimer);
      if (speaking) stopSpeech();
      if (!el.input.value.trim()) {
        reqSeq++; translating = false;
        clearTimeout(debounceTimer);
        clearResult();
        return;
      }
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () { runTranslate({}); }, 330);
    });

    el.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        stopSpeech();
        runTranslate({ forceSpeak: true });
      }
      if (e.key === 'Escape') {
        el.input.blur();
        closeLangPop();
      }
    });

    el.clearBtn.addEventListener('click', function () {
      stopSpeech();
      cancelAutoSpeak();
      clearTimeout(debounceTimer);
      clearTimeout(commitTimer);
      el.input.value = '';
      reqSeq++; translating = false;
      updateComposer();
      clearResult();
      el.input.focus();
    });

    el.replayBtn.addEventListener('click', function () { if (speaking) stopSpeech(); else speakCurrent(); });
    el.copyBtn.addEventListener('click', function () {
      if (!current) return;
      commitNow();
      copyText(current.translation);
    });
    el.presentBtn.addEventListener('click', openPresent);

    el.speakBtn.addEventListener('click', onSpeakBtn);

    el.autoBtn.addEventListener('click', function () {
      settings.autoSpeak = !settings.autoSpeak;
      el.autoBtn.setAttribute('aria-checked', settings.autoSpeak ? 'true' : 'false');
      saveSettings();
      if (!settings.autoSpeak) cancelAutoSpeak();
      else if (current && !speaking) {
        var text = el.input.value.replace(/\r/g, '').trim();
        if (current.text === text && current.src === settings.src && current.tgt === settings.tgt) speakCurrent();
      }
    });

    el.speedSeg.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-rate]');
      if (!b) return;
      settings.rate = Number(b.dataset.rate);
      saveSettings();
      el.speedSeg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      if (speaking) { var wasPresent = presentOpen; stopSpeech(); speakCurrent(); if (wasPresent) fitPresent(); }
    });

    el.themeBtn.addEventListener('click', function () {
      settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
      saveSettings();
      applyTheme();
    });

    el.historyBtn.addEventListener('click', openHistory);
    el.historyCloseBtn.addEventListener('click', closeHistory);
    el.historyScrim.addEventListener('click', closeHistory);
    el.clearHistoryBtn.addEventListener('click', clearAllHistory);
    el.historySheet.addEventListener('transitionend', function () { /* noop */ });

    el.settingsBtn.addEventListener('click', openSettings);
    el.settingsCloseBtn.addEventListener('click', closeSettings);
    el.settingsScrim.addEventListener('click', closeSettings);

    el.voiceSelect.addEventListener('change', function () {
      if (el.voiceSelect.value) settings.voices[settings.tgt] = el.voiceSelect.value;
      else delete settings.voices[settings.tgt];
      saveSettings();
    });
    el.voiceTestBtn.addEventListener('click', function () {
      stopSpeech();
      var sample = (PHRASES.filter(function (p) { return p.id === 'nice'; })[0] || PHRASES[0])[settings.tgt];
      speakText(sample, settings.tgt);
    });

    el.providerSelect.addEventListener('change', function () {
      settings.provider = el.providerSelect.value;
      saveSettings();
      syncSettingsUI();
    });
    el.apiKeyInput.addEventListener('input', function () {
      if (settings.provider === 'none') return;
      settings.keys[settings.provider] = el.apiKeyInput.value.trim();
      saveSettings();
    });
    el.modelInput.addEventListener('input', function () {
      if (settings.provider === 'none') return;
      settings.models[settings.provider] = el.modelInput.value.trim();
      saveSettings();
    });
    el.toneSeg.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('button[data-tone]');
      if (!b) return;
      settings.tone = b.dataset.tone;
      saveSettings();
      el.toneSeg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
    });
    el.byokTestBtn.addEventListener('click', testByok);
    el.byokClearBtn.addEventListener('click', function () {
      if (settings.provider === 'none') return;
      settings.keys[settings.provider] = '';
      saveSettings();
      el.apiKeyInput.value = '';
      el.byokStatus.textContent = '키를 지웠어요.';
    });

    el.presentClose.addEventListener('click', closePresent);
    el.presentReplay.addEventListener('click', function () { if (speaking) stopSpeech(); else speakCurrent(); });
    el.presentWrap.addEventListener('click', function () { if (speaking) stopSpeech(); else speakCurrent(); });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (presentOpen) { closePresent(); return; }
      if (el.settingsSheet.classList.contains('open')) { closeSettings(); return; }
      if (el.historySheet.classList.contains('open')) { closeHistory(); return; }
      if (langOpenFor) closeLangPop();
    });

    window.addEventListener('resize', function () { if (presentOpen) fitPresent(); fitOutText(); });
    window.addEventListener('orientationchange', function () { setTimeout(fitPresent, 220); });
    window.addEventListener('offline', function () { showToast('인터넷이 끊겼어요'); });
    window.addEventListener('online', function () {
      if (errorLed && errorLed.label === 'NO LINK' && el.input.value.trim()) runTranslate({ autoSpeak: true });
    });
    window.addEventListener('pagehide', function () { stopSpeech(); });

    if (document.fonts && document.fonts.ready) { document.fonts.ready.then(function () { if (presentOpen) fitPresent(); }); }
  }

  /* ───────────── service worker ───────────── */

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (!(location.protocol === 'https:' || location.hostname === 'localhost')) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  /* ───────────── boot ───────────── */

  function init() {
    applyTheme();
    renderLangUI();
    renderChipTabs();
    renderChips();
    renderHistory();
    syncSettingsUI();
    updateComposer();
    setActionsEnabled(false);
    refreshLed();
    initSpeech();
    bindEvents();
    registerSW();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
