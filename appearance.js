/* Local pointer and motion presets, inspired by StyleKit. No remote runtime. */
const Appearance = (() => {
  const presets = [
    ['neo-brutalist','新野兽派','磁吸反馈 · 硬边弹动 · 区域光标','magnet'],
    ['glassmorphism','玻璃拟态','柔光跟随 · 玻璃聚光 · 层次视差','aura'],
    ['editorial','杂志编辑','墨点轨迹 · 标题轻移 · 下划线','ink'],
    ['cyberpunk-neon','赛博朋克霓虹','RGB 光标 · 扫描线 · 霓虹轨迹','rgb'],
    ['neumorphism','新拟态','柔和按钮 · 轻压反馈 · 环境光','soft'],
    ['bauhaus','包豪斯','几何指针 · 磁吸按钮 · 装饰倾斜','geometry'],
    ['art-deco','装饰艺术','金色镜像光晕 · 金粉轨迹','gold'],
    ['vaporwave','蒸汽波','粉色扫描线 · 复古轨迹','vapor'],
    ['liquid-glass','液态玻璃','透明光圈 · 背景透镜 · 涟漪','lens'],
    ['claymorphism','黏土拟态','圆润光标 · 弹性按钮 · 柔软挤压','clay'],
    ['brutalist-web','粗野网页','红色光圈 · 波纹 · 链接反馈','ripple'],
    ['anti-design','反设计','彩色碎片 · 荧光轨迹 · 几何光标','confetti'],
    ['constructivism','构成主义','旋转徽记 · 几何碎片','emblem'],
    ['swiss-poster','瑞士海报','精细十字 · 透视网格 · 轻倾斜','grid'],
    ['comic-style','漫画风','放射速度线 · 网点轨迹 · 弹性反馈','comic'],
    ['collage-art','拼贴艺术','纸片视差 · 纸面光标 · 层叠阴影','paper'],
    ['acid-graphics','酸性图形','液态光斑 · 色彩分离 · 扫描线','acid']
  ].map(([id,name,description,kind])=>({id,name,description,kind}));
  const choices = {
    themeMotion:[['fade','柔和淡入'],['wipe','圆形展开'],['slide','轻移切换'],['zoom','缩放过渡'],['none','关闭']],
    pageMotion:[['rise','轻轻上浮'],['fade','淡入'],['slide','侧向滑入'],['zoom','微缩放'],['none','关闭']],
    panelMotion:[['unfold','向下展开'],['fade','淡入'],['spring','弹性展开'],['slide','侧向出现'],['none','关闭']],
    buttonMotion:[['soft','柔和按压'],['lift','轻抬'],['spring','弹性'],['glow','柔光'],['none','关闭']]
  };
  let root, cursor, halo, mirror, frame=0, latest, currentSurface=null, lastParticle=0, initialized=false;
    const protectedSelector = 'input,textarea,select,[contenteditable],.answer-doc,.note-content,.markdown-body,.answer-edit,.layout-popover,.select-menu,.select-trigger';
  function preferences() { return Store.getSettings().appearance || {}; }
  function quiet() { return !!preferences().reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function preset() {
    const p = preferences(), theme = Themes.get(p.theme);
    const recommended = {glass:'glassmorphism',notion:'collage-art',organic:'neumorphism',dark:'art-deco'};
    return p.mouseStyle === 'off' ? null : presets.find(n=>n.id === (p.mouseStyle && p.mouseStyle !== 'auto' ? p.mouseStyle : recommended[p.theme] || (theme && theme.pointer ? (presets.find(n=>n.kind===theme.pointer)||presets[1]).id : '') || (theme && presets.some(n=>n.id===theme.id)?theme.id:theme && theme.family==='paper'?'collage-art':theme && theme.family==='technical'?'swiss-poster':'glassmorphism'))) || presets[1];
  }
  function ensure() {
    if (initialized) return;
    initialized=true;
    root=document.createElement('div'); root.className='pointer-effects'; root.setAttribute('aria-hidden','true');
    root.innerHTML='<i class="pointer-halo"></i><i class="pointer-mirror"></i><i class="pointer-cursor"></i>';
    document.body.appendChild(root); cursor=root.querySelector('.pointer-cursor'); halo=root.querySelector('.pointer-halo'); mirror=root.querySelector('.pointer-mirror');
    document.addEventListener('pointermove',move,{passive:true});
    document.addEventListener('pointerout', e=>{if(!e.relatedTarget) root.classList.remove('pointer-visible');},{passive:true});
    document.addEventListener('pointerdown',e=>{
      const effect=preset(); if (!effect || quiet() || e.pointerType==='touch' || e.target.closest(protectedSelector)) return;
      if (['ripple','lens','comic','confetti'].includes(effect.kind)) particle(e.clientX,e.clientY,effect.kind,true);
    },{passive:true});
    document.addEventListener('visibilitychange',()=>{if(document.hidden) {root.classList.remove('pointer-visible');cancelAnimationFrame(frame);frame=0;resetSurface();}});
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',sync);
  }
  function resetSurface() {
    if (!currentSurface) return;
    ['--effect-x','--effect-y','--tilt-x','--tilt-y','--shift-x','--shift-y'].forEach(k=>currentSurface.style.removeProperty(k));
    currentSurface.classList.remove('pointer-surface'); currentSurface=null;
  }
  function move(event) {
    if (quiet() || !preset() || event.pointerType==='touch' || !matchMedia('(hover:hover) and (pointer:fine)').matches) {root.classList.remove('pointer-visible');resetSurface();return;}
    latest={x:event.clientX,y:event.clientY,target:event.target};
    if (!frame) frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0; if(!latest || document.hidden) return;
    const effect=preset(); if(!effect || quiet()) return;
    const {x,y,target}=latest;
    if (target.closest(protectedSelector)) {root.classList.remove('pointer-visible');resetSurface();return;}
    root.dataset.kind=effect.kind; root.classList.add('pointer-visible');
    cursor.style.transform=`translate3d(${x}px,${y}px,0)`;
    halo.style.transform=`translate3d(${x}px,${y}px,0)`;
    mirror.style.transform=`translate3d(${innerWidth-x}px,${y}px,0)`;
    const surface=target.closest('.library-hero,.theme-card,.card,.folder-head,button:not(:disabled)');
    if(surface!==currentSurface) {resetSurface();currentSurface=surface;}
    if(surface) {
      const rect=surface.getBoundingClientRect(), nx=(x-rect.left)/rect.width-.5, ny=(y-rect.top)/rect.height-.5;
      surface.classList.add('pointer-surface'); surface.style.setProperty('--effect-x',x-rect.left+'px');surface.style.setProperty('--effect-y',y-rect.top+'px');
      surface.style.setProperty('--tilt-x',(-ny*5)+'deg');surface.style.setProperty('--tilt-y',(nx*5)+'deg');
      surface.style.setProperty('--shift-x',nx*7+'px');surface.style.setProperty('--shift-y',ny*5+'px');
    }
    if(now-lastParticle>65 && preferences().mouseStyle && preferences().mouseStyle!=='auto' && ['ink','rgb','gold','vapor','ripple','confetti','emblem','comic','acid'].includes(effect.kind)) {particle(x,y,effect.kind);lastParticle=now;}
  }
  function particle(x,y,kind,clicked=false) {
    if(root.querySelectorAll('.pointer-particle').length>=18) return;
    const el=document.createElement('i');el.className='pointer-particle particle-'+kind+(clicked?' clicked':'');el.style.left=x+'px';el.style.top=y+'px';el.style.setProperty('--particle-rotate',Math.round(Math.random()*180)+'deg');
    root.appendChild(el);setTimeout(()=>el.remove(),750);
  }
  function sync() {
    ensure(); const p=preferences(), effect=preset();
    document.documentElement.dataset.mouseStyle = quiet()?'off':effect?effect.kind:'off';
    Object.keys(choices).forEach(key=>document.documentElement.dataset[key]=quiet()?'none':p[key]||choices[key][0][0]);
    document.documentElement.style.setProperty('--effect-strength',String(Math.max(.15,Math.min(1,Number(p.mouseIntensity)||.55))));
    const speed=Math.max(.5,Math.min(2,Number(p.motionSpeed)||1));
    document.documentElement.style.setProperty('--motion-factor',String(1/speed));
    document.documentElement.style.setProperty('--motion-ui-time',Math.round(420/speed)+'ms');
    document.documentElement.style.setProperty('--motion-button-time',Math.round(240/speed)+'ms');
    if(quiet()||!effect) {root.classList.remove('pointer-visible');root.querySelectorAll('.pointer-particle').forEach(el=>el.remove());resetSurface();}
  }
  function animate(element, kind, type) {
    if(!element || quiet() || kind==='none') return;
    const pairs={fade:[{opacity:.15},{opacity:1}],rise:[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],slide:[{opacity:.2,transform:'translateX(14px)'},{opacity:1,transform:'none'}],zoom:[{opacity:.3,transform:'scale(.975)'},{opacity:1,transform:'none'}],wipe:[{clipPath:'circle(0% at 85% 0%)'},{clipPath:'circle(150% at 85% 0%)'}],unfold:[{opacity:0,transform:'translateY(-8px) scaleY(.96)'},{opacity:1,transform:'none'}],spring:[{opacity:0,transform:'scale(.94)'},{opacity:1,transform:'scale(1.015)',offset:.75},{opacity:1,transform:'none'}]};
    element.animate(pairs[kind]||pairs.fade,{duration:(type==='theme'?1100:480)/Math.max(.5,Math.min(2,Number(preferences().motionSpeed)||1)),easing:type==='theme'?'cubic-bezier(.25,.1,.25,1)':'cubic-bezier(.22,1,.36,1)'});
  }
  function changeTheme(id,render) {
    Store.updateSettings({appearance:{theme:id}}); render(); sync();animate(document.querySelector('#app'),preferences().themeMotion||'fade','theme');
  }
  function refresh(viewChanged) {
    sync(); if(viewChanged) animate(document.querySelector('.view'),preferences().pageMotion||'rise','page');
    document.querySelectorAll('.folder .cards,.layout-popover').forEach(el=>animate(el,preferences().panelMotion||'unfold','panel'));
  }
  function panel(element) { animate(element, preferences().panelMotion||'unfold','panel'); }
  return {presets,choices,sync,refresh,changeTheme,panel,quiet};
})();
