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
    appearance: { theme: 'glass', reducedMotion: false },
    rate: 0.95,               // 语速
    language: 'en',           // 默认学习语言（可扩展）
    ai: {
      enabled: false,
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini',
      identities: [],
      partPrompts: {},
      presetPrompt:
        'You are an expert IELTS speaking examiner and coach. ' +
        'Given an IELTS speaking question, provide a natural, fluent sample answer ' +
        'that would score Band {targetBand}. ' +
        'Stick mainly to senior high and CET-4 vocabulary with occasional proper advanced expressions. ' +
        'For Part 2, aim for ~2 minutes of speech; for Part 1/3, keep it natural and concise. ' +
        'Return only the answer text, no extra commentary.'
    },
    grammar: { enabled: true },
    folderMode: 'collapse-all',   // 题库文件夹默认状态：'expand-all' | 'collapse-all' | 'first-only'
    autoBackup: { enabled: false, intervalMin: 5, lastAt: null }, // 自动备份到本机文件夹（File System Access API）
    profile: { targetBand: 7.5 }, // 目标分数（用于素材区提示等）
    tts: { source: 'auto' } // 语音来源（Chrome 版仅 speechSynthesis）
  };

  const copy = value => JSON.parse(JSON.stringify(value));
  function parseJSON(text) {
    return JSON.parse(text, (key, value) => ['__proto__', 'constructor', 'prototype'].includes(key) ? undefined : value);
  }
  function mergeSettings(current, patch) {
    if (patch != null && (typeof patch !== 'object' || Array.isArray(patch))) throw new Error('设置必须是对象');
    ['ai', 'grammar', 'autoBackup', 'profile', 'tts', 'appearance'].forEach(key => { if (patch && patch[key] != null && (typeof patch[key] !== 'object' || Array.isArray(patch[key]))) throw new Error('设置字段 ' + key + ' 必须是对象'); });
    const result = Object.assign({}, copy(DEFAULT_SETTINGS), current || {}, patch || {});
    ['ai', 'grammar', 'autoBackup', 'profile', 'tts', 'appearance'].forEach(key => {
      result[key] = Object.assign({}, DEFAULT_SETTINGS[key] || {}, (current || {})[key] || {}, (patch || {})[key] || {});
    });
    result.rate = Math.max(.5, Math.min(2, Number(result.rate) || .95));
    result.profile.targetBand = Math.max(5, Math.min(9, Number(result.profile.targetBand) || 7.5));
    result.autoBackup.intervalMin = Math.max(1, Math.min(120, Number(result.autoBackup.intervalMin) || 5));
    if (!Array.isArray(result.ai.identities)) throw new Error('AI 通用模块必须是数组');
    if (!result.ai.partPrompts || typeof result.ai.partPrompts !== 'object' || Array.isArray(result.ai.partPrompts)) throw new Error('AI Part 模板格式不正确');
    let promptCount = 0;
    function validateNode(node, depth, ids) {
      if (!node || typeof node !== 'object' || Array.isArray(node) || typeof node.id !== 'string' || !node.id || ids.has(node.id)) throw new Error('AI 提示词节点缺少唯一编号');
      if (depth > 20 || ++promptCount > 500) throw new Error('AI 提示词最多 20 层、500 个节点');
      ids.add(node.id);
      ['name', 'match', 'prompt', 'rule'].forEach(key => { if (node[key] != null && typeof node[key] !== 'string') throw new Error('AI 提示词内容必须是文本'); });
      if (node.children != null && !Array.isArray(node.children)) throw new Error('AI 子级分支必须是数组');
      (node.children || []).forEach(child => validateNode(child, depth + 1, ids));
    }
    result.ai.identities.forEach(node => validateNode(node, 1, new Set()));
    Object.keys(result.ai.partPrompts).forEach(part => validateNode(result.ai.partPrompts[part], 1, new Set()));
    return result;
  }
  function normalizeQuestion(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.title !== 'string' || ![1, 2, 3].includes(Number(raw.part)))
      throw new Error('题目格式不正确：每道题须有 title 文本和 Part 1 / 2 / 3');
    const q = Object.assign({}, raw);
    q.id = q.id == null || q.id === '' ? uid() : String(q.id);
    q.part = Number(q.part);
    q.title = q.title.trim();
    if (!q.title) throw new Error('题目内容不能为空');
    q.tags = Array.isArray(q.tags) ? q.tags.filter(v => typeof v === 'string') : [];
    q.theme = typeof q.theme === 'string' ? q.theme : typeof q.category === 'string' ? q.category : '';
    ['topic', 'freshness', 'language'].forEach(k => { q[k] = typeof q[k] === 'string' ? q[k] : ''; });
    if (q.p2Id != null) q.p2Id = String(q.p2Id);
    return q;
  }
  function normalizeState(raw) {
    if (!raw || !Array.isArray(raw.questions)) throw new Error('文件缺少 questions 题库数组');
    const data = Object.assign({ version: 2, answers: [], notes: [], users: [] }, raw);
    data.settings = mergeSettings(null, data.settings);
    data.questions = data.questions.map(normalizeQuestion);
    if (!Array.isArray(data.answers) || !Array.isArray(data.notes) || !Array.isArray(data.users)) throw new Error('答案、笔记和用户必须是数组');
    data.users = data.users.filter(u => u && typeof u.code === 'string' && u.code).map(u => Object.assign({}, u, { name: String(u.name || u.code), pwdHash: String(u.pwdHash || '') }));
    if (!data.users.length) data.users.push({ code: 'default', name: '默认用户', pwdHash: '', createdAt: Date.now() });
    const defaultCode = data.users[0].code;
    data.questions.forEach(q => {
      if ((q.answer || (q.keywords || []).length || q.note) && !data.answers.some(a => a.questionId === q.id && (a.userCode || defaultCode) === defaultCode))
        data.answers.push({ questionId: q.id, userCode: defaultCode, answer: q.answer || '', keywords: q.keywords || [], aiGenerated: !!q.aiGenerated, materials: q.materials, progress: q.progress });
      if (q.note && !data.notes.some(n => n.questionId === q.id && (n.userCode || defaultCode) === defaultCode))
        data.notes.push({ questionId: q.id, userCode: defaultCode, note: String(q.note) });
      delete q.answer; delete q.keywords; delete q.aiGenerated; delete q.note; delete q.category;
    });
    const ensureUser = code => { if (!data.users.some(u => u.code === code)) data.users.push({ code, name: code, pwdHash: '', createdAt: Date.now() }); };
    data.answers = data.answers.map(a => {
      if (!a || a.questionId == null || (a.answer != null && typeof a.answer !== 'string') || (a.keywords != null && !Array.isArray(a.keywords))) throw new Error('答案记录格式不正确');
      const userCode = String(a.userCode || defaultCode); ensureUser(userCode);
      return Object.assign({}, a, { questionId: String(a.questionId), userCode, answer: a.answer || '', keywords: (a.keywords || []).filter(k => typeof k === 'string' && k.trim()), materials: normalizeMaterials(a.materials), progress: normalizeProgress(a.progress) });
    });
    data.notes = data.notes.map(n => {
      if (!n || n.questionId == null || (n.note != null && typeof n.note !== 'string')) throw new Error('笔记记录格式不正确');
      const userCode = String(n.userCode || defaultCode); ensureUser(userCode);
      return Object.assign({}, n, { questionId: String(n.questionId), userCode, note: n.note || '' });
    });
    data.currentUser = data.users.some(u => u.code === data.currentUser) ? data.currentUser : defaultCode;
    return data;
  }
  let storageError = '';
  let loadBlocked = false;
  let state = load();
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizeState(parseJSON(raw));
    } catch (e) { storageError = '本地数据读取失败，原始数据已保留。请先导出恢复文件，再导入有效备份。'; loadBlocked = true; console.error('[Store] load failed', e); }
    return normalizeState({ version: 2, questions: [] });
  }
  function persist(next) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); storageError = ''; }
    catch (e) {
      storageError = '保存失败：本地空间不足或存储不可用。请立即导出数据备份。';
      window.dispatchEvent(new CustomEvent('corpus-storage-error', { detail: storageError }));
      throw new Error(storageError);
    }
  }
  function save() {
    if (loadBlocked) throw new Error(storageError);
    persist(state);
  }
  function commit(next) { persist(next); state = next; loadBlocked = false; }

  function uid() { return 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---- 题库 CRUD ---- */
  function getQuestions() { return state.questions; }
  let lookupCache = {};
  function indexRows(key, identity) {
    const rows = state[key];
    let cache = lookupCache[key];
    if (!cache || cache.rows !== rows || cache.length !== rows.length) {
      cache = { rows, length: rows.length, index: new Map(rows.map(row => [identity(row), row])) };
      lookupCache[key] = cache;
    }
    return cache.index;
  }
  function getQuestion(id) { return indexRows('questions', q => q.id).get(id) || null; }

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
    state.questions = state.questions.filter(q => !removed.has(q.id));
    state.questions.forEach(q => { if (Array.isArray(q.p3Ids)) q.p3Ids = q.p3Ids.filter(id => !removed.has(id)); });
    // 级联删除这些题在所有用户下的答案与笔记（答案/笔记按 questionId 关联，删除题目须一并清理）
    state.answers = (state.answers || []).filter(a => !removed.has(a.questionId));
    state.notes = (state.notes || []).filter(n => !removed.has(n.questionId));
    save();
  }

  function getP3Of(p2Id) { return state.questions.filter(q => q.p2Id === p2Id); }

  /* ---- 设置 ---- */
  function getSettings() { return state.settings; }
  function updateSettings(patch) {
    state.settings = mergeSettings(state.settings, patch);
    save();
  }

  /* ---- 导入 / 导出 ---- */
  function exportAll() { return JSON.stringify(state, null, 2); }
  function mergeImported(incoming, includeSettings) {
    const next = copy(state);
    ['questions', 'users', 'answers', 'notes'].forEach(key => {
      const rows = incoming[key] || [];
      const identity = row => key === 'questions' ? row.id : key === 'users' ? row.code : row.userCode + '\u0000' + row.questionId;
      const index = new Map(next[key].map(row => [identity(row), row]));
      rows.forEach(row => {
        const old = index.get(identity(row));
        if (old) Object.assign(old, row); else { next[key].push(row); index.set(identity(row), row); }
      });
    });
    if (includeSettings) next.settings = mergeSettings(next.settings, incoming.settings);
    if (incoming.currentUser && next.users.some(u => u.code === incoming.currentUser)) next.currentUser = incoming.currentUser;
    return next;
  }
  function importAll(json) {
    const data = parseJSON(json);
    const incoming = normalizeState(data);
    incoming.settings = data.settings || {};
    commit(mergeImported(incoming, !!data.settings));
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
    return indexRows('answers', a => a.userCode + '\u0000' + a.questionId).get(userCode + '\u0000' + questionId) || null;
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
    return indexRows('notes', n => n.userCode + '\u0000' + n.questionId).get(userCode + '\u0000' + questionId) || null;
  }
  function saveNote(questionId, patch, userCode) {
    userCode = userCode || state.currentUser;
    let n = getNote(questionId, userCode);
    if (!n) { n = { questionId, userCode, note: '', updatedAt: Date.now() }; (state.notes = state.notes || []).push(n); }
    if ('note' in patch) n.note = patch.note;
    n.updatedAt = Date.now();
    save(); return n;
  }

  /* ---- 导入 / 导出（支持按范围导出、整包密码加密、用户隔离；兼容旧版答案加密） ---- */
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
      const answerMap = new Map(myAnswers.map(a => [a.questionId, a]));
      const noteMap = new Map(myNotes.map(n => [n.questionId, n]));
      const items = Array.from(qids).map(qid => {
        const a = answerMap.get(qid) || {};
        const n = noteMap.get(qid) || {};
        return { questionId: qid, userCode: code, answer: a.answer || '', keywords: a.keywords || [], aiGenerated: !!a.aiGenerated, materials: normalizeMaterials(a.materials), progress: normalizeProgress(a.progress), note: n.note || '' };
      });
      payload.userCode = code;
      payload.users = getUsers().filter(u => u.code === code).map(u => ({ code: u.code, name: u.name, createdAt: u.createdAt }));
      payload.answers = { encrypted: false, items };
    }
    if (opts.password) {
      if (!Crypto.available()) throw new Error('当前环境不支持加密（请通过 localhost/https 访问，或不设置密码）');
      const encrypted = await Crypto.encryptJSON(payload, opts.password);
      return JSON.stringify({ app: 'ielts-speaking-corpus', version: 3, encrypted: true, encryption: 'AES-GCM-PBKDF2-SHA256', salt: encrypted.salt, iv: encrypted.iv, data: encrypted.data }, null, 2);
    }
    return JSON.stringify(payload, null, 2);
  }
  function importOptions(data) {
    return Object.assign({ questions: Array.isArray(data.questions), settings: !!data.settings, answers: !!data.answers }, data.exportOptions || {});
  }
  function peekImport(jsonText) {
    const data = parseJSON(jsonText);
    if (!data || typeof data !== 'object') throw new Error('文件格式不正确');
    if (data.app !== 'ielts-speaking-corpus') {
      if (Array.isArray(data.questions)) return { format: 'v1', options: { questions: true, settings: !!data.settings, answers: true }, encrypted: false, userCode: data.currentUser || null };
      throw new Error('文件格式不正确或不是本系统的备份');
    }
    if (data.version === 3 && data.encrypted === true) {
      if (typeof data.salt !== 'string' || typeof data.iv !== 'string' || typeof data.data !== 'string') throw new Error('加密备份格式不正确');
      return { format: 'v3', options: {}, encrypted: true, userCode: null };
    }
    if (data.version > 2) throw new Error('此备份来自更新版本，请先更新应用');
    return { format: 'v2', options: importOptions(data), encrypted: !!(data.answers && data.answers.encrypted), userCode: data.userCode || (data.answers && data.answers.items && data.answers.items[0] && data.answers.items[0].userCode) || null };
  }
  async function applyImport(jsonText, password) {
    const info = peekImport(jsonText);
    if (info.format === 'v3') {
      if (!password) throw new Error('该备份已加密，请输入密码');
      const envelope = parseJSON(jsonText);
      let payload;
      try { payload = await Crypto.decryptJSON(envelope, password); } catch (_) { throw new Error('密码错误或备份已损坏'); }
      if (!payload || payload.app !== 'ielts-speaking-corpus' || payload.version !== 2) throw new Error('解密后的备份格式不正确');
      return applyImport(JSON.stringify(payload));
    }
    if (info.format === 'v1') { importAll(jsonText); return { format: 'v1' }; }
    const data = parseJSON(jsonText), opt = info.options;
    // Validate and decrypt the entire payload before touching live state or storage.
    let items = [];
    if (opt.answers && data.answers) {
      const a = data.answers;
      if (a.encrypted) {
        if (!password) throw new Error('该备份已加密，请输入密码');
        if (!Crypto.available()) throw new Error('当前环境不支持解密（请通过 localhost/https 访问）');
        if (a.pwdHash && await Crypto.sha256Hex(password) !== a.pwdHash) throw new Error('密码错误');
        try { items = await Crypto.decryptJSON({ salt: a.salt, iv: a.iv, data: a.data }, password); }
        catch (_) { throw new Error('密码错误或备份已损坏'); }
      } else items = a.items == null ? [] : a.items;
      if (!Array.isArray(items)) throw new Error('备份中的答案必须是数组');
    }
    if (opt.questions && !Array.isArray(data.questions)) throw new Error('备份中的题库必须是数组');
    const incoming = normalizeState({
      version: 2, questions: opt.questions ? data.questions : [],
      settings: opt.settings ? data.settings : {}, users: Array.isArray(data.users) ? data.users : [],
      currentUser: data.userCode,
      answers: items.map(it => {
        if (!it || typeof it !== 'object') throw new Error('答案记录格式不正确');
        return Object.assign({}, it, { userCode: it.userCode || data.userCode || 'default' });
      }),
      notes: items.filter(it => Object.prototype.hasOwnProperty.call(it, 'note')).map(it => ({ questionId: it.questionId, userCode: it.userCode || data.userCode || 'default', note: it.note }))
    });
    incoming.settings = opt.settings ? data.settings || {} : {};
    const providedUsers = Array.isArray(data.users) ? data.users : [];
    incoming.users = incoming.users.map(u => providedUsers.some(known => known.code === u.code) ? u : getUser(u.code) || u);
    if (!data.userCode) incoming.currentUser = state.currentUser;
    commit(mergeImported(incoming, !!opt.settings));
    return { format: 'v2', questions: incoming.questions.length, answers: incoming.answers.length };
  }

  return {
    get state() { return state; },
    getStorageError: () => storageError,
    exportRecovery: () => loadBlocked ? localStorage.getItem(STORAGE_KEY) || exportAll() : exportAll(),
    save, getQuestions, getQuestion, addQuestion, updateQuestion,
    deleteQuestion, getP3Of, getSettings, updateSettings,
    getUsers, getCurrentUser, getUser, setCurrentUser, addUser, deleteUser,
    getAnswer, saveAnswer, deleteAnswersForQuestion, recordPractice, resetPracticeCount,
    getNote, saveNote,
    exportData, peekImport, applyImport, exportAll, importAll, uid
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
  async function chat(messages, config, report) {
    const s = config || Store.getSettings().ai;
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
    if (report) {
      report.calls++;
      if (data.usage) { report.input += Number(data.usage.prompt_tokens) || 0; report.output += Number(data.usage.completion_tokens) || 0; }
      else report.usageMissing = true;
    }
    return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '').trim();
  }

  const routeCache = new Map();
  let lastRun = null;
  function enabledNodes(nodes) { return Array.isArray(nodes) ? nodes.filter(n => n && n.enabled !== false) : []; }
  function routingShape(node) {
    return { id: node.id, name: node.name, match: node.match, rule: node.rule, children: enabledNodes(node.children).map(routingShape) };
  }
  async function resolvePrompt(question, options) {
    const st = JSON.parse(JSON.stringify(Store.getSettings())), config = st.ai;
    const report = { calls: 0, input: 0, output: 0, usageMissing: false, path: [], cached: false };
    let sys = config.presetPrompt || 'You are an expert IELTS speaking coach. Return only the answer.';
    (config.identities || []).filter(n => n.enabled === true).forEach(n => { if (n.prompt) sys += '\n\n' + n.prompt; });
    const root = (config.partPrompts || {})[question.part];
    if (root && root.enabled === true) {
      const key = JSON.stringify([question.part, question.title, config.baseUrl, config.model, routingShape(root)]);
      let ids = routeCache.get(key);
      if (ids) report.cached = true;
      else {
        ids = []; let node = root; let depth = 0;
        while (enabledNodes(node.children).length) {
          if (++depth > 20) throw new Error('提示词层级超过 20 层，请简化配置');
          if (options && options.isCurrent && !options.isCurrent()) throw new Error('已取消');
          const candidates = enabledNodes(node.children);
          const answer = await chat([
            { role: 'system', content: 'Classify the question. Follow the routing rule. Return ONLY the exact id of ONE candidate, or NONE if none matches.\n' + (node.rule || 'Choose the most suitable branch using its matching description.') },
            { role: 'user', content: JSON.stringify({ part: question.part, question: question.title, candidates: candidates.map(n => ({ id: n.id, name: n.name || '', match: n.match || '' })) }) }
          ], config, report);
          const id = answer.trim().replace(/^```(?:\w+)?\s*|\s*```$/g, '').replace(/^"|"$/g, '').trim();
          if (id === 'NONE') break;
          node = candidates.find(n => n.id === id);
          if (!node) throw new Error('AI 返回了无效的分支编号，未继续生成。请重试或完善匹配说明。');
          ids.push(id);
        }
        routeCache.set(key, ids); if (routeCache.size > 100) routeCache.delete(routeCache.keys().next().value);
      }
      let node = root;
      if (node.prompt) sys += '\n\n' + node.prompt;
      for (const id of ids) {
        node = enabledNodes(node.children).find(n => n.id === id);
        if (!node) break;
        report.path.push(node.name || node.id);
        if (node.prompt) sys += '\n\n' + node.prompt;
      }
    }
    sys = sys.replace(/\{targetBand\}/g, String((st.profile || {}).targetBand || 7.5));
    return { sys, config, report };
  }
  async function contextualChat(question, messages, options) {
    const ctx = await resolvePrompt(question, options);
    if (options && options.isCurrent && !options.isCurrent()) throw new Error('已取消');
    const answer = await chat([{ role: 'system', content: ctx.sys }].concat(messages), ctx.config, ctx.report);
    lastRun = ctx.report;
    return answer;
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
  async function generateAnswer(question, context, materials, options) {
    let user = 'Question (IELTS Speaking Part ' + question.part + '):\n' + question.title + '\n';
    if (context && context.trim()) user += '\nMy draft / notes:\n' + context + '\n';
    const mat = materialText(materials);
    if (mat) user += '\nMy own materials (use these facts; do not contradict or replace them):\n' + mat + '\n';
    user += '\nPlease provide a complete sample answer.';
    return contextualChat(question, [{ role: 'user', content: user }], options);
  }

  // 微调：基于已有答案提出修改要求
  async function refineAnswer(question, currentAnswer, instruction) {
    const user =
      'Question (Part ' + question.part + '): ' + question.title + '\n' +
      'Current answer:\n' + currentAnswer + '\n\n' +
      'Instruction for revision:\n' + instruction + '\n\n' +
      'Please return the revised answer only.';
    return contextualChat(question, [{ role: 'user', content: user }]);
  }

  return { chat, generateAnswer, refineAnswer, contextualChat, getLastRun: () => lastRun, clearRouteCache: () => routeCache.clear() };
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
