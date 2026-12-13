/* Discovery belongs to this browser. Never changes question/answer JSON. */
const TrialPortal=(()=>{
 const key='ielts_speaking_discovery_v1';let state={completed:[],unlocked:false},notice;
 try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved&&Array.isArray(saved.completed))state={completed:saved.completed.filter(x=>typeof x==='string'),unlocked:saved.unlocked===true};}catch{}
 const unlocked=()=>state.unlocked;
 function save(){try{localStorage.setItem(key,JSON.stringify(state));}catch{}}
 function notify(){
  notice?.remove();notice=document.createElement('aside');notice.className='portal-discovered';notice.setAttribute('role','status');notice.innerHTML='<i>✧</i><div><small>你读到了最后一页</small><b>主题好像多了些什么……</b><span>去「设置 · 主题与外观」看看。</span></div><button type="button" aria-label="关闭提示">×</button>';notice.querySelector('button').onclick=()=>notice.remove();document.body.appendChild(notice);setTimeout(()=>notice?.remove(),12000);
 }
 function manual(host){
  if(!host||state.unlocked)return;
  const chapters=[...host.querySelectorAll('details')],opened=new Set();
  chapters.forEach((chapter,i)=>{
   const id=chapter.querySelector('summary').textContent.trim();
   chapter.addEventListener('toggle',()=>{
    if(state.unlocked)return;
    if(chapter.open){opened.add(id);return;}
    if(!opened.has(id))return;
    opened.delete(id);if(!state.completed.includes(id)){state.completed.push(id);save();}
    if(chapters.every(c=>state.completed.includes(c.querySelector('summary').textContent.trim()))){state.unlocked=true;save();document.documentElement.classList.add('portal-unlocked');notify();document.dispatchEvent(new CustomEvent('trial-portal-unlocked'));}
   });
  });
 }
 const groups=[
  {key:'voyage',name:'次元来信',note:'星轨指令、晴日冒险与樱色花笺',ids:['anime','pokemon','shoujo']},
  {key:'teyvat',name:'提瓦特巡礼',note:'群星旅途与七国风物',ids:['genshin','mondstadt','liyue','inazuma','sumeru','fontaine','natlan','snezhnaya']},
  {key:'dream',name:'异梦实验室',note:'腐化、骨骼、异梦与不可能空间',ids:['decay','scorn','saya','paradox']},
  {key:'warp',name:'亚空间与王座',note:'四道混沌回响，一道黄金圣光',ids:['khorne','tzeentch','nurgle','slaanesh','emperor']}
 ];
 function category(){return '<section class="portal-categories" aria-label="隐藏主题分类"><div class="portal-category-title"><span>'+(unlocked()?'异界档案馆':'封存展区')+'</span><small>'+(unlocked()?'20 个世界已经显影':'有些页面，尚未被翻开')+'</small></div><div class="portal-category-grid">'+groups.map((g,i)=>'<button type="button" class="portal-category '+(unlocked()?'':'portal-locked')+'" '+(unlocked()?'data-portal-group="'+g.key+'"':'disabled aria-label="尚未解锁的隐藏分类"')+'><canvas width="12" height="7" data-portal-mosaic="'+g.ids[0]+'" aria-hidden="true"></canvas><span class="portal-category-copy"><i>'+(unlocked()?'0'+(i+1):'🔒')+'</i><b>'+(unlocked()?g.name:'未知展区 · '+String(i+1).padStart(2,'0'))+'</b><small>'+(unlocked()?g.note:'尚未显影 / LOCKED')+'</small></span></button>').join('')+'</div></section>';}
 function lockedCard(theme){const n=TrialThemes.items.findIndex(t=>t.id===theme.id)+1;return '<button type="button" disabled class="theme-card portal-locked-card" aria-label="尚未解锁的主题"><canvas width="10" height="6" data-portal-mosaic="'+theme.id.replace('trial-','')+'" aria-hidden="true"></canvas><b>🔒 未知主题 '+String(n).padStart(2,'0')+'</b><span class="theme-description">封存中 · 尚未显影</span><span class="theme-check">不可选择</span></button>';}
 function sync(){
  document.documentElement.classList.toggle('portal-unlocked',unlocked());
  document.querySelectorAll('[data-portal-mosaic]').forEach(canvas=>{if(canvas.dataset.painted)return;canvas.dataset.painted='1';if(unlocked()&&canvas.closest('.portal-category')){canvas.width=480;canvas.height=240;}const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;for(let y=0;y<h;y++)for(let x=0;x<w;x++){ctx.fillStyle=['#716f85','#4d596f','#a38c80','#5d827b','#b29a7c'][(x*7+y*3+x*y)%5];ctx.fillRect(x,y,1,1);}const img=new Image();img.onload=()=>ctx.drawImage(img,0,0,w,h);img.src='assets/theme-art/'+canvas.dataset.portalMosaic+'-hero.webp';});
  const section=document.querySelector('.settings-category[data-category="appearance"] .theme-section');
  if(section&&unlocked()&&!section.querySelector('.portal-entry')){const entry=document.createElement('a');entry.className='portal-entry';entry.href='gallery.html';entry.innerHTML='<span>✧</span><span><small>THE HIDDEN COLLECTION</small><b>进入展馆 ↗</b></span>';section.prepend(entry);}
  document.querySelectorAll('[data-portal-group]').forEach(button=>{if(button.dataset.bound)return;button.dataset.bound='1';button.onclick=()=>{const g=groups.find(g=>g.key===button.dataset.portalGroup);document.querySelectorAll('#themeCatalog [data-theme-choice]').forEach(card=>{card.hidden=!g.ids.includes(card.dataset.themeChoice.replace('trial-',''));});const count=document.querySelector('#themeCatalogCount');if(count)count.textContent=g.name+' · '+g.ids.length+' 套主题';document.querySelector('#themeCatalog')?.scrollIntoView({block:'start',behavior:'smooth'});};});
 }
 return {unlocked,manual,category,lockedCard,sync,groups};
})();
