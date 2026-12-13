/* Accessible themed single-select adapter. Original controls retain values and change handlers. */
const SelectMenus = (() => {
  let active=null, serial=0, observer;
  const controls=new WeakMap();
  function close(focus=false) {
    if(!active)return;
    const {menu,button}=active; active=null;menu.remove();button.setAttribute('aria-expanded','false');
    if(focus&&button.isConnected)button.focus();
  }
  function enhance(scope=document) {
    scope.querySelectorAll('select:not([multiple]):not(#themeQuick)').forEach(select=>{
      if(controls.has(select))return;
      const wrapper=document.createElement('span');wrapper.className='select-control';
      select.parentNode.insertBefore(wrapper,select);wrapper.appendChild(select);
      const button=document.createElement('button');button.type='button';button.className='select-trigger';
      button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
      select.classList.add('select-native');select.tabIndex=-1;select.setAttribute('aria-hidden','true');
      wrapper.appendChild(button);controls.set(select,button);
      const sync=()=>{
        button.textContent=select.selectedOptions[0]?.textContent||'请选择';button.disabled=select.disabled;
        const label=select.getAttribute('aria-label')||[...(select.labels||[])].map(el=>[...el.childNodes].filter(n=>n!==wrapper).map(n=>n.textContent).join('')).join(' ').trim()||select.id||'选择选项';
        button.setAttribute('aria-label',label+'：'+button.textContent);
      };
      sync();select.addEventListener('change',sync);
      new MutationObserver(sync).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','selected','label']});
      button.addEventListener('click',e=>{e.preventDefault();if(active?.button===button)close();else open(select,button);});
      button.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();open(select,button,e.key);}});
    });
  }
  function open(select,button,key) {
    close();const menu=document.createElement('div');menu.className='select-menu';menu.id='select-menu-'+(++serial);
    menu.setAttribute('role','listbox');menu.setAttribute('aria-label',button.getAttribute('aria-label'));button.setAttribute('aria-controls',menu.id);
    const options=[...select.options];let group;
    options.forEach((option,index)=>{
      if(option.hidden)return;
      if(option.parentElement.tagName==='OPTGROUP'&&group!==option.parentElement){group=option.parentElement;const heading=document.createElement('div');heading.className='select-group';heading.textContent=group.label;menu.appendChild(heading);}
      const item=document.createElement('button');item.type='button';item.className='select-option';item.id=menu.id+'-'+index;
      item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.selected));item.textContent=option.textContent;
      item.disabled=option.disabled||option.parentElement.disabled;item.dataset.index=index;item.tabIndex=-1;
      item.addEventListener('click',()=>{select.selectedIndex=index;close(true);select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));});
      menu.appendChild(item);
    });
    // Keep a modal's menu inside its focus boundary; other menus portal to body to escape cards.
    (button.closest('.modal-overlay')||document.body).appendChild(menu);active={menu,button};button.setAttribute('aria-expanded','true');
    const rect=button.getBoundingClientRect(), width=Math.min(innerWidth-20,Math.max(rect.width,190));
    menu.style.width=width+'px';menu.style.left=Math.max(10,Math.min(rect.left,innerWidth-width-10))+'px';
    const below=innerHeight-rect.bottom-12,above=rect.top-12,up=below<180&&above>below;
    menu.style.maxHeight=Math.max(70,Math.min(320,up?above:below))+'px';
    if(up)menu.style.bottom=(innerHeight-rect.top+6)+'px';else menu.style.top=(rect.bottom+6)+'px';
    const enabled=[...menu.querySelectorAll('button:not(:disabled)')];
    const initial=key==='Home'?enabled[0]:key==='End'?enabled.at(-1):enabled.find(el=>el.getAttribute('aria-selected')==='true')||enabled[0];
    initial?.focus({preventScroll:true});initial?.scrollIntoView({block:'nearest'});Appearance.panel(menu);
    let typed='',timer;
    menu.addEventListener('keydown',e=>{
      const index=enabled.indexOf(document.activeElement);let next;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return;}
      if(e.key==='Tab'){close(true);return;}
      if(e.key==='ArrowDown')next=enabled[(index+1)%enabled.length];
      else if(e.key==='ArrowUp')next=enabled[(index-1+enabled.length)%enabled.length];
      else if(e.key==='Home')next=enabled[0];else if(e.key==='End')next=enabled.at(-1);
      else if(e.key.length===1&&e.key!==' '){typed+=e.key.toLocaleLowerCase();clearTimeout(timer);timer=setTimeout(()=>typed='',600);next=enabled.find(el=>el.textContent.toLocaleLowerCase().startsWith(typed));}
      if(next){e.preventDefault();next.focus();next.scrollIntoView({block:'nearest'});}
    });
  }
  document.addEventListener('pointerdown',e=>{if(active&&!active.menu.contains(e.target)&&!active.button.contains(e.target))close();},true);
  window.addEventListener('resize',()=>close());
  document.addEventListener('scroll',e=>{if(active&&!active.menu.contains(e.target))close();},true);
  function refresh(){close();enhance();if(!observer){observer=new MutationObserver(()=>{if(active&&!active.button.isConnected)close();enhance();});observer.observe(document.getElementById('app'),{childList:true,subtree:true});}}
  return {refresh,enhance,close};
})();

const RangeControls = (() => {
  const bound=new WeakMap();
  function refresh(scope=document) {
    scope.querySelectorAll('input[type="range"]').forEach(input=>{
      if(bound.has(input)){bound.get(input)();return;}
      const shell=document.createElement('span');shell.className='range-control';
      input.parentNode.insertBefore(shell,input);shell.appendChild(input);
      const output=document.createElement('output');output.className='range-value';shell.appendChild(output);
      if(!input.id)input.id='range-'+Math.random().toString(36).slice(2);output.htmlFor=input.id;
      const context=input.closest('label')||input.parentElement.parentElement;
      if(!input.getAttribute('aria-label'))input.setAttribute('aria-label',context.querySelector('label')?.textContent||context.firstChild?.textContent?.trim()||'调整数值');
      const update=()=>{
        const min=Number(input.min)||0,max=Number(input.max)||100,value=Number(input.value),percent=(value-min)/(max-min)*100;
        input.style.setProperty('--range-progress',percent+'%');
        output.textContent=input.id==='mouseIntensity'?Math.round(value*100)+'%':input.id==='motionSpeed'?value.toFixed(1)+'×':input.id==='rateRange'?value.toFixed(2)+'×':input.dataset.layoutKey==='height'?value+'px':value+'%';
        input.setAttribute('aria-valuetext',output.textContent);
      };
      input.addEventListener('input',update);input.addEventListener('change',update);update();
      bound.set(input,update);
    });
  }
  return {refresh};
})();
