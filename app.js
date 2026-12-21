/* ============================================================
   AI 팀룸 — app.js
   멀티 AI 협업 회의실 (Claude · GPT · Gemini · 닌자거북이/AgentPeerChat)
   - 외부 라이브러리/CDN 없음
   - API 키·토큰은 브라우저 localStorage에만 저장
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 유틸 ---------------- */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nowIso() { return new Date().toISOString(); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtTime(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtFull(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtDateTime(v) {
    if (!v) return '';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v).slice(0, 16);
    return pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function stamp() {
    var d = new Date();
    return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes());
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function oneLine(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function truncate(s, n) {
    s = String(s == null ? '' : s);
    return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  }
  function simpleHash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  function slug(str) {
    return String(str || '').trim().replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '-').slice(0, 48) || 'artifact';
  }

  var FENCE = '```';

  /* ---------------- 저장 ---------------- */
  var LS = {
    settings: 'aitr.settings.v1',
    members: 'aitr.members.v1',
    chat: 'aitr.chat.v1',
    artifacts: 'aitr.artifacts.v1',
    ui: 'aitr.ui.v1'
  };
  function loadLS(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function saveLS(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); }
    catch (e) { /* 저장 공간 부족·프라이빗 모드: 조용히 무시 */ }
  }

  /* ---------------- 상수 ---------------- */
  var MODEL_CATALOG = {
    claude: [
      ['claude-sonnet-4-20250514', 'Claude Sonnet 4'],
      ['claude-opus-4-20250514', 'Claude Opus 4'],
      ['claude-3-7-sonnet-20250219', 'Claude 3.7 Sonnet'],
      ['claude-3-5-haiku-20241022', 'Claude 3.5 Haiku']
    ],
    gpt: [
      ['gpt-4o', 'GPT-4o'],
      ['gpt-4.1', 'GPT-4.1'],
      ['gpt-4.1-mini', 'GPT-4.1 mini'],
      ['o3-mini', 'o3-mini'],
      ['o4-mini', 'o4-mini']
    ],
    gemini: [
      ['gemini-2.5-flash', 'Gemini 2.5 Flash'],
      ['gemini-2.5-pro', 'Gemini 2.5 Pro'],
      ['gemini-2.0-flash', 'Gemini 2.0 Flash']
    ]
  };

  var DEFAULT_MEMBERS = [
    { id: 'claude', emoji: '🟣', name: 'Claude', provider: 'Anthropic', color: '#a855f7', enabled: true, role: '아키텍트 · 코드 작성', model: 'claude-sonnet-4-20250514' },
    { id: 'gpt', emoji: '🟢', name: 'GPT', provider: 'OpenAI', color: '#22c55e', enabled: true, role: '아이디어 · 반론 · 검증', model: 'gpt-4o' },
    { id: 'gemini', emoji: '🔵', name: 'Gemini', provider: 'Google', color: '#3b82f6', enabled: true, role: '리서치 · 요약', model: 'gemini-2.5-flash' },
    { id: 'turtle', emoji: '🟠', name: '닌자거북이', provider: 'AgentPeerChat', color: '#f97316', enabled: true, role: '현장 운영 · 실행 담당', model: null }
  ];

  var MODES = {
    brief: { label: '동시 브리핑', icon: '📣', desc: '켜져 있는 AI들이 각자 역할에 맞춰 동시에 답합니다.' },
    relay: { label: '릴레이 토론', icon: '🔄', desc: '1번 AI의 답을 다음 AI가 읽고 보완·코드 리뷰·반박하며 이어 씁니다.' },
    consensus: { label: '최종 합의 요약', icon: '✅', desc: '지금까지의 대화를 바탕으로 최종 결론과 실행안을 한 번에 정리합니다.' }
  };

  var DEFAULT_SETTINGS = {
    demo: true,
    anthropicKey: '',
    openaiKey: '',
    geminiKey: '',
    apcUrl: '',
    apcToken: '',
    apcThreadId: '',
    apcRecipient: ''
  };

  var DEFAULT_UI = { mode: 'brief', theme: '', tab: 'chat', consensusChoice: 'auto' };

  var ARTIFACT_LIMIT = 120;

  /* ---------------- 상태 ---------------- */
  var state = {
    settings: Object.assign({}, DEFAULT_SETTINGS),
    members: [],
    chat: [],
    artifacts: [],
    ui: Object.assign({}, DEFAULT_UI),
    busy: false
  };

  var els = {};
  var toastTimer = null;
  var saveMembersTimer = null;

  function cacheEls() {
    [
      'modeBadge', 'btnNewMeeting', 'btnTheme', 'btnSettings', 'layout', 'memberList',
      'modeDesc', 'consensusPicker', 'consensusMember', 'chatScroll', 'emptyState',
      'starterChips', 'messages', 'composer', 'promptInput', 'btnSend', 'sendLabel',
      'artifactCount', 'artifactCountM', 'btnExportMd', 'btnExportHtml', 'btnClearArtifacts',
      'artifactList', 'artifactEmpty', 'mobileNav', 'settingsModal', 'btnCloseSettings',
      'setDemo', 'setAnthropicKey', 'setOpenaiKey', 'setGeminiKey', 'setApcUrl', 'setApcToken',
      'setApcThreadId', 'setApcRecipient', 'btnTestApc', 'apcTestResult', 'btnResetSettings',
      'btnCancelSettings', 'btnSaveSettings', 'toast'
    ].forEach(function (id) { els[id] = document.getElementById(id); });
  }

  function loadState() {
    var s = loadLS(LS.settings, {});
    state.settings = Object.assign({}, DEFAULT_SETTINGS, (s && typeof s === 'object') ? s : {});
    state.settings.demo = state.settings.demo !== false;

    var saved = loadLS(LS.members, null);
    state.members = DEFAULT_MEMBERS.map(function (def) {
      var m = null;
      if (Array.isArray(saved)) m = saved.find(function (x) { return x && x.id === def.id; });
      if (!m) return Object.assign({}, def);
      return Object.assign({}, def, {
        enabled: m.enabled !== false,
        role: typeof m.role === 'string' ? m.role : def.role,
        model: (def.model && typeof m.model === 'string' && m.model) ? m.model : def.model
      });
    });

    var chat = loadLS(LS.chat, []);
    state.chat = Array.isArray(chat) ? chat : [];
    state.chat.forEach(function (m) {
      if (m && m.status === 'pending') {
        m.status = 'error';
        m.content = m.content || '⚠️ 이전 세션에서 응답이 중단되었습니다. 다시 질문해 주세요.';
      }
    });

    var arts = loadLS(LS.artifacts, []);
    state.artifacts = Array.isArray(arts) ? arts : [];

    var ui = loadLS(LS.ui, {});
    state.ui = Object.assign({}, DEFAULT_UI, (ui && typeof ui === 'object') ? ui : {});
    if (!MODES[state.ui.mode]) state.ui.mode = 'brief';
    if (state.ui.theme !== 'light' && state.ui.theme !== 'dark') {
      state.ui.theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
  }

  function persistMembers() {
    saveLS(LS.members, state.members.map(function (m) { return { id: m.id, enabled: m.enabled, role: m.role, model: m.model }; }));
  }
  function persistMembersDebounced() {
    clearTimeout(saveMembersTimer);
    saveMembersTimer = setTimeout(persistMembers, 250);
  }
  function saveChat() { saveLS(LS.chat, state.chat); }
  function saveArtifacts() { saveLS(LS.artifacts, state.artifacts); }
  function saveUI() { saveLS(LS.ui, state.ui); }

  /* ---------------- 토스트 ---------------- */
  function toast(msg, ms) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, ms || 2400);
  }

  /* ---------------- 클립보드 / 다운로드 ---------------- */
  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || '복사했습니다 ✓'); };
    var fail = function () { toast('복사에 실패했습니다. 직접 선택해 복사해 주세요.'); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacyCopy(text) ? done() : fail(); });
    } else {
      legacyCopy(text) ? done() : fail();
    }
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  function downloadFile(filename, content, mime) {
    try {
      var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) {
      toast('파일 저장에 실패했습니다: ' + (e && e.message ? e.message : e));
      return false;
    }
  }

  /* ============================================================
     마크다운 렌더러 (외부 라이브러리 없음 · HTML 이스케이프 안전)
     ============================================================ */
  function codeBlockHtml(lang, code) {
    return '<div class="code-wrap">' +
      '<div class="code-head"><span class="code-lang">' + escapeHtml(lang || 'text') + '</span>' +
      '<button type="button" class="code-copy" data-code-copy>📋 복사</button></div>' +
      '<pre><code>' + escapeHtml(code) + '</code></pre></div>';
  }

  function inlineMd(s) {
    var x = escapeHtml(s);
    var spans = [];
    x = x.replace(/`([^`\n]+)`/g, function (m, c) {
      spans.push(c);
      return '\u0000IC' + (spans.length - 1) + '\u0000';
    });
    x = x.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    x = x.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    x = x.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
    x = x.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    x = x.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    x = x.replace(/\u0000IC(\d+)\u0000/g, function (m, n) { return '<code>' + spans[Number(n)] + '</code>'; });
    return x;
  }

  function renderMarkdown(src, opts) {
    if (src == null) return '';
    var shift = (opts && typeof opts.headingShift === 'number') ? opts.headingShift : 2;
    var lines = String(src).replace(/\r\n?/g, '\n').split('\n');
    var out = [], para = [], listType = null, listItems = [], quoteLines = [];

    function flushPara() {
      if (!para.length) return;
      out.push('<p>' + inlineMd(para.join('\n')).replace(/\n/g, '<br>') + '</p>');
      para = [];
    }
    function flushList() {
      if (!listType) return;
      out.push('<' + listType + '>' + listItems.map(function (it) { return '<li>' + inlineMd(it) + '</li>'; }).join('') + '</' + listType + '>');
      listType = null; listItems = [];
    }
    function flushQuote() {
      if (!quoteLines.length) return;
      out.push('<blockquote>' + quoteLines.map(function (q) { return '<p>' + inlineMd(q) + '</p>'; }).join('') + '</blockquote>');
      quoteLines = [];
    }
    function flushAll() { flushPara(); flushList(); flushQuote(); }

    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      var fence = /^```([\w+#.-]*)[ \t]*$/.exec(trimmed);
      if (fence) {
        flushAll();
        var lang = (fence[1] || 'text').toLowerCase();
        var codeLines = [];
        i++;
        while (i < lines.length && !/^```[ \t]*$/.test(lines[i].trim())) { codeLines.push(lines[i]); i++; }
        i++;
        out.push(codeBlockHtml(lang, codeLines.join('\n')));
        continue;
      }

      if (!trimmed) { flushAll(); i++; continue; }

      var h = /^(#{1,6})\s+(.+?)\s*#*$/.exec(trimmed);
      if (h) {
        flushAll();
        var lv = Math.min(h[1].length + shift, 6);
        out.push('<h' + lv + '>' + inlineMd(h[2]) + '</h' + lv + '>');
        i++; continue;
      }

      if (/^([-*_])(\s*\1){2,}\s*$/.test(trimmed)) { flushAll(); out.push('<hr>'); i++; continue; }

      if (/^>\s?/.test(line)) {
        flushPara(); flushList();
        quoteLines.push(line.replace(/^\s*>\s?/, ''));
        i++; continue;
      } else if (quoteLines.length) { flushQuote(); }

      var ul = /^\s{0,3}[-*+]\s+(.+)$/.exec(line);
      var ol = /^\s{0,3}\d+[.)]\s+(.+)$/.exec(line);
      if (ul || ol) {
        flushPara(); flushQuote();
        var type = ul ? 'ul' : 'ol';
        if (listType && listType !== type) flushList();
        listType = type;
        var item = (ul ? ul[1] : ol[1]).trim();
        item = item.replace(/^\[ \]\s+/, '☐ ').replace(/^\[[xX]\]\s+/, '☑ ');
        listItems.push(item);
        i++; continue;
      }
      if (listType && /^\s{2,}\S/.test(line)) {
        listItems[listItems.length - 1] += ' ' + trimmed;
        i++; continue;
      }
      flushList();
      para.push(line);
      i++;
    }
    flushAll();
    return out.join('\n');
  }

  /* ============================================================
     산출물 추출 (코드 블록 + 결론/요약 섹션)
     ============================================================ */
  var LABEL_RE = /^(최종\s*합의(?:\s*요약)?|합의\s*요약|결론|요약|핵심\s*포인트|핵심|실행안|실행\s*계획|실행\s*순서|다음\s*단계|액션\s*아이템)(?=\s|[:：]|$)\s*[:：]?\s*([\s\S]*)$/;

  function matchLabel(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s) return null;
    s = s.replace(/^>\s?/, '');
    s = s.replace(/^[-*+]\s+/, '');
    s = s.replace(/^#{1,6}\s*/, '');
    s = s.replace(/\*\*|__/g, '');
    s = s.replace(/^[^\w가-힣]+/u, '');
    var m = LABEL_RE.exec(s);
    if (!m) return null;
    return { title: m[1].replace(/\s+/g, ' '), rest: m[2].replace(/^[\s\-—–:]+/, '').trim() };
  }

  function extractFromText(text) {
    var result = { code: [], conclusions: [] };
    if (!text) return result;
    var src = String(text).replace(/\r\n?/g, '\n');

    var codeRe = /```([\w+#.-]*)[ \t]*\n([\s\S]*?)```/g;
    var m;
    while ((m = codeRe.exec(src)) !== null) {
      var lang = (m[1] || '').toLowerCase() || 'text';
      var code = m[2].replace(/\s+$/, '');
      if (code.trim()) result.code.push({ lang: lang, content: code });
    }

    var plain = src.replace(/```[\s\S]*?```/g, '\n');
    var lines = plain.split('\n');
    var sections = [];
    var cur = null;
    function pushCur() {
      if (!cur) return;
      var body = cur.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      if (body) sections.push({ title: cur.title, content: body });
      cur = null;
    }
    lines.forEach(function (raw) {
      var label = matchLabel(raw);
      if (label) {
        pushCur();
        cur = { title: label.title, lines: label.rest ? [label.rest] : [] };
        return;
      }
      if (/^\s*#{1,6}\s+/.test(raw)) { pushCur(); return; }
      if (cur) cur.lines.push(raw);
    });
    pushCur();

    if (!sections.length) {
      var paras = plain.split(/\n\s*\n/).map(function (p) { return p.trim(); })
        .filter(function (p) { return p && !/^#{1,6}\s/.test(p) && p.length >= 25; });
      if (paras.length) sections.push({ title: '핵심 요약', content: paras[0].slice(0, 400) });
    }
    sections.forEach(function (s) {
      result.conclusions.push({ title: s.title, content: truncate(s.content, 600) });
    });
    return result;
  }

  function codeTitle(c, n) {
    var first = (c.content.split('\n')[0] || '').trim();
    var m = /^(\/\/|#|\/\*|<!--|--)\s*(.+?)(\*\/|-->)?$/.exec(first);
    if (m && m[2] && m[2].trim().length >= 2 && m[2].trim().length <= 44) {
      return c.lang + ' · ' + m[2].trim();
    }
    return c.lang + ' 코드 스니펫 #' + n;
  }

  function extractAndAddArtifacts(text, source, messageId) {
    var found = extractFromText(text);
    var codeN = state.artifacts.filter(function (a) { return a.kind === 'code'; }).length;
    var added = 0;

    function add(art) {
      var hash = simpleHash(art.kind + '|' + art.content);
      if (state.artifacts.some(function (a) { return a.hash === hash; })) return;
      state.artifacts.push(Object.assign({
        id: uid(), hash: hash, time: nowIso(),
        sourceEmoji: source.emoji || '🤖', sourceName: source.name || '',
        sourceRole: source.role || '', messageId: messageId || ''
      }, art));
      added++;
    }

    found.code.forEach(function (c) {
      codeN += 1;
      add({ kind: 'code', lang: c.lang, title: codeTitle(c, codeN), content: c.content });
    });
    var maxC = 4;
    found.conclusions.forEach(function (c) {
      if (maxC-- <= 0) return;
      add({ kind: 'conclusion', lang: '', title: c.title, content: c.content });
    });

    if (state.artifacts.length > ARTIFACT_LIMIT) state.artifacts = state.artifacts.slice(-ARTIFACT_LIMIT);
    return added;
  }

  /* ============================================================
     설정 모달
     ============================================================ */
  function fillSettingsForm() {
    var s = state.settings;
    els.setDemo.checked = !!s.demo;
    els.setAnthropicKey.value = s.anthropicKey || '';
    els.setOpenaiKey.value = s.openaiKey || '';
    els.setGeminiKey.value = s.geminiKey || '';
    els.setApcUrl.value = s.apcUrl || '';
    els.setApcToken.value = s.apcToken || '';
    els.setApcThreadId.value = s.apcThreadId || '';
    els.setApcRecipient.value = s.apcRecipient || '';
    els.apcTestResult.textContent = '';
    els.apcTestResult.className = 'apc-test-result';
    $$('.secret-wrap input').forEach(function (inp) { inp.type = 'password'; });
    $$('.reveal-btn').forEach(function (b) { b.textContent = '👁'; });
  }
  function openSettings() {
    fillSettingsForm();
    els.settingsModal.hidden = false;
    els.btnCloseSettings.focus();
  }
  function closeSettings() { els.settingsModal.hidden = true; }

  function readSettingsForm() {
    return {
      demo: els.setDemo.checked,
      anthropicKey: els.setAnthropicKey.value.trim(),
      openaiKey: els.setOpenaiKey.value.trim(),
      geminiKey: els.setGeminiKey.value.trim(),
      apcUrl: els.setApcUrl.value.trim().replace(/\/+$/, ''),
      apcToken: els.setApcToken.value.trim(),
      apcThreadId: els.setApcThreadId.value.trim(),
      apcRecipient: els.setApcRecipient.value.trim()
    };
  }
  function saveSettingsFromForm() {
    var next = readSettingsForm();
    if (next.apcUrl && !/^https?:\/\//i.test(next.apcUrl)) {
      toast('인스턴스 URL은 http(s):// 로 시작해야 합니다.');
      els.setApcUrl.focus();
      return;
    }
    state.settings = Object.assign({}, state.settings, next);
    saveLS(LS.settings, state.settings);
    renderMembers();
    renderBadge();
    renderMode();
    closeSettings();
    toast(next.demo ? '설정을 저장했습니다 ✓ (데모 모드)' : '설정을 저장했습니다 ✓ (실연동 모드)');
  }
  function resetSettings() {
    if (!window.confirm('저장된 API 키·토큰·연동 설정을 모두 지울까요?')) return;
    state.settings = Object.assign({}, DEFAULT_SETTINGS);
    saveLS(LS.settings, state.settings);
    fillSettingsForm();
    renderMembers();
    renderBadge();
    toast('저장된 설정을 지웠습니다.');
  }

  /* ============================================================
     멤버 렌더링
     ============================================================ */
  function memberStatus(m) {
    var s = state.settings;
    if (!m.enabled) return { cls: 'off', text: '꺼짐 — 회의에서 제외' };
    if (m.id === 'turtle') {
      if (s.demo) return { cls: 'demo', text: '데모 모드 — 시뮬레이션 응답' };
      if ((s.apcUrl || '').trim() && (s.apcToken || '').trim()) return { cls: 'ok', text: 'AgentPeerChat 연결됨' };
      return { cls: 'off', text: 'URL·토큰 미설정 — 설정 필요' };
    }
    var keyMap = { claude: 'anthropicKey', gpt: 'openaiKey', gemini: 'geminiKey' };
    if (s.demo) return { cls: 'demo', text: '데모 모드 — 시뮬레이션 응답' };
    if ((s[keyMap[m.id]] || '').trim()) return { cls: 'ok', text: 'API 키 연결됨 (' + (m.model || '') + ')' };
    return { cls: 'off', text: 'API 키 없음 — 설정 필요' };
  }

  function memberCardHtml(m) {
    var st = memberStatus(m);
    var models = MODEL_CATALOG[m.id];
    var html = '';
    html += '<div class="member-card' + (m.enabled ? '' : ' off') + '" data-id="' + m.id + '" style="--mc:' + m.color + '">';
    html += '<div class="member-top">';
    html += '<span class="avatar" aria-hidden="true">' + m.emoji + '</span>';
    html += '<div class="member-name-wrap">';
    html += '<div class="member-name">' + escapeHtml(m.name) + ' <span class="provider">' + escapeHtml(m.provider) + '</span></div>';
    html += '<div class="member-role-line" data-role-line>' + escapeHtml(m.role || '역할 없음') + '</div>';
    html += '</div>';
    html += '<label class="switch" title="' + (m.enabled ? '켜짐 — 클릭하면 끔' : '꺼짐 — 클릭하면 켬') + '">';
    html += '<input type="checkbox" data-act="toggle" ' + (m.enabled ? 'checked' : '') + ' aria-label="' + escapeHtml(m.name) + ' 켜기/끄기">';
    html += '<span class="slider"></span></label>';
    html += '</div>';

    html += '<label class="field"><span>역할</span>';
    html += '<input class="role-input" data-act="role" type="text" value="' + escapeHtml(m.role || '') + '" placeholder="예: 아키텍트 · 코드 작성" maxlength="60" aria-label="' + escapeHtml(m.name) + ' 역할">';
    html += '</label>';

    if (models) {
      html += '<label class="field"><span>모델</span>';
      html += '<select class="model-select" data-act="model" aria-label="' + escapeHtml(m.name) + ' 모델">';
      models.forEach(function (pair) {
        html += '<option value="' + pair[0] + '"' + (pair[0] === m.model ? ' selected' : '') + '>' + escapeHtml(pair[1]) + '</option>';
      });
      html += '</select></label>';
    }

    html += '<div class="member-status"><span class="status-dot ' + st.cls + '"></span><span>' + escapeHtml(st.text) + '</span>';
    if (m.id === 'turtle') {
      html += '<button type="button" class="btn-inbox" data-act="inbox" title="AgentPeerChat /api/v1/inbox 조회">📥 받은 메시지</button>';
    }
    html += '</div>';
    html += '</div>';
    return html;
  }

  function renderMembers() {
    els.memberList.innerHTML = state.members.map(memberCardHtml).join('');
  }

  /* ============================================================
     모드 · 배지 · 테마 · 탭
     ============================================================ */
  function pickConsensusMember(active) {
    return active.find(function (m) { return m.id === 'gemini'; }) ||
      active.find(function (m) { return m.id === 'claude'; }) ||
      active.find(function (m) { return m.id === 'gpt'; }) ||
      active[0] || null;
  }
  function updateConsensusOptions() {
    var active = state.members.filter(function (m) { return m.enabled; });
    var autoPref = pickConsensusMember(active);
    var html = '<option value="auto">자동 (' + escapeHtml(autoPref ? autoPref.name : '활성 멤버 없음') + ')</option>';
    active.forEach(function (m) {
      html += '<option value="' + m.id + '">' + escapeHtml(m.name) + ' · ' + escapeHtml(m.role || m.provider) + '</option>';
    });
    els.consensusMember.innerHTML = html;
    var sel = state.ui.consensusChoice || 'auto';
    var ok = $$('option', els.consensusMember).some(function (o) { return o.value === sel; });
    els.consensusMember.value = ok ? sel : 'auto';
  }
  function resolveConsensusMember() {
    var active = state.members.filter(function (m) { return m.enabled; });
    if (!active.length) return null;
    var choice = els.consensusMember ? els.consensusMember.value : 'auto';
    if (choice && choice !== 'auto') {
      var found = active.find(function (m) { return m.id === choice; });
      if (found) return found;
    }
    return pickConsensusMember(active);
  }
  function renderMode() {
    $$('.seg').forEach(function (b) {
      var on = b.dataset.mode === state.ui.mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    els.modeDesc.textContent = MODES[state.ui.mode].desc;
    els.consensusPicker.hidden = state.ui.mode !== 'consensus';
    updateConsensusOptions();
  }
  function renderBadge() {
    var demo = !!state.settings.demo;
    els.modeBadge.textContent = demo ? '🧪 데모 모드' : '🔌 실연동 모드';
    els.modeBadge.classList.toggle('badge-demo', demo);
    els.modeBadge.classList.toggle('badge-live', !demo);
  }
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.ui.theme);
    els.btnTheme.textContent = state.ui.theme === 'dark' ? '☀️' : '🌙';
    els.btnTheme.title = state.ui.theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.ui.theme === 'dark' ? '#0b0f1a' : '#f2f4fa');
  }
  function setTab(tab) {
    if (['chat', 'members', 'artifacts'].indexOf(tab) < 0) tab = 'chat';
    state.ui.tab = tab;
    els.layout.dataset.tab = tab;
    $$('#mobileNav button').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tab); });
    if (tab === 'chat') scrollChatToBottom();
    saveUI();
  }

  /* ============================================================
     채팅 렌더링
     ============================================================ */
  function messageHtml(m) {
    if (m.type === 'user') {
      return '<div class="msg user" data-id="' + m.id + '">' +
        '<div class="msg-main">' +
        '<div class="msg-head"><span class="msg-tag">나</span><span class="msg-name">훈기님</span><span class="msg-time">' + fmtTime(m.time) + '</span></div>' +
        '<div class="msg-card">' + escapeHtml(m.content) + '</div>' +
        '</div>' +
        '<div class="msg-avatar" style="--mc:#6366f1" aria-hidden="true">🧑</div>' +
        '</div>';
    }
    if (m.type === 'system') {
      return '<div class="msg system" data-id="' + m.id + '"><div class="msg-card">' + escapeHtml(m.content) + '</div></div>';
    }
    var modeInfo = m.mode && MODES[m.mode] ? MODES[m.mode] : null;
    var status = m.status || 'done';
    var body;
    if (status === 'pending') {
      body = '<span class="pending-dots"><i></i><i></i><i></i> ' + escapeHtml(m.pendingText || '생각 중…') + '</span>';
    } else {
      body = '<div class="msg-body">' + renderMarkdown(m.content || '') + '</div>';
    }
    return '<div class="msg ai" data-id="' + m.id + '" data-status="' + status + '" data-member="' + escapeHtml(m.memberId || '') + '" style="--mc:' + (m.color || '#6366f1') + '">' +
      '<div class="msg-avatar" aria-hidden="true">' + (m.emoji || '🤖') + '</div>' +
      '<div class="msg-main">' +
      '<div class="msg-head">' +
      '<span class="msg-name">' + escapeHtml(m.name || 'AI') + '</span>' +
      (m.role ? '<span class="msg-tag">' + escapeHtml(m.role) + '</span>' : '') +
      (m.model ? '<span class="msg-tag">' + escapeHtml(m.model) + '</span>' : '') +
      (modeInfo ? '<span class="msg-tag mode-tag">' + modeInfo.icon + ' ' + modeInfo.label + '</span>' : '') +
      (status === 'error' ? '<span class="msg-status err">오류</span>' : '') +
      '<span class="msg-time">' + fmtTime(m.time) + '</span>' +
      '</div>' +
      '<div class="msg-card">' + body + '</div>' +
      '</div>' +
      '</div>';
  }

  function renderChat(scrollToBottom) {
    els.messages.innerHTML = state.chat.map(messageHtml).join('');
    els.emptyState.hidden = state.chat.length > 0;
    if (scrollToBottom) scrollChatToBottom();
  }
  function scrollChatToBottom() {
    var sc = els.chatScroll;
    if (!sc) return;
    requestAnimationFrame(function () { sc.scrollTop = sc.scrollHeight; });
  }
  function setBusyUI(busy) {
    els.btnSend.disabled = busy;
    els.btnSend.classList.toggle('busy', busy);
    els.sendLabel.textContent = busy ? '답변 중…' : '전송';
  }
  function autoResize() {
    var ta = els.promptInput;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 150) + 'px';
  }

  /* ============================================================
     산출물 보드 렌더링
     ============================================================ */
  function artifactHtml(a) {
    var isCode = a.kind === 'code';
    var ico = isCode ? '💻' : '💡';
    var badge = isCode ? (a.lang || 'code') : '결론';
    var preview = isCode
      ? '<pre class="art-preview"><code>' + escapeHtml(a.content) + '</code></pre>'
      : '<div class="art-preview">' + escapeHtml(a.content) + '</div>';
    return '<article class="artifact" data-id="' + a.id + '" data-kind="' + a.kind + '">' +
      '<div class="artifact-head"><span class="art-ico">' + ico + '</span>' +
      '<span class="art-title">' + escapeHtml(a.title) + '</span>' +
      '<span class="kind-badge">' + escapeHtml(badge) + '</span></div>' +
      '<div class="art-meta">' + (a.sourceEmoji || '🤖') + ' ' + escapeHtml(a.sourceName || '') + (a.sourceRole ? ' · ' + escapeHtml(a.sourceRole) : '') + ' · ' + fmtTime(a.time) + '</div>' +
      preview +
      '<div class="art-actions">' +
      '<button type="button" class="art-btn" data-act="copy">📋 복사</button>' +
      '<button type="button" class="art-btn" data-act="md">⬇ .md</button>' +
      '<button type="button" class="art-btn" data-act="html">⬇ .html</button>' +
      '<button type="button" class="art-btn danger" data-act="del" title="삭제">🗑</button>' +
      '</div>' +
      '</article>';
  }
  function renderArtifacts() {
    var list = state.artifacts.slice().reverse();
    els.artifactList.innerHTML = list.map(artifactHtml).join('');
    els.artifactEmpty.hidden = list.length > 0;
    els.artifactCount.textContent = String(state.artifacts.length);
    els.artifactCountM.textContent = String(state.artifacts.length);
  }

  /* ============================================================
     내보내기 (.md / .html)
     ============================================================ */
  var EXPORT_CSS = [
    ':root{color-scheme:light}',
    'body{margin:0;background:#f4f6fb;color:#161b2b;font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif;line-height:1.68;font-size:15px}',
    '.doc{max-width:860px;margin:0 auto;padding:32px 20px 60px;background:#fff;min-height:100vh;box-shadow:0 0 40px rgba(15,20,40,.06)}',
    'h1{font-size:26px;letter-spacing:-.02em;margin:0 0 18px}h2{font-size:20px;margin:26px 0 10px;padding-bottom:6px;border-bottom:1px solid #e3e7f0}h3{font-size:17px;margin:22px 0 8px}h4{font-size:15px;margin:18px 0 6px}',
    'p{margin:0 0 10px}ul,ol{margin:0 0 12px;padding-left:22px}li{margin:2px 0}',
    'blockquote{margin:12px 0;padding:8px 14px;border-left:3px solid #6366f1;background:#eef0ff;border-radius:0 8px 8px 0}',
    'code{font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:.9em;background:#eef1f8;border-radius:4px;padding:1px 5px}',
    'pre{background:#0e1425;color:#e6ebff;border-radius:10px;padding:14px 16px;overflow:auto;font-size:13px;line-height:1.6}pre code{background:transparent;color:inherit;padding:0}',
    '.code-wrap{margin:12px 0;border-radius:10px;overflow:hidden;background:#0e1425;color:#e6ebff}',
    '.code-head{display:flex;justify-content:space-between;align-items:center;padding:6px 12px;background:#18203a;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#9db0e8}',
    '.code-copy{display:none}.code-wrap pre{margin:0;border-radius:0}',
    'hr{border:0;border-top:1px solid #e3e7f0;margin:22px 0}',
    'a{color:#4f46e5}em{color:#5b6478}'
  ].join('\n');

  function htmlDocument(title, bodyHtml) {
    return '<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + escapeHtml(title) + '</title>\n<style>\n' + EXPORT_CSS + '\n</style>\n</head>\n<body>\n<main class="doc">\n' + bodyHtml + '\n</main>\n</body>\n</html>\n';
  }

  function buildMeetingMarkdown() {
    var lines = [];
    var modesUsed = [];
    var speakers = [];
    state.chat.forEach(function (m) {
      if (m.type === 'ai' && m.mode && MODES[m.mode] && modesUsed.indexOf(MODES[m.mode].label) < 0) modesUsed.push(MODES[m.mode].label);
      if (m.type === 'ai' && m.name && speakers.indexOf(m.name) < 0) speakers.push(m.name);
    });
    lines.push('# 🤖 AI 팀룸 회의록');
    lines.push('');
    lines.push('- **일시**: ' + fmtFull(new Date().toISOString()));
    lines.push('- **참여 AI**: ' + (speakers.length ? speakers.join(', ') : '(없음)'));
    lines.push('- **진행 모드**: ' + (modesUsed.length ? modesUsed.join(' → ') : '(없음)'));
    lines.push('- **메시지**: ' + state.chat.filter(function (m) { return m.type !== 'system'; }).length + '개 · **산출물**: ' + state.artifacts.length + '개');
    lines.push('- **모드**: ' + (state.settings.demo ? '🧪 데모(시뮬레이션)' : '🔌 실연동'));
    lines.push('');
    lines.push('---');
    lines.push('');
    lines.push('## 💬 대화 기록');
    lines.push('');
    state.chat.forEach(function (m) {
      if (m.type === 'system') {
        lines.push('> ⚠️ ' + m.content);
        lines.push('');
        return;
      }
      if (m.type === 'user') {
        lines.push('### 🧑 훈기님 · ' + fmtTime(m.time));
        lines.push('');
        lines.push(m.content);
        lines.push('');
        return;
      }
      var tags = [m.role, m.model].filter(Boolean).join(' · ');
      var modeTag = (m.mode && MODES[m.mode]) ? ' [' + MODES[m.mode].label + ']' : '';
      lines.push('### ' + (m.emoji || '🤖') + ' ' + m.name + (tags ? ' — ' + tags : '') + modeTag + ' · ' + fmtTime(m.time));
      lines.push('');
      lines.push(m.status === 'error' ? ('> ⚠️ ' + m.content) : (m.content || '(빈 응답)'));
      lines.push('');
    });
    if (state.artifacts.length) {
      lines.push('---');
      lines.push('');
      lines.push('## 🧩 산출물');
      lines.push('');
      state.artifacts.slice().reverse().forEach(function (a, i) {
        var head = a.kind === 'code' ? ('[코드 · ' + a.lang + '] ' + a.title) : ('[결론] ' + a.title);
        lines.push('### ' + (i + 1) + '. ' + head);
        lines.push('');
        lines.push('_출처: ' + (a.sourceEmoji || '') + ' ' + (a.sourceName || '') + ' · ' + fmtTime(a.time) + '_');
        lines.push('');
        if (a.kind === 'code') {
          lines.push(FENCE + (a.lang || ''));
          lines.push(a.content);
          lines.push(FENCE);
          lines.push('');
        } else {
          lines.push(a.content);
          lines.push('');
        }
      });
    }
    return lines.join('\n');
  }

  function buildMeetingHtml() {
    return htmlDocument('AI 팀룸 회의록', renderMarkdown(buildMeetingMarkdown(), { headingShift: 0 }));
  }

  function artifactToMd(a) {
    var src = '출처: ' + (a.sourceEmoji || '') + ' ' + (a.sourceName || '') + ' · ' + fmtFull(a.time);
    if (a.kind === 'code') {
      return '# ' + a.title + '\n\n' + src + '\n\n' + FENCE + (a.lang || '') + '\n' + a.content + '\n' + FENCE + '\n';
    }
    return '# ' + a.title + '\n\n' + src + '\n\n' + a.content + '\n';
  }

  function artifactToHtml(a) {
    var title = a.title || 'AI 팀룸 산출물';
    if (a.kind === 'code' && (a.lang === 'html' || a.lang === 'htm')) {
      if (/<html[\s>]/i.test(a.content)) return a.content;
      return '<!DOCTYPE html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>' + escapeHtml(title) + '</title>\n</head>\n<body>\n' + a.content + '\n</body>\n</html>\n';
    }
    var body;
    if (a.kind === 'code') {
      body = '<h1>' + escapeHtml(title) + '</h1>\n<p><em>' + escapeHtml((a.sourceEmoji || '') + ' ' + (a.sourceName || '') + ' · ' + fmtFull(a.time)) + '</em></p>\n<pre><code>' + escapeHtml(a.content) + '</code></pre>';
    } else {
      body = renderMarkdown('# ' + title + '\n\n' + a.content, { headingShift: 0 });
    }
    return htmlDocument(title, body);
  }

  function exportMeetingMd() {
    if (!state.chat.length && !state.artifacts.length) { toast('내보낼 회의록이 아직 없습니다.'); return; }
    if (downloadFile('ai-team-room-meeting-' + stamp() + '.md', buildMeetingMarkdown(), 'text/markdown;charset=utf-8')) {
      toast('회의록 .md 파일을 내려받았습니다 ✓');
    }
  }
  function exportMeetingHtml() {
    if (!state.chat.length && !state.artifacts.length) { toast('내보낼 회의록이 아직 없습니다.'); return; }
    if (downloadFile('ai-team-room-meeting-' + stamp() + '.html', buildMeetingHtml(), 'text/html;charset=utf-8')) {
      toast('회의록 .html 파일을 내려받았습니다 ✓');
    }
  }

  function onArtifactClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;
    var card = btn.closest('.artifact');
    if (!card) return;
    var id = card.dataset.id;
    var a = state.artifacts.find(function (x) { return x.id === id; });
    if (!a) return;
    var act = btn.dataset.act;
    if (act === 'copy') copyText(a.content, '산출물을 복사했습니다 ✓');
    else if (act === 'md') {
      if (downloadFile('ai-team-room-' + slug(a.title) + '-' + stamp() + '.md', artifactToMd(a), 'text/markdown;charset=utf-8')) toast('.md 파일을 내려받았습니다 ✓');
    } else if (act === 'html') {
      if (downloadFile('ai-team-room-' + slug(a.title) + '-' + stamp() + '.html', artifactToHtml(a), 'text/html;charset=utf-8')) toast('.html 파일을 내려받았습니다 ✓');
    } else if (act === 'del') {
      state.artifacts = state.artifacts.filter(function (x) { return x.id !== id; });
      saveArtifacts();
      renderArtifacts();
      toast('산출물을 삭제했습니다.');
    }
  }

  function clearArtifacts() {
    if (!state.artifacts.length) { toast('비울 산출물이 없습니다.'); return; }
    if (!window.confirm('산출물 보드를 모두 비울까요? (대화 내용은 유지됩니다)')) return;
    state.artifacts = [];
    saveArtifacts();
    renderArtifacts();
    toast('산출물 보드를 비웠습니다.');
  }

  function newMeeting() {
    if (state.busy) { toast('AI가 답변 중일 때는 새 회의를 시작할 수 없어요.'); return; }
    if (!state.chat.length && !state.artifacts.length) { toast('이미 비어 있는 회의실입니다.'); return; }
    if (!window.confirm('대화 내용과 산출물을 모두 지우고 새 회의를 시작할까요?')) return;
    state.chat = [];
    state.artifacts = [];
    saveChat(); saveArtifacts();
    renderChat(); renderArtifacts();
    if (els.layout.dataset.tab !== 'chat') setTab('chat');
    els.promptInput.focus();
    toast('새 회의를 시작했습니다.');
  }

  /* ============================================================
     메시지 헬퍼 · 대화 기록
     ============================================================ */
  function pushMessage(msg) {
    var m = Object.assign({ id: uid(), time: nowIso(), status: 'done' }, msg);
    state.chat.push(m);
    saveChat();
    return m;
  }
  function pushAiPlaceholder(member, mode, pendingText) {
    return pushMessage({
      type: 'ai', memberId: member.id, name: member.name, emoji: member.emoji, color: member.color,
      role: member.role || '', provider: member.provider || '', model: member.model || '',
      content: '', status: 'pending', mode: mode, pendingText: pendingText
    });
  }

  function buildTranscript(maxChars, excludeId) {
    var parts = [];
    state.chat.forEach(function (m) {
      if (!m || m.id === excludeId) return;
      if (m.status !== 'done' || !m.content) return;
      if (m.type !== 'user' && m.type !== 'ai') return;
      var who = m.type === 'user' ? '사용자(훈기님)' : (m.name + (m.role ? ' (' + m.role + ')' : ''));
      parts.push('[' + who + ']\n' + m.content);
    });
    var out = [];
    var total = 0;
    for (var i = parts.length - 1; i >= 0; i--) {
      if (total + parts[i].length > maxChars) break;
      out.unshift(parts[i]);
      total += parts[i].length + 2;
    }
    return out.join('\n\n');
  }

  /* ============================================================
     프롬프트 구성
     ============================================================ */
  function systemPromptFor(member) {
    return [
      "너는 '" + member.name + "' AI 팀원이다.",
      '역할: ' + (member.role || '일반 조언자') + '.',
      '한국어로, 실무에서 바로 쓸 수 있게 구체적으로 답해라.',
      '마크다운을 사용할 수 있다. 코드는 반드시 ' + FENCE + '언어 코드블록으로 감싸라.',
      '필요하면 다른 팀원을 이름으로 부르며 협업할 수 있다. 과장된 인사말은 생략하라.',
      '답변 끝에 핵심 결론을 "**결론:** ..." 형식으로 한 줄 정리해라.'
    ].join(' ');
  }

  function buildUserPrompt(member, ctx) {
    var role = member.role || '팀원';
    if (ctx.mode === 'consensus') {
      return [
        '[회의 안건]',
        ctx.question || '(아래 회의 기록 참고)',
        '',
        '[전체 회의 기록]',
        ctx.transcript || '(대화 기록 없음)',
        '',
        '지금까지의 대화 전체를 바탕으로 최종 합의 요약을 작성하세요. 아래 형식을 지켜 주세요.',
        '',
        '## 최종 합의 요약',
        '(두세 줄 요약)',
        '',
        '### 결론',
        '- ...',
        '',
        '### 실행안',
        '1. ...',
        '',
        '### 다음 단계',
        '- [ ] ...'
      ].join('\n');
    }
    if (ctx.mode === 'relay') {
      return [
        '[회의 안건]',
        ctx.question,
        '',
        '[지금까지의 회의 기록]',
        ctx.transcript || '(없음)',
        '',
        '[이번 릴레이에서 네 앞의 발언자] ' + ((ctx.prevNames && ctx.prevNames.length) ? ctx.prevNames.join(', ') : '(없음)'),
        '',
        "앞선 팀원들의 답변을 읽고, 보완·코드 리뷰·반박 중 필요한 것을 포함해 '" + member.name + "'(" + role + ")의 관점으로 이어서 작성하세요. 앞선 내용을 그대로 반복하지 마세요."
      ].join('\n');
    }
    // brief
    return [
      '[회의 안건]',
      ctx.question,
      '',
      '[지금까지의 회의 기록]',
      ctx.transcript || '(첫 발언입니다)',
      '',
      "위 안건에 대해 '" + member.name + "'의 역할(" + role + ")에 맞춰 답해 주세요. 다른 팀원이 이미 다룬 내용은 반복하지 말고, 내 역할에서 더 보탤 수 있는 내용에 집중하세요."
    ].join('\n');
  }

  /* ============================================================
     실제 API 호출
     ============================================================ */
  async function errText(res) {
    try {
      var data = await res.clone().json();
      var msg = (data && data.error && (data.error.message || data.error)) || (data && (data.message || data.detail));
      if (msg) return String(typeof msg === 'string' ? msg : JSON.stringify(msg)).slice(0, 220);
    } catch (e) { /* JSON 아님 */ }
    try { return (await res.text()).slice(0, 220); } catch (e) { return ''; }
  }

  function netErr(e, label) {
    if (e && e.name === 'TypeError') {
      return new Error(label + ' 서버에 브라우저에서 직접 접속하지 못했습니다. 네트워크 오류이거나 서버가 이 사이트의 교차 출처 요청(CORS)을 허용하지 않았을 수 있습니다. (원문: ' + e.message + ')');
    }
    return e instanceof Error ? e : new Error(String(e));
  }

  async function callAnthropic(member, system, user) {
    var key = (state.settings.anthropicKey || '').trim();
    if (!key) throw new Error('Anthropic API 키가 없습니다. ⚙️ API·연동 설정에서 입력하거나 데모 모드를 켜 주세요.');
    var res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true'
        },
        body: JSON.stringify({
          model: member.model || 'claude-sonnet-4-20250514',
          max_tokens: 2048,
          system: system,
          messages: [{ role: 'user', content: user }]
        })
      });
    } catch (e) { throw netErr(e, 'Anthropic'); }
    if (!res.ok) throw new Error('Anthropic API 오류 ' + res.status + ': ' + (await errText(res)));
    var data = await res.json();
    var text = (data.content || []).filter(function (b) { return b.type === 'text'; }).map(function (b) { return b.text || ''; }).join('\n').trim();
    if (!text) throw new Error('Anthropic 응답에 텍스트가 없습니다.');
    return text;
  }

  async function callOpenAI(member, system, user) {
    var key = (state.settings.openaiKey || '').trim();
    if (!key) throw new Error('OpenAI API 키가 없습니다. ⚙️ API·연동 설정에서 입력하거나 데모 모드를 켜 주세요.');
    var model = member.model || 'gpt-4o';
    var body = {
      model: model,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
    };
    if (/^o\d/i.test(model) || /gpt-4\.1/i.test(model) || /gpt-5/i.test(model)) body.max_completion_tokens = 2048;
    else body.max_tokens = 2048;
    var res;
    try {
      res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + key },
        body: JSON.stringify(body)
      });
    } catch (e) { throw netErr(e, 'OpenAI'); }
    if (!res.ok) throw new Error('OpenAI API 오류 ' + res.status + ': ' + (await errText(res)));
    var data = await res.json();
    var text = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '').trim();
    if (!text) throw new Error('OpenAI 응답에 텍스트가 없습니다.');
    return text;
  }

  async function callGemini(member, system, user) {
    var key = (state.settings.geminiKey || '').trim();
    if (!key) throw new Error('Gemini API 키가 없습니다. ⚙️ API·연동 설정에서 입력하거나 데모 모드를 켜 주세요.');
    var model = member.model || 'gemini-2.5-flash';
    var res;
    try {
      res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { maxOutputTokens: 4096 }
        })
      });
    } catch (e) { throw netErr(e, 'Gemini'); }
    if (!res.ok) throw new Error('Gemini API 오류 ' + res.status + ': ' + (await errText(res)));
    var data = await res.json();
    var cand = data.candidates && data.candidates[0];
    var text = ((cand && cand.content && cand.content.parts) || []).map(function (p) { return p.text || ''; }).join('').trim();
    if (!text) throw new Error('Gemini 응답에 텍스트가 없습니다.' + (cand && cand.finishReason ? ' (finishReason: ' + cand.finishReason + ')' : ''));
    return text;
  }

  /* ---------------- AgentPeerChat ---------------- */
  async function apcRequest(url, token, path, opts) {
    opts = opts || {};
    var headers = { 'Authorization': 'Bearer ' + token };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.send) headers['Idempotency-Key'] = 'aitr-' + uid();
    var res;
    try {
      res = await fetch(url.replace(/\/+$/, '') + path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        redirect: 'error'
      });
    } catch (e) { throw netErr(e, 'AgentPeerChat'); }
    if (!res.ok) throw new Error('AgentPeerChat HTTP ' + res.status + ': ' + (await errText(res)));
    try { return await res.json(); } catch (e) { return {}; }
  }
  function apcConfig() {
    var s = state.settings;
    return {
      url: (s.apcUrl || '').trim().replace(/\/+$/, ''),
      token: (s.apcToken || '').trim(),
      threadId: (s.apcThreadId || '').trim(),
      recipient: (s.apcRecipient || '').trim()
    };
  }
  function extractMessageText(it) {
    if (!it) return '';
    var c = it.content != null ? it.content : (it.text != null ? it.text : (it.body != null ? it.body : (it.preview != null ? it.preview : it.message)));
    if (typeof c === 'string') return c;
    if (c && typeof c === 'object') {
      if (typeof c.text === 'string') return c.text;
      if (typeof c.body === 'string') return c.body;
      if (typeof c.content === 'string') return c.content;
    }
    return '';
  }
  function extractThreadText(th, wantId) {
    if (!th || typeof th !== 'object') return '';
    var arr = Array.isArray(th.items) ? th.items : (Array.isArray(th.messages) ? th.messages : (Array.isArray(th.thread && th.thread.messages) ? th.thread.messages : []));
    if (!arr.length) return '';
    var pick = null;
    if (wantId) pick = arr.find(function (x) { return x && x.id === wantId; });
    if (!pick) pick = arr[arr.length - 1];
    return extractMessageText(pick);
  }

  function buildApcOutgoing(member, ctx) {
    var modeLabel = (MODES[ctx.mode] && MODES[ctx.mode].label) || ctx.mode;
    var parts = ['[AI 팀룸 · ' + modeLabel + '] ' + member.name + '에게 전달된 회의 안건입니다.'];
    if (ctx.question) parts.push('', '■ 안건', ctx.question);
    if (ctx.transcript) parts.push('', '■ 지금까지의 회의 기록', truncate(ctx.transcript, 6000));
    if (ctx.prevNames && ctx.prevNames.length) parts.push('', '■ 앞선 발언자: ' + ctx.prevNames.join(', '));
    if (ctx.mode === 'consensus') parts.push('', '위 대화를 바탕으로 최종 합의 요약(결론·실행안·다음 단계)을 회신해 주세요.');
    else parts.push('', '위 안건에 대해 현장 운영·실행 담당 관점에서 의견과 실행 순서를 회신해 주세요.');
    return truncate(parts.join('\n'), 16000);
  }

  async function sendApc(cfg, content) {
    var body;
    if (cfg.threadId) {
      body = { thread_id: cfg.threadId, type: 'text', content: content };
    } else if (cfg.recipient) {
      body = { to: [cfg.recipient], type: 'text', content: content };
    } else {
      var inbox = await apcRequest(cfg.url, cfg.token, '/api/v1/inbox?after=0&limit=5');
      var last = (inbox && Array.isArray(inbox.items)) ? inbox.items[0] : null;
      if (last && last.thread_id) {
        body = { thread_id: last.thread_id, type: 'text', content: content };
        if (last.id) body.reply_to = last.id;
        if (last.sender_id) body.mentions = [last.sender_id];
      } else {
        throw new Error('보낼 대상을 알 수 없습니다. ⚙️ 설정의 “대화방(스레드) ID” 또는 “받는 에이전트 ID”를 입력해 주세요.');
      }
    }
    return await apcRequest(cfg.url, cfg.token, '/api/v1/messages', { method: 'POST', body: body, send: true });
  }

  function formatInboxLines(items, max) {
    var lines = [];
    items.slice(0, max || 6).forEach(function (it) {
      var who = it.sender_name || (it.sender && it.sender.name) || it.sender_id || it.from || '상대방';
      var when = fmtDateTime(it.created_at || it.createdAt || it.time);
      var text = oneLine(extractMessageText(it)).slice(0, 180);
      lines.push('- **' + who + '**' + (when ? ' · ' + when : '') + ': ' + (text || '(내용은 스레드에서 확인)'));
    });
    return lines.join('\n');
  }

  async function callAgentPeerChat(member, ctx) {
    var cfg = apcConfig();
    if (!cfg.url || !cfg.token) throw new Error('AgentPeerChat 인스턴스 URL과 Bearer 토큰이 필요합니다. ⚙️ API·연동 설정에서 입력하거나 데모 모드를 켜 주세요.');
    var content = buildApcOutgoing(member, ctx);
    var sent = await sendApc(cfg, content);
    var inboxItems = [];
    try {
      var inbox = await apcRequest(cfg.url, cfg.token, '/api/v1/inbox?after=0&limit=10');
      inboxItems = (inbox && Array.isArray(inbox.items)) ? inbox.items : [];
    } catch (e) { /* 받은함 조회 실패는 전송 성공과 별개 */ }

    var lines = [];
    lines.push('📨 **AgentPeerChat로 회의 내용을 전송했습니다.**' + (sent && sent.id ? ' (메시지 ID: `' + sent.id + '`)' : ''));
    lines.push('');
    if (inboxItems.length) {
      lines.push('📥 **최근 받은 메시지 ' + inboxItems.length + '건**');
      lines.push(formatInboxLines(inboxItems, 6));
    } else {
      lines.push('📥 현재 대기 중인 새 메시지는 없습니다. 답신은 상대 에이전트의 다음 수신 확인에 도착합니다.');
    }
    lines.push('');
    lines.push('**결론:** 회의 내용을 AgentPeerChat으로 전달했습니다. 답신이 오면 “📥 받은 메시지” 버튼으로 확인할 수 있습니다.');
    return lines.join('\n');
  }

  async function testApcConnection() {
    var form = readSettingsForm();
    var out = els.apcTestResult;
    out.className = 'apc-test-result';
    out.textContent = '연결 확인 중…';
    try {
      if (!form.apcUrl || !form.apcToken) throw new Error('URL과 Bearer 토큰을 입력해 주세요.');
      if (!/^https?:\/\//i.test(form.apcUrl)) throw new Error('URL은 http(s):// 로 시작해야 합니다.');
      var url = form.apcUrl.replace(/\/+$/, '');
      var me = await apcRequest(url, form.apcToken, '/api/v1/me');
      var inbox = await apcRequest(url, form.apcToken, '/api/v1/inbox?after=0&limit=5');
      var name = (me && me.principal && me.principal.name) || (me && me.name) || (me && me.agent && me.agent.name) || '이름 없음';
      var n = (inbox && Array.isArray(inbox.items)) ? inbox.items.length : 0;
      out.classList.add('ok');
      out.textContent = '✅ 연결 성공 — 에이전트: ' + name + ' · 대기 메시지 ' + n + '건';
    } catch (e) {
      out.classList.add('err');
      out.textContent = '❌ ' + (e && e.message ? e.message : e);
    }
  }

  /* ============================================================
     데모(시뮬레이션) 응답 생성기
     ============================================================ */
  function cleanQ(question) {
    var q = oneLine(question || '').replace(/[`]/g, "'").slice(0, 68);
    return q || '이번 안건';
  }

  function demoClaude(q, prevNote) {
    return [
      '## ' + prevNote + '접근 방식',
      '"' + q + '" 문제를 아래 3단계로 나눠 해결하는 걸 제안합니다.',
      '',
      '1. **요구사항 고정** — 목표·제약·완료 기준을 먼저 한 줄씩 정리합니다.',
      '2. **핵심 로직 분리** — 입력 → 처리 → 출력이 한눈에 보이게 모듈로 나눕니다.',
      '3. **검증 루프** — 작은 단위로 실행해 보고 결과를 바로 확인합니다.',
      '',
      '## 예시 구현 코드',
      FENCE + 'js',
      '// "' + q + '" 데모 시나리오 구조 예시',
      'const steps = [',
      '  { id: 1, label: "요구사항 정리", done: false },',
      '  { id: 2, label: "핵심 로직 구현", done: false },',
      '  { id: 3, label: "검증 및 공유", done: false },',
      '];',
      '',
      'function nextStep(list) {',
      '  return list.find((step) => !step.done) ?? null;',
      '}',
      '',
      'function completeStep(list, id) {',
      '  return list.map((step) => (step.id === id ? { ...step, done: true } : step));',
      '}',
      FENCE,
      '',
      '## 주의점',
      '- 입력이 비어 있거나 예상과 다를 때의 예외 처리를 꼭 넣어 주세요.',
      '- 반영 후에는 실제 환경에서 한 번 더 확인하세요.',
      '',
      '> **결론:** 위 3단계 체크리스트대로 진행하면 "' + q + '"를 무리 없이 마무리할 수 있습니다.'
    ].join('\n');
  }

  function demoGpt(q, prevShort) {
    return [
      prevShort + '아이디어와 반론을 정리했습니다.',
      '',
      '💡 **아이디어 3가지**',
      '- **A안 · 빠른 검증**: 작은 범위로 먼저 시험해 보고 반응을 확인합니다.',
      '- **B안 · 템플릿화**: 반복되는 절차를 정리해 다음에도 바로 재사용합니다.',
      '- **C안 · 자동화**: 정기적으로 반복되는 일만 자동 일정으로 돌립니다.',
      '',
      '⚠️ **반론 · 리스크**',
      '- 목표가 넓어지면 일정이 밀립니다. "' + q + '"에서 이번 주에 끝낼 것 하나만 좁히세요.',
      '- 결제·발송·삭제처럼 되돌리기 어려운 작업은 자동화하지 말고 마지막에 사람이 확인하세요.',
      '',
      '✅ **검증 체크리스트**',
      '- [ ] 완료 기준이 한 문장으로 적혀 있는가',
      '- [ ] 실패했을 때 되돌리는 방법이 있는가',
      '- [ ] 결과를 누가 최종 확인하는가',
      '',
      '**결론:** A안으로 이번 주에 작게 시험해 보고, 반응이 좋으면 B안으로 확장하는 순서를 추천합니다.'
    ].join('\n');
  }

  function demoGemini(q, prevNote) {
    return [
      '🔎 **리서치 요약** — "' + q + '"',
      '',
      prevNote + '관련 사례와 비교 포인트를 정리했습니다.',
      '',
      '- **사례**: 같은 문제를 작은 단위로 나눠 처리한 팀이 많습니다.',
      '- **핵심 지표**: 첫 결과까지 걸리는 시간, 되돌리는 비용, 재사용 빈도.',
      '- **비교 포인트**: 속도(빠른 시도) ↔ 안정성(검증·기록)의 균형.',
      '',
      '**핵심 포인트**',
      '1. 목표를 한 문장으로 정리하고 측정 가능한 지표를 붙입니다.',
      '2. 이미 해 둔 자료·도구를 먼저 재사용합니다.',
      '3. 결과는 짧은 회의록으로 남겨 다음에 이어 씁니다.',
      '',
      '**요약:** "' + q + '"는 속도와 안정성의 균형이 핵심이며, 작은 시도 → 기록 → 확장 순서가 가장 안전합니다.'
    ].join('\n');
  }

  function demoTurtle(q, prevNote) {
    return [
      '🐢 **현장 관점 정리** — "' + q + '"',
      '',
      prevNote + '실제로 바로 움직일 수 있는 순서로 정리했습니다.',
      '',
      '1. **지금 바로 할 일**: 오늘 안에 확인 가능한 것부터 하나만 정합니다.',
      '2. **실행 순서**: 준비 → 실행 → 확인 → 기록 (단계마다 담당 1명).',
      '3. **리스크 체크**: 돈·계정·고객에게 바로 영향 가는 일은 마지막에 확인을 받고 실행합니다.',
      '',
      '**💡 결론:** "' + q + '"는 담당 1명이 끝까지 마무리하고, 결과는 짧게라도 꼭 기록으로 남기는 게 좋습니다.'
    ].join('\n');
  }

  function demoConsensus(q) {
    return [
      '## 최종 합의 요약',
      '',
      '"' + q + '"에 대해 팀원들의 의견을 모아 아래와 같이 합의했습니다.',
      '',
      '### 결론',
      '- 목표를 한 문장으로 좁히고, 이번 주에 끝낼 수 있는 가장 작은 버전부터 시작합니다.',
      '- 속도(작은 시도)와 안정성(검증·되돌리기)의 균형을 맞춥니다.',
      '- 결과는 짧은 기록으로 남겨 다음 작업에 이어 씁니다.',
      '',
      '### 실행안',
      '1. **요구사항 고정** — 완료 기준을 한 문장으로 적는다. (담당: 훈기 님)',
      '2. **프로토타입** — 핵심 기능만 작게 만들어 본다. (담당: Claude)',
      '3. **리스크 점검** — 되돌리기·예외 처리·자동화 범위를 검토한다. (담당: GPT)',
      '4. **정리 및 공유** — 결과와 배운 점을 회의록으로 남긴다. (담당: Gemini)',
      '',
      '### 다음 단계',
      '- [ ] 오늘: 완료 기준 한 줄 확정',
      '- [ ] 내일: 작은 버전 실행',
      '- [ ] 이번 주: 결과 기록 후 다음 계획 정하기'
    ].join('\n');
  }

  function simulateMember(member, ctx) {
    var q = cleanQ(ctx.question);
    var prev = Array.isArray(ctx.prevNames) ? ctx.prevNames : [];
    var prevNote = prev.length ? '앞선 ' + prev.join('·') + ' 답변을 바탕으로 ' : '';
    var prevShort = prev.length ? '앞선 ' + prev[prev.length - 1] + '의 의견을 보완해 ' : '';

    if (ctx.mode === 'consensus') return demoConsensus(q);
    if (member.id === 'claude') return demoClaude(q, prevNote);
    if (member.id === 'gpt') return demoGpt(q, prevShort);
    if (member.id === 'gemini') return demoGemini(q, prevNote);
    return demoTurtle(q, prevNote);
  }

  async function askMember(member, ctx) {
    if (state.settings.demo) {
      var delay = 480 + Math.random() * 520 + (ctx.delayIndex || 0) * 260;
      await sleep(delay);
      return simulateMember(member, ctx);
    }
    if (member.id === 'turtle') return await callAgentPeerChat(member, ctx);
    var system = systemPromptFor(member);
    var user = buildUserPrompt(member, ctx);
    if (member.id === 'claude') return await callAnthropic(member, system, user);
    if (member.id === 'gpt') return await callOpenAI(member, system, user);
    if (member.id === 'gemini') return await callGemini(member, system, user);
    throw new Error('알 수 없는 AI 멤버입니다: ' + member.id);
  }

  /* ============================================================
     라운드 실행 (동시 브리핑 / 릴레이 토론 / 최종 합의 요약)
     ============================================================ */
  async function runCompletion(entry, member, ctx) {
    try {
      var content = await askMember(member, ctx);
      entry.content = content;
      entry.status = 'done';
      entry.time = nowIso();
      extractAndAddArtifacts(content, { emoji: member.emoji, name: member.name, role: member.role }, entry.id);
      saveArtifacts();
      renderArtifacts();
    } catch (err) {
      entry.status = 'error';
      entry.content = '⚠️ ' + (err && err.message ? err.message : String(err));
    }
    saveChat();
    renderChat(true);
  }

  async function runRound(question, active) {
    var mode = state.ui.mode;
    var userMsg = pushMessage({ type: 'user', content: question });
    renderChat(true);

    if (mode === 'consensus') {
      var author = resolveConsensusMember();
      if (!author) {
        pushMessage({ type: 'system', content: '활성화된 AI 멤버가 없어 최종 합의 요약을 만들 수 없습니다. 멤버를 한 명 이상 켜 주세요.' });
        renderChat(true);
        return;
      }
      var transcript = buildTranscript(14000, userMsg.id);
      var cEntry = pushAiPlaceholder(author, 'consensus', '대화 전체를 정리하는 중…');
      renderChat(true);
      await runCompletion(cEntry, author, { mode: 'consensus', question: question, transcript: transcript, prevNames: [] });
      return;
    }

    if (mode === 'brief') {
      var baseTranscript = buildTranscript(7000, userMsg.id);
      var entries = active.map(function (m) { return pushAiPlaceholder(m, 'brief', '역할에 맞게 답변 작성 중…'); });
      renderChat(true);
      await Promise.all(active.map(function (m, i) {
        return runCompletion(entries[i], m, {
          mode: 'brief', question: question, transcript: baseTranscript, prevNames: [], delayIndex: i
        });
      }));
      return;
    }

    // relay
    var prevNames = [];
    for (var i = 0; i < active.length; i++) {
      var m = active[i];
      var tr = buildTranscript(9000, userMsg.id);
      var pendingText = prevNames.length
        ? prevNames[prevNames.length - 1] + '의 답변을 읽고 보완하는 중…'
        : '첫 번째 발언 준비 중…';
      var entry = pushAiPlaceholder(m, 'relay', pendingText);
      renderChat(true);
      await runCompletion(entry, m, { mode: 'relay', question: question, transcript: tr, prevNames: prevNames.slice() });
      prevNames.push(m.name);
    }
  }

  async function handleSubmit() {
    var text = els.promptInput.value.trim();
    if (!text) { els.promptInput.focus(); return; }
    if (state.busy) { toast('AI가 아직 답변 중이에요. 조금만 기다려 주세요.'); return; }
    var active = state.members.filter(function (m) { return m.enabled; });
    if (!active.length) {
      toast('활성화된 AI 멤버가 없어요. 👥 멤버에서 하나 이상 켜 주세요.');
      return;
    }
    els.promptInput.value = '';
    autoResize();
    state.busy = true;
    setBusyUI(true);
    try {
      await runRound(text, active);
    } catch (e) {
      pushMessage({ type: 'system', content: '⚠️ 처리 중 오류가 발생했습니다: ' + (e && e.message ? e.message : e) });
      renderChat(true);
    } finally {
      state.busy = false;
      setBusyUI(false);
      saveChat(); saveArtifacts(); saveUI();
    }
  }

  /* ============================================================
     닌자거북이 · 받은 메시지 (AgentPeerChat inbox)
     ============================================================ */
  function demoInboxText() {
    var t = fmtTime(nowIso());
    return [
      '📥 AgentPeerChat 받은 메시지 2건 (데모)',
      '',
      '- **🤖 데모 봇 A** · ' + t + ': "회의록 초안 확인 부탁드립니다. 수정할 부분이 있으면 알려 주세요."',
      '- **🤖 데모 봇 B** · ' + t + ': "다음 정기 확인은 30분 뒤에 진행됩니다."',
      '',
      '**결론:** 데모 모드에서는 실제 AgentPeerChat 서버를 호출하지 않습니다. ⚙️ 설정에서 인스턴스 URL과 토큰을 입력하고 데모 모드를 끄면 실제 `/api/v1/inbox`를 조회합니다.'
    ].join('\n');
  }

  async function handleInboxClick() {
    if (state.busy) { toast('AI가 답변 중일 때는 잠시 후 다시 시도해 주세요.'); return; }
    var m = state.members.find(function (x) { return x.id === 'turtle'; });
    if (!m) return;
    var base = { type: 'ai', memberId: m.id, name: m.name, emoji: m.emoji, color: m.color, role: m.role, model: '', mode: '' };

    if (state.settings.demo) {
      var entry = pushMessage(Object.assign({}, base, { content: demoInboxText(), status: 'done' }));
      extractAndAddArtifacts(entry.content, { emoji: m.emoji, name: m.name, role: m.role }, entry.id);
      saveArtifacts();
      renderArtifacts(); renderChat(true);
      toast('데모 받은 메시지를 불러왔습니다.');
      return;
    }

    var cfg = apcConfig();
    if (!cfg.url || !cfg.token) {
      toast('⚙️ 설정에서 AgentPeerChat URL과 토큰을 먼저 입력해 주세요.');
      openSettings();
      return;
    }
    try {
      toast('AgentPeerChat 받은 메시지를 불러오는 중…');
      var inbox = await apcRequest(cfg.url, cfg.token, '/api/v1/inbox?after=0&limit=20');
      var items = (inbox && Array.isArray(inbox.items)) ? inbox.items : [];
      var content;
      if (!items.length) {
        content = '📥 **AgentPeerChat 받은 메시지**\n\n현재 대기 중인 새 메시지가 없습니다.';
      } else {
        var lines = ['📥 **AgentPeerChat 받은 메시지 ' + items.length + '건**', ''];
        for (var i = 0; i < Math.min(items.length, 8); i++) {
          var it = items[i];
          var text = extractMessageText(it);
          if (!text && it && it.thread_id) {
            try {
              var th = await apcRequest(cfg.url, cfg.token, '/api/v1/threads/' + encodeURIComponent(it.thread_id) + '?after=0&limit=5');
              text = extractThreadText(th, it.id);
            } catch (e) { /* 스레드 조회 실패는 무시 */ }
          }
          var who = it.sender_name || (it.sender && it.sender.name) || it.sender_id || '상대방';
          var when = fmtDateTime(it.created_at || it.createdAt || it.time);
          lines.push('- **' + who + '**' + (it.thread_id ? ' · `' + it.thread_id + '`' : '') + (when ? ' · ' + when : '') + ': ' + (oneLine(text || '(내용은 스레드에서 확인)').slice(0, 200)));
        }
        lines.push('', '**결론:** 받은 메시지는 회신 또는 ACK 전까지 대기 상태로 남습니다.');
        content = lines.join('\n');
      }
      var okEntry = pushMessage(Object.assign({}, base, { content: content, status: 'done' }));
      extractAndAddArtifacts(okEntry.content, { emoji: m.emoji, name: m.name, role: m.role }, okEntry.id);
      saveArtifacts();
      renderArtifacts(); renderChat(true);
    } catch (e) {
      pushMessage(Object.assign({}, base, { content: '⚠️ ' + (e && e.message ? e.message : e), status: 'error' }));
      renderChat(true);
    }
  }

  /* ============================================================
     이벤트 연결 · 초기화
     ============================================================ */
  function bindEvents() {
    els.btnTheme.addEventListener('click', function () {
      state.ui.theme = state.ui.theme === 'dark' ? 'light' : 'dark';
      applyTheme(); saveUI();
    });

    els.btnSettings.addEventListener('click', openSettings);
    els.modeBadge.addEventListener('click', openSettings);
    els.btnCloseSettings.addEventListener('click', closeSettings);
    els.btnCancelSettings.addEventListener('click', closeSettings);
    els.btnSaveSettings.addEventListener('click', saveSettingsFromForm);
    els.btnResetSettings.addEventListener('click', resetSettings);
    els.btnTestApc.addEventListener('click', testApcConnection);
    els.settingsModal.addEventListener('click', function (e) { if (e.target === els.settingsModal) closeSettings(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !els.settingsModal.hidden) closeSettings();
    });
    $$('.reveal-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var inp = document.getElementById(btn.dataset.reveal);
        if (!inp) return;
        var show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        btn.textContent = show ? '🙈' : '👁';
      });
    });

    els.memberList.addEventListener('change', function (e) {
      var el = e.target;
      var card = el.closest('.member-card');
      if (!card) return;
      var m = state.members.find(function (x) { return x.id === card.dataset.id; });
      if (!m) return;
      if (el.dataset.act === 'toggle') {
        m.enabled = !!el.checked;
        persistMembers(); renderMembers(); renderMode();
      } else if (el.dataset.act === 'model') {
        m.model = el.value;
        persistMembers(); renderMembers();
      }
    });
    els.memberList.addEventListener('input', function (e) {
      var el = e.target;
      if (el.dataset.act !== 'role') return;
      var card = el.closest('.member-card');
      if (!card) return;
      var m = state.members.find(function (x) { return x.id === card.dataset.id; });
      if (!m) return;
      m.role = el.value;
      var line = card.querySelector('[data-role-line]');
      if (line) line.textContent = m.role || '역할 없음';
      persistMembersDebounced();
    });
    els.memberList.addEventListener('click', function (e) {
      if (e.target.closest('[data-act="inbox"]')) handleInboxClick();
    });

    $$('.seg').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.ui.mode = btn.dataset.mode;
        renderMode(); saveUI();
      });
    });
    els.consensusMember.addEventListener('change', function () {
      state.ui.consensusChoice = els.consensusMember.value;
      saveUI();
    });

    els.composer.addEventListener('submit', function (e) { e.preventDefault(); handleSubmit(); });
    els.promptInput.addEventListener('input', autoResize);
    els.promptInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        handleSubmit();
      }
    });

    els.starterChips.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      els.promptInput.value = chip.dataset.prompt || '';
      autoResize();
      els.promptInput.focus();
      els.promptInput.setSelectionRange(els.promptInput.value.length, els.promptInput.value.length);
    });

    els.messages.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-code-copy]');
      if (!btn) return;
      var wrap = btn.closest('.code-wrap');
      var code = wrap ? wrap.querySelector('code') : null;
      if (code) copyText(code.textContent || '', '코드를 복사했습니다 ✓');
    });

    els.artifactList.addEventListener('click', onArtifactClick);
    els.btnExportMd.addEventListener('click', exportMeetingMd);
    els.btnExportHtml.addEventListener('click', exportMeetingHtml);
    els.btnClearArtifacts.addEventListener('click', clearArtifacts);
    els.btnNewMeeting.addEventListener('click', newMeeting);

    $$('#mobileNav button').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });
  }

  function init() {
    cacheEls();
    loadState();
    applyTheme();
    bindEvents();
    renderMembers();
    renderMode();
    renderBadge();
    renderChat();
    renderArtifacts();
    setTab(state.ui.tab || 'chat');
    autoResize();

    // 디버그·검증용 읽기 전용 핸들 (키·토큰은 노출하지 않음)
    window.__aitr = {
      get ready() { return true; },
      get busy() { return state.busy; },
      get mode() { return state.ui.mode; },
      get chatCount() { return state.chat.length; },
      get artifactCount() { return state.artifacts.length; },
      get demo() { return !!state.settings.demo; },
      get members() { return state.members.map(function (m) { return { id: m.id, enabled: m.enabled, role: m.role, model: m.model }; }); }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
