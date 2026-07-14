/* =========================================================================
 * 雅思口语语料系统 — 核心能力层 (core.js)
 * 纯前端、无外部依赖，可离线运行。
 * 提供全局对象：Store / TTS / AI / Grammar
 * ========================================================================= */

/* ----------------------------- Store 数据层 ----------------------------- */
const Store = (function () {
  const STORAGE_KEY = 'ielts_speaking_corpus_v1';

  const DEFAULT_SETTINGS = {
    accent: 'en-GB',          // 'en-GB'(英音) | 'en-US'(美音)
    rate: 0.95,               // 语速
    language: 'en',           // 默认学习语言（可扩展）
    ai: {
      enabled: false,
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini',
      presetPrompt:
        'You are an expert IELTS speaking examiner and coach. ' +
        'Given an IELTS speaking question, provide a natural, fluent sample answer ' +
        'that would score Band 7.5–8.5. Use varied vocabulary and grammar. ' +
        'For Part 2, aim for ~2 minutes of speech; for Part 1/3, keep it natural and concise. ' +
        'Return only the answer text, no extra commentary.'
    },
    grammar: { enabled: true },
    folderMode: 'collapse-all',   // 题库文件夹默认状态：'expand-all' | 'collapse-all' | 'first-only'
    autoBackup: { enabled: false, intervalMin: 5, lastAt: null }, // 自动备份到本机文件夹（File System Access API）
    profile: { targetBand: 7.5 }, // 目标分数（用于素材区提示等）
    tts: { source: 'auto' } // 语音来源（Chrome 版仅 speechSynthesis）
  };

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        p.settings = Object.assign({}, DEFAULT_SETTINGS, p.settings || {});
        p.settings.ai = Object.assign({}, DEFAULT_SETTINGS.ai, p.settings.ai || {});
        p.settings.grammar = Object.assign({}, DEFAULT_SETTINGS.grammar, p.settings.grammar || {});
        if (!p.settings.folderMode) p.settings.folderMode = DEFAULT_SETTINGS.folderMode;
        p.settings.autoBackup = Object.assign({}, DEFAULT_SETTINGS.autoBackup, p.settings.autoBackup || {});
        p.settings.profile = Object.assign({}, DEFAULT_SETTINGS.profile, p.settings.profile || {});
        p.settings.tts = Object.assign({}, DEFAULT_SETTINGS.tts, p.settings.tts || {});
        p.questions = p.questions || [];
        // 迁移：旧 category -> theme；题目上直接挂载的 answer/keywords -> 独立 answers（默认用户）
        p.answers = p.answers || [];
        p.notes = p.notes || [];
        p.questions.forEach(q => {
          if (q.category && !q.theme) q.theme = q.category;
          delete q.category;
          if ((q.answer && q.answer.trim()) || (q.keywords && q.keywords.length)) {
            const code = (p.users && p.users[0] && p.users[0].code) || 'default';
            if (!p.answers.some(a => a.questionId === q.id && a.userCode === code)) {
              p.answers.push({
                questionId: q.id, userCode: code,
                answer: q.answer || '', keywords: q.keywords || [],
                aiGenerated: !!q.aiGenerated, updatedAt: q.updatedAt || Date.now()
              });
            }
            delete q.answer; delete q.keywords; delete q.aiGenerated;
          }
        });
        // 初始化用户体系（答案隔离）
        if (!Array.isArray(p.users) || !p.users.length) {
          p.users = [{ code: 'default', name: '默认用户', pwdHash: '', createdAt: Date.now() }];
        }
        p.users.forEach(u => { if (u.pwdHash == null) u.pwdHash = ''; });
        if (!p.currentUser || !p.users.some(u => u.code === p.currentUser)) p.currentUser = p.users[0].code;
        return p;
      }
    } catch (e) { console.warn('[Store] load failed', e); }
    return {
      version: 2,
      questions: [],
      settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
      users: [{ code: 'default', name: '默认用户', pwdHash: '', createdAt: Date.now() }],
      currentUser: 'default',
      answers: [],
      notes: []
    };
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (e) { console.error('[Store] save failed', e); alert('保存失败：' + e.message); }
  }

  function uid() { return 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---- 题库 CRUD ---- */
  function getQuestions() { return state.questions; }
  function getQuestion(id) { return state.questions.find(q => q.id === id) || null; }

  // question 结构（题库为共享数据，不随用户隔离）:
  // { id, language, part:1|2|3, title, freshness:'', theme:'', topic:'', tags:[],
  //   p2Id:null|parentId, p3Ids:[], createdAt, updatedAt }
  //   freshness: 本季新题 / 保留话题 / 必考话题（单维）
  //   theme:     主题（人物 / 地点 / 经历 / 事物 等，上层分类）
  //   topic:     话题（主题下的细分，如 teachers）
  //   tags:      自定义标签（新题 / 保留题 / 老题 / 任意）
  // 答案与关键词按用户隔离，单独存放在 state.answers（见 getAnswer/saveAnswer）
  function addQuestion(q) {
    q.id = q.id || uid();
    q.createdAt = q.createdAt || Date.now();
    q.updatedAt = Date.now();
    q.language = q.language || state.settings.language;
    q.tags = q.tags || [];
    q.keywords = q.keywords || [];
    q.freshness = q.freshness || '';
    q.theme = q.theme || q.category || '';   // theme 即「主题」；兼容旧数据 category
    q.topic = q.topic || '';
    state.questions.push(q);
    save();
    return q;
  }

  function updateQuestion(id, patch) {
    const q = getQuestion(id);
    if (!q) return null;
    Object.assign(q, patch, { updatedAt: Date.now() });
    save();
    return q;
  }

  function deleteQuestion(id) {
    // 删除 P2 时级联删除其 P3；收集所有被删题目 id，用于清理关联的答案/笔记
    const removed = new Set([id]);
    state.questions.forEach(q => { if (q.p2Id === id) removed.add(q.id); });
    state.questions = state.questions.filter(q => q.id !== id && q.p2Id !== id);
    // 级联删除这些题在所有用户下的答案与笔记（答案/笔记按 questionId 关联，删除题目须一并清理）
    state.answers = (state.answers || []).filter(a => !removed.has(a.questionId));
    state.notes = (state.notes || []).filter(n => !removed.has(n.questionId));
    save();
  }

  function getP3Of(p2Id) { return state.questions.filter(q => q.p2Id === p2Id); }

  /* ---- 设置 ---- */
  function getSettings() { return state.settings; }
  function updateSettings(patch) {
    Object.assign(state.settings, patch);
    save();
  }

  /* ---- 导入 / 导出 ---- */
  function exportAll() { return JSON.stringify(state, null, 2); }
  function importAll(json) {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.questions)) throw new Error('文件格式不正确');
    state.questions = data.questions;
    if (data.settings) {
      state.settings = Object.assign(state.settings, data.settings);
      state.settings.ai = Object.assign(DEFAULT_SETTINGS.ai, data.settings.ai || {});
    }
    save();
  }

  // 导入「外部共享题库」（ielts-question-bank 格式）：增量合并、幂等去重、构建 P2-P3 关联。
  // 注意：保持我们自己的 theme 分类体系，导入时 bank 的版块标签（Part 1 / Part 2 & 3）不写入 theme；
  // 仅用 part + topic 筛选。freshness 通过 freshnessMap 归一化为我们的标签。
  function importQuestionBank(data) {
    if (!data || data.app !== 'ielts-question-bank' || !Array.isArray(data.questions)) throw new Error('题库文件格式不正确（应为 ielts-question-bank 格式）');
    const existingKeys = new Map((state.questions || []).filter(q => q.sourceKey).map(q => [q.sourceKey, q.id]));
    const existingIds = new Set((state.questions || []).map(q => q.id));
    const idMap = new Map();
    let skipped = 0;
    data.questions.forEach((raw, index) => {
      if (!raw || typeof raw !== 'object') throw new Error('题库第 ' + (index + 1) + ' 项格式不正确');
      const sourceKey = String(raw.sourceKey || '').trim().slice(0, 240);
      if (!sourceKey) throw new Error('题库第 ' + (index + 1) + ' 项缺少来源标识');
      if (existingKeys.has(sourceKey)) { idMap.set(String(raw.id), existingKeys.get(sourceKey)); skipped++; return; }
      let id = /^[\w-]{1,80}$/.test(String(raw.id || '')) && !existingIds.has(String(raw.id)) ? String(raw.id) : uid();
      while (existingIds.has(id)) id = uid();
      existingIds.add(id); idMap.set(String(raw.id), id);
    });
    const additions = [];
    const freshnessMap = { '万年老题': '必考话题', '当季新题': '本季新题', '上季保留题': '保留话题', '老题沿用': '保留话题' };
    data.questions.forEach((raw, index) => {
      const sourceKey = String(raw.sourceKey || '').trim().slice(0, 240);
      if (existingKeys.has(sourceKey)) return;
      const title = String(raw.title || '').trim().slice(0, 12000);
      const part = Number(raw.part);
      if (!title || ![1, 2, 3].includes(part)) throw new Error('题库第 ' + (index + 1) + ' 项内容不完整');
      const parent = raw.p2Id ? idMap.get(String(raw.p2Id)) : null;
      if (part === 3 && raw.p2Id && !parent) throw new Error('题库中的 Part 3 缺少父题');
      const freshness = freshnessMap[String(raw.freshness || '').trim()] || String(raw.freshness || '').trim().slice(0, 40);
      additions.push({
        id: idMap.get(String(raw.id)),
        language: 'en',
        part,
        title,
        freshness,
        theme: '',                 // 保持我们的分类体系，不注入版块标签
        topic: String(raw.topic || '').trim().slice(0, 200),
        tags: Array.isArray(raw.tags) ? raw.tags.map(t => String(t).trim()).filter(Boolean).slice(0, 30) : [],
        p2Id: part === 3 ? (parent || null) : null,
        sourceKey,
        createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : Date.now(),
        updatedAt: Date.now()
      });
    });
    state.questions = state.questions || [];
    state.questions.push.apply(state.questions, additions);
    save();
    return {
      added: additions.length, skipped,
      parts: additions.reduce((acc, q) => { acc[q.part] = (acc[q.part] || 0) + 1; return acc; }, { 1: 0, 2: 0, 3: 0 })
    };
  }

  /* ---- 用户体系（答案按用户隔离，题库/设置不隔离） ---- */
  function getUsers() { return state.users || (state.users = []); }
  function getCurrentUser() { return state.currentUser; }
  function getUser(code) { return (state.users || []).find(u => u.code === code) || null; }
  function setCurrentUser(code) { if ((state.users || []).some(u => u.code === code)) { state.currentUser = code; save(); } }
  function addUser(code, name, password) {
    code = (code || '').trim();
    if (!code) throw new Error('用户编码不能为空');
    if ((state.users || []).some(u => u.code === code)) throw new Error('该用户编码已存在');
    return Promise.resolve().then(async () => {
      let pwdHash = '';
      if (password) pwdHash = Crypto.available() ? await Crypto.sha256Hex(password) : '';
      const u = { code, name: name || code, pwdHash: pwdHash, createdAt: Date.now() };
      state.users.push(u); save(); return u;
    });
  }
  function deleteUser(code) {
    if (!state.users || state.users.length <= 1) throw new Error('至少保留一个用户');
    if (!state.users.some(u => u.code === code)) return;
    state.users = state.users.filter(u => u.code !== code);
    state.answers = (state.answers || []).filter(a => a.userCode !== code);
    state.notes = (state.notes || []).filter(n => n.userCode !== code);
    if (state.currentUser === code) state.currentUser = state.users[0].code;
    save();
  }

  /* ---- 答案（按 questionId + userCode 隔离；其余数据不隔离） ---- */
  function getAnswer(questionId, userCode) {
    userCode = userCode || state.currentUser;
    return (state.answers || []).find(a => a.questionId === questionId && a.userCode === userCode) || null;
  }
  function emptyMaterials() { return { position: '', experience: '', details: '', vocabulary: '' }; }
  function normalizeMaterials(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    return {
      position: typeof raw.position === 'string' ? raw.position : '',
      experience: typeof raw.experience === 'string' ? raw.experience : '',
      details: typeof raw.details === 'string' ? raw.details : '',
      vocabulary: typeof raw.vocabulary === 'string' ? raw.vocabulary : ''
    };
  }
  function emptyProgress() { return { level: 0, practiceCount: 0, lastPracticedAt: null }; }
  function normalizeProgress(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    return {
      level: Math.max(0, Math.min(3, Number.isFinite(Number(raw.level)) ? Math.round(Number(raw.level)) : 0)),
      practiceCount: Math.max(0, Number.isFinite(Number(raw.practiceCount)) ? Math.round(Number(raw.practiceCount)) : 0),
      lastPracticedAt: Number.isFinite(Number(raw.lastPracticedAt)) && Number(raw.lastPracticedAt) > 0 ? Number(raw.lastPracticedAt) : null
    };
  }
  function saveAnswer(questionId, patch, userCode) {
    userCode = userCode || state.currentUser;
    let a = getAnswer(questionId, userCode);
    if (!a) { a = { questionId, userCode, answer: '', keywords: [], aiGenerated: false, materials: emptyMaterials(), progress: emptyProgress(), updatedAt: Date.now() }; (state.answers = state.answers || []).push(a); }
    if ('answer' in patch) a.answer = patch.answer;
    if ('keywords' in patch) a.keywords = patch.keywords;
    if ('aiGenerated' in patch) a.aiGenerated = patch.aiGenerated;
    if ('materials' in patch && patch.materials != null) a.materials = normalizeMaterials(patch.materials);
    if ('progress' in patch && patch.progress != null) a.progress = normalizeProgress(patch.progress);
    a.updatedAt = Date.now();
    save(); return a;
  }
  function recordPractice(questionId, level, userCode) {
    userCode = userCode || state.currentUser;
    const current = getAnswer(questionId, userCode) || {};
    const progress = normalizeProgress(current.progress);
    progress.level = Math.max(0, Math.min(3, Math.round(Number(level) || 0)));
    progress.practiceCount = (progress.practiceCount || 0) + 1;
    progress.lastPracticedAt = Date.now();
    return saveAnswer(questionId, { progress }, userCode);
  }
  function resetPracticeCount(questionId, userCode) {
    userCode = userCode || state.currentUser;
    return saveAnswer(questionId, { progress: { level: 0, practiceCount: 0 } }, userCode);
  }
  function deleteAnswersForQuestion(questionId) {
    state.answers = (state.answers || []).filter(a => a.questionId !== questionId);
    save();
  }

  /* ---- 笔记（按 questionId + userCode 隔离；逻辑同答案，但非答案，可在学习模式编辑，不发音） ---- */
  function getNote(questionId, userCode) {
    userCode = userCode || state.currentUser;
    return (state.notes || []).find(n => n.questionId === questionId && n.userCode === userCode) || null;
  }
  function saveNote(questionId, patch, userCode) {
    userCode = userCode || state.currentUser;
    let n = getNote(questionId, userCode);
    if (!n) { n = { questionId, userCode, note: '', updatedAt: Date.now() }; (state.notes = state.notes || []).push(n); }
    if ('note' in patch) n.note = patch.note;
    n.updatedAt = Date.now();
    save(); return n;
  }

  /* ---- 导入 / 导出（支持按范围导出、密码加密答案、用户隔离） ---- */
  function stripAnswerFields(q) {
    const { answer, keywords, aiGenerated, category, ...rest } = q;
    if (category && !rest.theme) rest.theme = category;
    return rest;
  }
  // opts: { questions, settings, answers, userCode, password }
  async function exportData(opts) {
    opts = opts || {};
    const payload = {
      app: 'ielts-speaking-corpus', version: 2,
      exportedAt: new Date().toISOString(),
      exportOptions: { questions: !!opts.questions, settings: !!opts.settings, answers: !!opts.answers }
    };
    if (opts.questions) payload.questions = (state.questions || []).map(stripAnswerFields);
    if (opts.settings) payload.settings = JSON.parse(JSON.stringify(state.settings));
    if (opts.answers) {
      const code = opts.userCode || state.currentUser;
      // 合并答案与笔记（同一用户、同一题目），按 questionId 去重；只有答案或只有笔记的题都纳入
      const myAnswers = (state.answers || []).filter(a => a.userCode === code);
      const myNotes = (state.notes || []).filter(n => n.userCode === code);
      const qids = new Set();
      myAnswers.forEach(a => qids.add(a.questionId));
      myNotes.forEach(n => qids.add(n.questionId));
      const items = Array.from(qids).map(qid => {
        const a = myAnswers.find(x => x.questionId === qid) || {};
        const n = myNotes.find(x => x.questionId === qid) || {};
        return { questionId: qid, userCode: code, answer: a.answer || '', keywords: a.keywords || [], aiGenerated: !!a.aiGenerated, materials: normalizeMaterials(a.materials), progress: normalizeProgress(a.progress), note: n.note || '' };
      });
      payload.userCode = code;
      if (opts.password) {
        if (!Crypto.available()) throw new Error('当前环境不支持加密（请通过 localhost/https 访问，或不设置密码）');
        const pwdHash = await Crypto.sha256Hex(opts.password);
        const enc = await Crypto.encryptJSON(items, opts.password);
        payload.answers = { encrypted: true, pwdHash: pwdHash, salt: enc.salt, iv: enc.iv, data: enc.data };
      } else {
        payload.answers = { encrypted: false, items: items };
      }
    }
    return JSON.stringify(payload, null, 2);
  }
  function peekImport(jsonText) {
    const data = JSON.parse(jsonText);
    if (!data || data.app !== 'ielts-speaking-corpus') {
      if (data && Array.isArray(data.questions)) return { format: 'v1', options: { questions: true, settings: true }, encrypted: false, userCode: null };
      throw new Error('文件格式不正确或不是本系统的备份');
    }
    const a = data.answers;
    const encrypted = !!(a && a.encrypted);
    const userCode = (a && a.items && a.items[0] && a.items[0].userCode) || data.userCode || null;
    return { format: 'v2', options: data.exportOptions || {}, encrypted, userCode };
  }
  async function applyImport(jsonText, password) {
    const data = JSON.parse(jsonText);
    if (!data || data.app !== 'ielts-speaking-corpus') { importAll(jsonText); return { format: 'v1' }; }
    const opt = data.exportOptions || {};
    if (opt.questions && Array.isArray(data.questions)) {
      data.questions.forEach(qq => {
        const clean = stripAnswerFields(qq);
        const ex = (state.questions || []).find(q => q.id === clean.id);
        if (ex) Object.assign(ex, clean, { updatedAt: Date.now() });
        else { clean.createdAt = clean.createdAt || Date.now(); clean.updatedAt = Date.now(); state.questions.push(clean); }
      });
    }
    if (opt.settings && data.settings) {
      state.settings = Object.assign(state.settings, data.settings);
      state.settings.ai = Object.assign(DEFAULT_SETTINGS.ai, data.settings.ai || {});
      state.settings.grammar = Object.assign(DEFAULT_SETTINGS.grammar, data.settings.grammar || {});
    }
    if (opt.answers && data.answers) {
      const a = data.answers;
      let items;
      if (a.encrypted) {
        if (!password) throw new Error('该备份已加密，请输入密码');
        if (!Crypto.available()) throw new Error('当前环境不支持解密（请通过 localhost/https 访问）');
        const hash = await Crypto.sha256Hex(password);
        if (hash !== a.pwdHash) throw new Error('密码错误');
        items = await Crypto.decryptJSON({ salt: a.salt, iv: a.iv, data: a.data }, password);
      } else {
        items = a.items || [];
      }
      items.forEach(it => {
        const code = it.userCode || 'default';
        if (!(state.users || []).some(u => u.code === code)) state.users.push({ code, name: code, pwdHash: '', createdAt: Date.now() });
        saveAnswer(it.questionId, { answer: it.answer || '', keywords: it.keywords || [], aiGenerated: !!it.aiGenerated, materials: it.materials, progress: it.progress }, code);
        saveNote(it.questionId, { note: it.note || '' }, code);
      });
      if (data.userCode && (state.users || []).some(u => u.code === data.userCode)) state.currentUser = data.userCode;
    }
    save();
    return { format: 'v2' };
  }

  return {
    get state() { return state; },
    save, getQuestions, getQuestion, addQuestion, updateQuestion,
    deleteQuestion, getP3Of, getSettings, updateSettings,
    getUsers, getCurrentUser, getUser, setCurrentUser, addUser, deleteUser,
    getAnswer, saveAnswer, deleteAnswersForQuestion, recordPractice, resetPracticeCount,
    getNote, saveNote,
    exportData, peekImport, applyImport, exportAll, importAll, importQuestionBank, uid
  };
})();


/* ------------------------- 加密工具（答案加密） ------------------------- */
/* 使用 Web Crypto（AES-GCM + PBKDF2）。密码绝不保存明文，仅存 SHA-256 哈希用于校验。
   加密仅在安全上下文（https/localhost）可用；file:// 下会被降级提示。 */
const Crypto = (function () {
  function subtle() { return (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null; }
  function b64(buf) { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); }
  function unb64(b64) { const s = atob(b64); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  async function sha256Hex(str) {
    const s = subtle(); if (!s) throw new Error('当前环境不支持加密');
    const buf = await s.digest('SHA-256', new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(x => x.toString(16).padStart(2, '0')).join('');
  }
  async function deriveKey(password, salt) {
    const s = subtle();
    const base = await s.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return s.deriveKey({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptJSON(obj, password) {
    const s = subtle(); if (!s) throw new Error('当前环境不支持加密');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const ct = await s.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { encrypted: true, salt: b64(salt.buffer), iv: b64(iv.buffer), data: b64(ct) };
  }
  async function decryptJSON(env, password) {
    const s = subtle();
    if (!s) throw new Error('当前环境不支持解密');
    const key = await deriveKey(password, unb64(env.salt));
    let pt;
    try { pt = await s.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data)); }
    catch (e) { throw new Error('密码错误或数据损坏'); }
    return JSON.parse(new TextDecoder().decode(pt));
  }
  function available() { return !!subtle(); }
  return { sha256Hex, encryptJSON, decryptJSON, available };
})();

/* ------------------------------- TTS 语音 ------------------------------- */
const TTS = (function () {
  let voices = [];
  const supported = !!window.speechSynthesis;
  let currentText = null;     // 当前正在朗读的文本（用于「再次点击停止」判断）
  let speakTimer = null;

  function refresh() {
    if (!supported) return;
    voices = window.speechSynthesis.getVoices() || [];
  }
  if (supported) {
    refresh();
    window.speechSynthesis.onvoiceschanged = refresh;
  }

  function pickVoice(accent) {
    const target = accent === 'en-US' ? 'en-US' : 'en-GB';
    let v = voices.find(x => x.lang === target);
    if (!v) v = voices.find(x => x.lang && x.lang.toLowerCase().startsWith(target.split('-')[0].toLowerCase()));
    return v || null;
  }

  function stop() {
    if (!supported) return;
    if (speakTimer) { clearTimeout(speakTimer); speakTimer = null; }
    try { window.speechSynthesis.cancel(); } catch (e) {}
    currentText = null;
  }

  function speak(text, opts) {
    if (!supported) { alert('当前浏览器不支持语音合成（SpeechSynthesis）。'); return; }
    if (!text || !text.trim()) return;
    stop();
    const u = new SpeechSynthesisUtterance(text);
    const accent = (opts && opts.accent) || Store.getSettings().accent;
    u.lang = accent;
    const v = pickVoice(accent);
    if (v) u.voice = v;
    u.rate = (opts && opts.rate) || Store.getSettings().rate || 0.95;
    currentText = text;
    u.onend = () => { currentText = null; if (opts && opts.onend) opts.onend(); };
    u.onerror = () => { currentText = null; if (opts && opts.onend) opts.onend(); };
    // Chrome 在 cancel() 后立即 speak() 经常不发声，延迟一拍修复
    speakTimer = setTimeout(() => {
      if (currentText === text && supported) {
        try { window.speechSynthesis.speak(u); } catch (e) {}
      }
    }, 60);
  }

  function isSpeaking() { return supported && !!currentText && window.speechSynthesis.speaking; }
  function activeText() { return currentText; }
  function isSupported() { return supported; }

  return { speak, stop, isSpeaking, activeText, isSupported, refresh };
})();


/* -------------------------------- AI 模块 ------------------------------- */
/* 兼容 OpenAI / 任意 OpenAI 兼容接口（如本地 Ollama、vLLM、第三方转发）。 */
const AI = (function () {
  async function chat(messages) {
    const s = Store.getSettings().ai;
    if (!s.apiKey) throw new Error('尚未配置 API Key，请到「设置」中填写。');
    const url = s.baseUrl.replace(/\/+$/, '') + '/chat/completions';
    const body = { model: s.model || 'gpt-4o-mini', messages, stream: false, temperature: 0.7 };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + s.apiKey },
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      let msg = 'AI 请求失败 (HTTP ' + res.status + ')';
      try { const e = await res.json(); if (e.error && e.error.message) msg = e.error.message; } catch (_) {}
      throw new Error(msg);
    }
    const data = await res.json();
    return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '').trim();
  }

  // 把个人素材拼成可读文本，供 AI 作为"不可违背的事实"使用
  function materialText(materials) {
    const m = (materials && typeof materials === 'object') ? materials : {};
    const lines = [
      ['My position / direct answer', m.position],
      ['My real experience or example', m.experience],
      ['Details and feelings I want to mention', m.details],
      ['Words or phrases I want to practise', m.vocabulary]
    ].filter(p => p[1] && String(p[1]).trim()).map(p => '- ' + p[0] + ': ' + String(p[1]).trim());
    return lines.join('\n');
  }
  // 根据问题生成答案；context 可为用户已有草稿；materials 为个人素材
  async function generateAnswer(question, context, materials) {
    const st = Store.getSettings();
    const s = st.ai;
    const base = s.presetPrompt || 'You are an IELTS speaking coach.';
    const targetBand = (st.profile && st.profile.targetBand) || 7.5;
    const sys = base + '\n\nYou are an expert IELTS speaking coach. Help the student turn their own real ideas into a natural answer. Keep the answer personal, coherent and easy to speak. Do not invent specific personal facts that the student did not provide. Aim for an IELTS Band ' + targetBand + ' level answer.';
    let user = 'Question (IELTS Speaking Part ' + question.part + '):\n' + question.title + '\n';
    if (context && context.trim()) user += '\nMy draft / notes:\n' + context + '\n';
    const mat = materialText(materials);
    if (mat) user += '\nMy own materials (use these facts; do not contradict or replace them):\n' + mat + '\n';
    user += '\nPlease provide a complete sample answer.';
    return chat([{ role: 'system', content: sys }, { role: 'user', content: user }]);
  }

  // 微调：基于已有答案提出修改要求
  async function refineAnswer(question, currentAnswer, instruction) {
    const s = Store.getSettings().ai;
    const sys = s.presetPrompt || 'You are an IELTS speaking coach.';
    const user =
      'Question (Part ' + question.part + '): ' + question.title + '\n' +
      'Current answer:\n' + currentAnswer + '\n\n' +
      'Instruction for revision:\n' + instruction + '\n\n' +
      'Please return the revised answer only.';
    return chat([{ role: 'system', content: sys }, { role: 'user', content: user }]);
  }

  return { chat, generateAnswer, refineAnswer };
})();


/* ------------------------------ 语法检测 -------------------------------- */
/* 在线使用 LanguageTool 公共接口；离线时提示不可用（预留本地规则扩展点）。 */
const Grammar = (function () {
  const ENDPOINT = 'https://api.languagetool.org/v2/check';

  async function check(text, lang) {
    const params = new URLSearchParams();
    params.append('text', text);
    params.append('language', lang || 'en-US');
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    if (!res.ok) throw new Error('语法检测服务暂不可用（需要联网）。');
    const data = await res.json();
    return data.matches || [];
  }

  // 离线降级：极简本地规则（占位，可后续扩展）
  function checkOffline(text) {
    const issues = [];
    if (/\s{2,}/.test(text)) issues.push({ message: '存在多余空格', context: { text: '' } });
    if (/[A-Za-z]?[a-z]+ [a-z]+ [a-z]+\./.test(text)) { /* placeholder */ }
    return issues;
  }

  return { check, checkOffline };
})();
