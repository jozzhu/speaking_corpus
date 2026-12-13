/* Whole-page scenery for the hidden collection. Decorative DOM never owns user data. */
const ThemeWorld = (() => {
  let world, theme = '', pointerFrame = 0;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const falling = new Set(['ribbon', 'lacquer', 'dream', 'frost']);
  const rising = new Set(['porcelain', 'slime', 'cauldron', 'volcanic', 'brass']);
  function sync() {
    const id = document.documentElement.dataset.theme;
    const profile = TrialAtelier.profiles.find(p => p.id === id);
    if (!profile) {
      world?.remove(); world = null; theme = '';
      cancelAnimationFrame(pointerFrame); pointerFrame = 0;
      return;
    }
    if (theme === id && world?.isConnected) return;
    world?.remove(); theme = id;
    world = document.createElement('div');
    world.className = 'theme-world'; world.dataset.world = profile.material;
    world.setAttribute('aria-hidden', 'true');
    world.style.cssText = `--world-a:${profile.a};--world-b:${profile.b};--fx-cut:var(--page)`;
    const flow = falling.has(profile.material) ? 'fall' : rising.has(profile.material) ? 'rise' : 'wander';
    world.dataset.flow = flow;
    world.innerHTML = '<div class="world-aurora"><i></i><i></i></div><div class="world-seal">' + TrialAtelier.svg(profile.motifs[0]) + '</div><div class="world-orbit"><i></i><i></i><i></i></div><div class="world-drifters">' +
      Array.from({length: 32}, (_, i) => {
        const edge = i % 4 === 0, size = edge ? 35 + (i * 17) % 55 : 10 + (i * 13) % 22;
        return `<span class="world-lane" style="--x:${(i * 37 + 7) % 100}%;--y:${(i * 23 + 5) % 100}%;--size:${size}px;--duration:${18 + (i * 7) % 24}s;--delay:-${(i * 13) % 38}s;--drift:${(i % 2 ? 1 : -1) * (45 + i * 4)}px;--turn:${(i % 2 ? 1 : -1) * (90 + i * 7)}deg;--alpha:${edge ? '.26' : '.42'};color:${i % 2 ? profile.a : profile.b}"><i>${TrialAtelier.svg(profile.motifs[i % profile.motifs.length])}</i></span>`;
      }).join('') + '</div><div class="world-border border-north"></div><div class="world-border border-south"></div>';
    document.body.appendChild(world);
    world.classList.toggle('world-asleep', document.hidden);
  }
  document.addEventListener('pointermove', e => {
    if (!world || quiet.matches || document.hidden || pointerFrame) return;
    const x = (e.clientX / innerWidth - .5) * 16, y = (e.clientY / innerHeight - .5) * 12;
    pointerFrame = requestAnimationFrame(() => {
      pointerFrame = 0;
      world?.style.setProperty('--world-x', x + 'px'); world?.style.setProperty('--world-y', y + 'px');
    });
  }, {passive: true});
  document.addEventListener('visibilitychange', () => world?.classList.toggle('world-asleep', document.hidden));
  document.addEventListener('DOMContentLoaded', sync);
  return {sync};
})();
