/* =========================================================================
 * 雅思口语语料系统 — UI 与交互层 (app.js)
 * 依赖 core.js（Store / TTS / AI / Grammar）
 * ========================================================================= */
const UI = (function () {
  /* ----------------------------- 状态 ----------------------------- */
  const s = {
    view: 'library',          // library | import | prepare | learn | settings
    filterPart: 'all',
    filterTag: 'all',
    filterFresh: 'all',
    filterTheme: 'all',
    filterProgress: 'all',     // all | unpracticed | learning | mastered
    search: '',
    selectedId: null,         // 当前准备/学习的问题
    prepareMode: 'reading',   // reading | edit
    learnReveal: 'cover',     // cover | keyword | all
    materialCollapsed: true, // 准备页「个性化素材」板块是否折叠（仅留顶栏）
    recording: false,        // 学习模式录音状态
    selectMode: false,        // 题库批量选择模式
    selected: {},             // 批量选择：id -> true
    editId: null,             // 导入页编辑目标
    importPart: 2,            // 导入页当前选中的部分
    importDraft: null,
    clearOnSwitch: false,      // 导入页：切换部分时是否清空已填内容
    _tts: [],                 // TTS 文本缓存（避免属性注入）
    // AI 面板状态
    aiState: 'idle',          // idle | loading | result | chat
    aiResult: '',
    aiChat: [],
    aiBusy: false,
    grammar: null,
    topicCollapsed: {}      // 题库按 topic 分组的折叠状态：topic名 -> true 表示收起
  };
  // 学习模式录音（不持久化）
  let mediaRecorder = null, recChunks = [], recBlobUrl = null, recStartTs = 0, recTimer = null;
  // 动态视觉效果所需状态
  let lastViewKey = '', revealObserver = null, seenCardIds = new Set(), lastSummaryKey = '';

  /* --------------------------- 工具函数 --------------------------- */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function ttsBtn(label, text) {
    const i = s._tts.push(text) - 1;
    return '<button class="tts" data-tts="' + i + '" data-label="' + esc(label) + '" title="朗读 / 再次点击停止">🔊 ' + label + '</button>';
  }
  function fmtTime(ms) {
    const sec = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(sec / 60), r = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (r < 10 ? '0' : '') + r;
  }
  // 朗读按钮状态：重置所有为原始标签 / 标记某个为「停止中」
  function resetTtsBtns() {
    $all('.tts').forEach(b => { b.textContent = '🔊 ' + b.getAttribute('data-label'); b.classList.remove('speaking'); });
  }
  function markTts(b) { b.textContent = '⏹ 停止'; b.classList.add('speaking'); }
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1800);
  }
  function partLabel(p) { return p === 2 ? 'Part 2' : (p === 3 ? 'Part 3' : 'Part 1'); }
  function updateAnsWc(q) {
    const ta = $('#ansInput'), el = $('#ansWc');
    if (!ta || !el) return;
    const t = ta.value;
    const words = t.trim() ? t.trim().split(/\s+/).length : 0;
    const chars = t.length;
    let extra = '';
    if (q.part === 2 && words > 0) {
      const secs = Math.round(words / 130 * 60);
      extra = ' · Part 2 预计约 ' + Math.floor(secs / 60) + ' 分 ' + (secs % 60) + ' 秒（~130 词/分钟）';
    }
    el.textContent = '词数 ' + words + ' · 字符 ' + chars + extra;
  }
  function accentName() { return Store.getSettings().accent === 'en-US' ? '美音' : '英音'; }
  // 当前用户的答案对象（答案按用户隔离，其余数据不隔离）
  function ansOf(q) {
    const a = Store.getAnswer(q.id);
    return a || { answer: '', keywords: [], aiGenerated: false, materials: { position: '', experience: '', details: '', vocabulary: '' }, progress: { level: 0, practiceCount: 0, lastPracticedAt: null } };
  }
  function hasAnswer(q) { const a = ansOf(q); return !!(a.answer && a.answer.trim()); }
  function hasNote(q) { const n = Store.getNote(q.id); return !!(n && n.note && n.note.trim()); }
  // 笔记区块：与答案逻辑一致（按用户隔离、随答案导出），但可在准备/学习两处编辑，且不发音
  function noteSection(q) {
    const n = Store.getNote(q.id);
    const note = n ? n.note : '';
    return '<div class="note-block">' +
      '<div class="sub">📝 我的笔记 <span class="muted">（仅自己可见，可随时编辑，不发音）</span></div>' +
      '<textarea id="noteInput" class="note-area" rows="5" spellcheck="true" lang="en" placeholder="记点东西：答题思路、生词、易错点、临场提醒…">' + esc(note || '') + '</textarea>' +
      '<div class="tool-row">' +
        '<button type="button" class="sm primary" data-act="saveNote">💾 保存笔记</button>' +
        '<span class="muted" id="noteSaved"></span>' +
      '</div>' +
    '</div>';
  }

  // 个人素材区块（4 个输入框 + 自动保存 + 目标分数提示）；AI 据素材共创时作为"不可违背的事实"
  function materialSection(q) {
    const m = ansOf(q).materials || { position: '', experience: '', details: '', vocabulary: '' };
    const band = (Store.getSettings().profile && Store.getSettings().profile.targetBand) || 7.5;
    const collapsed = s.materialCollapsed;
    return '<div class="material-card' + (collapsed ? ' collapsed' : '') + '">' +
      '<div class="material-head" data-act="toggleMaterial" role="button" tabindex="0" aria-expanded="' + (!collapsed) + '">' +
        '<div><b>先写自己的素材，再让 AI 帮你组织</b><span>AI 会尽量保留你的真实信息，不替你编经历。</span></div>' +
        '<div class="material-head-right"><span class="step-badge">个性化素材</span><i class="chev" aria-hidden="true"></i></div>' +
      '</div>' +
      '<div class="material-body">' +
        '<label>你的立场 / 直接回答（一两句）</label><textarea id="matPosition" rows="2" placeholder="可以用中文或英文">' + esc(m.position || '') + '</textarea>' +
        '<label>你的真实经历或例子（写 2-4 条真实信息即可）</label><textarea id="matExperience" rows="3" placeholder="写 2-4 条真实信息即可">' + esc(m.experience || '') + '</textarea>' +
        '<label>你想提到的细节、原因、感受或例子</label><textarea id="matDetails" rows="3" placeholder="补充细节、原因、感受或例子">' + esc(m.details || '') + '</textarea>' +
        '<label>想练习的词或表达（可选）</label><textarea id="matVocabulary" rows="2" placeholder="例如：close-knit community, unwind">' + esc(m.vocabulary || '') + '</textarea>' +
        '<div class="tool-row"><button type="button" class="sm" id="saveMaterials">💾 保存素材</button>' +
        '<span class="muted" id="materialsSaved">自动保存 · 目标分数 Band ' + esc(band) + '</span></div>' +
      '</div>' +
    '</div>';
  }
  function collectMaterials() {
    const ids = ['matPosition', 'matExperience', 'matDetails', 'matVocabulary'];
    if (ids.every(id => !$(id))) return ansOf(Store.getQuestion(s.selectedId)).materials || { position: '', experience: '', details: '', vocabulary: '' };
    return {
      position: ($('#matPosition').value || '').trim(),
      experience: ($('#matExperience').value || '').trim(),
      details: ($('#matDetails').value || '').trim(),
      vocabulary: ($('#matVocabulary').value || '').trim()
    };
  }
  // 进度角标
  function progressBadge(p) {
    p = p || {}; const level = Number(p.level) || 0;
    if (level === 3) return '<span class="mastery m3">· 已掌握</span>';
    if (level === 2) return '<span class="mastery m2">· 基本会</span>';
    if (level === 1) return '<span class="mastery m1">· 待复习</span>';
    return '';
  }
  // 练习进度记录行（准备/学习页底部）—— 复用 coedx 的 .self-assess 版式
  function practiceRow(q) {
    const p = ansOf(q).progress || { level: 0, practiceCount: 0 };
    return '<div class="self-assess">' +
      '<div><b>这次练得怎么样？</b><span>根据真实感受记录，系统会优先安排薄弱题。</span></div>' +
      '<button type="button" class="sm ' + (p.level === 1 ? 'danger' : '') + '" data-practice="1">还不熟</button>' +
      '<button type="button" class="sm ' + (p.level === 2 ? 'primary' : '') + '" data-practice="2">基本会</button>' +
      '<button type="button" class="sm success ' + (p.level === 3 ? 'on' : '') + '" data-practice="3">已掌握</button>' +
      '<span class="muted">已练 ' + (p.practiceCount || 0) + ' 次' +
        (p.practiceCount > 0 ? ' <button type="button" class="sm muted" data-reset-practice="1" title="清零练习次数" style="padding:0 3px;font-size:9px;line-height:1.5;border:none;background:none;cursor:pointer;opacity:.4;">↺</button>' : '') +
      '</span>' +
    '</div>';
  }

  // 主题（上层分类）与新旧 的固定选项；导入时也可自定义，题库会自动汇总已用值
  const THEMES = ['人物', '地点', '经历', '事物'];
  const FRESHNESS = ['本季新题', '保留话题', '必考话题'];

  /* --------------------------- 外壳/导航 --------------------------- */
  function shell(inner) {
    const st = Store.getSettings();
    const online = navigator.onLine;
    const accentLabel = st.accent === 'en-US' ? '美音 🇺🇸' : '英音 🇬🇧';
    return '' +
      '<header class="topbar">' +
        '<button class="brand" data-nav="library" aria-label="返回题库">' +
          '<span class="brand-mark" aria-hidden="true"><span></span></span>' +
          '<span class="brand-copy"><b>IELTS Speaking</b><small>Personal Studio</small></span>' +
        '</button>' +
        '<div class="top-actions">' +
          '<span class="net ' + (online ? 'on' : 'off') + '" role="status" aria-live="polite" title="' + (online ? '在线' : '离线') + '"><i></i>' + (online ? '在线' : '离线') + '</span>' +
          '<span class="user-box" title="切换用户：答案按用户隔离，题库与设置共享">' +
            '<label class="muted sm" for="userSel">用户</label>' +
            '<select id="userSel" class="user-sel">' +
              Store.getUsers().map(u => '<option value="' + esc(u.code) + '"' + (u.code === Store.getCurrentUser() ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') +
            '</select>' +
            '<button id="addUserBtn" class="ghost sm" title="新增用户（隔离答案）">＋</button>' +
          '</span>' +
          '<button id="accentBtn" class="ghost" title="切换英音/美音">' + accentLabel + '</button>' +
          '<button id="quitBtn" class="ghost quit-btn"' + (_quitAvailable ? '' : ' style="display:none"') + ' title="退出程序（仅独立程序版提供）">🚪 退出</button>' +
        '</div>' +
      '</header>' + inner;
  }

  // 退出程序：仅当运行在「方案1 独立启动器」下（其服务暴露 /__quit__ 接口）才显示按钮
  let _quitAvailable = false;
  let _quitProbed = false;
  function probeQuit() {
    if (_quitProbed) return;
    _quitProbed = true;
    fetch('/__quit__', { method: 'HEAD' })
      .then(r => {
        if (r.ok) {
          _quitAvailable = true;
          const b = document.getElementById('quitBtn');
          if (b) b.style.display = '';   // 立即显示，无需等待下次渲染
        }
      })
      .catch(() => {});
  }

  function bindCommon() {
    $all('[data-nav]').forEach(b => b.addEventListener('click', () => { TTS.stop(); go(b.getAttribute('data-nav')); }));
    const ab = $('#accentBtn');
    if (ab) ab.addEventListener('click', () => {
      const cur = Store.getSettings().accent;
      Store.updateSettings({ accent: cur === 'en-GB' ? 'en-US' : 'en-GB' });
      render();
    });
    // 用户下拉：切换当前用户（隔离答案）
    const us = $('#userSel');
    if (us) us.addEventListener('change', () => { Store.setCurrentUser(us.value); toast('已切换到用户：' + (Store.getUser(us.value) || {}).name); render(); });
    const aub = $('#addUserBtn');
    if (aub) aub.addEventListener('click', () => promptAddUser());
    // 退出程序（按钮默认隐藏，仅当方案1 独立启动器暴露 /__quit__ 时由 probeQuit 显示）
    probeQuit();
    const qb = $('#quitBtn');
    if (qb) qb.addEventListener('click', () => {
      // 用页面跳转触发 GET /__quit__，确保请求一定发出（比 fire-and-forget fetch 更稳），
      // 服务器会回送「已退出」页并在独立线程里关闭自身。
      try { window.location.assign('/__quit__'); } catch (e) {}
      fetch('/__quit__').catch(() => {});
    });
    // TTS 按钮统一绑定：点击同一文本可打断（停止），点击不同文本则切换朗读
    $all('.tts').forEach(b => b.addEventListener('click', () => {
      const i = parseInt(b.getAttribute('data-tts'), 10);
      const text = s._tts[i];
      if (TTS.isSpeaking() && TTS.activeText() === text) { TTS.stop(); resetTtsBtns(); }
      else { TTS.speak(text, { onend: resetTtsBtns }); markTts(b); }
    }));
  }

  /* ------------------------------ 渲染入口 ------------------------------ */
  function render() {
    const app = document.getElementById('app');
    const viewKey = s.view + ':' + (s.selectedId || '') + ':' + (s.editId || '');
    const viewChanged = viewKey !== lastViewKey;
    s._tts = [];
    let inner = '';
    if (s.view === 'library') inner = viewLibrary();
    else if (s.view === 'import') inner = viewImport();
    else if (s.view === 'prepare') inner = viewPrepare();
    else if (s.view === 'learn') inner = viewLearn();
    else if (s.view === 'settings') inner = viewSettings();
    app.innerHTML = shell(inner);
    document.body.setAttribute('data-view', s.view);
    if (viewChanged) window.scrollTo(0, 0);
    const view = $('.view', app);
    if (viewChanged && view) view.classList.add('view-enter');
    bindCommon();
    if (bind[s.view]) bind[s.view]();
    applyDynamicEffects(viewChanged);
    lastViewKey = viewKey;
  }

  /* ------------------------------ 动态视觉 ------------------------------ */
  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function applyDynamicEffects(viewChanged) {
    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    const cards = $all('.card');
    cards.forEach((card, index) => card.style.setProperty('--stagger-index', Math.min(index, 12)));

    const staticTargets = viewChanged
      ? $all('.study-summary > div, .qblock, .form-group, .answer-read, .answer-edit, .answer-doc.learn, .material-card, .ai-panel, .self-assess')
      : [];
    const newCards = cards.filter(card => !seenCardIds.has(card.getAttribute('data-id') || ''));
    const targets = staticTargets.concat(newCards);
    targets.forEach((el, index) => {
      el.classList.add('reveal-item');
      el.style.setProperty('--reveal-delay', Math.min(index % 8, 7) * 35 + 'ms');
    });

    const summaryKey = $all('.study-summary b').map(el => el.getAttribute('data-count') || el.textContent).join('|');
    if (summaryKey && summaryKey !== lastSummaryKey) {
      animateSummaryNumbers();
      lastSummaryKey = summaryKey;
    }

    const markRevealed = el => {
      el.classList.add('is-revealed');
      if (el.classList.contains('card')) seenCardIds.add(el.getAttribute('data-id') || '');
    };
    if (reduceMotion() || !('IntersectionObserver' in window)) {
      targets.forEach(markRevealed);
    } else {
      revealObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          markRevealed(entry.target);
          revealObserver.unobserve(entry.target);
        });
      }, { threshold: 0.08, rootMargin: '0px 0px -32px 0px' });
      targets.forEach(el => revealObserver.observe(el));
    }

    if (window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      $all('.card, .qblock, .material-card, .ai-panel').forEach(surface => {
        surface.addEventListener('pointermove', event => {
          const rect = surface.getBoundingClientRect();
          surface.style.setProperty('--surface-x', (event.clientX - rect.left) + 'px');
          surface.style.setProperty('--surface-y', (event.clientY - rect.top) + 'px');
        });
        surface.addEventListener('pointerleave', () => {
          surface.style.removeProperty('--surface-x');
          surface.style.removeProperty('--surface-y');
        });
      });
    }
  }
  function animateSummaryNumbers() {
    $all('.study-summary b').forEach(el => {
      const raw = el.textContent.trim();
      const suffix = raw.replace(/^[\d.,]+/, ''); // 保留尾缀（如 %）
      const target = parseInt(el.getAttribute('data-count') || raw, 10);
      if (!Number.isFinite(target) || target <= 0) return;
      if (reduceMotion()) { el.textContent = String(target) + suffix; return; }
      const started = performance.now();
      const duration = 620;
      const tick = now => {
        const progress = Math.min(1, (now - started) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = String(Math.round(target * eased)) + suffix;
        if (progress < 1 && document.body.contains(el)) requestAnimationFrame(tick);
      };
      el.textContent = '0' + suffix; requestAnimationFrame(tick);
    });
  }
  function bindAmbientMotion() {
    const updateScrolled = () => document.body.classList.toggle('is-scrolled', window.scrollY > 18);
    window.addEventListener('scroll', updateScrolled, { passive: true }); updateScrolled();
    if (reduceMotion() || !(window.matchMedia && window.matchMedia('(pointer: fine)').matches)) return;
    let frame = null, x = window.innerWidth / 2, y = 120;
    window.addEventListener('pointermove', event => {
      x = event.clientX; y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--pointer-x', x + 'px');
        document.documentElement.style.setProperty('--pointer-y', y + 'px');
        frame = null;
      });
    }, { passive: true });
  }

  function go(view) {
    stopRecIfActive();
    s.view = view;
    s.editId = null;
    s.aiState = 'idle'; s.aiResult = ''; s.aiChat = [];
    render();
  }
  function openPrepare(id) { s.view = 'prepare'; s.selectedId = id; s.prepareMode = 'reading'; render(); }
  function openLearn(id) { s.view = 'learn'; s.selectedId = id; s.learnReveal = 'cover'; render(); }
  // 离开当前视图时停止正在进行的录音（录音本身不保存）
  function stopRecIfActive() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch (e) {} }
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    s.recording = false;
  }
  function goImport(editId) {
    s.view = 'import'; s.editId = editId || null;
    s.importPart = editId ? Store.getQuestion(editId).part : 1;
    s.importDraft = null;
    render();
  }

  /* ============================ 视图：题库浏览 ============================ */
  function viewLibrary() {
    const qs = Store.getQuestions();
    const tags = ['新题', '保留题', '老题'];
    qs.forEach(q => (q.tags || []).forEach(t => { if (!tags.includes(t)) tags.push(t); }));
    const themes = THEMES.slice();
    const fresh = FRESHNESS.slice();
    qs.forEach(q => { const t = (q.theme || '').trim(); if (t && !themes.includes(t)) themes.push(t); });
    qs.forEach(q => { const f = (q.freshness || '').trim(); if (f && !fresh.includes(f)) fresh.push(f); });

    const stats = libStats(qs);
    const masteredCount = qs.filter(q => (ansOf(q).progress || {}).level === 3).length;
    const practicedCount = qs.filter(q => ((ansOf(q).progress || {}).practiceCount || 0) > 0).length;
    const completion = qs.length ? Math.round(masteredCount / qs.length * 100) : 0;
    const allCollapsed = (() => { const gs = groupByTopic(stats.list); return gs.length > 0 && gs.every((g, i) => folderCollapsed(g, i)); })();

    const body = stats.list.length ? folderHtml(stats.list) :
      '<div class="empty">' + (qs.length ? '没有符合筛选条件（或话题名）的题目。' : '题库为空，点击右上角「导入新题」添加你的雅思口语题目吧。') + '</div>';

    return '' +
      '<section class="view library-view">' +
        '<div class="library-hero">' +
          '<div class="hero-copy">' +
            '<span class="eyebrow">YOUR PERSONAL SPEAKING STUDIO</span>' +
            '<h1>把每一道题，<br><em>练成自己的答案。</em></h1>' +
            '<p>' + (qs.length
              ? '从真实素材出发，持续准备、开口和复盘。你已掌握 ' + masteredCount + ' 题，完成度 ' + completion + '%。'
              : '添加自己的题，或导入当季题库。从个人素材开始，形成真正说得出口的答案。') + '</p>' +
          '</div>' +
          '<div class="hero-art" aria-hidden="true">' +
            '<div class="hero-halo"></div>' +
            '<div class="hero-device"><span class="wave w1"></span><span class="wave w2"></span><span class="wave w3"></span><i></i></div>' +
            '<span class="float-chip chip-one">Speak</span><span class="float-chip chip-two">Refine</span>' +
          '</div>' +
        '</div>' +
        '<div class="study-summary">' +
          '<div><b data-count="' + qs.length + '">' + qs.length + '</b><span>题目</span></div>' +
          '<div><b data-count="' + masteredCount + '">' + masteredCount + '</b><span>已掌握</span></div>' +
          '<div><b data-count="' + practicedCount + '">' + practicedCount + '</b><span>已练习</span></div>' +
          '<div><b data-count="' + completion + '">' + completion + '%</b><span>完成度</span></div>' +
        '</div>' +
        '<div class="toolbar">' +
          '<div class="filters">' +
            '<label>模块：</label>' + partFilter('all', '全部', partSummary(qs, 'all')) + partFilter('1', 'Part 1', partSummary(qs, '1')) + partFilter('2', 'Part 2', partSummary(qs, '2')) + partFilter('3', 'Part 3', partSummary(qs, '3')) +
            '<select id="freshFilter" title="按新旧筛选（本季新题 / 保留话题 / 必考话题）" style="margin-left:14px">' +
              '<option value="all">全部</option>' +
              fresh.map(f => '<option value="' + esc(f) + '"' + (s.filterFresh === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') +
            '</select>' +
            '<label style="margin-left:14px">主题：</label>' +
            '<select id="themeFilter">' +
              '<option value="all">全部</option>' +
              themes.map(t => '<option value="' + esc(t) + '"' + (s.filterTheme === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') +
            '</select>' +
            '<label style="margin-left:14px">标签：</label>' +
            '<select id="tagFilter">' +
              '<option value="all"' + (s.filterTag === 'all' ? ' selected' : '') + '>全部</option>' +
              tags.map(t => '<option value="' + esc(t) + '"' + (s.filterTag === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') +
            '</select>' +
            '<label style="margin-left:14px">进度：</label>' +
            '<select id="progressFilter">' +
              '<option value="all">全部进度</option>' +
              '<option value="unpracticed"' + (s.filterProgress === 'unpracticed' ? ' selected' : '') + '>未练习</option>' +
              '<option value="learning"' + (s.filterProgress === 'learning' ? ' selected' : '') + '>掌握中</option>' +
              '<option value="mastered"' + (s.filterProgress === 'mastered' ? ' selected' : '') + '>已掌握</option>' +
            '</select>' +
          '</div>' +
          '<div class="tool-actions">' +
            '<button class="sm" data-act="toggleAllFolders">' + (allCollapsed ? '全部展开' : '全部收起') + '</button>' +
            '<input id="searchInput" class="search" placeholder="搜索话题名或题目名…" value="' + esc(s.search) + '">' +
            '<button class="sm ghost" id="importBankBtn">📥 导入题库</button>' +
            '<input type="file" id="importBankFile" accept=".json,application/json" hidden>' +
            '<button class="sm ' + (s.selectMode ? 'primary' : '') + '" data-act="toggleSelect">' + (s.selectMode ? '✓ 选择中' : '批量删除') + '</button>' +
            '<button class="sm" data-act="settings">⚙ 设置</button>' +
            '<button class="primary" data-act="new">+ 导入新题</button>' +
          '</div>' +
        '</div>' +
        '<div class="result-count" id="libCount">共 ' + stats.topics + ' 话题 · ' + stats.questions + ' 题</div>' +
        (s.selectMode ?
          '<div class="batch-bar">' +
            '<label class="chk"><input type="checkbox" id="selAll"> 全选</label>' +
            '<span class="muted">已选 ' + Object.keys(s.selected).filter(k => s.selected[k]).length + ' 项</span>' +
            '<button class="sm danger" data-act="delSel" ' + (Object.values(s.selected).some(Boolean) ? '' : 'disabled') + '>删除选中</button>' +
            '<button class="sm ghost" data-act="toggleSelect">完成</button>' +
          '</div>' : '') +
        '<div class="folders" id="foldersWrap">' + body + '</div>' +
      '</section>';
  }
  function partFilter(val, label, sum) {
    const n = sum ? ' <span class="chip-n" title="话题 ' + sum.topics + ' · 题目 ' + sum.questions + '">话题' + sum.topics + '·题' + sum.questions + '</span>' : '';
    return '<button class="chip ' + (s.filterPart === val ? 'on' : '') + '" data-part="' + val + '">' + label + n + '</button>';
  }
  // 单选辅助：同 name 的 radio，value 命中 checked
  function radioF(name, val, label, current) {
    return '<label class="chk"><input type="radio" name="' + name + '" value="' + val + '"' + (current === val ? ' checked' : '') + '> ' + label + '</label>';
  }
  function cardHtml(q) {
    const p3 = q.part === 2 ? Store.getP3Of(q.id) : [];
    const a = ansOf(q);
    const hasAns = hasAnswer(q);
    const checked = (s.selectMode && s.selected[q.id]) ? ' checked' : '';
    return '' +
      '<div class="card' + (s.selectMode ? ' selecting' : '') + '" data-id="' + q.id + '" data-topic="' + esc((q.topic || '').toLowerCase()) + '" data-title="' + esc((q.title || '').toLowerCase()) + '">' +
        (s.selectMode ? '<label class="card-check"><input type="checkbox" data-sel="' + q.id + '"' + checked + '></label>' : '') +
        '<div class="card-head">' +
          '<span class="badge p' + q.part + '">' + partLabel(q.part) + '</span>' +
          (q.freshness ? '<span class="fresh">' + esc(q.freshness) + '</span>' : '') +
          (q.theme ? '<span class="cat">' + esc(q.theme) + '</span>' : '') +
          (q.topic ? '<span class="topic">' + esc(q.topic) + '</span>' : '') +
          (q.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('') +
        '</div>' +
        '<div class="card-title">' + esc(q.title) + '</div>' +
        '<div class="card-meta">' +
          (hasAns ? '<span class="ok">✓ 已备答案</span>' : '<span class="no">· 未备答案</span>') +
          progressBadge(a.progress) +
          (a.keywords && a.keywords.length ? '<span class="ok">· 关键词 ' + a.keywords.length + '</span>' : '') +
          (hasNote(q) ? '<span class="ok">· 📝 有笔记</span>' : '') +
          (p3.length ? '<span class="ok">· P3 ×' + p3.length + '</span>' : '') +
        '</div>' +
        (s.selectMode ? '' :
          '<div class="card-actions">' +
            '<button class="sm card-btn" data-act="prepare" data-id="' + q.id + '">📚 准备</button>' +
            '<button class="sm primary card-btn" data-act="learn" data-id="' + q.id + '">🎯 学习</button>' +
          '</div>') +
      '</div>';
  }
  // 题库筛选（模块/新旧/主题/标签/搜索话题名）
  function applyFilters(qs) {
    let list = qs;
    if (s.filterPart !== 'all') list = list.filter(q => String(q.part) === s.filterPart);
    if (s.filterFresh !== 'all') list = list.filter(q => (q.freshness || '') === s.filterFresh);
    if (s.filterTheme !== 'all') list = list.filter(q => (q.theme || '') === s.filterTheme);
    if (s.filterTag !== 'all') list = list.filter(q => (q.tags || []).includes(s.filterTag));
    if (s.filterProgress === 'mastered') list = list.filter(q => ((ansOf(q).progress || {}).level || 0) === 3);
    else if (s.filterProgress === 'learning') list = list.filter(q => { const l = (ansOf(q).progress || {}).level || 0; return l > 0 && l < 3; });
    else if (s.filterProgress === 'unpracticed') list = list.filter(q => ((ansOf(q).progress || {}).practiceCount || 0) === 0);
    if (s.search.trim()) {
      const k = s.search.trim().toLowerCase();
      list = list.filter(q => ((q.topic || '') + ' ' + (q.title || '')).toLowerCase().includes(k));
    }
    return list;
  }
  // 题库统计：应用筛选后，返回 题目列表 / 话题数 / 题目数
  function libStats(qs) {
    const list = applyFilters(qs);
    return { list, topics: groupByTopic(list).length, questions: list.length };
  }
  // 某 Part（或 'all'）下的 话题数 / 题目数
  function partSummary(qs, part) {
    const pq = part === 'all' ? qs : qs.filter(q => String(q.part) === String(part));
    return { topics: groupByTopic(pq).length, questions: pq.length };
  }
  // 按 topic 把题目分组（空 topic 归入「未分类」，排在最后）
  function groupByTopic(qs) {
    const groups = {}, order = [];
    qs.forEach(q => {
      const key = (q.topic && q.topic.trim()) ? q.topic.trim() : '未分类';
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(q);
    });
    const i = order.indexOf('未分类');
    if (i >= 0) { order.splice(i, 1); order.push('未分类'); }
    return order.map(k => ({ topic: k, items: groups[k] }));
  }
  // 文件夹是否折叠：手动覆盖(s.topicCollapsed)优先；否则按设置 folderMode 决定；搜索时强制展开
  function folderCollapsed(g, idx) {
    if (s.search.trim()) return false;
    if (Object.prototype.hasOwnProperty.call(s.topicCollapsed, g.topic)) return !!s.topicCollapsed[g.topic];
    const mode = (Store.getSettings().folderMode) || 'collapse-all';
    if (mode === 'expand-all') return false;
    if (mode === 'first-only') return idx !== 0;
    return true; // collapse-all
  }
  // 渲染为可折叠的 topic 文件夹
  function folderHtml(qs) {
    return groupByTopic(qs).map((g, idx) => {
      const collapsed = folderCollapsed(g, idx);
      return '<section class="folder">' +
        '<div class="folder-head" data-topic="' + esc(g.topic) + '">' +
          '<span class="folder-ico">' + (collapsed ? '📁' : '📂') + '</span>' +
          '<span class="folder-name">' + esc(g.topic) + '</span>' +
          '<span class="folder-count">' + g.items.length + ' 题</span>' +
          '<span class="folder-toggle">' + (collapsed ? '展开' : '收起') + '</span>' +
        '</div>' +
        (collapsed ? '' : '<div class="cards' + (s.selectMode ? ' selecting' : '') + '">' + g.items.map(cardHtml).join('') + '</div>') +
      '</section>';
    }).join('');
  }
  // 仅绑定「题目列表」区域内的动态元素（卡片/文件夹），供整页渲染与局部刷新复用
  function bindLibraryCards(root) {
    $all('.card', root).forEach(c => c.addEventListener('click', () => {
      if (s.selectMode) { const id = c.getAttribute('data-id'); s.selected[id] = !s.selected[id]; render(); }
    }));
    $all('[data-act="prepare"]', root).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openPrepare(b.getAttribute('data-id')); }));
    $all('[data-act="learn"]', root).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openLearn(b.getAttribute('data-id')); }));
    $all('[data-sel]', root).forEach(cb => {
      cb.addEventListener('click', e => e.stopPropagation());
      cb.addEventListener('change', () => { s.selected[cb.getAttribute('data-sel')] = cb.checked; render(); });
    });
    $all('.folder-head', root).forEach(h => h.addEventListener('click', () => {
      const t = h.getAttribute('data-topic');
      s.topicCollapsed[t] = !s.topicCollapsed[t];
      render();
    }));
  }
  // 搜索实时刷新：只重渲染题目列表与计数，不重建搜索框（保持输入焦点）
  function refreshLibraryList() {
    const qs = Store.getQuestions();
    const stats = libStats(qs);
    const wrap = $('#foldersWrap');
    if (wrap) wrap.innerHTML = stats.list.length ? folderHtml(stats.list) :
      '<div class="empty">' + (qs.length ? '没有符合筛选条件（或话题名）的题目。' : '题库为空，点击右上角「导入新题」添加你的雅思口语题目吧。') + '</div>';
    const cnt = $('#libCount');
    if (cnt) cnt.textContent = '共 ' + stats.topics + ' 话题 · ' + stats.questions + ' 题';
    if (wrap) bindLibraryCards(wrap);
  }
  const bindLibrary = function () {
    $all('[data-part]').forEach(b => b.addEventListener('click', () => { s.filterPart = b.getAttribute('data-part'); render(); }));
    const ff = $('#freshFilter'); if (ff) ff.addEventListener('change', () => { s.filterFresh = ff.value; render(); });
    const thf = $('#themeFilter'); if (thf) thf.addEventListener('change', () => { s.filterTheme = thf.value; render(); });
    const tf = $('#tagFilter'); if (tf) tf.addEventListener('change', () => { s.filterTag = tf.value; render(); });
    const pf = $('#progressFilter'); if (pf) pf.addEventListener('change', () => { s.filterProgress = pf.value; render(); });
    const ibBtn = $('#importBankBtn'); if (ibBtn) ibBtn.addEventListener('click', () => { const f = $('#importBankFile'); if (f) f.click(); });
    const ibFile = $('#importBankFile');
    if (ibFile) ibFile.addEventListener('change', () => {
      const file = ibFile.files && ibFile.files[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const r = Store.importQuestionBank(JSON.parse(reader.result));
          toast('已导入题库：新增 ' + r.added + ' 题，跳过重复 ' + r.skipped + ' 题');
          s.filterPart = 'all'; render();
        } catch (e) { alert('导入题库失败：' + e.message); }
        ibFile.value = '';
      };
      reader.readAsText(file);
    });
    $all('[data-act="new"]').forEach(b => b.addEventListener('click', () => goImport(null)));
    $all('[data-act="settings"]').forEach(b => b.addEventListener('click', () => go('settings')));
    // 卡片/文件夹的动态绑定（准备/学习/选择/展开收起）统一由 bindLibraryCards 处理
    bindLibraryCards(document);
    // 批量删除模式开关
    $all('[data-act="toggleSelect"]').forEach(b => b.addEventListener('click', () => {
      s.selectMode = !s.selectMode; if (!s.selectMode) s.selected = {}; render();
    }));
    // 全选（仅当前可见卡片）
    const sa = $('#selAll'); if (sa) sa.addEventListener('change', () => {
      $all('.card').forEach(c => { if (c.style.display !== 'none') s.selected[c.getAttribute('data-id')] = sa.checked; });
      render();
    });
    // 删除选中
    $all('[data-act="delSel"]').forEach(b => b.addEventListener('click', () => {
      const ids = Object.keys(s.selected).filter(k => s.selected[k]);
      if (!ids.length) return;
      if (confirm('确定删除选中的 ' + ids.length + ' 个题目' + (ids.some(id => Store.getP3Of(id).length) ? '（含其关联 Part 3）' : '') + '？')) {
        ids.forEach(id => Store.deleteQuestion(id));
        s.selected = {}; toast('已删除 ' + ids.length + ' 项'); render();
      }
    }));
    // 文件夹标题展开/收起由 bindLibraryCards 统一绑定
    // 全部收起 / 展开（当前筛选结果下的所有 topic 文件夹）
    $all('[data-act="toggleAllFolders"]').forEach(b => b.addEventListener('click', () => {
      const gs = groupByTopic(applyFilters(Store.getQuestions()));
      const collapse = !gs.every(g => s.topicCollapsed[g.topic]); // 有展开的就全部收起，否则全部展开
      gs.forEach(g => { s.topicCollapsed[g.topic] = collapse; });
      render();
    }));
    // 话题名搜索：实时响应（仅重渲染题目列表与计数，不重建搜索框，保持输入焦点）
    const sIn = $('#searchInput');
    if (sIn) sIn.addEventListener('input', () => {
      s.search = sIn.value;
      refreshLibraryList();
    });
  };

  /* ============================ 视图：导入 ============================ */
  function viewImport() {
    const edit = s.editId ? Store.getQuestion(s.editId) : null;
    const part = (s.importPart != null) ? s.importPart : (edit ? edit.part : 1);
    const draft = s.importDraft;
    const titleVal = edit ? edit.title : (draft ? draft.title : '');
    const tags = edit ? edit.tags : (draft ? draft.tags : []);
    const p3 = (part === 2)
      ? (edit ? Store.getP3Of(edit.id) : (draft ? draft.p3.map(t => ({ title: t })) : []))
      : [];
    const allTags = ['新题', '保留题', '老题'];
    const freshVal = edit ? (edit.freshness || '') : (draft ? (draft.freshness || '') : '');
    const themeVal = edit ? (edit.theme || '') : (draft ? (draft.theme || '') : '');
    const topicVal = edit ? (edit.topic || '') : (draft ? (draft.topic || '') : '');
    const existingThemes = [];
    const existingTopics = [];
    Store.getQuestions().forEach(q => {
      const t = (q.theme || '').trim(); if (t && !existingThemes.includes(t)) existingThemes.push(t);
      const p = (q.topic || '').trim(); if (p && !existingTopics.includes(p)) existingTopics.push(p);
    });

    let p3Block = '';
    if (part === 2) {
      p3Block =
        '<div class="form-group" id="p3wrap">' +
          '<label>关联的 Part 3 追问（可选，可多个）</label>' +
          '<div id="p3list">' +
            (p3.length ? p3.map(p3Item).join('') : p3Item({ title: '' })) +
          '</div>' +
          '<button type="button" class="sm" id="addP3">+ 添加 Part 3 追问</button>' +
        '</div>';
    }

    return '' +
      '<section class="view">' +
        '<div class="backbar"><button class="ghost" data-nav="library">← 返回题库</button>' +
          '<h2>' + (edit ? '编辑题目' : '导入题目') + '</h2></div>' +
        '<form id="importForm" class="form">' +
          '<div class="form-group">' +
            '<label>所属部分</label>' +
            '<select id="partSel">' +
              '<option value="1"' + (part === 1 ? ' selected' : '') + '>Part 1</option>' +
              '<option value="2"' + (part === 2 ? ' selected' : '') + '>Part 2（附 Part 3）</option>' +
              '<option value="3"' + (part === 3 ? ' selected' : '') + '>Part 3（追问）</option>' +
            '</select>' +
            '<label class="chk clear-switch"><input type="checkbox" id="clearSwitch"' + (s.clearOnSwitch ? ' checked' : '') + '> 切换部分时清空已填内容</label>' +
          '</div>' +
          '<div class="form-group">' +
            '<label>新旧</label>' +
            '<select id="freshSel">' +
              '<option value="">（不选）</option>' +
              FRESHNESS.map(f => '<option value="' + esc(f) + '"' + (freshVal === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') +
            '</select>' +
          '</div>' +
          (part === 3 ?
            '<div class="form-group"><label>关联的 Part 2 题目</label><select id="p2Sel">' +
              Store.getQuestions().filter(q => q.part === 2).map(q =>
                '<option value="' + q.id + '"' + (edit && edit.p2Id === q.id ? ' selected' : '') + '>' + esc(q.title) + '</option>').join('') +
            '</select></div>' : '') +
          '<div class="form-group">' +
            '<label>' + (part === 2 ? 'Part 2 题目（含提示，如 "Describe a..."）' : '题目 / 提示') + '</label>' +
            '<textarea id="qTitle" rows="3" spellcheck="true" lang="en" placeholder="输入题目内容...">' + esc(titleVal) + '</textarea>' +
          '</div>' +
          '<div class="form-row2">' +
            '<div class="form-group">' +
              '<label>主题（上层分类：人物 / 地点 / 经历 / 事物 等）</label>' +
              '<input id="qTheme" list="themeList" placeholder="如 人物" value="' + esc(themeVal) + '">' +
              '<datalist id="themeList">' + THEMES.concat(existingThemes).map(c => '<option value="' + esc(c) + '">').join('') + '</datalist>' +
            '</div>' +
            '<div class="form-group">' +
              '<label>话题（主题下的细分，如 teachers）</label>' +
              '<input id="qTopic" list="topicList" spellcheck="true" lang="en" placeholder="如 teachers" value="' + esc(topicVal) + '">' +
              '<datalist id="topicList">' + existingTopics.map(p => '<option value="' + esc(p) + '">').join('') + '</datalist>' +
            '</div>' +
          '</div>' +
          p3Block +
          '<div class="form-group">' +
            '<label>标签</label>' +
            '<div id="tagPick">' +
              allTags.map(t => '<label class="chk"><input type="checkbox" value="' + t + '"' + (tags.includes(t) ? ' checked' : '') + '> ' + t + '</label>').join('') +
            '</div>' +
            '<input id="customTag" class="inline" placeholder="自定义标签，回车添加" style="margin-top:8px">' +
            '<div id="customTags">' + tags.filter(t => !allTags.includes(t)).map(t => '<span class="tag rm" data-tag="' + esc(t) + '">' + esc(t) + ' ×</span>').join('') + '</div>' +
          '</div>' +
          '<div class="form-actions">' +
            '<button type="submit" class="primary">' + (edit ? '保存修改' : '保存到题库') + '</button>' +
            '<button type="button" class="ghost" data-nav="library">取消</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }
  function p3Item(p) {
    return '<div class="p3item"><textarea rows="2" class="p3text" spellcheck="true" lang="en" placeholder="Part 3 追问内容...">' + esc(p.title || '') + '</textarea>' +
      '<button type="button" class="sm danger p3del">×</button></div>';
  }
  const bindImport = function () {
    const partSel = $('#partSel');
    if (partSel) partSel.addEventListener('change', () => {
      // 记住当前选择，按开关决定是否保留已填内容，再重渲染对应表单
      if (s.clearOnSwitch) s.importDraft = null;
      else captureImportDraft();
      s.importPart = parseInt(partSel.value, 10);
      render();
    });
    const cs = $('#clearSwitch');
    if (cs) cs.addEventListener('change', () => { s.clearOnSwitch = cs.checked; });

    const addP3 = $('#addP3');
    if (addP3) addP3.addEventListener('click', () => {
      const list = $('#p3list');
      const div = document.createElement('div');
      div.innerHTML = p3Item({ title: '' });
      list.appendChild(div.firstChild);
      bindP3Del();
    });
    bindP3Del();

    // 自定义标签
    const ct = $('#customTag');
    if (ct) ct.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = ct.value.trim(); if (!v) return;
        const box = $('#customTags');
        if (!box.querySelector('[data-tag="' + cssEsc(v) + '"]')) {
          const span = document.createElement('span');
          span.className = 'tag rm'; span.setAttribute('data-tag', v); span.textContent = v + ' ×';
          box.appendChild(span);
          span.addEventListener('click', () => span.remove());
        }
        ct.value = '';
      }
    });
    $all('#customTags .tag.rm').forEach(el => el.addEventListener('click', () => el.remove()));

    const form = $('#importForm');
    if (form) form.addEventListener('submit', e => {
      e.preventDefault();
      submitImport();
    });
  };
  function bindP3Del() {
    $all('.p3del').forEach(b => b.addEventListener('click', () => {
      const item = b.closest('.p3item'); if (item) item.remove();
    }));
  }
  function cssEsc(s) { return s.replace(/"/g, '\\"'); }

  // 切换"所属部分"前，暂存当前表单内容，避免重渲染后丢失
  function captureImportDraft() {
    const d = { title: '', tags: [], p3: [], freshness: '', theme: '', topic: '' };
    const t = $('#qTitle'); if (t) d.title = t.value;
    const f = $('#freshSel'); if (f) d.freshness = f.value;
    const th = $('#qTheme'); if (th) d.theme = th.value.trim();
    const tp = $('#qTopic'); if (tp) d.topic = tp.value.trim();
    d.tags = $all('#tagPick input:checked').map(c => c.value)
      .concat($all('#customTags .tag.rm').map(el => el.getAttribute('data-tag')));
    $all('#p3list .p3text').forEach(x => { const v = x.value.trim(); if (v) d.p3.push(v); });
    s.importDraft = d;
  }

  function submitImport() {
    const part = parseInt($('#partSel').value, 10);
    const title = $('#qTitle').value.trim();
    if (!title) { alert('请填写题目内容'); return; }
    const tags = $all('#tagPick input:checked').map(c => c.value)
      .concat($all('#customTags .tag.rm').map(el => el.getAttribute('data-tag')));
    const freshness = ($('#freshSel') ? $('#freshSel').value : '');
    const theme = ($('#qTheme') ? $('#qTheme').value.trim() : '');
    const topic = ($('#qTopic') ? $('#qTopic').value.trim() : '');
    const base = { part, title, tags: Array.from(new Set(tags)), freshness, theme, topic };

    if (s.editId) {
      // 编辑：更新现有题目
      Store.updateQuestion(s.editId, { part, title, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic });
      // 若是 P2 同步 P3；若改为非 P2，清理可能遗留的 P3 子题，避免孤儿数据
      if (part === 2) syncP3(s.editId);
      else Store.getP3Of(s.editId).forEach(c => Store.deleteQuestion(c.id));
      toast('已保存'); go('library'); return;
    }

    if (part === 3) {
      const p2Id = $('#p2Sel') ? $('#p2Sel').value : null;
      if (!p2Id) { alert('请先选择关联的 Part 2 题目（或先导入 Part 2）'); return; }
      Store.addQuestion({ part: 3, title, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic, p2Id });
      toast('已导入 Part 3'); go('library'); return;
    }

    if (part === 2) {
      const p2 = Store.addQuestion({ part: 2, title, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic, p3Ids: [] });
      // 收集 P3（继承父题的主题/话题/新旧）
      const p3texts = $all('#p3list .p3text').map(t => t.value.trim()).filter(Boolean);
      p3texts.forEach(t => {
        const c = Store.addQuestion({ part: 3, title: t, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic, p2Id: p2.id });
        p2.p3Ids.push(c.id);
      });
      Store.updateQuestion(p2.id, { p3Ids: p2.p3Ids });
      toast('已导入 Part 2 及其 Part 3'); go('library'); return;
    }

    // Part 1
    Store.addQuestion({ part: 1, title, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic });
    toast('已导入 Part 1'); go('library');
  }
  function syncP3(p2Id) {
    const p2 = Store.getQuestion(p2Id);
    const existing = Store.getP3Of(p2Id); // 当前顺序即表单顺序
    const texts = $all('#p3list .p3text').map(t => t.value.trim());
    const newIds = [];
    texts.forEach((t, i) => {
      if (!t) return;
      const old = existing[i];
      if (old && old.p2Id === p2Id) {
        // 原地更新标题，保留 questionId → 该子题的答案/笔记不丢失
        Store.updateQuestion(old.id, { title: t, tags: p2.tags, freshness: p2.freshness, theme: p2.theme, topic: p2.topic });
        newIds.push(old.id);
      } else {
        const c = Store.addQuestion({ part: 3, title: t, tags: p2.tags, freshness: p2.freshness, theme: p2.theme, topic: p2.topic, p2Id });
        newIds.push(c.id);
      }
    });
    // 删除表单中已移除的子题（及其答案/笔记会随 deleteQuestion 一并清理）
    existing.forEach(q => { if (!newIds.includes(q.id)) Store.deleteQuestion(q.id); });
    p2.p3Ids = newIds;
    Store.updateQuestion(p2Id, { p3Ids: newIds });
  }

  /* ============================ 视图：准备模式 ============================ */
  function viewPrepare() {
    const q = Store.getQuestion(s.selectedId);
    if (!q) return '<section class="view"><div class="empty">未选择题目。</div></section>';
    const p3 = q.part === 2 ? Store.getP3Of(q.id) : [];
    const st = Store.getSettings();

    const head =
      '<div class="backbar"><button class="ghost" data-nav="library">← 返回题库</button>' +
        '<h2>准备模式 · ' + partLabel(q.part) + '</h2>' +
        '<div class="spacer"></div>' +
        '<button class="sm" data-act="editMeta" data-id="' + q.id + '">✎ 编辑题目</button>' +
        '<button class="sm ' + (s.prepareMode === 'edit' ? 'primary' : '') + '" data-act="toggleMode">' +
          (s.prepareMode === 'edit' ? '完成编辑' : '✎ 编辑答案') + '</button>' +
      '</div>';

    const qblock =
      '<div class="qblock">' +
        '<div class="qhead"><span class="badge p' + q.part + '">' + partLabel(q.part) + '</span>' +
          (q.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>' +
        '<div class="qtext">' + esc(q.title) + '</div>' +
        ttsBtn('读题', q.title) +
        (p3.length ?
          '<div class="p3block"><div class="sub">关联 Part 3 追问：</div>' +
            p3.map(p => '<div class="p3row"><span>' + esc(p.title) + '</span>' + ttsBtn('读', p.title) + '</div>').join('') +
          '</div>' : '') +
      '</div>';

    let body;
    if (s.prepareMode === 'edit') {
      body = editBody(q);
    } else {
      body = readingBody(q);
    }

    return '<section class="view prepare">' + head + qblock + body + '</section>';
  }

  function editBody(q) {
    const a = ansOf(q);
    const kwChips = (a.keywords || []).map(k =>
      '<span class="tag rm" data-kw="' + esc(k) + '">' + esc(k) + ' ×</span>').join('');
    return '' +
      '<div class="answer-edit">' +
        '<div class="sub">编写你的口语答案（用于背诵）：<span class="muted">当前用户：' + esc((Store.getUser(Store.getCurrentUser()) || {}).name) + '</span></div>' +
        '<textarea id="ansInput" rows="12" spellcheck="true" lang="en" placeholder="在此输入答案...">' + esc(a.answer || '') + '</textarea>' +
        '<div class="wc" id="ansWc"></div>' +
        '<div class="kwbar">' +
          '<button type="button" class="sm" id="markKw">⭐ 标记选中文本为关键词</button>' +
          '<span class="hint">在上方选中一段文字后点击，可在学习模式中显示。</span>' +
        '</div>' +
        '<div id="kwList" class="kwlist">' + (kwChips || '<span class="muted">暂无关键词</span>') + '</div>' +
        '<div class="form-actions">' +
          '<button type="button" class="primary" id="saveAns">保存答案</button>' +
        '</div>' +
        materialSection(q) +
        noteSection(q) +
      '</div>';
  }

  function readingBody(q) {
    const a = ansOf(q);
    const kwChips = (a.keywords || []).length
      ? a.keywords.map(k => '<span class="tag rm" data-kw="' + esc(k) + '">' + esc(k) + ' ×</span>').join('')
      : '<span class="muted">暂无关键词（可在编辑模式选取）</span>';
    const ansHtml = (a.answer && a.answer.trim())
      ? '<div class="answer-doc">' + renderAnswer(a.answer, a.keywords, 'all') + '</div>'
      : '<div class="empty">还没有答案，点击右上角「编辑答案」开始编写。</div>';

    return '' +
      '<div class="answer-read">' +
        '<div class="sub">答案（阅读 / 背诵）：<span class="muted">当前用户：' + esc((Store.getUser(Store.getCurrentUser()) || {}).name) + '</span></div>' +
        ansHtml +
        (a.answer && a.answer.trim() ? ttsBtn('朗读答案', a.answer) : '') +
        '<div class="kwlist"><span class="muted">关键词：</span>' + kwChips + '</div>' +
        '<div class="tool-row">' +
          '<button type="button" class="sm" id="grammarBtn">🧠 语法检测</button>' +
          '<button type="button" class="sm primary" id="aiBtn">✨ AI 生成答案</button>' +
        '</div>' +
        '<div id="grammarResult"></div>' +
        aiPanelHtml(q) +
        materialSection(q) +
        practiceRow(q) +
        noteSection(q) +
      '</div>';
  }

  function aiPanelHtml(q) {
    if (s.aiState === 'loading') {
      return '<div class="ai-panel"><div class="loading">AI 正在生成…</div></div>';
    }
    if (s.aiState === 'result') {
      return '' +
        '<div class="ai-panel">' +
          '<div class="sub">AI 生成结果（可修改后接受）：</div>' +
          '<textarea id="aiResult" rows="10" spellcheck="true" lang="en">' + esc(s.aiResult) + '</textarea>' +
          '<div class="form-actions">' +
            '<button type="button" class="primary sm" id="aiAccept">✓ 接受</button>' +
            '<button type="button" class="sm" id="aiRewrite">↻ 重写</button>' +
            '<button type="button" class="sm" id="aiFinetune">✎ 微调</button>' +
            '<button type="button" class="ghost sm" id="aiClose">关闭</button>' +
          '</div>' +
        '</div>';
    }
    if (s.aiState === 'chat') {
      const msgs = s.aiChat.map(m =>
        '<div class="bubble ' + m.role + '">' + esc(m.content) + '</div>').join('');
      return '' +
        '<div class="ai-panel chat">' +
          '<div class="sub">微调对话（告诉 AI 如何调整答案）：</div>' +
          '<div class="chatbox" id="chatbox">' + msgs + '</div>' +
          '<div class="chat-input">' +
            '<textarea id="chatInput" rows="2" spellcheck="true" lang="en" placeholder="例如：更口语化一些 / 加一个具体例子 / 缩短到 1 分钟"></textarea>' +
            '<button type="button" class="primary sm" id="chatSend">发送</button>' +
          '</div>' +
          '<div class="form-actions">' +
            '<button type="button" class="primary sm" id="aiAdopt">✓ 采用此回复</button>' +
            '<button type="button" class="ghost sm" id="aiClose">返回</button>' +
          '</div>' +
        '</div>';
    }
    // idle：不显示面板（按钮已触发）
    return '';
  }

  const bindPrepare = function () {
    const q = Store.getQuestion(s.selectedId);
    if (!q) return;
    $all('[data-act="editMeta"]').forEach(b => b.addEventListener('click', () => goImport(b.getAttribute('data-id'))));
    // 保存笔记（仅写笔记字段，不影响答案，也不重渲染以免丢失正在编辑的内容/录音）
    $all('[data-act="saveNote"]').forEach(b => b.addEventListener('click', () => {
      const ta = $('#noteInput'); if (!ta) return;
      Store.saveNote(q.id, { note: ta.value });
      const tip = $('#noteSaved'); if (tip) tip.textContent = '已保存 ' + new Date().toLocaleTimeString();
    }));
    const tm = $('[data-act="toggleMode"]');
    if (tm) tm.addEventListener('click', () => {
      if (s.prepareMode === 'edit') {
        // 保存编辑内容（答案按当前用户隔离存储）
        Store.saveAnswer(q.id, { answer: $('#ansInput').value });
        s.prepareMode = 'reading'; toast('已保存');
      } else {
        s.prepareMode = 'edit';
      }
      render();
    });

    if (s.prepareMode === 'edit') {
      const mk = $('#markKw');
      if (mk) mk.addEventListener('click', () => {
        const ta = $('#ansInput');
        const sel = ta.value.substring(ta.selectionStart, ta.selectionEnd).trim();
        if (!sel) { alert('请先在文本框中选中一段文字。'); return; }
        const kws = ansOf(q).keywords || [];
        if (!kws.some(k => k.toLowerCase() === sel.toLowerCase())) { kws.push(sel); Store.saveAnswer(q.id, { keywords: kws }); }
        render();
      });
      $all('#kwList .tag.rm').forEach(el => el.addEventListener('click', () => {
        const k = el.getAttribute('data-kw');
        Store.saveAnswer(q.id, { keywords: (ansOf(q).keywords || []).filter(x => x !== k) });
        render();
      }));
      const sa = $('#saveAns');
      if (sa) sa.addEventListener('click', () => {
        Store.saveAnswer(q.id, { answer: $('#ansInput').value });
        s.prepareMode = 'reading'; toast('已保存'); render();
      });
      bindMaterials(q);
      const awc = $('#ansInput');
      if (awc) { awc.addEventListener('input', () => updateAnsWc(q)); updateAnsWc(q); }
    } else {
      // 阅读模式
      $all('#kwList .tag.rm').forEach(el => el.addEventListener('click', () => {
        const k = el.getAttribute('data-kw');
        Store.saveAnswer(q.id, { keywords: (ansOf(q).keywords || []).filter(x => x !== k) });
        render();
      }));
      const gb = $('#grammarBtn');
      if (gb) gb.addEventListener('click', () => runGrammar(q));
      const ab = $('#aiBtn');
      if (ab) ab.addEventListener('click', () => runAI(q));
      bindAiPanel(q);
      bindMaterials(q);
      bindPractice(q);
    }
  };

  function bindMaterials(q) {
    const save = () => {
      const m = {
        position: ($('#matPosition').value || '').trim(),
        experience: ($('#matExperience').value || '').trim(),
        details: ($('#matDetails').value || '').trim(),
        vocabulary: ($('#matVocabulary').value || '').trim()
      };
      Store.saveAnswer(q.id, { materials: m });
      const tip = $('#materialsSaved');
      if (tip) tip.textContent = '已自动保存 · 目标分数 Band ' + ((Store.getSettings().profile && Store.getSettings().profile.targetBand) || 7.5);
    };
    ['matPosition', 'matExperience', 'matDetails', 'matVocabulary'].forEach(id => {
      const el = $('#' + id); if (el) el.addEventListener('input', save);
    });
    const sb = $('#saveMaterials'); if (sb) sb.addEventListener('click', () => { save(); toast('个人素材已保存'); });
    // 折叠/展开素材板块
    const mh = $('[data-act="toggleMaterial"]');
    if (mh) {
      mh.addEventListener('click', () => { s.materialCollapsed = !s.materialCollapsed; render(); });
      mh.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); s.materialCollapsed = !s.materialCollapsed; render(); } });
    }
  }
  function bindPractice(q) {
    const qid = (q && q.id) || s.selectedId;
    if (!qid) return;
    $all('[data-practice]').forEach(b => b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      Store.recordPractice(qid, parseInt(b.getAttribute('data-practice'), 10));
      toast('练习进度已记录');
      render();
    }));
    $all('[data-reset-practice]').forEach(b => b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      Store.resetPracticeCount(qid);
      toast('练习次数已清零');
      render();
    }));
  }

  function bindAiPanel(q) {
    const acc = $('#aiAccept');
    if (acc) acc.addEventListener('click', () => {
      Store.saveAnswer(q.id, { answer: $('#aiResult').value, aiGenerated: true });
      s.aiState = 'idle'; toast('已接受 AI 答案'); render();
    });
    const rw = $('#aiRewrite');
    if (rw) rw.addEventListener('click', () => { s.aiState = 'loading'; render(); doGenerate(q, ''); });
    const ft = $('#aiFinetune');
    if (ft) ft.addEventListener('click', () => {
      s.aiState = 'chat';
      const saved = (ansOf(q).answer || '').trim();
      const aiAns = (s.aiResult || '').trim();
      const seed = [
        '题目（' + partLabel(q.part) + '）：' + q.title,
        '',
        '【我已有的答案】' + (saved ? '\n' + saved : '（暂无）'),
        '',
        '【AI 生成的答案】' + (aiAns ? '\n' + aiAns : '（暂无）'),
        '',
        '请依据以上题目与答案，根据我接下来的要求进行修改；每次都给出完整修改后的答案。'
      ].join('\n');
      s.aiChat = [{ role: 'user', content: seed }];
      render();
    });
    const cl = $('#aiClose');
    if (cl) cl.addEventListener('click', () => { s.aiState = 'idle'; render(); });

    const send = $('#chatSend');
    if (send) send.addEventListener('click', () => {
      const inp = $('#chatInput'); const text = inp.value.trim(); if (!text) return;
      s.aiChat.push({ role: 'user', content: text });
      render();
      doChat(q);
    });
    const adopt = $('#aiAdopt');
    if (adopt) adopt.addEventListener('click', () => {
      const last = s.aiChat.filter(m => m.role === 'assistant').pop();
      if (last) { Store.saveAnswer(q.id, { answer: last.content, aiGenerated: true }); toast('已采用'); }
      s.aiState = 'idle'; render();
    });
  }

  async function runAI(q) {
    const st = Store.getSettings();
    if (!st.ai.enabled || !st.ai.apiKey) {
      if (!confirm('尚未配置 AI（API Key）。是否现在去「设置」中配置？')) return;
      go('settings'); return;
    }
    s.aiState = 'loading'; render();
    doGenerate(q, ansOf(q).answer || '');
  }
  async function doGenerate(q, context) {
    try {
      const ans = await AI.generateAnswer(q, context, collectMaterials());
      s.aiResult = ans; s.aiState = 'result';
    } catch (e) { alert('AI 生成失败：' + e.message); s.aiState = 'idle'; }
    render();
  }
  async function doChat(q) {
    s.aiBusy = true;
    try {
      const sys = Store.getSettings().ai.presetPrompt || 'You are an IELTS speaking coach.';
      const msgs = [{ role: 'system', content: sys }].concat(s.aiChat);
      const reply = await AI.chat(msgs);
      s.aiChat.push({ role: 'assistant', content: reply });
    } catch (e) { alert('对话失败：' + e.message); s.aiChat.pop(); }
    s.aiBusy = false; render();
  }

  async function runGrammar(q) {
    const st = Store.getSettings();
    const box = $('#grammarResult');
    if (!ansOf(q).answer || !ansOf(q).answer.trim()) { toast('请先编写答案'); return; }
    if (box) box.innerHTML = '<div class="loading">语法检测中…</div>';
    try {
      if (!navigator.onLine || !st.grammar.enabled) throw new Error('离线或已关闭语法检测');
      const matches = await Grammar.check(ansOf(q).answer, st.accent === 'en-US' ? 'en-US' : 'en-GB');
      if (!matches.length) { box.innerHTML = '<div class="ok-msg">✓ 未检测到明显语法问题。</div>'; return; }
      box.innerHTML = '<div class="sub">发现 ' + matches.length + ' 处建议：</div>' +
        '<ul class="grammar-list">' + matches.slice(0, 20).map(m =>
          '<li><b>' + esc(m.rule && m.rule.category || '提示') + '</b>：' + esc(m.message) +
          (m.replacements && m.replacements.length ? ' <i>建议：' + m.replacements.slice(0, 3).map(r => esc(r.value)).join(' / ') + '</i>' : '') +
          '</li>').join('') + '</ul>';
    } catch (e) {
      box.innerHTML = '<div class="err-msg">语法检测不可用：' + esc(e.message) + '（可联网后重试，或前往设置关闭）。</div>';
    }
  }

  /* ===================== 视图：学习模式（含录音行） ===================== */
  // 录音行：录音中显示计时，停止后用原生 audio 控件提供进度条
  function recRowHtml() {
    return '<div class="rec-row"><span class="muted">练习录音（不保存）：</span>' +
      (s.recording
        ? '<span class="rec-dot"></span><span class="rec-state">录音中 <b id="recTime">00:00</b></span><button class="sm danger" id="recBtn">⏹ 停止</button>'
        : (recBlobUrl
            ? '<audio id="recAudio" controls preload="metadata" src="' + recBlobUrl + '"></audio><span id="recDur" class="muted"></span><button class="sm" id="recBtn">🎙 重新录音</button>'
            : '<button class="sm" id="recBtn">🎙 开始录音</button>')) +
      '</div>';
  }

  /* ============================ 视图：学习模式 ============================ */
  function viewLearn() {
    const q = Store.getQuestion(s.selectedId);
    if (!q) return '<section class="view"><div class="empty">未选择题目。</div></section>';
    const p3 = q.part === 2 ? Store.getP3Of(q.id) : [];

    const head =
      '<div class="backbar"><button class="ghost" data-nav="library">← 返回题库</button>' +
        '<h2>学习模式 · ' + partLabel(q.part) + '</h2></div>';

    const qblock =
      '<div class="qblock">' +
        '<div class="qhead"><span class="badge p' + q.part + '">' + partLabel(q.part) + '</span>' +
          (q.tags || []).map(t => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>' +
        '<div class="qtext">' + esc(q.title) + '</div>' + ttsBtn('读题', q.title) +
        (p3.length ? '<div class="p3block"><div class="sub">Part 3 追问：</div>' +
          p3.map(p => '<div class="p3row"><span>' + esc(p.title) + '</span>' + ttsBtn('读', p.title) + '</div>').join('') + '</div>' : '') +
      '</div>';

    const a = ansOf(q);
    const hasAns = a.answer && a.answer.trim();
    const hasKw = (a.keywords || []).length > 0;
    const revealBtns =
      '<div class="reveal-bar">' +
        '<button class="sm ' + (s.learnReveal === 'cover' ? 'primary' : '') + '" data-rev="cover">全部掩盖</button>' +
        (hasKw ? '<button class="sm ' + (s.learnReveal === 'keyword' ? 'primary' : '') + '" data-rev="keyword">显示关键词</button>' : '') +
        '<button class="sm ' + (s.learnReveal === 'all' ? 'primary' : '') + '" data-rev="all">显示全部</button>' +
      '</div>';

    const recRow = recRowHtml();

    let ansHtml;
    if (!hasAns) {
      ansHtml = '<div class="empty">该题目尚未准备答案，请先到准备模式编写。</div>';
    } else {
      ansHtml = '<div class="answer-doc learn">' + renderAnswer(a.answer, a.keywords, s.learnReveal) + '</div>' +
        (s.learnReveal !== 'cover' ? ttsBtn('朗读答案', a.answer) : '');
    }

    return '<section class="view learn learn-view">' + head + qblock + revealBtns + recRow + ansHtml + practiceRow(q) + noteSection(q) + '</section>';
  }
  const bindLearn = function () {
    const q = Store.getQuestion(s.selectedId);
    $all('[data-rev]').forEach(b => b.addEventListener('click', () => { s.learnReveal = b.getAttribute('data-rev'); render(); }));
    const rb = $('#recBtn'); if (rb) rb.addEventListener('click', () => { if (s.recording) stopRec(); else startRec(); });
    // 原生 audio 进度条：载入后显示总时长
    const au = $('#recAudio');
    if (au) au.addEventListener('loadedmetadata', () => { const d = $('#recDur'); if (d) d.textContent = '时长 ' + fmtTime(au.duration * 1000); });
    // 保存笔记（学习模式也可编辑，不影响答案/录音）
    $all('[data-act="saveNote"]').forEach(b => b.addEventListener('click', () => {
      const ta = $('#noteInput'); if (!ta) return;
      Store.saveNote(s.selectedId, { note: ta.value });
      const tip = $('#noteSaved'); if (tip) tip.textContent = '已保存 ' + new Date().toLocaleTimeString();
    }));
    bindPractice(q);
  };

  async function startRec() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      alert('当前环境不支持录音（需通过 localhost 或 https 访问，并使用支持 MediaRecorder 的浏览器）。');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recChunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
      mediaRecorder.onstop = () => {
        if (recTimer) { clearInterval(recTimer); recTimer = null; }
        s.recording = false;
        const blob = new Blob(recChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
        if (recBlobUrl) URL.revokeObjectURL(recBlobUrl);
        recBlobUrl = URL.createObjectURL(blob);
        stream.getTracks().forEach(t => t.stop());
        render();
      };
      mediaRecorder.start();
      s.recording = true; render();
      // 录音计时（mm:ss）
      recStartTs = Date.now();
      if (recTimer) clearInterval(recTimer);
      recTimer = setInterval(() => {
        const el = document.getElementById('recTime');
        if (el) el.textContent = fmtTime(Date.now() - recStartTs);
      }, 200);
    } catch (e) {
      alert('无法开始录音：' + e.message + '（请检查麦克风权限）');
    }
  }
  function stopRec() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
    s.recording = false;
  }

  /* ============================ 视图：设置 ============================ */
  function userListHtml() {
    const users = Store.getUsers();
    const cur = Store.getCurrentUser();
    if (!users.length) return '<div class="muted">暂无用户</div>';
    return users.map(u => {
      const isCur = u.code === cur;
      return '<div class="user-row">' +
        '<span class="uname">' + esc(u.name) + ' <small class="muted">(' + esc(u.code) + (u.pwdHash ? ' · 有密码' : '') + ')</small></span>' +
        (isCur
          ? '<span class="ok">当前</span>'
          : '<button class="sm" data-switch-user="' + esc(u.code) + '">切换</button>') +
        (users.length > 1 ? '<button class="sm danger" data-del-user="' + esc(u.code) + '">删除</button>' : '') +
      '</div>';
    }).join('');
  }
  function viewSettings() {
    const st = Store.getSettings();
    return '' +
      '<section class="view settings-view">' +
        '<div class="backbar"><button class="ghost" data-nav="library">← 返回题库</button><h2>设置</h2></div>' +
        '<div class="form settings">' +
          '<div class="form-group"><label>发音口音</label>' +
            '<select id="accentSel">' +
              '<option value="en-GB"' + (st.accent === 'en-GB' ? ' selected' : '') + '>英音 (en-GB)</option>' +
              '<option value="en-US"' + (st.accent === 'en-US' ? ' selected' : '') + '>美音 (en-US)</option>' +
            '</select></div>' +
          '<div class="form-group"><label id="rateLabel">语速（' + st.rate + '）</label>' +
            '<input type="range" id="rateRange" min="0.5" max="2" step="0.05" value="' + st.rate + '"></div>' +
          '<div class="form-group"><label>目标分数 (Band)</label>' +
            '<input type="number" id="targetBand" min="5" max="9" step="0.5" value="' + ((st.profile && st.profile.targetBand) || 7.5) + '">' +
            '<div class="muted sm">用于素材区提示，并在 AI 生成答案时作为目标档次。可随时调整。</div></div>' +
          '<hr>' +
          '<div class="form-group"><label>AI 生成（接入任意 OpenAI 兼容接口）</label>' +
            '<label class="chk"><input type="checkbox" id="aiEnabled"' + (st.ai.enabled ? ' checked' : '') + '> 启用 AI 模块</label>' +
            '<label>接口地址 (Base URL)</label><input id="aiBase" value="' + esc(st.ai.baseUrl) + '" placeholder="https://api.openai.com/v1">' +
            '<label>API Key</label><input id="aiKey" type="password" value="' + esc(st.ai.apiKey) + '" placeholder="sk-...">' +
            '<label>模型名称</label><input id="aiModel" value="' + esc(st.ai.model) + '" placeholder="gpt-4o-mini">' +
            '<label>预设提示词（系统角色）</label><textarea id="aiPrompt" rows="4">' + esc(st.ai.presetPrompt) + '</textarea>' +
          '</div>' +
          '<div class="form-group"><label class="chk"><input type="checkbox" id="grammarOn"' + (st.grammar.enabled ? ' checked' : '') + '> 启用语法检测（需联网，LanguageTool）</label></div>' +
          '<hr>' +
          '<div class="form-group"><label>题库文件夹默认状态</label>' +
            '<div class="exp-opts">' +
              radioF('folderMode', 'expand-all', '全部展开', st.folderMode) +
              radioF('folderMode', 'collapse-all', '全部折叠', st.folderMode) +
              radioF('folderMode', 'first-only', '仅展开第一个', st.folderMode) +
            '</div>' +
            '<div class="muted sm">手动点击文件夹标题仍可单独展开/收起，此处只决定「未手动操作过」时的默认样子。</div>' +
          '</div>' +
          '<hr>' +
          '<div class="form-group"><label>自动备份到本机（防浏览器数据丢失）</label>' +
            '<label class="chk"><input type="checkbox" id="abOn"' + (st.autoBackup.enabled ? ' checked' : '') + '> 启用自动备份</label>' +
            '<label>备份间隔（分钟）</label><input id="abInterval" type="number" min="1" max="120" value="' + (st.autoBackup.intervalMin || 5) + '">' +
            '<div class="exp-user">' +
              '<button type="button" class="sm" id="abPick">📁 选择备份文件夹</button>' +
              '<span id="abPath" class="muted sm">' + (window.__backupDirName || '尚未选择') + '</span>' +
            '</div>' +
            '<div class="tool-row">' +
              '<button type="button" class="sm primary" id="abNow">💾 立即备份</button>' +
              '<button type="button" class="sm" id="abDownload">⬇ 下载备份文件</button>' +
            '</div>' +
            '<div id="abStatus" class="muted sm">' + (st.autoBackup.lastAt ? '上次备份：' + new Date(st.autoBackup.lastAt).toLocaleString() : '尚未备份') + '</div>' +
            '<div class="muted sm">每到达间隔，自动把「题库+设置+我的答案+笔记」写入所选文件夹，仅保留最近 6 个版本。' +
              '需通过 localhost 或 https 用 <b>Chrome / Edge</b> 打开才能写盘（Firefox / Safari 及直接双击 file:// 不支持，可用「下载备份文件」手动导出）。</div>' +
          '</div>' +
          '<hr>' +
          '<div class="form-group"><label>导出个人数据</label>' +
            '<div class="exp-opts">' +
              '<label class="chk"><input type="radio" name="expScope" value="q" checked> 仅题库（题目，不含答案/设置）</label>' +
              '<label class="chk"><input type="radio" name="expScope" value="qs"> 题库 + 设置</label>' +
              '<label class="chk"><input type="radio" name="expScope" value="qa"> 题库 + 答案</label>' +
              '<label class="chk"><input type="radio" name="expScope" value="qas"> 题库 + 答案 + 设置</label>' +
            '</div>' +
            '<div class="exp-user">' +
              '<label>导出答案所属用户</label>' +
              '<select id="expUser">' + Store.getUsers().map(u => '<option value="' + esc(u.code) + '"' + (u.code === Store.getCurrentUser() ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') + '</select>' +
            '</div>' +
            '<div class="exp-user">' +
              '<label>密码（可选 · 加密导出的答案，密码仅存 SHA-256 哈希用于校验，绝不保存明文）</label>' +
              '<input id="expPwd" type="password" class="inline" placeholder="留空 = 不加密">' +
              '<input id="expPwd2" type="password" class="inline" placeholder="再次输入确认">' +
            '</div>' +
            '<div class="tool-row"><button type="button" class="sm primary" id="exportBtn">⬇ 导出</button></div>' +
          '</div>' +
          '<hr>' +
          '<div class="form-group"><label>导入数据</label>' +
            '<div class="tool-row">' +
              '<button type="button" class="sm" id="importBtn">⬆ 导入 (JSON)</button>' +
              '<button type="button" class="sm danger" id="clearBtn">🗑 清空全部数据</button>' +
            '</div>' +
            '<input type="file" id="importFile" accept=".json" style="display:none">' +
            '<div class="muted sm">兼容旧版备份；含答案的备份按「用户编码」隔离导入，本地缺该用户会自动创建并切换过去。</div>' +
          '</div>' +
          '<hr>' +
          '<div class="form-group"><label>用户管理（答案按用户隔离）</label>' +
            '<div id="userList">' + userListHtml() + '</div>' +
            '<div class="muted sm">题库与设置所有用户共享；只有「答案」按用户隔离。切换/新增用户在顶部「用户」下拉也能操作。</div>' +
          '</div>' +
          '<div class="form-group"><label>使用说明</label>' +
            '<div class="help">' +
              '· 导入：可添加 Part 1/2/3 题目，设置「新旧」（本季新题/保留话题/必考话题）、「主题」（人物/地点/经历/事物 等）、「话题」（主题下细分，如 teachers），并打自定义标签；Part 2 可附带多个 Part 3 追问，子题继承父题的主题/话题/新旧。<br>' +
              '· 题库可按 模块 / 新旧 / 主题 / 标签 筛选，并在搜索框按「话题名或题目名」检索当前筛选结果下的题目。<br>' +
              '· 题库：每张卡片有「📚 准备」「🎯 学习」两个按钮，分别进入对应模式；顶栏「批量删除」可勾选多个卡片批量删除。<br>' +
              '· 准备模式：编辑答案 → 选中文字标记为「关键词」→ 阅读背诵；支持语法检测与 AI 生成（接受/重写/微调）；右上角「✎ 编辑题目」可修改题目本身（部分/新旧/主题/话题/标签）。<br>' +
              '· 学习模式：答案默认掩盖，可切换「显示关键词 / 全部掩盖 / 显示全部」自测；可录音并回放自己的发音（带计时与进度条，不保存）。<br>' +
              '· 笔记：准备与学习模式下均可「📝 我的笔记」记录个人内容（思路、生词、易错点等），<b>按用户隔离</b>、可随时编辑、不发音，并随答案一起导出/导入。<br>' +
              '· 发音：题目与答案均可一键朗读，朗读中再次点击同一按钮可停止（打断）；口音在设置或顶栏切换；使用浏览器内置语音（离线可用，取决于系统语音包）。<br>' +
              '· 联网可用 AI、语法检测与云语音；断网时本地题库、背诵、遮盖练习、离线 TTS 仍可正常使用。<br>' +
              '· 顶栏「用户」下拉可切换用户：<b>答案按用户隔离</b>（每个人独立准备自己的答案），题库、设置、分类、标签为所有用户共享。可「＋」新增用户。<br>' +
              '· 设置页可<b>按范围导出</b>：仅题库 / 题库+设置 / 题库+答案 / 题库+答案+设置；导出的答案可设密码（AES 加密，密码仅存哈希校验，绝不保存明文）。换设备后用同页「导入」恢复，不论哪种范围都可导入。<br>' +
              '· 学习模式录音需通过 localhost 或 https 访问并授权麦克风（直接双击 file:// 打开会被浏览器拦截）；导出加密同理需安全上下文。' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</section>';
  }
  const bindSettings = function () {
    const ac = $('#accentSel'); if (ac) ac.addEventListener('change', () => { Store.updateSettings({ accent: ac.value }); toast('口音已切换'); });
    const rr = $('#rateRange'); if (rr) rr.addEventListener('input', () => {
      Store.updateSettings({ rate: parseFloat(rr.value) });
      const rl = $('#rateLabel'); if (rl) rl.textContent = '语速（' + parseFloat(rr.value).toFixed(2) + '）';
    });
    const tb = $('#targetBand'); if (tb) tb.addEventListener('change', () => {
      const v = Math.max(5, Math.min(9, parseFloat(tb.value) || 7.5));
      Store.updateSettings({ profile: Object.assign({}, Store.getSettings().profile, { targetBand: v }) });
      toast('目标分数已设为 Band ' + v);
    });
    const aiE = $('#aiEnabled'); if (aiE) aiE.addEventListener('change', () => saveAi());
    ['aiBase', 'aiKey', 'aiModel', 'aiPrompt'].forEach(id => { const el = $('#' + id); if (el) el.addEventListener('change', saveAi); });
    const g = $('#grammarOn'); if (g) g.addEventListener('change', () => Store.updateSettings({ grammar: { enabled: g.checked } }));

    // 题库文件夹默认状态
    $all('input[name="folderMode"]').forEach(r => r.addEventListener('change', () => {
      if (r.checked) { Store.updateSettings({ folderMode: r.value }); s.topicCollapsed = {}; render(); }
    }));

    // 自动备份
    const abOn = $('#abOn'); if (abOn) abOn.addEventListener('change', () => {
      Store.updateSettings({ autoBackup: Object.assign({}, Store.getSettings().autoBackup, { enabled: abOn.checked }) });
      startAutoBackup();
      toast(abOn.checked ? '自动备份已开启' : '自动备份已关闭');
    });
    const abInt = $('#abInterval'); if (abInt) abInt.addEventListener('change', () => {
      const v = Math.max(1, Math.min(120, parseInt(abInt.value) || 5));
      Store.updateSettings({ autoBackup: Object.assign({}, Store.getSettings().autoBackup, { intervalMin: v }) });
      startAutoBackup();
    });
    const abPick = $('#abPick'); if (abPick) abPick.addEventListener('click', async () => {
      try {
        const ok = await chooseBackupDir();
        if (ok) { $('#abPath').textContent = window.__backupDirName || '已选择'; toast('备份文件夹已设置'); }
      } catch (e) { alert('选择文件夹失败：' + e.message); }
    });
    const abNow = $('#abNow'); if (abNow) abNow.addEventListener('click', async () => {
      if (!fsaAvailable()) { alert('当前浏览器不支持直接写盘备份。请用 Chrome/Edge 通过 localhost 或 https 打开，或使用「下载备份文件」。'); return; }
      try { await writeBackup(); toast('已备份'); refreshBackupStatus(); }
      catch (e) { alert('备份失败：' + e.message); }
    });
    const abDl = $('#abDownload'); if (abDl) abDl.addEventListener('click', async () => {
      try {
        const text = await Store.exportData({ questions: true, settings: true, answers: true, userCode: Store.getCurrentUser() });
        const blob = new Blob([text], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ielts_corpus_backup_' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json';
        a.click();
        toast('已下载备份文件');
      } catch (e) { alert('下载失败：' + e.message); }
    });

    const ex = $('#exportBtn'); if (ex) ex.addEventListener('click', async () => {
      const scope = (document.querySelector('input[name="expScope"]:checked') || {}).value || 'q';
      const includeSettings = scope === 'qs' || scope === 'qas';
      const includeAnswers = scope === 'qa' || scope === 'qas';
      const userCode = ($('#expUser') ? $('#expUser').value : '') || Store.getCurrentUser();
      const pwd = ($('#expPwd') ? $('#expPwd').value : '');
      const pwd2 = ($('#expPwd2') ? $('#expPwd2').value : '');
      if (includeAnswers && pwd && pwd !== pwd2) { alert('两次输入的密码不一致'); return; }
      try {
        const text = await Store.exportData({
          questions: true, settings: includeSettings, answers: includeAnswers,
          userCode: userCode, password: includeAnswers ? pwd : ''
        });
        const blob = new Blob([text], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ielts_corpus_' + (includeAnswers ? userCode + '_' : '') + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        toast('已导出' + (includeAnswers ? '（用户 ' + userCode + (pwd ? ' · 已加密' : '') + '）' : '（仅题库）'));
      } catch (e) { alert('导出失败：' + e.message); }
    });
    const im = $('#importBtn'); if (im) im.addEventListener('click', () => $('#importFile').click());
    const iff = $('#importFile'); if (iff) iff.addEventListener('change', () => {
      const f = iff.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = async () => {
        try {
          const info = Store.peekImport(r.result);
          let password = null;
          if (info.encrypted) {
            password = await promptPassword();
            if (password === null) { iff.value = ''; return; }
          }
          await Store.applyImport(r.result, password);
          toast('导入成功' + (info.userCode ? '（已切到用户 ' + info.userCode + '）' : ''));
          render();
        } catch (e) { alert('导入失败：' + e.message); }
        iff.value = '';
      };
      r.readAsText(f);
    });
    const cl = $('#clearBtn'); if (cl) cl.addEventListener('click', () => {
      if (confirm('确定清空全部题库、用户与设置？此操作不可恢复！')) { localStorage.removeItem('ielts_speaking_corpus_v1'); location.reload(); }
    });
    // 用户管理：切换 / 删除
    $all('[data-switch-user]').forEach(b => b.addEventListener('click', () => {
      Store.setCurrentUser(b.getAttribute('data-switch-user')); toast('已切换用户'); render();
    }));
    $all('[data-del-user]').forEach(b => b.addEventListener('click', () => {
      const code = b.getAttribute('data-del-user');
      if (confirm('确定删除用户「' + code + '」及其全部答案？题库与设置不受影响。')) {
        try { Store.deleteUser(code); toast('已删除用户 ' + code); render(); } catch (e) { alert(e.message); }
      }
    }));
  };
  function saveAi() {
    const g = id => { const el = $('#' + id); return el ? el.value : ''; };
    const chk = id => { const el = $('#' + id); return el ? el.checked : false; };
    Store.updateSettings({
      ai: {
        enabled: chk('aiEnabled'),
        baseUrl: g('aiBase'),
        apiKey: g('aiKey'),
        model: g('aiModel'),
        presetPrompt: g('aiPrompt')
      }
    });
    toast('AI 设置已保存');
  }

  /* --------------------------- 答案渲染/遮盖 --------------------------- */
  function renderAnswer(text, keywords, reveal) {
    if (!text || !text.trim()) return '<p class="muted">（暂无答案）</p>';
    return text.split('\n').map(line => '<p>' + maskLine(line, keywords, reveal) + '</p>').join('');
  }
  function maskLine(line, keywords, reveal) {
    if (reveal === 'all') return esc(line);
    if (reveal === 'cover' || !keywords || !keywords.length) {
      return line.replace(/[A-Za-z0-9']+/g, m => '<span class="masked">' + '_'.repeat(Math.min(m.length, 18)) + '</span>');
    }
    // 显示关键词，其余掩盖
    const escaped = (keywords || []).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let re;
    try { re = new RegExp('(' + escaped.join('|') + ')', 'gi'); }
    catch (e) { re = null; }
    if (!re) return line.replace(/[A-Za-z0-9']+/g, m => '<span class="masked">' + '_'.repeat(Math.min(m.length, 18)) + '</span>');
    const parts = line.split(re);
    return parts.map(p => {
      if (keywords.some(k => k.toLowerCase() === p.toLowerCase()))
        return '<span class="kw">' + esc(p) + '</span>';
      return p.replace(/[A-Za-z0-9']+/g, m => '<span class="masked">' + '_'.repeat(Math.min(m.length, 18)) + '</span>');
    }).join('');
  }

  /* ------------------------------ 绑定表 ------------------------------ */
  const bind = { library: bindLibrary, import: bindImport, prepare: bindPrepare, learn: bindLearn, settings: bindSettings };

  /* ------------------------------ 模态框 ------------------------------ */
  function openModal(title, bodyHtml) {
    closeModal();
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
      '<div class="modal-box">' +
        '<div class="modal-head"><span>' + title + '</span><button class="modal-x" data-close>×</button></div>' +
        '<div class="modal-body">' + bodyHtml + '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay || e.target.hasAttribute('data-close')) closeModal(); });
    return overlay;
  }
  function closeModal() { const m = document.querySelector('.modal-overlay'); if (m) m.remove(); }

  // 导入加密备份时弹出密码框，返回密码字符串或 null（取消）
  function promptPassword() {
    return new Promise(resolve => {
      const ov = openModal('🔒 该备份已加密',
        '<p class="muted">请输入导出时设置的密码：</p>' +
        '<input id="pwdInput" type="password" class="inline" placeholder="密码" style="width:100%">' +
        '<div class="form-actions" style="margin-top:12px"><button class="primary sm" data-ok>确定</button><button class="ghost sm" data-cancel>取消</button></div>');
      const inp = ov.querySelector('#pwdInput');
      setTimeout(() => { if (inp) inp.focus(); }, 30);
      const done = v => { closeModal(); resolve(v); };
      ov.querySelector('[data-ok]').addEventListener('click', () => done(inp.value));
      ov.querySelector('[data-cancel]').addEventListener('click', () => done(null));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(inp.value); });
    });
  }

  // 新增用户（答案隔离）：返回 true（已创建并切换）或 null（取消）
  function promptAddUser() {
    return new Promise(resolve => {
      const ov = openModal('＋ 新增用户（答案隔离）',
        '<label>用户编码（唯一，用于隔离答案）</label>' +
        '<input id="nuCode" class="inline" placeholder="如 alice" style="width:100%">' +
        '<label style="margin-top:8px">昵称（可选）</label>' +
        '<input id="nuName" class="inline" placeholder="如 Alice" style="width:100%">' +
        '<label style="margin-top:8px">密码（可选 · 导出答案时用于加密；留空则不加密）</label>' +
        '<input id="nuPwd" type="password" class="inline" placeholder="留空 = 无密码" style="width:100%">' +
        '<div class="form-actions" style="margin-top:12px"><button class="primary sm" data-ok>创建</button><button class="ghost sm" data-cancel>取消</button></div>');
      const code = ov.querySelector('#nuCode'), name = ov.querySelector('#nuName'), pwd = ov.querySelector('#nuPwd');
      ov.querySelector('[data-ok]').addEventListener('click', async () => {
        const c = code.value.trim();
        if (!c) { alert('用户编码不能为空'); return; }
        try {
          await Store.addUser(c, name.value.trim(), pwd.value);
          Store.setCurrentUser(c);
          closeModal(); toast('已创建并切换到用户：' + c); render();
          resolve(true);
        } catch (e) { alert(e.message); }
      });
      ov.querySelector('[data-cancel]').addEventListener('click', () => { closeModal(); resolve(null); });
    });
  }

  /* ------------------------------ 初始化 ------------------------------ */
  /* ===================== 自动备份（写入本机文件夹） ===================== */
  // 桌面版（Electron）通过预加载脚本暴露的 window.electronAPI 走原生写盘；
  // 浏览器版走 File System Access API（Chrome/Edge + localhost/https）。不支持的浏览器用「下载备份文件」兜底。
  function desktopBackupAvailable() { return !!(window.electronAPI && window.electronAPI.backupSupported); }
  function fsaAvailable() { return !!(window.showDirectoryPicker); }
  let autoBackupTimer = null;
  const BACKUP_PREFIX = 'ielts-corpus-backup-';
  const BACKUP_KEEP = 6;

  // 极简 IndexedDB 封装（用于持久化目录句柄，避免每次刷新都重新选）
  function idb() {
    if (!window.indexedDB) return null;
    const dbp = window.indexedDB.open('ielts_corpus_backup', 1);
    dbp.onupgradeneeded = e => { e.target.result.createObjectStore('kv'); };
    return dbp;
  }
  function idbSet(k, v) {
    return new Promise((res, rej) => {
      const r = idb(); if (!r) return rej(new Error('IndexedDB 不可用'));
      r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); };
      r.onerror = () => rej(r.error);
    });
  }
  function idbGet(k) {
    return new Promise((res, rej) => {
      const r = idb(); if (!r) return rej(new Error('IndexedDB 不可用'));
      r.onsuccess = () => { const tx = r.result.transaction('kv', 'readonly'); const rq = tx.objectStore('kv').get(k); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); };
      r.onerror = () => rej(r.error);
    });
  }
  async function loadBackupDir() {
    try {
      if (desktopBackupAvailable()) {
        const name = await window.electronAPI.getBackupDirName();
        if (name) { window.__backupDirName = name; window.__backupDir = { via: 'electron' }; }
      } else {
        const h = await idbGet('corpusBackupDir');
        if (h) { window.__backupDir = h; window.__backupDirName = h.name; }
      }
    } catch (e) { /* 忽略 */ }
  }
  async function chooseBackupDir() {
    if (desktopBackupAvailable()) {
      const r = await window.electronAPI.chooseBackupDir();
      if (r && r.ok) { window.__backupDirName = r.name; window.__backupDir = { via: 'electron' }; return true; }
      return false;
    }
    if (!fsaAvailable()) throw new Error('当前浏览器不支持（请用 Chrome/Edge 通过 localhost/https 打开）');
    const h = await window.showDirectoryPicker();
    window.__backupDir = h; window.__backupDirName = h.name;
    try { await idbSet('corpusBackupDir', h); } catch (e) { /* 持久化失败不致命 */ }
    return true;
  }
  // 写入一个带时间戳的版本，并仅保留最近 BACKUP_KEEP 个
  async function writeBackup() {
    // 桌面版由主进程直接写盘（main.js 内部调用 Store.exportData），此处传入 text 仅为兼容签名
    if (desktopBackupAvailable()) {
      const text = await Store.exportData({ questions: true, settings: true, answers: true, userCode: Store.getCurrentUser() });
      const r = await window.electronAPI.writeBackup(text);
      if (!r || !r.ok) throw new Error('备份写入失败');
      Store.updateSettings({ autoBackup: Object.assign({}, Store.getSettings().autoBackup, { lastAt: Date.now() }) });
      return;
    }
    const dir = window.__backupDir;
    if (!dir) throw new Error('尚未选择备份文件夹（请在设置中点击「选择备份文件夹」）');
    const perm = await dir.requestPermission({ mode: 'readwrite' });
    if (perm !== 'granted') throw new Error('未授予文件夹写入权限');
    const text = await Store.exportData({ questions: true, settings: true, answers: true, userCode: Store.getCurrentUser() });
    const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const name = BACKUP_PREFIX + ts + '.json';
    const fh = await dir.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
    // 仅保留最近 N 个：列出所有备份文件名，按时间戳排序，删除更旧的
    const names = [];
    for await (const n of dir.keys()) if (n.startsWith(BACKUP_PREFIX) && n.endsWith('.json')) names.push(n);
    names.sort();
    const excess = names.slice(0, Math.max(0, names.length - BACKUP_KEEP));
    for (const n of excess) { try { await dir.removeEntry(n); } catch (e) { /* 忽略单个删除失败 */ } }
    Store.updateSettings({ autoBackup: Object.assign({}, Store.getSettings().autoBackup, { lastAt: Date.now() }) });
  }
  function refreshBackupStatus() {
    const el = document.getElementById('abStatus');
    if (el) { const last = Store.getSettings().autoBackup.lastAt; el.textContent = last ? '上次备份：' + new Date(last).toLocaleString() : '尚未备份'; }
  }
  function startAutoBackup() {
    if (autoBackupTimer) { clearInterval(autoBackupTimer); autoBackupTimer = null; }
    const cfg = Store.getSettings().autoBackup;
    if (!cfg.enabled) return;
    const ms = Math.max(1, cfg.intervalMin || 5) * 60000;
    autoBackupTimer = setInterval(() => { writeBackup().catch(() => {}); }, ms);
  }

  function init() {
    document.documentElement.classList.add('motion-ready');
    bindAmbientMotion();
    window.addEventListener('online', () => render());
    window.addEventListener('offline', () => render());
    loadBackupDir().then(startAutoBackup); // 恢复上次选择的备份文件夹并启动定时器
    render();
  }

  return { init, go, openPrepare, openLearn, goImport };
})();

window.addEventListener('DOMContentLoaded', UI.init);
