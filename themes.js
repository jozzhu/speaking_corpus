/* Theme registry. Add a token set with Themes.register() and optional scoped CSS. */
const Themes = (() => {
  const registry = new Map();
  const shared = { '--green': '#248a3d', '--orange': '#a94e00', '--red': '#c62838', '--radius-sm': '12px', '--radius-md': '20px', '--radius-lg': '28px', '--radius-xl': '36px' };
  function register(theme) {
    if (!theme || !/^[a-z][a-z0-9-]*$/.test(theme.id) || !theme.name) throw new Error('Invalid theme');
    Object.entries(theme.tokens || {}).forEach(([key, value]) => {
      if (!/^--[a-z0-9-]+$/.test(key) || /[{};<>]/.test(value)) throw new Error('Invalid theme token');
    });
    registry.set(theme.id, Object.freeze({ ...theme, tokens: Object.freeze({ ...theme.tokens }) }));
  }
  register({ id: 'glass', name: '澄光玻璃', label: 'GLASS STUDIO', description: '通透、轻盈，熟悉的学习工作室。', source: '', swatches: ['#f5f5f7', '#0071e3', '#7657ff'], tokens: {
    '--page': '#f5f5f7', '--page-deep': '#ececf0', '--surface': 'rgba(255,255,255,.86)', '--surface-solid': '#ffffff', '--surface-soft': 'rgba(255,255,255,.65)', '--ink': '#1d1d1f', '--ink-soft': '#424245', '--muted': '#6e6e73', '--muted-light': '#777780', '--line': 'rgba(0,0,0,.08)', '--line-strong': 'rgba(0,0,0,.15)', '--blue': '#0071e3', '--blue-dark': '#0062c3', '--blue-soft': '#e8f2ff', '--violet': '#7657ff', '--hero-bg': 'linear-gradient(135deg,#101726,#15233f 60%,#282144)', '--hero-ink': '#f0f5ff', '--hero-muted': '#b8c6de', '--control': 'rgba(0,0,0,.045)', '--hover': 'rgba(0,0,0,.08)', '--topbar': 'rgba(250,250,252,.88)', '--body-bg': 'radial-gradient(ellipse at 0% 0%,#e5efff,transparent 48%),linear-gradient(180deg,#fafafa,#f1f1f4)', '--shadow-sm': '0 5px 24px rgba(0,0,0,.04)', '--shadow-md': '0 12px 38px rgba(0,0,0,.08)', '--shadow-lg': '0 22px 70px rgba(0,0,0,.16)', '--kw-bg': '#fff1ae', '--kw-ink': '#6b4f00'
  }});
  register({ id: 'notion', name: '纸间专注', label: 'PAPER & INK', description: '暖白纸面、克制边框，把注意力留给内容。', source: 'https://www.stylekit.top/zh/styles/notion-style', swatches: ['#f7f6f3', '#37352f', '#2eaadc'], tokens: {
    '--page': '#f7f6f3', '--page-deep': '#efedea', '--surface': '#ffffff', '--surface-solid': '#ffffff', '--surface-soft': '#f7f6f3', '--ink': '#37352f', '--ink-soft': '#504e48', '--muted': '#75716a', '--muted-light': '#79766e', '--line': '#e9e7e4', '--line-strong': '#d6d3cc', '--blue': '#167da5', '--blue-dark': '#126482', '--blue-soft': '#eaf5fa', '--violet': '#7763a8', '--hero-bg': '#efedea', '--hero-ink': '#37352f', '--hero-muted': '#68655d', '--control': '#f1f0ed', '--hover': '#e8e6e1', '--topbar': '#f7f6f3', '--body-bg': '#f7f6f3', '--radius-sm': '4px', '--radius-md': '4px', '--radius-lg': '4px', '--radius-xl': '4px', '--shadow-sm': 'none', '--shadow-md': 'none', '--shadow-lg': '0 8px 24px rgba(15,15,15,.12)', '--kw-bg': '#f4e8bb', '--kw-ink': '#705400'
  }});
  register({ id: 'organic', name: '林间慢读', label: 'GROW AT YOUR PACE', description: '奶油纸色、鼠尾草绿，温和而从容地积累。', source: 'https://www.stylekit.top/zh/styles/natural-organic', swatches: ['#faf7f2', '#4a7c59', '#c67b5c'], tokens: {
    '--page': '#faf7f2', '--page-deep': '#eee7db', '--surface': '#fffdf8', '--surface-solid': '#fffdf8', '--surface-soft': '#f1eddf', '--ink': '#2e3c32', '--ink-soft': '#4d594b', '--muted': '#697361', '--muted-light': '#71776a', '--line': '#e4e3d6', '--line-strong': '#cbd1be', '--blue': '#3f6b4c', '--blue-dark': '#2f513a', '--blue-soft': '#e7eee0', '--violet': '#9c674c', '--hero-bg': 'linear-gradient(110deg,#e4ead8,#f1eadb)', '--hero-ink': '#2e4532', '--hero-muted': '#5a6a50', '--control': '#efeee5', '--hover': '#e4e7d9', '--topbar': '#faf7f2', '--body-bg': 'linear-gradient(135deg,#faf7f2,#f2f1e5)', '--radius-sm': '14px', '--radius-md': '24px', '--radius-lg': '30px', '--radius-xl': '52px', '--shadow-sm': '0 4px 16px rgba(60,75,44,.04)', '--shadow-md': '0 10px 32px rgba(60,75,44,.08)', '--shadow-lg': '0 20px 50px rgba(60,75,44,.15)', '--kw-bg': '#efe4b5', '--kw-ink': '#64501c'
  }});
  register({ id: 'dark', name: '静夜书房', label: 'AFTER HOURS', description: '深石板灰、柔和层次，适合夜晚的专注时段。', source: 'https://www.stylekit.top/zh/styles/dark-mode', swatches: ['#0f172a', '#1e293b', '#60a5fa'], tokens: {
    '--page': '#0f172a', '--page-deep': '#0c1324', '--surface': '#1e293b', '--surface-solid': '#1e293b', '--surface-soft': '#172237', '--ink': '#e2e8f0', '--ink-soft': '#cbd5e1', '--muted': '#a7b5c9', '--muted-light': '#94a3b8', '--line': 'rgba(255,255,255,.09)', '--line-strong': '#475569', '--blue': '#60a5fa', '--blue-dark': '#93c5fd', '--blue-soft': '#223b59', '--violet': '#b6a2f5', '--green': '#86d9a6', '--orange': '#f9bb65', '--red': '#fba0aa', '--hero-bg': 'radial-gradient(ellipse at 90% 0%,#243a59,transparent),#172237', '--hero-ink': '#e2e8f0', '--hero-muted': '#a7b5c9', '--control': '#29374c', '--hover': '#334155', '--topbar': '#0f172a', '--body-bg': '#0f172a', '--radius-sm': '8px', '--radius-md': '12px', '--radius-lg': '16px', '--radius-xl': '20px', '--shadow-sm': 'none', '--shadow-md': '0 8px 30px rgba(0,0,0,.2)', '--shadow-lg': '0 20px 60px rgba(0,0,0,.45)', '--kw-bg': '#4c4125', '--kw-ink': '#f5d77d'
  }});
  let active = '';
  function apply(id) {
    const theme = registry.get(id) || registry.get('glass');
    if (active === theme.id) return theme;
    const root = document.documentElement;
    const tokens = { ...shared, ...theme.tokens };
    root.dataset.theme = theme.id;
    root.style.colorScheme = theme.id === 'dark' ? 'dark' : 'light';
    // Clear previous optional tokens, then apply a full theme.
    if (active) Object.keys({ ...shared, ...registry.get(active).tokens }).forEach(key => root.style.removeProperty(key));
    Object.entries(tokens).forEach(([key, value]) => root.style.setProperty(key, value));
    active = theme.id;
    return theme;
  }
  function sync() {
    const appearance = Store.getSettings().appearance || {};
    apply(appearance.theme);
    document.documentElement.classList.toggle('quiet-motion', !!appearance.reducedMotion);
  }
  sync();
  return { register, list: () => Array.from(registry.values()), apply, sync, get: id => registry.get(id) };
})();
