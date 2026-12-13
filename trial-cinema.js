/* Image-led scenes, bounded canvas atmospheres, and the impossible-room exhibit. */
const TrialCinema=(()=>{
 let canvas,ctx,hero,current='',frame=0,last=0,clock=0,visible=true,observer,particles=[],pulse=0,mx=0,my=0,stage,stageFrame=0,stageLast=0,stageClock=0,focusBefore,ritualTimer;
 const quiet=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const liquids=new Set(['fontaine','decay','nurgle']),petals=new Set(['shoujo','inazuma','saya']);
 function images(){document.querySelectorAll('.cinema-image:not([data-bound])').forEach(img=>{img.dataset.bound='1';const done=()=>{img.closest('.cinema-art').classList.add(img.naturalWidth?'image-ready':'image-failed');};img.addEventListener('load',done);img.addEventListener('error',done);if(img.complete)done();});}
 function resize(){if(!canvas||!hero)return;const r=hero.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);canvas.dataset.w=r.width;canvas.dataset.h=r.height;}
 function seed(){particles=Array.from({length:innerWidth<700?25:45},(_,i)=>({x:Math.random(),y:Math.random(),s:1.2+Math.random()*3.8,v:.025+Math.random()*.045,phase:Math.random()*Math.PI*2,i}));}
 function draw(now){
  frame=0;if(!canvas?.isConnected||!visible||document.hidden||quiet())return;
  if(last&&now-last<32){frame=requestAnimationFrame(draw);return;}
  const dt=last?Math.min(.04,(now-last)/1000):.016;last=now;clock+=dt;pulse=Math.max(0,pulse-dt*.65);
  const w=Number(canvas.dataset.w),h=Number(canvas.dataset.h),key=current.replace('trial-',''),profile=TrialAtelier.profiles.find(p=>p.id===current);ctx.clearRect(0,0,w,h);
  const color=profile?.a||'#b6e2ee';
  particles.forEach(p=>{
   p.y+=(petals.has(key)?1:-1)*p.v*dt*.4;if(p.y>1.05)p.y=-.05;if(p.y<-.05)p.y=1.05;
   const x=(p.x*w+Math.sin(clock*.45+p.phase)*17+mx*12),y=p.y*h+my*8,size=p.s*(1+pulse);
   ctx.save();ctx.translate(x,y);ctx.globalAlpha=.12+(.5+.5*Math.sin(clock+p.phase))*.38;ctx.strokeStyle=color;ctx.fillStyle=p.i%3===0?(profile?.b||color):color;ctx.lineWidth=1;
   if(liquids.has(key)){ctx.beginPath();ctx.arc(0,0,size*2.5,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(-size*.65,-size*.75,size*.75,Math.PI,Math.PI*1.7);ctx.stroke();}
   else if(petals.has(key)||['mondstadt','sumeru'].includes(key)){ctx.rotate(Math.sin(clock*.6+p.phase)*1.1);ctx.beginPath();ctx.ellipse(0,0,size*1.8,size*.7,.7,0,Math.PI*2);ctx.fill();}
   else if(key==='snezhnaya'){ctx.beginPath();for(let a=0;a<3;a++){ctx.rotate(Math.PI/3);ctx.moveTo(-size*1.6,0);ctx.lineTo(size*1.6,0);}ctx.stroke();}
   else if(['anime','tzeentch','paradox'].includes(key)){ctx.rotate(clock*.15+p.phase);ctx.strokeRect(-size,-size,size*2,size*2);if(p.i%5===0){ctx.beginPath();ctx.moveTo(-size*3,0);ctx.lineTo(size*3,0);ctx.stroke();}}
   else if(key==='liyue'){ctx.shadowColor=color;ctx.shadowBlur=8;ctx.fillRect(-size,-size*1.4,size*2,size*2.8);}
   else {ctx.shadowColor=color;ctx.shadowBlur=7;ctx.beginPath();ctx.ellipse(0,0,size*.7,size*(key==='khorne'||key==='natlan'?2:.7),.3,0,Math.PI*2);ctx.fill();}
   ctx.restore();
  });
  frame=requestAnimationFrame(draw);
 }
 function start(){if(!frame&&visible&&!document.hidden&&!quiet()){last=0;frame=requestAnimationFrame(draw);}}
 function clean(){cancelAnimationFrame(frame);frame=0;observer?.disconnect();canvas?.remove();canvas=null;hero=null;particles=[];}
 function sync(){
  images();const next=document.querySelector('.library-view>.library-hero'),id=document.documentElement.dataset.theme;
  if(stage&&(id!=='trial-paradox'||!next))closeStage();
  if(!TrialThemes.has(id)||!next){clean();return;}
  if(next!==hero){clean();hero=next;current=id;canvas=document.createElement('canvas');canvas.className='cinema-atmosphere';canvas.setAttribute('aria-hidden','true');hero.appendChild(canvas);ctx=canvas.getContext('2d');resize();seed();visible=true;observer=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible)start();else{cancelAnimationFrame(frame);frame=0;}},{threshold:0});observer.observe(hero);start();}
  const trigger=hero.querySelector('[data-atelier-hero]');if(trigger&&id==='trial-paradox'){trigger.querySelector('span').innerHTML='步入不可能回廊<small>进入沉浸展项 · Esc 退出</small>';}
  const old=hero.querySelector('[data-horror-motion]');if(old){old.closest('.horror-motion-tools').hidden=true;}
 }
 function ritual(){
  if(!hero||quiet())return;clearTimeout(ritualTimer);hero.querySelector('.cinema-sigil')?.remove();
  const p=TrialAtelier.profiles.find(p=>p.id===current),sigil=document.createElement('div');sigil.className='cinema-sigil sigil-'+p.material;sigil.setAttribute('aria-hidden','true');
  sigil.innerHTML='<div class="sigil-outline"><i></i><i></i><i></i></div><div class="sigil-mark">'+hero.querySelector('.atelier-hero-trigger svg').outerHTML+'</div><span>'+p.message+'</span>';
  hero.appendChild(sigil);ritualTimer=setTimeout(()=>sigil.remove(),2300);
 }
 function closeStage(){if(!stage)return;cancelAnimationFrame(stageFrame);stageFrame=0;stage.remove();stage=null;TrialAtelier.clear();document.documentElement.classList.remove('cinema-in-exhibit');focusBefore?.focus();}
 function openStage(){
  if(stage)return;focusBefore=document.activeElement;stage=document.createElement('div');stage.className='impossible-exhibit';stage.setAttribute('role','dialog');stage.setAttribute('aria-modal','true');stage.setAttribute('aria-label','不可能回廊沉浸展项');
  stage.innerHTML='<div class="impossible-room"><div class="impossible-echo echo-left"></div><div class="impossible-echo echo-right"></div><div class="impossible-picture"></div><div class="impossible-tunnel">'+Array.from({length:9},(_,i)=>'<i style="--i:'+i+'"></i>').join('')+'</div><div class="impossible-orb"></div><div class="impossible-vignette"></div></div><header class="impossible-controls"><span><small>EXHIBIT XV / THE IMPOSSIBLE</small><b>上与下，只是一种约定。</b></span><button type="button" data-exhibit-close>退出回廊 <kbd>Esc</kbd></button></header><footer class="impossible-caption"><span>坐标正在重写</span><i></i><span>THERE IS NO SINGLE VANISHING POINT</span></footer>';
  document.body.appendChild(stage);document.documentElement.classList.add('cinema-in-exhibit');stage.querySelector('[data-exhibit-close]').onclick=closeStage;stage.querySelector('button').focus();stageClock=0;stageLast=0;
  function tick(now){stageFrame=0;if(!stage||document.hidden||quiet())return;stageClock+=stageLast?Math.min(.04,(now-stageLast)/1000):0;stageLast=now;
   const t=stageClock,room=stage.querySelector('.impossible-room');room.style.setProperty('--room-roll',(Math.sin(t*.23)*2.8)+'deg');room.style.setProperty('--room-yaw',(Math.sin(t*.31)*3.5)+'deg');room.style.setProperty('--room-scale',String(1.07+Math.sin(t*.37)*.035));room.style.setProperty('--room-shift',(Math.sin(t*.29)*1.7)+'%');
   stageFrame=requestAnimationFrame(tick);
  }
  if(!quiet())stageFrame=requestAnimationFrame(tick);
 }
 document.addEventListener('pointermove',e=>{if(!hero||quiet())return;const r=hero.getBoundingClientRect();mx=Math.max(-1,Math.min(1,(e.clientX-r.left)/r.width*2-1));my=Math.max(-1,Math.min(1,(e.clientY-r.top)/r.height*2-1));hero.style.setProperty('--camera-x',mx+'');hero.style.setProperty('--camera-y',my+'');},{passive:true});
 document.addEventListener('click',e=>{const b=e.target instanceof Element&&e.target.closest('[data-atelier-hero]');if(!b)return;pulse=1.5;if(b.dataset.atelierHero==='trial-paradox')openStage();else ritual();},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.querySelector('.cinema-sigil')?.remove();clearTimeout(ritualTimer);}if(!stage)return;if(e.key==='Escape'){e.stopPropagation();closeStage();}if(e.key==='Tab'){e.preventDefault();stage.querySelector('button').focus();}},true);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancelAnimationFrame(frame);frame=0;closeStage();}else start();});
 addEventListener('resize',resize);
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{cancelAnimationFrame(frame);frame=0;if(canvas)ctx.clearRect(0,0,canvas.width,canvas.height);closeStage();start();});
 function exhibition(){
  const grid=document.querySelector('.showroom-grid');if(!grid||grid.querySelectorAll('.showroom-card').length!==20)return;
  document.documentElement.classList.add('cinema-showroom');
  const nav=document.createElement('nav');nav.className='cinema-gallery-nav';nav.setAttribute('aria-label','展馆分类');nav.innerHTML='<div><button type="button" data-exhibit-group="all" aria-pressed="true">全部藏品 <small>20</small></button>'+TrialPortal.groups.map(g=>'<button type="button" data-exhibit-group="'+g.key+'" aria-pressed="false">'+g.name+' <small>'+g.ids.length+'</small></button>').join('')+'</div><a href="index.html">返回学习界面 ↗</a>';grid.before(nav);
  nav.querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
   nav.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
   const group=TrialPortal.groups.find(g=>g.key===button.dataset.exhibitGroup);
   grid.querySelectorAll('.atelier-gallery-frame').forEach(frame=>{const id=new URL(frame.querySelector('.showroom-card').href).searchParams.get('theme').replace('trial-','');frame.hidden=group?!group.ids.includes(id):false;});
  }));
 }
 document.addEventListener('DOMContentLoaded',()=>{images();sync();exhibition();});
 return {sync,openStage,closeStage};
})();
