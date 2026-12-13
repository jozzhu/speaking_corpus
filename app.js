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
    noteEditingKey: null,
    notePages: Object.create(null),
    settingsTab: 'ai',
    promptPart: '1',
    promptNode: null,
    moreThemes: false,
    themeSearch: '',
    themeCategory: 'all',
    practiceQueue: [],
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
    topicCollapsed: Object.create(null)      // 题库按 topic 分组的折叠状态：topic名 -> true 表示收起
  };
  // 学习模式录音（不持久化）
  let mediaRecorder = null, micStream = null, recPending = false, recGeneration = 0, recBlobUrl = null, recStartTs = 0, recTimer = null;
  let recBlob = null, recMp3Url = null, recEncoding = false;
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
    t.setAttribute('role', 'status');
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 1800);
  }
  function partLabel(p) { return p === 2 ? 'Part 2' : (p === 3 ? 'Part 3' : 'Part 1'); }
  function updateAnsWc(q) {
    const ta = $('#ansInput'), el = $('#ansWc');
    if (!ta || !el) return;
    const t = markdownText(ta.value);
    const words = t.trim() ? t.trim().split(/\s+/).length : 0;
    const chars = ta.value.length;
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
    const pages = (n ? n.note : '').split('\n\n<!-- IELTS-NOTE-PAGE -->\n\n');
    const key = Store.getCurrentUser() + ':' + q.id;
    const page = s.notePages[key] = Math.min(s.notePages[key] || 0, pages.length - 1);
    const note = pages[page];
    const editing = s.noteEditingKey === currentViewKey();
    return '<div class="note-block">' +
      '<div class="note-heading"><b>📝 我的笔记</b><button class="ghost sm" data-note-edit>' + (editing ? '保存' : '编辑') + '</button></div>' +
      '<div class="note-content">' + (editing ? '<textarea id="noteInput" class="note-area" rows="6" placeholder="用 Markdown 记录思路、表达与复盘…">' + esc(note) + '</textarea>' + markdownPreview('noteInput', note) + '<span id="noteSaved" class="muted sm">自动保存已开启</span>'
        : '<div class="markdown-body note-reading">' + (note.trim() ? markdownHtml(note) : '<p class="muted">还没有笔记，点击编辑开始记录。</p>') + '</div>') + '</div>' +
      '<div class="note-pagination"><button class="sm" aria-label="上一页笔记" data-note-page="-1"' + (page === 0 ? ' disabled' : '') + '>‹</button><span aria-live="polite">第 ' + (page + 1) + ' / ' + pages.length + ' 页</span><button class="sm" aria-label="下一页笔记" data-note-page="1"' + (page === pages.length - 1 ? ' disabled' : '') + '>›</button><button class="sm" data-note-add>＋ 新页</button>' + '<button class="sm note-delete" data-note-delete title="删除当前笔记页，保留其他页">删除此页</button>' + (editing ? '<button class="sm" data-note-split title="从输入光标处拆成两页">在光标处分页</button>' : '') + '</div></div>';
  }

  function saveNotePage(questionId, value, userCode) {
    const key = (userCode || Store.getCurrentUser()) + ':' + questionId;
    const old = Store.getNote(questionId, userCode);
    const pages = (old ? old.note : '').split('\n\n<!-- IELTS-NOTE-PAGE -->\n\n');
    pages[Math.min(s.notePages[key] || 0, pages.length - 1)] = value;
    Store.saveNote(questionId, { note: pages.join('\n\n<!-- IELTS-NOTE-PAGE -->\n\n') }, userCode);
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
      '<div><b>这次练得怎么样？</b><span>记录掌握程度，回题库可按进度筛选复习。</span></div>' +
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
          themeQuickHtml(st) +
          '<button id="helpBtn" class="ghost help-icon" aria-label="使用说明" title="使用说明"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Zm0 0v15"/><path d="M5 8h4M5 12h4M15 8h4M15 12h4"/></svg></button>' +
          '<button id="settingsBtn" class="ghost help-icon" aria-label="设置" title="设置"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m9 3-1 3-3 1 1 3-2 2 2 2-1 3 3 1 1 3h6l1-3 3-1-1-3 2-2-2-2 1-3-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/></svg></button>' +
          '<button id="accentBtn" class="ghost" title="切换英音/美音">' + accentLabel + '</button>' +
        '</div>' +
      '</header>' + (Store.getStorageError() ? '<div class="storage-alert" role="alert">' + esc(Store.getStorageError()) + ' <button id="recoverStorage" class="sm">导出恢复文件</button></div>' : '') + inner;
  }

  function bindCommon() {
    $('#settingsBtn').addEventListener('click', () => go('settings'));
    const settingsBack = $('#settingsBack'); if (settingsBack) settingsBack.addEventListener('click', returnFromSettings);
    const help = $('#helpBtn'); if (help) help.addEventListener('click', openHelp);
    const noteEdit = $('[data-note-edit]'); if (noteEdit) noteEdit.addEventListener('click', () => {
      const input = $('#noteInput');
      if (input) {
        try { saveNotePage(s.selectedId, input.value); s.noteEditingKey = null; }
        catch (e) { toast('笔记未保存：' + e.message); return; }
      }
      else s.noteEditingKey = currentViewKey();
      render();
      if ($('#noteInput')) $('#noteInput').focus();
    });
    const quick = $('#themeQuick');
    const trigger = $('#themeQuickTrigger'); if(trigger) trigger.addEventListener('click',()=>{
      if(document.querySelector('.theme-dropdown')) {closeLayoutPopover();return;}
      const items=coreThemeIds.map(id=>Themes.get(id)), active=Themes.get(Store.getSettings().appearance.theme);
      if(active&&!coreThemeIds.includes(active.id)&&!TrialThemes.has(active.id))items.push(active);
      const menu=openLayoutPopover(trigger,'<div class="theme-dropdown-items">'+items.map(t=>'<button class="theme-menu-option" data-menu-theme="'+t.id+'"><i style="background:'+t.swatches[1]+'"></i><span>'+esc(t.name)+'</span>'+(active&&active.id===t.id?'✓':'')+'</button>').join('')+'<button class="theme-menu-option" data-menu-more>更多主题与交互 →</button></div>');
      menu.classList.add('theme-dropdown');
      $all('[data-menu-theme]',menu).forEach(b=>b.addEventListener('click',()=>{closeLayoutPopover();Appearance.changeTheme(b.dataset.menuTheme,render);}));
      $('[data-menu-more]',menu).addEventListener('click',()=>{closeLayoutPopover();s.settingsTab='appearance';s.moreThemes=true;if(s.view==='settings')render();else go('settings');requestAnimationFrame(()=>$('#moreThemes').scrollIntoView({block:'start',behavior:'smooth'}));});
      Appearance.panel(menu);
      const firstOption = $('[data-menu-theme]',menu); if(firstOption) firstOption.focus();
    });
    if (quick) quick.addEventListener('change', () => { if (quick.value === 'more') { s.settingsTab = 'appearance'; s.moreThemes = true; if(s.view==='settings')render();else go('settings'); requestAnimationFrame(() => { const more = $('#moreThemes'); if (more) more.scrollIntoView({block:'start',behavior:'smooth'}); }); } else Appearance.changeTheme(quick.value, render); });
    $all('[data-theme-choice]').forEach(button => button.addEventListener('click', () => {
      Appearance.changeTheme(button.getAttribute('data-theme-choice'), render);
    }));
    const quiet = $('#quietMotion');
    if (quiet) quiet.addEventListener('change', () => { Store.updateSettings({ appearance: { reducedMotion: quiet.checked } }); render(); });
    const recover = $('#recoverStorage');
    if (recover) recover.addEventListener('click', () => downloadJSON(Store.exportRecovery(), 'ielts-recovery.json'));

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
    // TTS 按钮统一绑定：点击同一文本可打断（停止），点击不同文本则切换朗读
    $all('.tts').forEach(b => b.addEventListener('click', () => {
      const i = parseInt(b.getAttribute('data-tts'), 10);
      const text = s._tts[i];
      if (TTS.isSpeaking() && TTS.activeText() === text) { TTS.stop(); resetTtsBtns(); }
      else { TTS.speak(text, { onend: resetTtsBtns }); markTts(b); }
    }));
  }

  // Scroll positions live for this session; each user, page and question has its own position.
  const scrollPositions = new Map();
  function currentViewKey() {
    const id = s.view === 'prepare' || s.view === 'learn' ? s.selectedId
      : s.view === 'random' ? s.randomId : s.view === 'import' ? s.editId : '';
    return Store.getCurrentUser() + ':' + s.view + ':' + (id || '');
  }

  /* ------------------------------ 渲染入口 ------------------------------ */
  function render() {
    $all('.settings-category:not([hidden])').forEach(el=>scrollPositions.set('settings-category:'+el.dataset.category,el.scrollTop));
    SelectMenus.close();
    closeLayoutPopover();
    if (workspaceObserver) { workspaceObserver.disconnect(); workspaceObserver = null; }
    Themes.sync();
    const app = document.getElementById('app');
    if (lastViewKey) scrollPositions.set(lastViewKey, window.scrollY);
    const viewKey = currentViewKey();
    const scrollY = scrollPositions.get(viewKey) || 0;
    const viewChanged = viewKey !== lastViewKey;
    if (viewChanged && lastViewKey) {
      TTS.stop(); stopRecIfActive(); s.noteEditingKey = null;
      s.aiState = 'idle'; s.aiResult = ''; s.aiChat = []; s.aiBusy = false;
      aiGeneration++;
    }
    if (pendingSettingsRestore) { Object.assign(s, pendingSettingsRestore); pendingSettingsRestore = null; }
    s._tts = [];
    let inner = '';
    if (s.view === 'library') inner = viewLibrary();
    else if (s.view === 'import') inner = viewImport();
    else if (s.view === 'prepare') inner = viewPrepare();
    else if (s.view === 'learn') inner = viewLearn();
    else if (s.view === 'random') inner = viewRandom();
    else if (s.view === 'settings') inner = viewSettings();
    app.innerHTML = shell(inner);
    document.body.setAttribute('data-view', s.view);
    const view = $('.view', app);
    if (viewChanged && view) view.classList.add('view-enter');
    bindCommon();
    bindMarkdownEditors();
    if (bind[s.view]) bind[s.view]();
    bindWorkspace();
    applyDynamicEffects(viewChanged);
    Appearance.refresh(viewChanged); TrialThemes.bind();
    SelectMenus.refresh(); RangeControls.refresh();
    $all('.settings-category').forEach(el=>el.scrollTop=scrollPositions.get('settings-category:'+el.dataset.category)||0);
    lastViewKey = viewKey;
    window.scrollTo({ top: scrollY, left: 0, behavior: 'instant' });
    document.body.classList.toggle('is-scrolled', window.scrollY > 18);
  }

  /* ------------------------------ 动态视觉 ------------------------------ */
  function reduceMotion() {
    return !!((Store.getSettings().appearance || {}).reducedMotion || window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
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
    if (!(window.matchMedia && window.matchMedia('(pointer: fine)').matches)) return;
    let frame = null, x = window.innerWidth / 2, y = 120;
    window.addEventListener('pointermove', event => {
      if (reduceMotion() || document.documentElement.dataset.mouseStyle === 'off') return;
      x = event.clientX; y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--pointer-x', x + 'px');
        document.documentElement.style.setProperty('--pointer-y', y + 'px');
        frame = null;
      });
    }, { passive: true });
  }

  let settingsOrigin = null, pendingSettingsRestore = null, settingsOriginUser = null;
  function returnFromSettings() {
    const origin = settingsOrigin || { view: 'library' };
    settingsOrigin = null;
    s.view = origin.view;
    s.editId = origin.editId || null;
    pendingSettingsRestore = settingsOriginUser === Store.getCurrentUser() ? origin : { view: origin.view, editId: origin.editId || null, selectedId: origin.selectedId, prepareMode: 'reading', learnReveal: 'cover', noteEditingKey: null };
    render();
  }
  function go(view) {
    if (view === 'settings') {
      if (s.view === 'settings') return;
      if (s.view === 'import') captureImportDraft();
      settingsOrigin = {};
      settingsOriginUser = Store.getCurrentUser();
      ['view', 'editId', 'selectedId', 'prepareMode', 'learnReveal', 'noteEditingKey', 'aiState', 'aiResult', 'aiChat', 'randomId'].forEach(key => { settingsOrigin[key] = s[key]; });
      if (settingsOrigin.aiState === 'loading') settingsOrigin.aiState = 'idle';
      s.view = 'settings'; render(); return;
    }
    stopRecIfActive();
    s.view = view;
    s.editId = null;
    s.aiState = 'idle'; s.aiResult = ''; s.aiChat = [];
    render();
  }
  function capturePracticeQueue(id) {
    if (!['prepare', 'learn'].includes(s.view) || !s.practiceQueue.includes(id)) {
      s.practiceQueue = groupByTopic(applyFilters(Store.getQuestions())).flatMap(g => g.items.map(q => q.id));
    }
  }
  function openPrepare(id) { capturePracticeQueue(id); s.view = 'prepare'; s.selectedId = id; s.prepareMode = 'reading'; render(); }
  function openLearn(id) { capturePracticeQueue(id); s.view = 'learn'; s.selectedId = id; s.learnReveal = 'cover'; render(); }

  let workspaceObserver = null, navigationObserver = null;
  function questionNavigation(q) {
    const queue = s.practiceQueue.map(id => Store.getQuestion(id)).filter(Boolean);
    const index = queue.findIndex(item => item.id === q.id);
    return '<nav class="question-navigation" aria-label="按筛选结果切题">' + [-1, 1].map(dir => {
      const target = index < 0 ? null : queue[index + dir];
      const topicChanged = target && (target.topic || '').trim() !== (q.topic || '').trim();
      const label = !target ? (dir < 0 ? '已是第一题' : '已是最后一题') : topicChanged ? (dir < 0 ? '上一话题' : '下一话题') : (dir < 0 ? '上一题' : '下一题');
      return '<button class="question-step" data-question-step="' + dir + '"' + (!target ? ' disabled' : ' data-target="' + esc(target.id) + '"') + ' title="' + esc(target ? target.title : label) + '"><span class="step-arrow" aria-hidden="true">' + (dir < 0 ? '←' : '→') + '</span><span class="step-copy"><b>' + label + '</b><small>' + esc(target ? (topicChanged ? target.topic || '未分类' : target.title) : '当前筛选范围') + '</small></span></button>';
    }).join('') + '</nav>';
  }
  function layoutButton() { return '<button class="sm" data-layout>⚙ 调整布局</button>'; }
  function workspaceLayout() {
    const raw = Store.getSettings().workspaceLayout || {};
    const clamp = (value, min, max, fallback) => Math.max(min, Math.min(max, Number(value) || fallback));
    return { width: clamp(raw.width, 50, 78, 68), height: clamp(raw.height, 360, 1000, 560), split: clamp(raw.split, 20, 65, 35) };
  }
  function applyWorkspaceLayout() {
    const workspace = $('.study-workspace'); if (!workspace) return;
    const layout = workspaceLayout();
    workspace.style.setProperty('--answer-width', layout.width + '%');
    workspace.style.setProperty('--reading-height', layout.height + 'px');
    workspace.style.setProperty('--support-share', layout.split / 100);
  }
  let layoutCleanup = null;
  function closeLayoutPopover() { if (layoutCleanup) { layoutCleanup(); layoutCleanup = null; } }
  function openLayoutPopover(anchor, content) {
    closeLayoutPopover();
    const panel = document.createElement('section'); panel.className = 'layout-popover'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', '调整练习布局');
    panel.innerHTML = '<div class="note-heading"><b>调整布局</b><button class="ghost sm modal-x" aria-label="关闭布局调整">×</button></div>' + content;
    document.body.appendChild(panel); anchor.setAttribute('aria-expanded', 'true');
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      panel.style.left = Math.max(12, Math.min(innerWidth - panel.offsetWidth - 12, rect.right - panel.offsetWidth)) + 'px';
      panel.style.top = Math.max(12, Math.min(innerHeight - panel.offsetHeight - 12, rect.bottom + 12)) + 'px';
    };
    const outside = event => { if (!panel.contains(event.target) && !anchor.contains(event.target)) closeLayoutPopover(); };
    const escape = event => { if (event.key === 'Escape') { closeLayoutPopover(); anchor.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape); window.addEventListener('resize', position); window.addEventListener('scroll', position, true);
    layoutCleanup = () => { panel.remove(); anchor.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); };
    $('.modal-x', panel).addEventListener('click', closeLayoutPopover); position(); Appearance.panel(panel); RangeControls.refresh(panel); SelectMenus.enhance(panel); return panel;
  }
  function bindWorkspace() {
    if (navigationObserver) navigationObserver.disconnect();
    navigationObserver = new ResizeObserver(entries => document.documentElement.style.setProperty('--navigation-height', entries[0].target.getBoundingClientRect().height + 'px'));
    navigationObserver.observe($('.topbar'));
    const workspace = $('.study-workspace');
    if (workspace) {
      applyWorkspaceLayout();
      const main = $('.workspace-main', workspace);
      workspaceObserver = new ResizeObserver(() => workspace.style.setProperty('--answer-height', main.getBoundingClientRect().height + 'px'));
      workspaceObserver.observe(main);
    }
    const layout = $('[data-layout]'); if (layout) layout.addEventListener('click', () => {
      if (layoutCleanup) { closeLayoutPopover(); return; }
      const values = workspaceLayout();
      const ov = openLayoutPopover(layout, '<p class="muted sm">边调整边查看，修改自动保存。</p>' +
        [['width', '答案宽度', 50, 78, '%'], ['height', '阅读区最小高度', 360, 1000, 'px'], ['split', '右侧上方卡片占比', 20, 65, '%']].map(([key, label, min, max, unit]) => '<label class="layout-control">' + label + ' <output data-layout-value="' + key + '">' + values[key] + unit + '</output><input type="range" data-layout-key="' + key + '" min="' + min + '" max="' + max + '" value="' + values[key] + '"></label>').join('') + '<button class="sm" data-layout-reset>恢复默认</button>');
      $all('[data-layout-key]', ov).forEach(input => input.addEventListener('input', () => {
        values[input.dataset.layoutKey] = Number(input.value);
        try { Store.updateSettings({ workspaceLayout: values }); applyWorkspaceLayout(); } catch (e) { toast(e.message); }
        $('[data-layout-value="' + input.dataset.layoutKey + '"]', ov).textContent = input.value + (input.dataset.layoutKey === 'height' ? 'px' : '%');
      }));
      $('[data-layout-reset]', ov).addEventListener('click', () => { Store.updateSettings({ workspaceLayout: {} }); applyWorkspaceLayout(); const defaults = workspaceLayout(); $all('[data-layout-key]', ov).forEach(input => { input.value = defaults[input.dataset.layoutKey]; $('[data-layout-value="' + input.dataset.layoutKey + '"]', ov).textContent = input.value + (input.dataset.layoutKey === 'height' ? 'px' : '%'); }); Object.assign(values, defaults); RangeControls.refresh(ov); });
    });
    $all('[data-question-step]').forEach(button => button.addEventListener('click', () => {
      if (!button.dataset.target) return;
      if (s.view === 'learn') openLearn(button.dataset.target); else openPrepare(button.dataset.target);
    }));
    $all('[data-note-page], [data-note-add], [data-note-split], [data-note-delete]').forEach(button => button.addEventListener('click', () => {
      try {
        const input = $('#noteInput'); if (input) { input.blur(); saveNotePage(s.selectedId, input.value); }
        const key = Store.getCurrentUser() + ':' + s.selectedId;
        if (button.hasAttribute('data-note-delete')) {
          const note = Store.getNote(s.selectedId);
          const pages = (note ? note.note : '').split('\n\n<!-- IELTS-NOTE-PAGE -->\n\n');
          const page = Math.min(s.notePages[key] || 0, pages.length - 1);
          if (pages[page].trim() && !confirm(pages.length === 1 ? '清空这页笔记？当前只有一页，清空后保留空白页。' : '删除第 ' + (page + 1) + ' 页笔记？其他页将保留。')) return;
          pages.splice(page, 1);
          if (!pages.length) pages.push('');
          Store.saveNote(s.selectedId, { note: pages.join('\n\n<!-- IELTS-NOTE-PAGE -->\n\n') });
          s.notePages[key] = Math.min(page, pages.length - 1);
        } else if (button.hasAttribute('data-note-add') || button.hasAttribute('data-note-split')) {
          const note = Store.getNote(s.selectedId);
          const pages = (note ? note.note : '').split('\n\n<!-- IELTS-NOTE-PAGE -->\n\n');
          const page = Math.min(s.notePages[key] || 0, pages.length - 1);
          let next = '';
          if (button.hasAttribute('data-note-split') && input) {
            next = input.value.slice(input.selectionStart);
            pages[page] = input.value.slice(0, input.selectionStart);
          }
          pages.splice(page + 1, 0, next); Store.saveNote(s.selectedId, { note: pages.join('\n\n<!-- IELTS-NOTE-PAGE -->\n\n') });
          s.notePages[key] = page + 1; s.noteEditingKey = currentViewKey();
        } else s.notePages[key] = (s.notePages[key] || 0) + Number(button.dataset.notePage);
        render();
      } catch (e) { toast('笔记未保存：' + e.message); }
    }));
  }
  // 离开当前视图时停止正在进行的录音（录音本身不保存）
  function stopRecIfActive() {
    recGeneration++;
    recPending = false;
    if (mediaRecorder && mediaRecorder.state !== 'inactive') { try { mediaRecorder.stop(); } catch (e) {} }
    mediaRecorder = null;
    releaseMic();
    if (recTimer) { clearInterval(recTimer); recTimer = null; }
    s.recording = false;
    if (recBlobUrl) { URL.revokeObjectURL(recBlobUrl); recBlobUrl = null; }
    recBlob = null;
    resetMp3();
  }
  function resetMp3() {
    if (recMp3Url) URL.revokeObjectURL(recMp3Url);
    recMp3Url = null; recEncoding = false;
  }
  function releaseMic() {
    if (micStream) micStream.getTracks().forEach(track => track.stop());
    micStream = null;
  }
  window.addEventListener('pagehide', stopRecIfActive);
  let importOrigin = null, importOriginUser = null;
  function returnFromImport() {
    const origin = importOrigin || { view: 'library' };
    importOrigin = null; s.view = origin.view; s.editId = null;
    pendingSettingsRestore = importOriginUser === Store.getCurrentUser() ? origin : { view: origin.view, selectedId: origin.selectedId, prepareMode: 'reading', learnReveal: 'cover', noteEditingKey: null };
    render();
  }
  function importReturnLabel() { return importOrigin && importOrigin.view === 'prepare' ? '准备模式' : importOrigin && importOrigin.view === 'learn' ? '学习模式' : importOrigin && importOrigin.view === 'random' ? '随机练习' : '题库'; }
  function goImport(editId) {
    if (s.view !== 'import') {
      importOrigin = {}; importOriginUser = Store.getCurrentUser();
      ['view', 'selectedId', 'prepareMode', 'learnReveal', 'noteEditingKey', 'aiState', 'aiResult', 'aiChat', 'randomId'].forEach(key => { importOrigin[key] = s[key]; });
      if (importOrigin.aiState === 'loading') importOrigin.aiState = 'idle';
    }
    s.view = 'import'; s.editId = editId || null;
    s.importPart = editId ? Store.getQuestion(editId).part : 1;
    s.importDraft = null;
    render();
  }
  function goRandom() {
    const qs = applyFilters(Store.getQuestions());
    if (!qs.length) { toast('当前筛选条件下没有题目'); return; }
    const choices = qs.length > 1 ? qs.filter(q => q.id !== s.randomId) : qs;
    s.randomId = choices[Math.floor(Math.random() * choices.length)].id;
    s.view = 'random';
    render();
  }

  /* ============================ 视图：题库浏览 ============================ */
  function heroArt() {
    const speaker = '<g class="scene-speaker"><rect x="230" y="170" width="63" height="81" rx="14" fill="var(--surface-solid)" stroke="currentColor" stroke-width="3"/><circle cx="261" cy="220" r="17" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="261" cy="188" r="4" fill="currentColor"/><path class="speaker-waves" d="M303 199q13 12 0 24m10-33q23 21 0 42" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></g>';
    const night = '<svg class="theme-scene night-scene" viewBox="0 0 380 290"><ellipse cx="194" cy="263" rx="150" ry="10" fill="#060d1b"/><g class="lamp-glow"><path d="m266 70-81 170h164L292 70Z" fill="#f8d88b" opacity=".12"/><ellipse cx="264" cy="228" rx="81" ry="27" fill="#f8d88b" opacity=".12"/></g><circle class="night-star" cx="71" cy="51" r="3" fill="#eddbac"/><circle class="night-star star-two" cx="170" cy="30" r="2" fill="#eddbac"/><path d="M82 32a18 18 0 1 0 20 23A18 18 0 0 1 82 32" fill="#e5cf9b"/><g class="open-book"><path d="M45 198q50-22 106 0 55-22 104 0v52q-51-15-104 3-56-18-106-3Z" fill="#b89568" stroke="#c7aa80" stroke-width="2"/><path d="M49 188q48-20 102 3 51-23 100-3v51q-52-15-100 5-53-20-102-5Z" fill="#f2e7ce" stroke="#c7aa80" stroke-width="2"/><path d="M151 191v53M64 203q34-8 70 4m-70 9q34-7 70 5m33-14q34-12 68-6m-68 20q34-12 68-6" fill="none" stroke="#b99f7a" stroke-width="2"/><path class="book-page" d="M151 191q30-36 76-22l24 19q-49-20-100 3" fill="#fff6df" stroke="#c7aa80"/></g><path d="M296 247h44m-21 0V117l-38-41" stroke="#d2b685" stroke-width="6" fill="none" stroke-linecap="round"/><path d="m260 45 39 5 18 47h-79Z" fill="#e6c88d" stroke="#b99b62" stroke-width="3"/>' + speaker + '</svg>';
    const forest = '<svg class="theme-scene forest-scene" viewBox="0 0 380 290"><circle class="forest-sun" cx="276" cy="60" r="30" fill="#e9cd88"/><path d="M9 246q105-55 181-6 93-52 181 0v34H9Z" fill="#d3dfb9"/><g class="tree tree-back"><path d="m66 38-39 117h24l-28 49h86l-29-49h23Z" fill="#91ad83"/><path d="M66 149v102" stroke="#73836a" stroke-width="7"/></g><g class="tree tree-front"><path d="m130 17-48 127h27l-35 62h112l-34-62h25Z" fill="#486f4e"/><path d="M130 143v113" stroke="#586148" stroke-width="9"/></g><g class="tree tree-right"><path d="m323 74-32 86h17l-25 48h79l-25-48h18Z" fill="#6f9465"/><path d="M323 171v82" stroke="#687b55" stroke-width="7"/></g><path d="M192 278q-22-31 27-54l-11-15" fill="none" stroke="#eee5c9" stroke-width="19"/><g class="forest-leaf"><path d="M188 71q27-19 37-5-4 24-37 5" fill="#8fa768"/><path d="m188 71 29-4" stroke="#5d7f55" fill="none"/></g><g class="forest-leaf leaf-two"><path d="M43 117q25-13 31 1-10 21-31-1" fill="#a4b873"/></g>' + speaker + '</svg>';
    const id = (Store.getSettings().appearance || {}).theme;
    const theme = Themes.get(id);
    if (TrialThemes.has(id)) return TrialThemes.hero(id);
    if (theme && !['glass','notion','organic','dark'].includes(theme.id)) {
      return HeroScenes.render(theme,speaker);
    }
    return '<div class="hero-art" aria-hidden="true">' + (id === 'dark' ? night : id === 'organic' ? forest : '<div class="hero-halo"></div><div class="hero-device"><span class="wave w1"></span><span class="wave w2"></span><span class="wave w3"></span><i></i></div><span class="float-chip chip-one">Speak</span><span class="float-chip chip-two">Refine</span>') + '</div>';
  }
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
            (TrialThemes.heading(Store.getSettings().appearance.theme) || ('<span class="eyebrow">YOUR PERSONAL SPEAKING STUDIO</span>' +
            '<h1>把每一道题，<br><em>练成自己的答案。</em></h1>' +
            '<p>' + (qs.length
              ? '从真实素材出发，持续准备、开口和复盘。你已掌握 ' + masteredCount + ' 题，完成度 ' + completion + '%。'
              : '添加自己的题，或导入当季题库。从个人素材开始，形成真正说得出口的答案。') + '</p>')) +
          '</div>' +
          heroArt() +
        '</div>' +
        '<div class="study-summary">' +
          '<div><b data-count="' + qs.length + '">' + qs.length + '</b><span>题目</span></div>' +
          '<div><b data-count="' + masteredCount + '">' + masteredCount + '</b><span>已掌握</span></div>' +
          '<div><b data-count="' + practicedCount + '">' + practicedCount + '</b><span>已练习</span></div>' +
          '<div><b data-count="' + completion + '">' + completion + '%</b><span>完成度</span></div>' +
        '</div>' +
        '<div class="toolbar">' +
          '<div class="toolbar-main"><div class="part-tabs" role="group" aria-label="题目部分">' +
            partFilter('all', '全部', partSummary(qs, 'all')) + partFilter('1', 'Part 1', partSummary(qs, '1')) + partFilter('2', 'Part 2', partSummary(qs, '2')) + partFilter('3', 'Part 3', partSummary(qs, '3')) +
          '</div><label class="toolbar-search"><span class="sr-only">搜索题库</span><input id="searchInput" class="search" placeholder="搜索话题或题目…" value="' + esc(s.search) + '"></label></div>' +
          '<div class="filters">' +
            '<label class="filter-field"><span>新旧</span><select id="freshFilter"><option value="all">全部新旧</option>' + fresh.map(f => '<option value="' + esc(f) + '"' + (s.filterFresh === f ? ' selected' : '') + '>' + esc(f) + '</option>').join('') + '</select></label>' +
            '<label class="filter-field"><span>主题</span><select id="themeFilter"><option value="all">全部主题</option>' + themes.map(value => '<option value="' + esc(value) + '"' + (s.filterTheme === value ? ' selected' : '') + '>' + esc(value) + '</option>').join('') + '</select></label>' +
            '<label class="filter-field"><span>标签</span><select id="tagFilter"><option value="all">全部标签</option>' + tags.map(value => '<option value="' + esc(value) + '"' + (s.filterTag === value ? ' selected' : '') + '>' + esc(value) + '</option>').join('') + '</select></label>' +
            '<label class="filter-field"><span>进度</span><select id="progressFilter"><option value="all">全部进度</option>' + [['unpracticed','未练习'],['learning','掌握中'],['mastered','已掌握']].map(pair => '<option value="' + pair[0] + '"' + (s.filterProgress === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>').join('') + '</select></label>' +
          '</div>' +
          '<div class="tool-actions"><div class="toolbar-secondary">' +
            '<button class="sm" data-act="toggleAllFolders">' + (allCollapsed ? '全部展开' : '全部收起') + '</button>' +
            '<button class="sm" data-act="toggleSelect">' + (s.selectMode ? '✓ 选择中' : '批量管理') + '</button>' +
            '</div>' +
            '<div class="toolbar-primary"><button class="sm" data-act="random">🎲 随机练习</button><button class="primary sm" data-act="new">+ 添加题目</button></div>' +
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
      '<div class="card' + (s.selectMode ? ' selecting' : '') + '" data-id="' + esc(q.id) + '" data-topic="' + esc((q.topic || '').toLowerCase()) + '" data-title="' + esc((q.title || '').toLowerCase()) + '">' +
        (s.selectMode ? '<label class="card-check"><input type="checkbox" data-sel="' + esc(q.id) + '"' + checked + '></label>' : '') +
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
            '<button class="sm card-btn" data-act="prepare" data-id="' + esc(q.id) + '">📚 准备</button>' +
            '<button class="sm primary card-btn" data-act="learn" data-id="' + esc(q.id) + '">🎯 学习</button>' +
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
    const groups = Object.create(null), order = [];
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
        '<div class="folder-head" role="button" tabindex="0" aria-expanded="' + (!collapsed) + '" data-topic="' + esc(g.topic) + '">' +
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
    $all('.folder-head', root).forEach(head => head.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); head.click(); } }));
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
      s.topicCollapsed[t] = h.getAttribute('aria-expanded') === 'true';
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
    $all('[data-act="new"]').forEach(b => b.addEventListener('click', () => goImport(null)));
    $all('[data-act="random"]').forEach(b => b.addEventListener('click', () => goRandom()));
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
      const collapse = !gs.every((g, i) => folderCollapsed(g, i)); // 有展开的就全部收起，否则全部展开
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
    const titleVal = draft ? draft.title : edit ? edit.title : '';
    const tags = draft ? draft.tags : edit ? edit.tags : [];
    const p3 = (part === 2)
      ? (draft && draft.p3 ? draft.p3 : edit ? Store.getP3Of(edit.id) : [])
      : [];
    const allTags = ['新题', '保留题', '老题'];
    const freshVal = draft ? draft.freshness || '' : edit ? edit.freshness || '' : '';
    const themeVal = draft ? draft.theme || '' : edit ? edit.theme || '' : '';
    const topicVal = draft ? draft.topic || '' : edit ? edit.topic || '' : '';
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
        '<div class="backbar"><button class="ghost" data-import-back>← 返回' + importReturnLabel() + '</button>' +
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
                '<option value="' + esc(q.id) + '"' + ((draft ? draft.p2Id : edit && edit.p2Id) === q.id ? ' selected' : '') + '>' + esc(q.title) + '</option>').join('') +
            '</select></div>' : '') +
          '<div class="form-group">' +
            '<label>' + (part === 2 ? 'Part 2 题目（含提示，如 "Describe a..."）' : (edit ? '题目 / 提示' : 'Part 1 题目（可多条）')) + '</label>' +
            (part === 1 && !edit
              ? '<div id="p1list">' + (draft && draft.p1 && draft.p1.length ? draft.p1.map(title => p1Item({ title })).join('') : p1Item({ title: titleVal || '' })) + '</div>' +
                '<button type="button" class="sm" id="addP1">+ 添加 Part 1 题目</button>'
              : '<textarea id="qTitle" rows="3" spellcheck="true" lang="en" placeholder="输入题目内容...">' + esc(titleVal) + '</textarea>') +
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
            '<button type="button" class="ghost" data-import-back>取消</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }
  function p1Item(p) {
    return '<div class="p3item"><textarea rows="2" class="p1text" spellcheck="true" lang="en" placeholder="输入题目内容...">' + esc(p.title || '') + '</textarea>' +
      '<button type="button" class="sm danger p1del">×</button></div>';
  }
  function p3Item(p) {
    return '<div class="p3item" data-question-id="' + esc(p.id || '') + '"><textarea rows="2" class="p3text" spellcheck="true" lang="en" placeholder="Part 3 追问内容...">' + esc(p.title || '') + '</textarea>' +
      '<button type="button" class="sm danger p3del">×</button></div>';
  }
  const bindImport = function () {
    $all('[data-import-back]').forEach(button => button.addEventListener('click', returnFromImport));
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
    const addP1 = $('#addP1');
    if (addP1) addP1.addEventListener('click', () => {
      const list = $('#p1list');
      const div = document.createElement('div');
      div.innerHTML = p1Item({ title: '' });
      list.appendChild(div.firstChild);
      bindP1Del();
    });
    bindP1Del();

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
        captureImportDraft();
      }
    });
    $all('#customTags .tag.rm').forEach(el => el.addEventListener('click', () => { el.remove(); captureImportDraft(); }));

    const form = $('#importForm');
    if (form) {
      form.addEventListener('input', captureImportDraft);
      form.addEventListener('change', e => { if (e.target.id !== 'partSel') captureImportDraft(); });
    }
    if (form) form.addEventListener('submit', e => {
      e.preventDefault();
      submitImport();
    });
  };
  function bindP3Del() {
    $all('.p3del').forEach(b => b.addEventListener('click', () => {
      const item = b.closest('.p3item'); if (item) { item.remove(); captureImportDraft(); }
    }));
  }
  function bindP1Del() {
    $all('.p1del').forEach(b => b.addEventListener('click', () => {
      const item = b.closest('.p3item'); if (item) { item.remove(); captureImportDraft(); }
    }));
  }
  function cssEsc(s) { return s.replace(/"/g, '\\"'); }

  // 切换"所属部分"前，暂存当前表单内容，避免重渲染后丢失
  function captureImportDraft() {
    const d = { title: '', tags: [], p1: [], p3: [], p2Id: '', freshness: '', theme: '', topic: '' };
    const t = $('#qTitle'); if (t) d.title = t.value;
    else {
      const p1items = $all('#p1list .p1text').map(x => x.value.trim()).filter(Boolean);
      d.p1 = p1items;
      if (p1items.length) d.title = p1items[0];
    }
    const f = $('#freshSel'); if (f) d.freshness = f.value;
    const th = $('#qTheme'); if (th) d.theme = th.value.trim();
    const tp = $('#qTopic'); if (tp) d.topic = tp.value.trim();
    d.tags = $all('#tagPick input:checked').map(c => c.value)
      .concat($all('#customTags .tag.rm').map(el => el.getAttribute('data-tag')));
    const parent = $('#p2Sel'); if (parent) d.p2Id = parent.value;
    $all('#p3list .p3text').forEach(x => { d.p3.push({ id: x.closest('.p3item').getAttribute('data-question-id') || '', title: x.value }); });
    s.importDraft = d;
  }

  function submitImport() {
    const part = parseInt($('#partSel').value, 10);
    const qt = $('#qTitle');
    const title = qt ? qt.value.trim() : '';
    // Part 1 多题模式：至少有一条非空
    if (part === 1 && !qt) {
      const p1texts = $all('#p1list .p1text').map(t => t.value.trim()).filter(Boolean);
      if (!p1texts.length) { alert('请填写至少一条题目'); return; }
    } else if (!title) { alert('请填写题目内容'); return; }
    const tags = $all('#tagPick input:checked').map(c => c.value)
      .concat($all('#customTags .tag.rm').map(el => el.getAttribute('data-tag')));
    const freshness = ($('#freshSel') ? $('#freshSel').value : '');
    const theme = ($('#qTheme') ? $('#qTheme').value.trim() : '');
    const topic = ($('#qTopic') ? $('#qTopic').value.trim() : '');
    const base = { part, title, tags: Array.from(new Set(tags)), freshness, theme, topic };

    if (s.editId) {
      // 编辑：更新现有题目
      const parentId = part === 3 && $('#p2Sel') ? $('#p2Sel').value : null;
      Store.updateQuestion(s.editId, { part, title, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic, p2Id: parentId });
      // 若是 P2 同步 P3；若改为非 P2，清理可能遗留的 P3 子题，避免孤儿数据
      if (part === 2) syncP3(s.editId);
      else Store.getP3Of(s.editId).forEach(c => Store.deleteQuestion(c.id));
      toast('已保存'); returnFromImport(); return;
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

    // Part 1 —— 多题模式（编辑模式走单题，新建模式走多条文本域）
    if (s.editId) {
      Store.addQuestion({ part: 1, title, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic });
      toast('已保存 Part 1'); go('library'); return;
    }
    const p1texts = $all('#p1list .p1text').map(t => t.value.trim()).filter(Boolean);
    if (!p1texts.length) { alert('请填写至少一条题目'); return; }
    p1texts.forEach(t => Store.addQuestion({ part: 1, title: t, tags: base.tags, freshness: base.freshness, theme: base.theme, topic: base.topic }));
    toast('已导入 Part 1（共 ' + p1texts.length + ' 条）'); go('library');
  }
  function syncP3(p2Id) {
    const p2 = Store.getQuestion(p2Id);
    const existing = Store.getP3Of(p2Id); // 当前顺序即表单顺序
    const rows = $all('#p3list .p3text');
    const newIds = [];
    rows.forEach(row => {
      const t = row.value.trim();
      if (!t) return;
      const old = existing.find(q => q.id === row.closest('.p3item').getAttribute('data-question-id'));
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
        '<div class="spacer"></div>' + layoutButton() +
        '<button class="sm" data-open-learn="' + esc(q.id) + '">开始练习 →</button>' +
        '<button class="sm" data-act="editMeta" data-id="' + esc(q.id) + '">✎ 编辑题目</button>' +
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

    return '<section class="view prepare">' + head + questionNavigation(q) + qblock.slice(0, -6) + practiceRow(q) + '</div>' +
      '<div class="study-workspace"><main class="workspace-main">' + body + '</main>' +
      '<aside class="workspace-side" aria-label="素材与笔记">' + materialSection(q) + noteSection(q) + '</aside></div></section>';
  }

  function editBody(q) {
    const a = ansOf(q);
    const kwChips = (a.keywords || []).map(k =>
      '<span class="tag rm" data-kw="' + esc(k) + '">' + esc(k) + ' ×</span>').join('');
    return '' +
      '<div class="answer-edit">' +
        '<div class="sub">编写你的口语答案（用于背诵）：<span class="muted">当前用户：' + esc((Store.getUser(Store.getCurrentUser()) || {}).name) + '</span></div>' +
        '<textarea id="ansInput" rows="12" spellcheck="true" lang="en" placeholder="在此输入答案，支持 Markdown...">' + esc(a.answer || '') + '</textarea>' +
        markdownPreview('ansInput', a.answer) +
        '<div class="editor-status"><div class="wc" id="ansWc"></div><span id="answerSaved" class="muted">自动保存已开启</span></div>' +
        '<div class="kwbar">' +
          '<button type="button" class="sm" id="markKw">⭐ 标记选中文本为关键词</button>' +
          '<span class="hint">在上方选中一段文字后点击，可在学习模式中显示。</span>' +
        '</div>' +
        '<div id="kwList" class="kwlist">' + (kwChips || '<span class="muted">暂无关键词</span>') + '</div>' +
        '<div class="form-actions">' +
          '<button type="button" class="primary" id="saveAns">保存答案</button>' +
        '</div>' +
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
        (a.answer && a.answer.trim() ? ttsBtn('朗读答案', markdownText(a.answer)) : '') +
        '<div id="kwList" class="kwlist"><span class="muted">关键词：</span>' + kwChips + '</div>' +
        '<div class="tool-row">' +
          '<button type="button" class="sm" id="grammarBtn">🧠 语法检测</button>' +
          '<button type="button" class="sm primary" id="aiBtn">✨ AI 生成答案</button>' +
        '</div>' +
        '<div id="grammarResult"></div>' +
        aiPanelHtml(q) +
      '</div>';
  }

  function aiPanelHtml(q) {
    if (s.aiState === 'loading') {
      return '<div class="ai-panel"><div class="loading">AI 正在处理…启用分级模板时会先判断题型，再生成答案。</div></div>';
    }
    if (s.aiState === 'result') {
      return '' +
        '<div class="ai-panel">' +
          '<div class="sub">AI 生成结果（可修改后接受）：</div>' +
          '<p class="muted sm">' + esc(aiRunSummary()) + '</p>' +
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
    bindPractice(q);
    const learnLink = $('[data-open-learn]'); if (learnLink) learnLink.addEventListener('click', () => openLearn(q.id));
    $all('[data-act="editMeta"]').forEach(b => b.addEventListener('click', () => goImport(b.getAttribute('data-id'))));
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
        const sel = markdownText(ta.value.substring(ta.selectionStart, ta.selectionEnd)).trim();
        if (!sel) { alert('请先在文本框中选中一段文字。'); return; }
        const kws = ansOf(q).keywords || [];
        if (!kws.some(k => k.toLowerCase() === sel.toLowerCase())) { kws.push(sel); Store.saveAnswer(q.id, { keywords: kws, answer: ta.value }); }
        render();
      });
      $all('#kwList .tag.rm').forEach(el => el.addEventListener('click', () => {
        const k = el.getAttribute('data-kw');
        Store.saveAnswer(q.id, { keywords: (ansOf(q).keywords || []).filter(x => x !== k), answer: $('#ansInput') ? $('#ansInput').value : ansOf(q).answer });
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
        Store.saveAnswer(q.id, { keywords: (ansOf(q).keywords || []).filter(x => x !== k), answer: $('#ansInput') ? $('#ansInput').value : ansOf(q).answer });
        render();
      }));
      const gb = $('#grammarBtn');
      if (gb) gb.addEventListener('click', () => runGrammar(q));
      const ab = $('#aiBtn');
      if (ab) ab.addEventListener('click', () => runAI(q));
      bindAiPanel(q);
      bindMaterials(q);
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
    const aiResult = $('#aiResult'); if (aiResult) aiResult.addEventListener('input', () => { s.aiResult = aiResult.value; });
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
    if (cl) cl.addEventListener('click', () => { aiGeneration++; s.aiBusy = false; s.aiState = 'idle'; render(); });

    const send = $('#chatSend');
    if (send) send.addEventListener('click', () => {
      if (s.aiBusy) return;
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
  let aiGeneration = 0;
  async function doGenerate(q, context) {
    const generation = ++aiGeneration, owner = currentViewKey();
    try {
      const ans = await AI.generateAnswer(q, context, collectMaterials(), { isCurrent: () => generation === aiGeneration && owner === currentViewKey() });
      if (generation !== aiGeneration || owner !== currentViewKey()) return;
      if (!ans) throw new Error('接口返回了空答案，请重试');
      s.aiResult = ans; s.aiState = 'result';
    } catch (e) { if (generation !== aiGeneration || owner !== currentViewKey()) return; alert('AI 生成失败：' + e.message); s.aiState = 'idle'; }
    render();
  }
  async function doChat(q) {
    const generation = ++aiGeneration, owner = currentViewKey();
    s.aiBusy = true;
    const button = $('#chatSend'); if (button) button.disabled = true;
    try {
      const reply = await AI.contextualChat(q, s.aiChat, { isCurrent: () => generation === aiGeneration && owner === currentViewKey() });
      if (generation !== aiGeneration || owner !== currentViewKey()) return;
      s.aiChat.push({ role: 'assistant', content: reply });
    } catch (e) { if (generation !== aiGeneration || owner !== currentViewKey()) return; alert('对话失败：' + e.message); s.aiChat.pop(); }
    s.aiBusy = false; render();
  }

  async function runGrammar(q) {
    const st = Store.getSettings();
    const box = $('#grammarResult');
    if (!ansOf(q).answer || !ansOf(q).answer.trim()) { toast('请先编写答案'); return; }
    if (box) box.innerHTML = '<div class="loading">语法检测中…</div>';
    try {
      if (!navigator.onLine || !st.grammar.enabled) throw new Error('离线或已关闭语法检测');
      const matches = await Grammar.check(markdownText(ansOf(q).answer), st.accent === 'en-US' ? 'en-US' : 'en-GB');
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

  /* ============================ 视图：随机抽题 ============================ */
  function viewRandom() {
    const q = Store.getQuestion(s.randomId);
    if (!q) return '<section class="view"><div class="empty">题库无题或当前筛选条件无结果。</div></section>';
    const p3 = q.part === 2 ? Store.getP3Of(q.id) : [];
    const ans = ansOf(q);
    const hasAns = ans.answer && ans.answer.trim();
    const hasKw = (ans.keywords || []).length > 0;
    const reveal = s.learnReveal || 'cover';

    let answerBlock = '';
    if (hasAns) {
      const displayed = '<div class="markdown-body">' + renderAnswer(ans.answer, ans.keywords, reveal) + '</div>';
      const progress = ans.progress || {};
      const level = progress.level || 0;
      answerBlock =
        '<div class="learn-answer">' +
          '<div class="reveal-bar">' +
            '<button class="sm ' + (reveal === 'cover' ? 'primary' : '') + '" data-rev="cover">全部掩盖</button>' +
            (hasKw ? '<button class="sm ' + (reveal === 'keyword' ? 'primary' : '') + '" data-rev="keyword">显示关键词</button>' : '') +
            '<button class="sm ' + (reveal === 'all' ? 'primary' : '') + '" data-rev="all">显示全部</button>' +
          '</div>' +
          displayed +
          '<div class="ans-actions">' +
            ttsBtn('朗读答案', markdownText(ans.answer), '朗读中...') +
            (progress.practiceCount ? '<span class="muted">已练 ' + progress.practiceCount + ' 次</span>' : '') +
            '<div class="self-assess">' +
              '<button type="button" class="sm ' + (level === 1 ? 'danger' : '') + '" data-practice="1">还不熟</button>' +
              '<button type="button" class="sm ' + (level === 2 ? 'primary' : '') + '" data-practice="2">基本会</button>' +
              '<button type="button" class="sm success ' + (level === 3 ? 'on' : '') + '" data-practice="3">已掌握</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    } else {
      answerBlock = '<div class="empty" style="text-align:center;padding:2rem">暂无答案，去准备模式写一个吧。</div>';
    }

    return '' +
      '<section class="view">' +
        '<div class="backbar"><button class="ghost" data-nav="library">← 返回题库</button>' +
          '<h2>随机抽题 · ' + partLabel(q.part) + '</h2></div>' +
        '<div class="qblock">' +
          '<div class="qhead"><span class="badge p' + q.part + '">' + partLabel(q.part) + '</span>' +
            (q.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' +
          '<div class="qtext">' + esc(q.title) + '</div>' + ttsBtn('读题', q.title) +
          (p3.length ? '<div class="p3block"><div class="sub">Part 3 追问：</div>' +
            p3.map(function (p) { return '<div class="p3row"><span>' + esc(p.title) + '</span>' + ttsBtn('读', p.title) + '</div>'; }).join('') + '</div>' : '') +
        '</div>' +
        answerBlock +
        '<div style="text-align:center;padding:1.5rem">' +
          '<button class="danger" id="nextRandomBtn">🎲 下一个随机题</button>' +
        '</div>' +
      '</section>';
  }

  /* ===================== 视图：学习模式（含录音行） ===================== */
  // 录音行：录音中显示计时，停止后用原生 audio 控件提供进度条
  function recRowHtml() {
    return '<div class="rec-row"><b>开口练习</b><span class="muted rec-help">仅本页保留 · 可下载 MP3</span>' +
      (s.recording
        ? '<span class="rec-dot"></span><span class="rec-state">录音中 <b id="recTime">' + fmtTime(Date.now() - recStartTs) + '</b></span><button class="sm danger" id="recBtn">⏹ 停止</button>'
        : (recBlobUrl
            ? '<audio id="recAudio" controls controlslist="nodownload" preload="metadata" src="' + recBlobUrl + '"></audio><span id="recDur" class="muted"></span><button class="sm" id="recBtn">🎙 重新录音</button><button class="ghost sm recording-download" id="downloadRec"' + (recEncoding ? ' disabled' : '') + '>' + (recEncoding ? '正在转换 MP3…' : '下载 MP3') + '</button>'
            : '<button class="sm" id="recBtn"' + (recPending ? ' disabled' : '') + '>' + (recPending ? '正在连接麦克风…' : '🎙 开始录音') + '</button>')) +
      (!s.recording && micStream ? '<span class="muted rec-help">麦克风已连接 · 暂停采集</span><button class="ghost sm" id="releaseMic">断开麦克风</button>' : '') +
      '</div>';
  }

  /* ============================ 视图：学习模式 ============================ */
  function viewLearn() {
    const q = Store.getQuestion(s.selectedId);
    if (!q) return '<section class="view"><div class="empty">未选择题目。</div></section>';
    const p3 = q.part === 2 ? Store.getP3Of(q.id) : [];

    const head =
      '<div class="backbar"><button class="ghost" data-nav="library">← 返回题库</button>' +
        '<h2>学习模式 · ' + partLabel(q.part) + '</h2><div class="spacer"></div>' + layoutButton() + '<button class="sm" id="prepareFromLearn">✎ 去准备答案</button></div>';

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
      ansHtml = '<div class="empty">该题目尚未准备答案，可点击上方「去准备答案」开始编写，也可以直接录音练习。</div>';
    } else {
      ansHtml = '<div class="answer-doc learn">' + renderAnswer(a.answer, a.keywords, s.learnReveal) + '</div>' +
        ttsBtn('朗读答案', markdownText(a.answer));
    }

    return '<section class="view learn learn-view">' + head + questionNavigation(q) + qblock.slice(0, -6) + practiceRow(q) + '</div>' +
      '<div class="study-workspace"><main class="workspace-main learn-main"><div class="study-panel"><div class="panel-heading"><h3>回忆与背诵</h3><span class="muted">点击遮盖的单词可单独查看</span></div>' + revealBtns + ansHtml + '</div></main>' +
      '<aside class="workspace-side" aria-label="录音与复盘">' + recRow + noteSection(q) + '</aside></div></section>';
  }
  const bindLearn = function () {
    const q = Store.getQuestion(s.selectedId);
    const prep = $('#prepareFromLearn'); if (prep) prep.addEventListener('click', () => openPrepare(q.id));
    const release = $('#releaseMic'); if (release) release.addEventListener('click', () => { releaseMic(); render(); });
    const download = $('#downloadRec'); if (download) download.addEventListener('click', downloadRecording);
    $all('[data-rev]').forEach(b => b.addEventListener('click', () => { s.learnReveal = b.getAttribute('data-rev'); render(); }));
    // 点击被掩盖的单词切换显示/隐藏
    $all('.word-toggle').forEach(function (el) { el.addEventListener('click', function (e) {
      e.stopPropagation();
      if (this.getAttribute('data-revealed') === '1') {
        this.textContent = '_'.repeat(Math.min(this.getAttribute('data-word').length, 18));
        this.removeAttribute('data-revealed');
      } else {
        this.textContent = this.getAttribute('data-word');
        this.setAttribute('data-revealed', '1');
      }
    }); });
    const rb = $('#recBtn'); if (rb) rb.addEventListener('click', () => { if (s.recording) stopRec(); else startRec(); });
    // 原生 audio 进度条：载入后显示总时长
    const au = $('#recAudio');
    if (au) au.addEventListener('loadedmetadata', () => { const d = $('#recDur'); if (d) d.textContent = '时长 ' + fmtTime(au.duration * 1000); });
    bindPractice(q);
  };

  const bindRandom = function () {
    $all('[data-rev]').forEach(b => b.addEventListener('click', () => { s.learnReveal = b.getAttribute('data-rev'); render(); }));
    $all('.word-toggle').forEach(function (el) { el.addEventListener('click', function (e) {
      e.stopPropagation();
      if (this.getAttribute('data-revealed') === '1') {
        this.textContent = '_'.repeat(Math.min(this.getAttribute('data-word').length, 18));
        this.removeAttribute('data-revealed');
      } else {
        this.textContent = this.getAttribute('data-word');
        this.setAttribute('data-revealed', '1');
      }
    }); });
    bindPractice({ id: s.randomId });
    const nb = $('#nextRandomBtn'); if (nb) nb.addEventListener('click', () => goRandom());
  };

  async function startRec() {
    if (recPending || s.recording) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      alert('当前环境不支持录音，请使用支持录音的 Chrome / Edge，并检查页面访问方式。');
      return;
    }
    const owner = currentViewKey(), generation = ++recGeneration;
    recEncoding = false;
    recPending = true;
    render();
    try {
      if (!micStream || !micStream.getAudioTracks().some(track => track.readyState === 'live')) {
        releaseMic();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (generation !== recGeneration || owner !== currentViewKey()) { stream.getTracks().forEach(track => track.stop()); return; }
        micStream = stream;
      }
      micStream.getAudioTracks().forEach(track => { track.enabled = true; });
      const chunks = [];
      const recorder = new MediaRecorder(micStream);
      mediaRecorder = recorder;
      recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        if (generation !== recGeneration || owner !== currentViewKey()) return;
        if (recTimer) { clearInterval(recTimer); recTimer = null; }
        if (micStream) micStream.getAudioTracks().forEach(track => { track.enabled = false; });
        s.recording = false;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (recBlobUrl) URL.revokeObjectURL(recBlobUrl);
        resetMp3(); recBlob = blob.size ? blob : null;
        recBlobUrl = blob.size ? URL.createObjectURL(blob) : null;
        render();
      };
      recorder.onerror = () => {
        if (generation !== recGeneration) return;
        stopRecIfActive(); render(); toast('录音中断，请检查麦克风后重试');
      };
      recorder.start();
      recPending = false;
      s.recording = true;
      recStartTs = Date.now();
      render();
      recTimer = setInterval(() => {
        const el = document.getElementById('recTime');
        if (el) el.textContent = fmtTime(Date.now() - recStartTs);
      }, 200);
    } catch (e) {
      if (generation !== recGeneration || owner !== currentViewKey()) return;
      recPending = false; releaseMic(); render();
      const reason = e.name === 'NotAllowedError' ? '麦克风访问未获允许。请在浏览器的网站权限中允许麦克风后重试。'
        : e.name === 'NotFoundError' ? '未找到麦克风，请连接设备后重试。'
        : e.name === 'NotReadableError' ? '麦克风暂时不可用，请检查是否被其他程序独占。' : e.message;
      alert('无法开始录音：' + reason);
    }
  }
  function stopRec() {
    if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
    // onstop creates the playback URL; keep the disabled stream for this practice page.
  }
  async function downloadRecording() {
    if (!recBlob || recEncoding) return;
    const generation = recGeneration, blob = recBlob;
    const filename = RecordingExport.filename(Store.getQuestion(s.selectedId));
    const current = () => generation === recGeneration && blob === recBlob;
    recEncoding = true;
    const updateButton = () => {
      const button = $('#downloadRec');
      if (button) { button.disabled = recEncoding; button.textContent = recEncoding ? '正在转换 MP3…' : '下载 MP3'; }
    };
    updateButton();
    try {
      if (!recMp3Url) {
        const mp3 = await RecordingExport.toMp3(blob, current);
        if (!current()) return;
        recMp3Url = URL.createObjectURL(mp3);
      }
      if (!current()) return;
      const link = document.createElement('a');
      link.href = recMp3Url; link.download = filename;
      document.body.appendChild(link); link.click(); link.remove();
    } catch (e) {
      if (current() && e.name !== 'AbortError') toast('MP3 转换失败：' + e.message + '，可重试下载');
    } finally { if (current()) { recEncoding = false; updateButton(); } }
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
        '<div class="backbar"><button class="ghost" id="settingsBack">← 返回' + (settingsOrigin && settingsOrigin.view === 'prepare' ? '准备模式' : settingsOrigin && settingsOrigin.view === 'learn' ? '学习模式' : settingsOrigin && settingsOrigin.view === 'import' ? '题目编辑' : settingsOrigin && settingsOrigin.view === 'random' ? '随机练习' : '题库') + '</button><h2>设置</h2></div>' +
        '<div class="form settings">' +
          '<section class="theme-section"><div class="section-kicker">MAKE IT YOUR SPACE</div><h3>适合你的学习氛围</h3><p class="muted">主题只改变外观，题库、答案与学习进度始终保留。</p>' +
          appearanceGallery(st) +
          '<label class="chk"><input id="quietMotion" type="checkbox"' + ((st.appearance || {}).reducedMotion ? ' checked' : '') + '> 安静模式 · 减少动画与浮动效果</label></section><hr>' +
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
              '<label>导出个人学习内容所属用户</label>' +
              '<select id="expUser">' + Store.getUsers().map(u => '<option value="' + esc(u.code) + '"' + (u.code === Store.getCurrentUser() ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') + '</select>' +
            '</div>' +
            '<div class="exp-user">' +
              '<label>备份密码（可选 · 加密本次导出的全部内容，包括题库、设置和个人学习内容）</label>' +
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
        '</div>' +
      '</section>';
  }
  const coreThemeIds = ['glass','notion','organic','dark'];
  function themeQuickHtml(st) {
    const current = Themes.get(st.appearance.theme);
    const items = coreThemeIds.map(id => Themes.get(id));
    if (current && !coreThemeIds.includes(current.id) && !TrialThemes.has(current.id)) items.push(current);
    return '<div class="theme-quick"><button id="themeQuickTrigger" aria-label="切换界面主题" aria-haspopup="dialog" aria-expanded="false">' + esc(current?current.name:'澄光玻璃') + ' <span aria-hidden="true">⌄</span></button><select id="themeQuick" class="sr-only" tabindex="-1" aria-hidden="true">' + items.map(theme => '<option value="' + theme.id + '"' + (current && current.id === theme.id ? ' selected' : '') + '>' + esc(theme.name) + '</option>').join('') + '<option value="more">更多主题…</option></select></div>';
  }
  function themeChoice(theme, st) {
    if(TrialThemes.has(theme.id)&&!TrialPortal.unlocked())return TrialPortal.lockedCard(theme);
    if(TrialThemes.has(theme.id))return '<button type="button" class="theme-card portal-revealed-card" data-theme-choice="'+theme.id+'" aria-pressed="'+(st.appearance.theme===theme.id)+'"><img class="theme-sample" src="assets/theme-art/'+theme.id.replace('trial-','')+'-hero.webp" alt=""><b>'+esc(theme.name)+'</b><span class="theme-description">'+esc(theme.description)+'</span><span class="theme-check">'+(st.appearance.theme===theme.id?'正在使用 ✓':'进入世界 →')+'</span></button>';
    return '<button type="button" class="theme-card" data-theme-choice="' + theme.id + '" aria-pressed="' + (st.appearance.theme === theme.id) + '"><span class="theme-sample" style="background:' + theme.swatches[0] + ';color:' + (theme.tokens['--ink'] || theme.swatches[1]) + ';border-radius:' + (theme.tokens['--radius-md'] || '12px') + ';font-family:' + (theme.family === 'technical' ? 'monospace' : theme.family === 'paper' ? 'Georgia,serif' : 'inherit') + '"><span>Aa</span><i style="background:' + theme.swatches[1] + '"></i><i style="background:' + theme.swatches[2] + '"></i></span><b>' + esc(theme.name) + '</b><span class="theme-description">' + esc(theme.description) + '</span><span class="theme-check">' + (st.appearance.theme === theme.id ? '正在使用 ✓' : '使用主题 →') + '</span></button>';
  }
  function appearanceGallery(st) {
    const categories = [['all','全部风格'],['minimal','极简'],['modern','现代'],['retro','复古'],['expressive','表现力'],['layout','布局'],['hidden','异界档案馆']];
    const options = (key, fallback) => '<select data-motion-setting="' + key + '">' + Appearance.choices[key].map(([id,label]) => '<option value="' + id + '"' + ((st.appearance[key] || fallback) === id ? ' selected' : '') + '>' + label + '</option>').join('') + '</select>';
    const extras = Themes.list().filter(t=>!coreThemeIds.includes(t.id));
    return '<div class="theme-gallery">' + coreThemeIds.map(id=>themeChoice(Themes.get(id),st)).join('') + '</div>' +
      '<div class="appearance-controls"><h4>默认鼠标交互</h4><p class="muted sm">选择适合自己的日常主题。特殊主题在展馆中陈列。</p><div class="tool-row"><button class="sm" data-mouse-style="auto">跟随主题</button><button class="sm" data-mouse-style="off">关闭鼠标效果</button><span class="muted sm">当前：' + esc(st.appearance.mouseStyle === 'off' ? '关闭' : !st.appearance.mouseStyle || st.appearance.mouseStyle === 'auto' ? '跟随主题' : (Appearance.presets.find(p=>p.id===st.appearance.mouseStyle)||{}).name || '跟随主题') + '</span></div><label class="layout-control">鼠标效果强度<input id="mouseIntensity" type="range" min="0.15" max="1" step="0.05" value="' + (st.appearance.mouseIntensity || .55) + '"></label><div class="mouse-preview-zone library-hero"><b>移动鼠标，试试当前效果</b><button class="sm">按钮反馈预览</button></div></div>' +
      '<details class="theme-more" id="moreThemes"' + (s.moreThemes ? ' open' : '') + '><summary>更多主题与鼠标风格 · ' + extras.length + ' 个主题 / 17 种交互</summary>' + TrialPortal.category() + '<div class="theme-catalog-tools"><input id="themeCatalogSearch" placeholder="搜索名称或风格…" aria-label="搜索更多主题" value="' + esc(s.themeSearch) + '"><select id="themeCatalogCategory" aria-label="主题类别">' + categories.map(([id,name])=>'<option value="' + id + '"' + (s.themeCategory===id?' selected':'') + '>' + name + '</option>').join('') + '</select></div><div class="theme-catalog-count" id="themeCatalogCount"></div><div class="theme-gallery" id="themeCatalog">' + extras.map(t=>themeChoice(t,st)).join('') + '</div><h4>17 种鼠标交互风格</h4><div class="mouse-preset-grid">' + Appearance.presets.map(p=>'<button class="mouse-preset" data-mouse-style="' + p.id + '" aria-pressed="' + (st.appearance.mouseStyle===p.id) + '"><b>' + esc(p.name) + '</b><small>' + esc(p.description) + '</small></button>').join('') + '</div></details>' +
      '<div class="appearance-controls"><h4>界面动效</h4><div class="appearance-control-grid"><label>切换主题' + options('themeMotion','fade') + '</label><label>页面进入' + options('pageMotion','rise') + '</label><label>展开／下拉菜单' + options('panelMotion','unfold') + '</label><label>按钮反馈' + options('buttonMotion','soft') + '</label></div><label class="layout-control motion-speed-control">界面动效速度<input id="motionSpeed" type="range" min="0.5" max="2" step="0.1" value="' + (st.appearance.motionSpeed || 1) + '"><span class="range-scale"><span>舒缓 · 0.5×</span><span>标准 · 1×</span><span>轻快 · 2×</span></span></label><div class="motion-preview-actions"><button class="sm" id="previewThemeMotion">预览主题过渡</button><button class="sm" id="previewDropdownMotion">预览下拉动效 ▾</button><button class="sm" id="resetAppearanceMotion">恢复默认动效</button></div><p class="muted sm">触屏设备停用鼠标跟随；安静模式及系统减少动画设置优先。筛选、选择框与气泡统一使用展开动效。速度同时调整主题切换、页面进入、菜单与按钮反馈；可随时预览。</p></div>';
  }
  function bindAppearanceSettings() {
    const section = $('.theme-section'); if (!section) return;
    const more = $('#moreThemes'); more.addEventListener('toggle',()=>{s.moreThemes=more.open; if(more.open) Appearance.panel($('#themeCatalog'));});
    const filter = () => {
      let count=0; $all('#themeCatalog [data-theme-choice]').forEach(button=>{
        const theme=Themes.get(button.dataset.themeChoice);
        const show=(!s.themeSearch || (theme.name+' '+theme.id+' '+theme.description).toLowerCase().includes(s.themeSearch.toLowerCase())) && (s.themeCategory==='all' || (s.themeCategory==='hidden'?TrialThemes.has(theme.id):s.themeCategory==='layout'?theme.type==='layout':theme.category===s.themeCategory));
        button.hidden=!show; if(show)count++;
      }); $('#themeCatalogCount').textContent='找到 '+count+' 个主题';
    };
    $('#themeCatalogSearch').addEventListener('input',e=>{s.themeSearch=e.target.value;filter();});
    $('#themeCatalogCategory').addEventListener('change',e=>{s.themeCategory=e.target.value;filter();});filter();
    $all('[data-mouse-style]',section).forEach(button=>button.addEventListener('click',()=>{Store.updateSettings({appearance:{mouseStyle:button.dataset.mouseStyle}});render();}));
    $('#mouseIntensity').addEventListener('input',e=>{Store.updateSettings({appearance:{mouseIntensity:Number(e.target.value)}});Appearance.sync();});
    $all('[data-motion-setting]',section).forEach(select=>select.addEventListener('change',()=>{Store.updateSettings({appearance:{[select.dataset.motionSetting]:select.value}});Appearance.sync();Appearance.panel(select.closest('label'));}));
    $('#previewThemeMotion').addEventListener('click',()=>Appearance.changeTheme(Store.getSettings().appearance.theme,render));
    $('#motionSpeed').addEventListener('input',e=>{Store.updateSettings({appearance:{motionSpeed:Number(e.target.value)}});Appearance.sync();});
    $('#motionSpeed').addEventListener('change',()=>Appearance.panel($('.appearance-control-grid')));
    $('#previewDropdownMotion').addEventListener('click',e=>{const bubble=openLayoutPopover(e.target,'<p>下拉菜单预览</p><button class="sm">选项一</button> <button class="sm">选项二</button>');Appearance.panel(bubble);});
    $('#resetAppearanceMotion').addEventListener('click',()=>{Store.updateSettings({appearance:{mouseStyle:'auto',mouseIntensity:.55,motionSpeed:1,themeMotion:'fade',pageMotion:'rise',panelMotion:'unfold',buttonMotion:'soft'}});render();});
  }
  const bindSettings = function () {
    organizeSettings();
    bindAppearanceSettings();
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
      if (r.checked) { Store.updateSettings({ folderMode: r.value }); s.topicCollapsed = Object.create(null); render(); }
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
      if (!desktopBackupAvailable() && !fsaAvailable()) { alert('当前浏览器不支持直接写盘备份。请用 Chrome/Edge 通过 localhost 或 https 打开，或使用「下载备份文件」。'); return; }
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
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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
      if ((pwd || pwd2) && pwd !== pwd2) { alert('两次输入的密码不一致'); return; }
      try {
        const text = await Store.exportData({
          questions: true, settings: includeSettings, answers: includeAnswers,
          userCode: userCode, password: pwd
        });
        const blob = new Blob([text], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'ielts_corpus_' + (includeAnswers ? userCode + '_' : '') + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        toast('已导出' + (pwd ? '（整个备份已加密）' : '（未加密）'));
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
          startAutoBackup();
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

  function aiRunSummary() {
    const report = AI.getLastRun(); if (!report) return '';
    return '模板路径：' + (report.path.join(' → ') || '主提示词／通用模块') + ' · ' + report.calls + ' 次请求' +
      (report.cached ? ' · 复用题型判断' : '') + (report.usageMissing ? ' · 接口未返回完整 token 用量' : ' · 输入 ' + report.input + ' / 输出 ' + report.output + ' token');
  }

  function organizeSettings() {
    const form = $('.form.settings');
    const groups = [
      ['ai', 'AI 与提示词', ['aiEnabled']],
      ['study', '学习偏好', ['accentSel', 'rateRange', 'targetBand', 'grammarOn', 'input[name="folderMode"]']],
      ['appearance', '主题与外观', ['.theme-section']],
      ['data', '备份与数据', ['abOn', 'exportBtn', 'importBtn']],
      ['users', '用户管理', ['userList']]
    ];
    const nav = document.createElement('nav'); nav.className = 'settings-nav'; nav.setAttribute('aria-label', '设置分类');
    const content = document.createElement('div'); content.className = 'settings-content';
    groups.forEach(([key, title, selectors]) => {
      const section = document.createElement('section'); section.className = 'settings-category'; section.dataset.category=key; section.hidden = s.settingsTab !== key;
      selectors.forEach(selector => {
        const el = form.querySelector(selector.startsWith('.') || selector.startsWith('input[') ? selector : '#' + selector);
        if (el) section.appendChild(el.closest('.form-group, .theme-section'));
      });
      if (key === 'ai') {
        const hint = document.createElement('p'); hint.className = 'muted'; hint.textContent = '主提示词始终使用。语料身份和 Part 模板均为可选，全部关闭时保持原有单次调用方式。设置自动保存。';
        section.prepend(hint);
        const promptLabel = section.querySelector('#aiPrompt').previousElementSibling; promptLabel.textContent = '主提示词（每次作答必需，支持 {targetBand}）';
        const editor = document.createElement('div'); editor.className = 'prompt-studio'; section.appendChild(editor); renderPromptStudio(editor);
      }
      content.appendChild(section);
      const button = document.createElement('button'); button.textContent = title; button.className = s.settingsTab === key ? 'primary' : 'ghost'; button.setAttribute('aria-pressed', String(s.settingsTab === key));
      button.addEventListener('click', () => { s.settingsTab = key; render(); }); nav.appendChild(button);
    });
    form.replaceChildren(nav, content);
  }
  function renderPromptStudio(host) {
    const config = Store.getSettings().ai;
    const identities = Array.isArray(config.identities) ? config.identities : [];
    const parts = config.partPrompts && typeof config.partPrompts === 'object' ? config.partPrompts : {};
    const root = parts[s.promptPart] || { id: 'part-' + s.promptPart, name: 'Part ' + s.promptPart, enabled: false, prompt: '', rule: '', children: [] };
    const nodes = [];
    function visit(node, depth) { nodes.push({ node, depth }); (Array.isArray(node.children) ? node.children : []).forEach(child => visit(child, depth + 1)); }
    visit(root, 0);
    const selected = nodes.find(row => row.node.id === s.promptNode) || nodes[0]; s.promptNode = selected.node.id;
    const save = () => Store.updateSettings({ ai: { identities, partPrompts: Object.assign({}, parts, { [s.promptPart]: root }) } });
    const redraw = () => renderPromptStudio(host);
    host.innerHTML = '<h3>语料身份与通用模块 · 可选</h3><p class="muted sm">每个模块独立启用，可填写身份背景、表达偏好或其他结构化要求。</p>' +
      identities.map((n, i) => '<details class="identity-module"><summary>' + esc(n.name || '未命名模块') + (n.enabled ? ' · 已启用' : ' · 未启用') + '</summary><label class="chk"><input type="checkbox" data-identity="' + i + '" data-field="enabled"' + (n.enabled ? ' checked' : '') + '> 启用</label><label>名称<input data-identity="' + i + '" data-field="name" value="' + esc(n.name) + '"></label><label>内容<textarea rows="5" data-identity="' + i + '" data-field="prompt">' + esc(n.prompt) + '</textarea></label><button class="sm danger" data-remove-identity="' + i + '">删除模块</button></details>').join('') +
      '<button class="sm" data-add-identity>＋ 通用模块</button><h3>Part 分级模板 · 可选</h3><div class="prompt-part-tabs">' + [1, 2, 3].map(p => '<button class="sm ' + (String(p) === s.promptPart ? 'primary' : '') + '" data-prompt-part="' + p + '">Part ' + p + '</button>').join('') + '</div>' +
      '<div class="prompt-workspace"><nav class="prompt-tree" aria-label="提示词层级">' + nodes.map(({ node, depth }) => '<button class="' + (node === selected.node ? 'primary' : 'ghost') + '" style="padding-left:' + (12 + depth * 16) + 'px" data-prompt-select="' + esc(node.id) + '">' + esc(node.name || '未命名') + (node.enabled ? '' : ' · 关') + '</button>').join('') + '</nav><div class="prompt-node-editor">' +
      '<label class="chk"><input type="checkbox" data-node-field="enabled"' + (selected.node.enabled ? ' checked' : '') + '> 启用' + (selected.depth === 0 ? '此 Part 的模板' : '此分支') + '</label>' +
      '<label>名称<input data-node-field="name" value="' + esc(selected.node.name || '') + '"></label>' +
      (selected.depth ? '<label>匹配说明 · 判断时发送<textarea rows="3" data-node-field="match" placeholder="什么样的题目应该选择这个分支？">' + esc(selected.node.match || '') + '</textarea></label>' : '') +
      '<label>作答提示词／结构化模板 · 选中后使用<textarea rows="8" data-node-field="prompt" placeholder="支持自由文本、Markdown、XML 或 JSON 结构；此处不要求固定格式。">' + esc(selected.node.prompt || '') + '</textarea></label>' +
      '<label>选择下级分支的判断规则 · 有子级时使用<textarea rows="4" data-node-field="rule" placeholder="例如：判断题目属于哪种题型，只选最合适的一种。">' + esc(selected.node.rule || '') + '</textarea></label>' +
      '<div class="tool-row"><button class="sm" data-node-add>＋ 子级分支</button>' + (selected.depth ? '<button class="sm" data-node-sibling>＋ 同级分支</button><button class="sm" data-node-up>↑ 上移</button><button class="sm" data-node-down>↓ 下移</button><button class="sm danger" data-node-remove>删除分支</button>' : '') + '</div><p class="muted sm">每次判断只发送当前层的规则及所有启用分支的名称、匹配说明。未选中分支的详细模板不会发送。无匹配时仅使用已选路径；错误分支编号会停止生成。判断结果在本次会话内缓存。</p></div></div>' +
      '<details class="prompt-preview"><summary>查看配置与最近调用</summary><pre>' + esc(JSON.stringify({ mainPrompt: config.presetPrompt, enabledModules: identities.filter(n => n.enabled).map(n => n.name), currentPartEnabled: root.enabled, recentCall: AI.getLastRun() || '尚无调用' }, null, 2)) + '</pre><button class="sm" data-clear-routing>清空题型判断缓存</button><p class="muted sm">calls 为实际请求次数，input/output 为接口返回的 token 用量；usageMissing 表示接口未提供完整用量。缓存命中时不再判断题型。</p></details>';
    $all('[data-identity]', host).forEach(input => input.addEventListener('input', () => { const node = identities[Number(input.dataset.identity)]; node[input.dataset.field] = input.type === 'checkbox' ? input.checked : input.value; save(); input.closest('details').querySelector('summary').textContent = (node.name || '未命名模块') + (node.enabled ? ' · 已启用' : ' · 未启用'); }));
    $all('[data-remove-identity]', host).forEach(b => b.addEventListener('click', () => { if (!confirm('删除此通用模块？')) return; identities.splice(Number(b.dataset.removeIdentity), 1); save(); redraw(); }));
    $('[data-add-identity]', host).addEventListener('click', () => { identities.push({ id: crypto.randomUUID(), name: '新模块', enabled: false, prompt: '' }); save(); redraw(); });
    $all('[data-prompt-part]', host).forEach(b => b.addEventListener('click', () => { s.promptPart = b.dataset.promptPart; s.promptNode = null; redraw(); }));
    $all('[data-prompt-select]', host).forEach(b => b.addEventListener('click', () => { s.promptNode = b.dataset.promptSelect; redraw(); }));
    $all('[data-node-field]', host).forEach(input => input.addEventListener('input', () => { selected.node[input.dataset.nodeField] = input.type === 'checkbox' ? input.checked : input.value; save(); const button = $all('[data-prompt-select]', host).find(b => b.dataset.promptSelect === selected.node.id); button.textContent = (selected.node.name || '未命名') + (selected.node.enabled ? '' : ' · 关'); }));
    function add(parent) { if (selected.depth >= 19) { toast('最多支持 20 层'); return; } parent.children = parent.children || []; const node = { id: crypto.randomUUID(), name: '新分支', enabled: true, match: '', prompt: '', rule: '', children: [] }; parent.children.push(node); s.promptNode = node.id; save(); redraw(); }
    $('[data-node-add]', host).addEventListener('click', () => add(selected.node));
    if (selected.depth) {
      const parent = nodes.find(row => (row.node.children || []).includes(selected.node)).node;
      $('[data-node-sibling]', host).addEventListener('click', () => add(parent));
      $('[data-node-remove]', host).addEventListener('click', () => { if (!confirm('删除此分支及全部下级？')) return; parent.children.splice(parent.children.indexOf(selected.node), 1); s.promptNode = parent.id; save(); redraw(); });
      ['up', 'down'].forEach((dir, i) => $('[data-node-' + dir + ']', host).addEventListener('click', () => { const index = parent.children.indexOf(selected.node), next = index + (i ? 1 : -1); if (next < 0 || next >= parent.children.length) return; [parent.children[index], parent.children[next]] = [parent.children[next], parent.children[index]]; save(); redraw(); }));
    }
    $('[data-clear-routing]', host).addEventListener('click', () => { AI.clearRouteCache(); toast('已清空判断缓存'); });
  }

  /* --------------------------- 答案渲染/遮盖 --------------------------- */
  function markdownHtml(text) {
    return DOMPurify.sanitize(marked.parse(String(text || ''), { gfm: true, breaks: true }), {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['img', 'video', 'audio', 'style', 'input'],
      FORBID_ATTR: ['style', 'id', 'name']
    });
  }
  function markdownPreview(inputId, text) {
    return '<details class="markdown-preview" open><summary>Markdown 实时预览</summary>' +
      '<div class="markdown-body" data-preview="' + inputId + '">' + markdownHtml(text) + '</div></details>';
  }
  function bindMarkdownEditors() {
    const userCode = Store.getCurrentUser(), questionId = s.selectedId;
    ['ansInput', 'noteInput'].forEach(id => {
      const input = $('#' + id), preview = $('[data-preview="' + id + '"]');
      if (input && preview) {
        let composing = false;
        const saveInput = () => {
          if (!input.isConnected) return;
          preview.innerHTML = markdownHtml(input.value);
          if (composing || !questionId) return;
          try {
            if (id === 'ansInput') Store.saveAnswer(questionId, { answer: input.value }, userCode);
            else saveNotePage(questionId, input.value, userCode);
            const status = id === 'ansInput' ? $('#answerSaved') : $('#noteSaved');
            if (status) status.textContent = '已自动保存';
          } catch (e) {
            const status = id === 'ansInput' ? $('#answerSaved') : $('#noteSaved');
            if (status) { status.textContent = '未保存 · 请立即导出备份'; status.classList.add('err-msg'); }
            toast(e.message);
          }
        };
        input.addEventListener('compositionstart', () => { composing = true; });
        input.addEventListener('compositionend', () => { composing = false; saveInput(); });
        input.addEventListener('input', saveInput);
        input.addEventListener('blur', saveInput);
      }
    });
  }
  function markdownText(text) {
    const doc = document.createElement('div');
    doc.innerHTML = markdownHtml(text);
    doc.querySelectorAll('br').forEach(el => el.replaceWith(document.createTextNode('\n')));
    doc.querySelectorAll('td,th').forEach(el => el.appendChild(document.createTextNode(' ')));
    doc.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,tr').forEach(el => el.appendChild(document.createTextNode('\n')));
    return doc.textContent.trim();
  }
  function renderAnswer(text, keywords, reveal) {
    if (!text || !text.trim()) return '<p class="muted">（暂无答案）</p>';
    const doc = document.createElement('div');
    doc.className = 'markdown-body';
    doc.innerHTML = markdownHtml(text);
    if (reveal !== 'all') {
      const walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      nodes.forEach(node => {
        const span = document.createElement('span');
        span.innerHTML = maskLine(node.textContent, keywords, reveal);
        node.replaceWith(span);
      });
      // Keep formatting, but conceal link destinations while practicing.
      doc.querySelectorAll('a').forEach(link => link.removeAttribute('href'));
    }
    return doc.outerHTML;
  }
  function maskLine(line, keywords, reveal) {
    function cover(text) {
      const parts = text.split(/([A-Za-z0-9']+)/g);
      return parts.map((part, index) => index % 2
        ? '<span class="word-toggle" data-word="' + esc(part) + '">' + '_'.repeat(Math.min(part.length, 18)) + '</span>'
        : esc(part)).join('');
    }
    if (reveal === 'all') return esc(line);
    if (reveal === 'cover' || !keywords || !keywords.length) return cover(line);
    const escaped = keywords.filter(Boolean).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!escaped.length) return cover(line);
    const re = new RegExp('(' + escaped.sort((a, b) => b.length - a.length).join('|') + ')', 'gi');
    return line.split(re).map(part => keywords.some(k => k.toLowerCase() === part.toLowerCase())
      ? '<span class="kw">' + esc(part) + '</span>' : cover(part)).join('');
  }

  /* ------------------------------ 绑定表 ------------------------------ */
  const bind = { library: bindLibrary, import: bindImport, prepare: bindPrepare, learn: bindLearn, random: bindRandom, settings: bindSettings };

  /* ------------------------------ 模态框 ------------------------------ */
  function openHelp() {
    const chapters = [
      ['开始使用与题库', '在题库中按 Part、新旧、主题、标签或练习进度筛选，搜索题目与话题。点击话题标题展开；批量管理可选题删除或导出。添加题目支持 Part 1/2/3，Part 2 可关联多个 Part 3。'],
      ['准备答案', '点击编辑答案输入 Markdown，输入时自动保存并实时预览。选中文字可标记为关键词；个人素材用于记录真实经历、立场、细节和词汇。阅读模式可朗读、检测语法或使用 AI 生成、重写及微调答案。AI 需在设置中配置接口和 API Key；AI 和语法检测需联网。'],
      ['学习与掌握程度', '学习模式默认遮盖答案，可显示关键词或全部内容，也可点击单个遮盖词查看。题目卡片中的“这次练得怎么样？”记录掌握程度与练习次数；回题库可按进度筛选复习。准备与学习可直接相互切换。'],
      ['我的笔记与 Markdown', '笔记默认显示当前页排版后的正文。点击编辑可输入 Markdown 并实时预览，保存返回阅读。用上一页、下一页逐页翻看，新增页插入当前页后；编辑时可在输入光标处分页；“删除此页”仅删除当前页，最后一页会清空并保留空白页。长内容在卡片内部滚动。编辑自动保存，所有分页按用户隔离，随答案完整导出，旧版单页笔记可直接导入。支持标题、粗体、列表、引用、表格、链接和代码；预览不加载外部图片。'],
      ['布局与顺序切题', '题库筛选工具栏始终保留在导航下方。准备与学习页的调整布局可设置答案宽度、阅读区最小高度和右侧上方卡片占比，自动记住设置，也可恢复默认；右侧卡片总高度以答案卡片为上限。上一题、下一题按进入时的筛选结果及题库话题分组顺序切换，跨话题时显示上一话题或下一话题，首尾按钮禁用。记录掌握程度后，本次练习顺序保持不变；回到题库后会重新应用筛选。'],
      ['录音、权限与 MP3', '首次录音需允许麦克风；同一练习页重复录音复用连接，停止时暂停采集，也可主动断开。切换题目、用户、页面或关闭页面会释放麦克风并清除临时录音。先下载再离开即可保留音频。下载在本地转换为 MP3，Part 1/3 用去标点后的题目名，Part 2 用话题名。浏览器决定是否保留授权，直接打开 HTML 后重新进入可能再次询问，可检查网站权限；部分能力需要 localhost 或 HTTPS。'],
      ['朗读、主题与用户', '题目和答案可朗读，再次点击同一朗读按钮可停止。顶栏可切换英美口音、主题与用户；设置中可调整语速、目标分数和减少动效。题库与设置共享，答案、关键词、素材、进度及笔记按用户隔离。'],
      ['导出、导入与加密', '题库包含题目、分类、标签与 P2/P3 关联；答案包含所选用户的正文、关键词、素材、进度及笔记，不含录音或 AI 对话历史；设置包含 AI API Key 等配置。设置导出密码会加密本次选择的所有内容，留空导出明文。兼容旧 JSON 和旧版答案加密备份；新整包加密文件需用新版读取。密码无法找回。'],
      ['备份与本地数据', '数据保存在当前浏览器和访问地址对应的本地存储，清理浏览器或换地址前请导出。自动备份需选择文件夹并授权，在支持的 Chrome/Edge 环境中按间隔写入，保留最近六份。自动备份和下载备份文件为明文快照，导出区密码只作用于导出按钮生成的文件。文件夹权限不会随 JSON 迁移。']
    ];
    openModal('使用说明书', '<div class="user-manual"><p class="muted">从准备到开口，把每一道题练成自己的答案。</p>' + chapters.map(([title, body], i) => '<details><summary>' + title + '</summary><p>' + body + '</p>' + (title === '朗读、主题与用户' ? '<p class="manual-secret-clue">有些世界藏在字里行间：把说明书的每一章都打开，再轻轻合上，菜单也许会多出一扇门。</p>' : '') + '</details>').join('') + '</div>');
    TrialPortal.manual(document.querySelector('.user-manual'));
  }
  let modalFocus = null;
  function openModal(title, bodyHtml) {
    closeModal();
    const overlay = document.createElement('div');
    modalFocus = document.activeElement;
    overlay.className = 'modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.innerHTML =
      '<div class="modal-box">' +
        '<div class="modal-head"><span>' + title + '</span><button class="modal-x" data-close>×</button></div>' +
        '<div class="modal-body">' + bodyHtml + '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    document.body.classList.add('modal-open');
    overlay.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      if (e.key === 'Tab') {
        const items = $all('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex="0"]', overlay).filter(el => el.getClientRects().length);
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    Appearance.panel(overlay.querySelector('.modal-box'));
    SelectMenus.enhance(overlay); RangeControls.refresh(overlay);
    setTimeout(() => { const first = overlay.querySelector('input, button'); if (first && overlay.isConnected) first.focus(); }, 0);
    overlay.addEventListener('click', e => { if (e.target === overlay || e.target.hasAttribute('data-close')) closeModal(); });
    return overlay;
  }
  function closeModal() {
    SelectMenus.close();
    const modal = document.querySelector('.modal-overlay');
    if (modal) { modal.dispatchEvent(new Event('modal-cancel')); modal.remove(); }
    document.body.classList.remove('modal-open');
    if (modalFocus && modalFocus.isConnected) modalFocus.focus();
  }

  // 导入加密备份时弹出密码框，返回密码字符串或 null（取消）
  function promptPassword() {
    return new Promise(resolve => {
      const ov = openModal('🔒 该备份已加密',
        '<p class="muted">请输入导出时设置的密码：</p>' +
        '<input id="pwdInput" type="password" class="inline" placeholder="密码" style="width:100%">' +
        '<div class="form-actions" style="margin-top:12px"><button class="primary sm" data-ok>确定</button><button class="ghost sm" data-cancel>取消</button></div>');
      const inp = ov.querySelector('#pwdInput');
      setTimeout(() => { if (inp) inp.focus(); }, 30);
      let settled = false;
      const done = v => { if (settled) return; settled = true; resolve(v); closeModal(); };
      ov.addEventListener('modal-cancel', () => { if (!settled) { settled = true; resolve(null); } });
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
        '<div class="form-actions" style="margin-top:12px"><button class="primary sm" data-ok>创建</button><button class="ghost sm" data-cancel>取消</button></div>');
      ov.addEventListener('modal-cancel', () => resolve(null));
      const code = ov.querySelector('#nuCode'), name = ov.querySelector('#nuName');
      ov.querySelector('[data-ok]').addEventListener('click', async () => {
        const c = code.value.trim();
        if (!c) { alert('用户编码不能为空'); return; }
        try {
          await Store.addUser(c, name.value.trim());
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
  function downloadJSON(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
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
    autoBackupTimer = setInterval(() => { writeBackup().then(refreshBackupStatus).catch(e => { const status = $('#abStatus'); if (status) status.textContent = '备份失败：' + e.message; toast('自动备份未完成：' + e.message); }); }, ms);
  }

  function init() {
    document.documentElement.classList.add('motion-ready');
    bindAmbientMotion();
    window.addEventListener('corpus-storage-error', e => toast(e.detail));
    window.addEventListener('online', () => render());
    window.addEventListener('offline', () => render());
    document.addEventListener('trial-portal-unlocked', () => { if(s.view === 'settings'){render();modalFocus=$('#helpBtn');} });
    loadBackupDir().then(startAutoBackup); // 恢复上次选择的备份文件夹并启动定时器
    render();
  }

  return { init, go, openPrepare, openLearn, goImport };
})();

window.addEventListener('DOMContentLoaded', UI.init);
