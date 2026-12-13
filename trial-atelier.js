/* Theme-owned flourishes. Automatic, offline, no settings fields or stored content. */
const TrialAtelier=(()=>{
 const motifs={
  star:'<path d="M16 1 20 12 31 16 20 20 16 31 12 20 1 16 12 12Z"/>',
  spark:'<path d="m17 1-8 16h8l-3 14 12-20h-9Z"/>',
  petal:'<path d="M16 29C-7 13 8-6 16 7 25-6 40 13 16 29Z"/>',
  leaf:'<path d="M4 28Q-1 3 29 3Q31 29 4 28Z"/><path d="M5 27 24 8" fill="none" stroke="var(--fx-cut)" stroke-width="2"/>',
  feather:'<path d="M5 28Q-5 0 29 3Q30 27 5 28Z"/><path d="m5 28 18-17m-8 11-6-6m12 0-5-5" fill="none" stroke="var(--fx-cut)" stroke-width="2"/>',
  bubble:'<circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 13q1-6 7-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="22" cy="23" r="2"/>',
  lantern:'<path d="M9 7h14l4 7-4 12H9L5 14Z"/><path d="M10 4h12M10 29h12M16 27v5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v11m8-11v11" stroke="var(--fx-cut)" stroke-width="1.5"/>',
  snow:'<path d="M16 1v30M3 8l26 16M3 24 29 8M11 4l5 5 5-5M11 28l5-5 5 5M3 13l7-1-1-7M29 19l-7 1 1 7M3 19l7 1-1 7M29 13l-7-1 1-7" fill="none" stroke="currentColor" stroke-width="2"/>',
  bone:'<path d="M9 5q-8-6-8 1-2 6 5 6l14 13q-1 8 6 6 7 0 2-7 5-7-2-7-3 0-4 3L11 9q4-7-2-4Z"/>',
  diamond:'<path d="m16 1 14 15-14 15L2 16Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 5v22M6 16h20" fill="none" stroke="currentColor"/>',
  eye:'<path d="M1 16Q16-3 31 16Q16 35 1 16Z" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="16" cy="16" rx="4" ry="8"/>',
  skull:'<path d="M6 19Q-1 1 16 1T26 19l-4 4v7H10v-7Z"/><path d="M8 12h5v6H8Zm11 0h5v6h-5ZM16 18l-3 5h6Z" fill="var(--fx-cut)"/><path d="M14 25v5m4-5v5" stroke="var(--fx-cut)"/>',
  pearl:'<circle cx="16" cy="16" r="11"/><circle cx="12" cy="12" r="4" fill="#fff" opacity=".6"/>',
  wing:'<path d="M30 27Q18 5 1 4l6 8 12 5L5 13l7 8 10 1-7 3 8 4Z"/>',
  cube:'<path d="m16 2 13 7v14l-13 7-13-7V9Zm0 0v14m13-7-13 7-13-7m13 7v14" fill="none" stroke="currentColor" stroke-width="2"/>',
  ball:'<circle cx="16" cy="16" r="13" fill="currentColor"/><path d="M3 16h26" stroke="var(--fx-cut)" stroke-width="3"/><circle cx="16" cy="16" r="5" fill="var(--fx-cut)"/><circle cx="16" cy="16" r="2.5" fill="#fff"/>'
 };
 // Material, paired colors, particle motifs, signature and interaction copy for every world.
 const rows=[
  ['anime','holo','#91dcff','#b8a1ff',['star','diamond','spark'],'SIGNAL / 01','信号已接入','星轨锁定 · 全息棱片'],
  ['pokemon','toy','#e6b53c','#cf4c46',['ball','spark','star'],'TRAINER / 02','捕获今日灵感','精灵球弹跳 · 电光星星'],
  ['shoujo','ribbon','#d797b6','#ad6896',['petal','pearl','star'],'LETTER / 03','有一封春日来信','樱花散落 · 珍珠封蜡'],
  ['genshin','relic','#b79b5f','#799dbf',['star','diamond','wing'],'ATLAS / 04','星辰回应了你','祈愿星尘 · 秘金菱晶'],
  ['mondstadt','wind','#6eaa86','#b8a56b',['feather','leaf','star'],'ANEMO / 05','让风为你领路','风羽流转 · 蒲公英散开'],
  ['liyue','jade','#bb8d42','#4c8b7b',['lantern','diamond','star'],'GEO / 06','愿灯火长明','霄灯升空 · 碎金玉屑'],
  ['inazuma','lacquer','#a17dc6','#d3a2bd',['petal','spark','star'],'ELECTRO / 07','刹那亦是永恒','鸣樱飘落 · 紫电短弧'],
  ['sumeru','botanic','#74a36b','#b5a251',['leaf','diamond','star'],'DENDRO / 08','新的灵感生根了','叶脉舒展 · 草色微光'],
  ['fontaine','porcelain','#79b5d6','#baa575',['bubble','diamond','star'],'HYDRO / 09','听见水的回响','清透气泡 · 双层水纹'],
  ['natlan','volcanic','#db8550','#4d9e90',['spark','diamond','star'],'PYRO / 10','热烈从此刻开始','熔火碎屑 · 图腾冲击'],
  ['snezhnaya','frost','#b2e7ef','#b3a4df',['snow','diamond','star'],'CRYO / 11','雪中仍有星光','冰晶飞散 · 银蓝霜环'],
  ['decay','slime','#bacc6d','#ba98ad',['bubble','eye','bubble'],'CULTURE / 12','培养皿有了反应','黏液鼓泡 · 异化眼眸'],
  ['scorn','bone','#bca37f','#a57c63',['bone','eye','diamond'],'RELIC / 13','机关正在苏醒','骨屑剥落 · 机关脉冲'],
  ['saya','dream','#ab7a8b','#93b39b',['petal','eye','pearl'],'DREAM / 14','花园轻轻回应','苍白花瓣 · 暗红异眼'],
  ['paradox','fold','#a3d8d4','#b5a6da',['cube','diamond','star'],'SPACE / 15','坐标重新排列','线框折叠 · 透视碎片'],
  ['khorne','brass','#e0ad65','#cf664b',['spark','skull','diamond'],'BRASS / 16','黄铜鸣响','火星迸裂 · 颅骨印记'],
  ['tzeentch','arcane','#8adbdc','#c6a0e1',['eye','feather','star'],'CHANGE / 17','另一条路径出现','羽眼展开 · 奥术星环'],
  ['nurgle','cauldron','#c5ce81','#b29d62',['bubble','bubble','leaf'],'GARDEN / 18','又一颗气泡升起','坩埚冒泡 · 孢子漂游'],
  ['slaanesh','velvet','#e6b6d2','#b9a6dd',['pearl','diamond','petal'],'MIRROR / 19','听见完美的回声','珍珠散落 · 镜面碎光'],
  ['emperor','imperial','#ebce8b','#e4ad6c',['wing','star','spark'],'THRONE / 20','圣光仍在燃烧','黄金羽翼 · 日轮圣印']
 ];
 const profiles=rows.map(([key,material,a,b,motifs,serial,message,caption])=>({id:'trial-'+key,material,a,b,motifs,serial,message,caption}));
 const byId=new Map(profiles.map(p=>[p.id,p]));
 let layer,lastTheme='',lastBurst=0,lastHero=0,escapeTimer;
 const timers=new Set();
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function later(fn,ms){const timer=setTimeout(()=>{timers.delete(timer);fn();},ms);timers.add(timer);}
 function svg(kind){return `<svg viewBox="0 0 32 32" aria-hidden="true">${motifs[kind]||motifs.star}</svg>`;}
 function ensure(){if(layer?.isConnected)return;layer=document.createElement('div');layer.className='atelier-effects';layer.setAttribute('aria-hidden','true');document.body.appendChild(layer);}
 function clear(){if(layer)layer.replaceChildren();timers.forEach(clearTimeout);timers.clear();}
 function play(el,frames,options){const animation=el.animate(frames,options);animation.finished.then(()=>el.remove(),()=>el.remove());later(()=>el.remove(),2200);}
 function burst(id,x,y,hero=false){
  const p=byId.get(id);if(!p||document.hidden||reduced())return;
  const now=performance.now();if(now-lastBurst<85)return;lastBurst=now;ensure();
  if(layer.childElementCount>75)return;
  const colors=[p.a,p.b,'#f0e3ba'],liquid=['slime','cauldron','porcelain'].includes(p.material),count=hero?21:13;
  const ring=document.createElement('span');ring.className='atelier-ring ring-'+p.material;ring.style.cssText=`left:${x}px;top:${y}px;color:${p.a}`;ring.innerHTML=p.material==='arcane'||p.material==='imperial'?'<i></i><i></i><i></i>':'';layer.appendChild(ring);
  play(ring,[{transform:'translate(-50%,-50%) scale(.15)',opacity:.9},{transform:'translate(-50%,-50%) scale(2.4)',opacity:0}],{duration:1100,easing:'cubic-bezier(.16,.7,.25,1)'});
  for(let i=0;i<count;i++){
   const el=document.createElement('i'),angle=(i/count)*Math.PI*2+(Math.random()-.5)*.5,dist=(hero?75:38)+Math.random()*60;
   const dx=liquid?(i-count/2)*9:Math.cos(angle)*dist,dy=liquid?-45-Math.random()*100:Math.sin(angle)*dist-27;
   const size=liquid?12+Math.random()*20:10+Math.random()*14,turn=(Math.random()-.5)*190;
   el.className='atelier-particle fx-'+p.material;el.style.cssText=`left:${x}px;top:${y}px;width:${size}px;height:${size}px;color:${colors[i%3]};--fx-cut:${Themes.get(id)?.tokens['--page']||'#202030'}`;el.innerHTML=svg(p.motifs[i%p.motifs.length]);layer.appendChild(el);
   play(el,[{transform:'translate(-50%,-50%) scale(.25) rotate(0deg)',opacity:0},{transform:`translate(calc(-50% + ${dx*.32}px),calc(-50% + ${dy*.45}px)) scale(1) rotate(${turn*.4}deg)`,opacity:1,offset:.22},{transform:`translate(calc(-50% + ${dx}px),calc(-50% + ${dy+(liquid?-20:45)}px)) scale(${liquid?1.2:.55}) rotate(${turn}deg)`,opacity:0}],{duration:1050+Math.random()*650,easing:'cubic-bezier(.15,.65,.4,1)',delay:i*13});
  }
  if(hero){const tag=document.createElement('span');tag.className='atelier-whisper';tag.textContent=p.message;tag.style.cssText=`left:${Math.min(innerWidth-110,Math.max(110,x))}px;top:${Math.max(50,y-80)}px;color:${p.a}`;layer.appendChild(tag);play(tag,[{opacity:0,transform:'translate(-50%,6px)'},{opacity:1,transform:'translate(-50%,0)',offset:.2},{opacity:0,transform:'translate(-50%,-18px)'}],{duration:1900});}
 }
 function sync(){
  const id=document.documentElement.dataset.theme,p=byId.get(id);if(!p){delete document.documentElement.dataset.atelier;lastTheme='';clear();if(typeof ThemeWorld!=='undefined')ThemeWorld.sync();return;}
  document.documentElement.dataset.atelier=p.material;document.documentElement.style.setProperty('--atelier-a',p.a);document.documentElement.style.setProperty('--atelier-b',p.b);
  const hero=document.querySelector('.library-view>.library-hero');
  if(hero&&!hero.querySelector('.atelier-hero-ornament')){
   const ornaments=document.createElement('div');ornaments.className='atelier-hero-ornament';ornaments.setAttribute('aria-hidden','true');ornaments.innerHTML='<span class="atelier-coordinate">'+p.serial+'</span><span class="atelier-corner corner-one"></span><span class="atelier-corner corner-two"></span><div class="atelier-orbits"><i></i><i></i><i></i></div><div class="atelier-weather">'+Array.from({length:10},(_,i)=>'<i style="--n:'+i+';left:'+(53+(i*13)%45)+'%;top:'+(9+(i*23)%76)+'%;color:'+(i%2?p.a:p.b)+'">'+svg(p.motifs[i%p.motifs.length])+'</i>').join('')+'</div>';hero.appendChild(ornaments);
   const hint=document.createElement('button');hint.type='button';hint.className='atelier-hero-trigger';hint.dataset.atelierHero=id;hint.innerHTML=svg(p.motifs[0])+'<span>'+p.caption+'<small>触碰世界 · 试试点击</small></span><b>✦</b>';hero.appendChild(hint);
  }
  if(lastTheme!==id){lastTheme=id;clear();}
  if(typeof ThemeWorld!=='undefined')ThemeWorld.sync();
 }
 function gallery(){
  document.querySelectorAll('.showroom-card').forEach(card=>{
   const id=new URL(card.href).searchParams.get('theme'),p=byId.get(id);if(!p||card.parentElement.classList.contains('atelier-gallery-frame'))return;
   const frame=document.createElement('div');frame.className='atelier-gallery-frame';frame.dataset.atelier=p.material;frame.style.cssText=card.getAttribute('style')+';--atelier-a:'+p.a+';--atelier-b:'+p.b;card.before(frame);frame.appendChild(card);
   const sample=document.createElement('button');sample.className='atelier-sample';sample.type='button';sample.dataset.atelierPreview=id;sample.setAttribute('aria-label','试玩'+Themes.get(id).name+'的点击特效');sample.innerHTML=svg(p.motifs[0])+'<span>点我试特效</span>';frame.appendChild(sample);
   const note=card.querySelector('.showroom-caption p');if(note)note.textContent=p.caption+'。'+note.textContent;
  });
 }
 document.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target:null;if(!target)return;
  const preview=target.closest('[data-atelier-preview]'),hero=target.closest('[data-atelier-hero]');
  const button=preview||hero||target.closest('button,a,.folder-head,summary,[role="button"]');
  if(!button||button.matches(':disabled,[aria-disabled="true"]')||button.closest('[inert]'))return;
  if(!preview&&!hero&&target.closest('input,textarea,[contenteditable],.answer-doc,.note-content,.markdown-body'))return;
  const id=preview?.dataset.atelierPreview||hero?.dataset.atelierHero||document.documentElement.dataset.theme;if(!byId.has(id))return;
  const r=button.getBoundingClientRect(),x=event.detail?event.clientX:r.left+r.width/2,y=event.detail?event.clientY:r.top+r.height/2;
  burst(id,x,y,!!(preview||hero));
  if(hero&&!reduced()){const art=document.querySelector('.trial-art');if(art){art.classList.remove('atelier-hero-awake');void art.offsetWidth;art.classList.add('atelier-hero-awake');later(()=>art.classList.remove('atelier-hero-awake'),1300);}}
 },true);
 document.addEventListener('pointermove',e=>{
  if(reduced()||performance.now()-lastHero<170)return;
  const h=e.target instanceof Element&&e.target.closest('.library-view>.library-hero');if(!h)return;
  lastHero=performance.now();const r=h.getBoundingClientRect();h.style.setProperty('--atelier-x',((e.clientX-r.left)/r.width*100)+'%');h.style.setProperty('--atelier-y',((e.clientY-r.top)/r.height*100)+'%');
 },{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){clear();document.documentElement.classList.add('atelier-paused');clearTimeout(escapeTimer);escapeTimer=setTimeout(()=>document.documentElement.classList.remove('atelier-paused'),2000);}});
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{clear();});
 document.addEventListener('DOMContentLoaded',()=>{sync();gallery();});
 return {profiles,sync,burst,clear,svg};
})();
