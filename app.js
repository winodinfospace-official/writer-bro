'use strict';
const M=WriterBroModel, $=id=>document.getElementById(id);
const KEY='writerbro-project-v2.1', LEGACY='writerbro-kannada-v2', RECOVERY=KEY+'-recovery';
const pages=$('pages'),list=$('sceneList'),outline=$('outline');
const styleKeys=['font','size','bold','italic','underline','strike','align','color','highlight','spacing','indent','pageBreak'];
let state=M.blank(),view='editor',undo=[],redo=[],editGroup=null,dragId=null,saveTimer=null,layoutTimer=null,composing=false,storageBlocked=false;
const serialize=()=>JSON.stringify(state);
const activeScene=()=>M.find(state,state.active)?.scene||state.scenes[0];
function report(message){$('saveState').textContent=message;}
function write(key,value){try{localStorage.setItem(key,value);return true;}catch(e){report('Local storage unavailable — download .wbs to protect your work');return false;}}
function backup(){return write(RECOVERY,serialize());}
function persist(show=false){clearTimeout(saveTimer);if(storageBlocked){report('Recovery required — download .wbs before replacing saved data');return false;}if(write(KEY,serialize())){report(show?'Saved locally':'Local autosave on');return true;}return false;}
function scheduleSave(){clearTimeout(saveTimer);report('Saving locally…');saveTimer=setTimeout(()=>persist(),250);}
function history(){undo.push(serialize());if(undo.length>100)undo.shift();redo=[];editGroup=null;updateHistory();}
function beginEdit(key){if(editGroup!==key){history();editGroup=key;}}
function updateHistory(){$('undoBtn').disabled=!undo.length;$('redoBtn').disabled=!redo.length;}
function restoreHistory(from,to){if(!from.length)return;to.push(serialize());state=M.normalize(JSON.parse(from.pop()));editGroup=null;render(true);persist();updateHistory();}
function load(){
  try{
    const raw=localStorage.getItem(KEY), legacy=localStorage.getItem(LEGACY);
    if(raw)state=M.normalize(JSON.parse(raw));
    else if(legacy){state=M.normalize(JSON.parse(legacy));backup();persist();}
    else{state=M.blank();state.active=state.scenes[0].heading.id;persist();}
  }catch(e){storageBlocked=true;state=M.blank();state.active=state.scenes[0].heading.id;report('Stored data could not be read — original retained');}
  render();updateHistory();
}
function mutate(fn,focus=true){const old=serialize();if(fn()===false)return;undo.push(old);if(undo.length>100)undo.shift();redo=[];editGroup=null;render(focus);persist();updateHistory();}
function updateStats(){const words=M.flatten(state).reduce((n,b)=>n+(b.text.trim()?b.text.trim().split(/\s+/).length:0),0);const n=pages.children.length;$('stats').textContent=state.scenes.length+' scene'+(state.scenes.length===1?'':'s')+' · '+n+' page'+(n===1?'':'s')+(view==='outline'?' (last layout)':'')+' · '+words+' words';}
function setActive(id){state.active=id;const f=M.find(state,id);document.querySelectorAll('.fmt').forEach(b=>b.classList.toggle('active',b.dataset.type===f?.block.type));const scene=activeScene();document.querySelectorAll('[data-scene-row]').forEach(e=>e.classList.toggle('selected',e.dataset.sceneRow===scene.id));if(document.activeElement!==$('synopsis'))$('synopsis').value=scene.synopsis;if(document.activeElement!==$('intention'))$('intention').value=scene.intention;syncRichbar(f?.block);}
function focusBlock(id,offset){
  const el=Array.from(pages.querySelectorAll('.block')).find(e=>e.dataset.id===id);if(!el)return;
  el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest'});const range=document.createRange();range.selectNodeContents(el);range.collapse(false);
  if(Number.isInteger(offset)){const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let n,left=offset;while(n=walker.nextNode()){if(left<=n.length){range.setStart(n,left);range.collapse(true);break;}left-=n.length;}}
  const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
}
function caretOffset(el){const sel=getSelection();if(!el||!sel?.rangeCount||!el.contains(sel.anchorNode))return null;const r=sel.getRangeAt(0).cloneRange();r.selectNodeContents(el);r.setEnd(sel.anchorNode,sel.anchorOffset);return r.toString().length;}
function makePage(n){const p=document.createElement('section');p.className='page';const b=document.createElement('div');b.className='blocks';const footer=document.createElement('div');footer.className='page-number';footer.textContent=n;p.append(b,footer);pages.append(p);return b;}
function renderPages(focus=false,offset=null){
  if(view!=='editor')return;
  pages.replaceChildren();let container=makePage(1);
  state.scenes.forEach((s,i)=>{
    [s.heading,...s.blocks].forEach(b=>{
      const e=document.createElement('div');e.className='block '+b.type;e.contentEditable='true';e.spellcheck=false;e.dataset.id=b.id;e.dataset.type=b.type;e.setAttribute('role','textbox');e.setAttribute('aria-label',b.type==='scene'?'Scene '+(i+1)+' heading':b.type);e.setAttribute('aria-multiline','true');if(b.type==='scene')e.dataset.sceneNumber=i+1;e.textContent=b.text;
      applyBlockStyle(e,b.style);
      if(b.style?.pageBreak&&container.children.length)container=makePage(pages.children.length+1);
      container.append(e);
      if(container.scrollHeight>983&&container.children.length>1){e.remove();container=makePage(pages.children.length+1);container.append(e);}
      e.addEventListener('focus',()=>setActive(b.id));
      e.addEventListener('blur',()=>{editGroup=null;});
      e.addEventListener('compositionstart',()=>{composing=true;clearTimeout(layoutTimer);});
      e.addEventListener('compositionend',()=>{composing=false;onInput(e,b);});
      e.addEventListener('input',()=>onInput(e,b));
      e.addEventListener('keydown',onKey);
      e.addEventListener('paste',ev=>{ev.preventDefault();const text=ev.clipboardData?.getData('text/plain')||'';document.execCommand('insertText',false,text);});
    });
  });
  if(focus)focusBlock(state.active,offset);
}
function onInput(el,b){
  beginEdit(b.id);b.text=el.innerText.replace(/\u00a0/g,' ');if(b.type==='scene')renderScenes();scheduleSave();updateStats();
  clearTimeout(layoutTimer);
  if(!composing)layoutTimer=setTimeout(()=>{
    if(view!=='editor'||composing)return;
    const current=document.activeElement;const isBlock=current?.classList.contains('block');const off=isBlock?caretOffset(current):null;
    // Reflow only when a page overflows or a later page could now fit content.
    const needs=Array.from(pages.querySelectorAll('.blocks')).some((c,i,a)=>c.children.length>1&&c.scrollHeight>983 || i<a.length-1&&!M.find(state,a[i+1].firstElementChild?.dataset.id)?.block.style?.pageBreak&&c.scrollHeight<=983 && c.getBoundingClientRect().height>=981 && (Array.from(c.children).reduce((n,e)=>n+e.getBoundingClientRect().height+parseFloat(getComputedStyle(e).marginBottom)+parseFloat(getComputedStyle(e).marginTop),0)+ (a[i+1].firstElementChild?.getBoundingClientRect().height||0)<940));
    if(needs&&isBlock){renderPages(true,off);updateStats();}
  },500);
}
function onKey(e){
  if(e.isComposing||composing||e.keyCode===229)return;
  const id=e.currentTarget.dataset.id, f=M.find(state,id);if(!f)return;
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();mutate(()=>M.insert(state,id,M.nextType(f.block.type)));}
  else if(e.key==='Tab'&&!e.ctrlKey&&!e.metaKey){e.preventDefault();if(f.index===-1){mutate(()=>M.insert(state,id,'action'));}else{const types=['action','character','dialogue','parenthetical','transition','scene'];const next=types[(types.indexOf(f.block.type)+(e.shiftKey?types.length-1:1))%types.length];mutate(()=>M.format(state,id,next));}}
  else if(e.key==='Backspace'&&!f.block.text.trim()){e.preventDefault();mutate(()=>M.removeEmpty(state,id));}
}
function button(label,title,callback,disabled=false){const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.disabled=disabled;b.onclick=callback;return b;}
function dragTarget(el,s){
  el.draggable=true;el.addEventListener('dragstart',e=>{if(e.target.closest('textarea,input,button')){e.preventDefault();return;}dragId=s.id;e.dataTransfer.setData('text/plain',s.id);e.dataTransfer.effectAllowed='move';});
  el.addEventListener('dragover',e=>{if(dragId&&dragId!==s.id){e.preventDefault();e.dataTransfer.dropEffect='move';el.classList.add('drag-over');}});
  el.addEventListener('dragleave',()=>el.classList.remove('drag-over'));
  el.addEventListener('dragend',()=>{dragId=null;document.querySelectorAll('.drag-over').forEach(n=>n.classList.remove('drag-over'));});
  el.addEventListener('drop',e=>{e.preventDefault();el.classList.remove('drag-over');const id=dragId;dragId=null;if(id)mutate(()=>M.moveScene(state,id,state.scenes.findIndex(x=>x.id===s.id)),false);});
}
function renderScenes(){
  list.replaceChildren();state.scenes.forEach((s,i)=>{
    const row=document.createElement('div');row.className='scene-row';row.dataset.sceneRow=s.id;row.classList.toggle('selected',s.id===activeScene().id);
    const handle=document.createElement('span');handle.className='drag-handle';handle.textContent='⠿';handle.title='Drag to reorder';
    const select=button('', 'Go to scene '+(i+1),()=>{state.active=s.heading.id;if(view!=='editor')switchView('editor');else{setActive(state.active);focusBlock(state.active);}});select.className='scene-select';const n=document.createElement('strong');n.textContent='SCENE '+(i+1);select.append(n,document.createTextNode(s.heading.text||'(untitled scene)'));
    const tools=document.createElement('div');tools.className='scene-tools';tools.append(button('↑','Move scene '+(i+1)+' up',()=>mutate(()=>M.moveScene(state,s.id,i-1),false),i===0),button('↓','Move scene '+(i+1)+' down',()=>mutate(()=>M.moveScene(state,s.id,i+1),false),i===state.scenes.length-1));
    row.append(handle,select,tools);dragTarget(row,s);list.append(row);
  });
}
function renderOutline(){
  outline.replaceChildren();const heading=document.createElement('h2');heading.textContent='One-Line Order';outline.append(heading);
  state.scenes.forEach((s,i)=>{
    const card=document.createElement('article');card.className='outline-card';card.dataset.sceneRow=s.id;
    const head=document.createElement('header'),title=document.createElement('h3');title.textContent=(i+1)+'. '+(s.heading.text||'(untitled scene)');
    const actions=document.createElement('div');actions.className='outline-actions';actions.append(button('↑','Move outline scene '+(i+1)+' up',()=>mutate(()=>M.moveScene(state,s.id,i-1),false),i===0),button('↓','Move outline scene '+(i+1)+' down',()=>mutate(()=>M.moveScene(state,s.id,i+1),false),i===state.scenes.length-1),button('Write','Write scene '+(i+1),()=>{state.active=s.heading.id;switchView('editor');}));head.append(title,actions);card.append(head);
    for(const [key,label] of [['synopsis','One-line synopsis'],['intention','Scene intention']]){
      const l=document.createElement('label');l.textContent=label;const area=document.createElement('textarea');area.rows=2;area.value=s[key];area.id='outline-'+key+'-'+i;l.htmlFor=area.id;
      area.onfocus=()=>setActive(s.heading.id);area.oninput=()=>{beginEdit(s.id+key);s[key]=area.value;$(key).value=area.value;scheduleSave();};area.onblur=()=>{editGroup=null;};card.append(l,area);
    }dragTarget(card,s);outline.append(card);
  });
}
function render(focus=false){clearTimeout(layoutTimer);$('title').value=state.title;pages.hidden=view!=='editor';outline.hidden=view!=='outline';renderPages(focus);renderScenes();if(view==='outline')renderOutline();setActive(state.active);updateStats();updateHistory();}
function switchView(next){view=next;setFormattingOpen(false);$('formatToggle').hidden=next!=='editor';editGroup=null;$('editorView').setAttribute('aria-pressed',String(next==='editor'));$('outlineView').setAttribute('aria-pressed',String(next==='outline'));render(next==='editor');}
function applyFormat(type){const f=M.find(state,state.active);if(!f)return;if(f.index===-1&&type!=='scene'){mutate(()=>M.insert(state,f.block.id,type));}else mutate(()=>M.format(state,f.block.id,type));}
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
function filename(){return (state.title||'writer-bro').replace(/[\\/:*?"<>|]/g,'_');}
function exportWBS(){download(new Blob([JSON.stringify(M.exportProject(state),null,2)],{type:'application/json'}),filename()+'.wbs');}
function escapeHTML(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function exportWord(){let html='<html><head><meta charset="utf-8"><style>body{font-family:Arial,"Nirmala UI","Noto Sans Kannada";font-size:12pt}.scene{font-weight:bold;border-bottom:1px solid #aaa}.character{text-align:center;font-weight:bold}.dialogue{width:55%;margin:auto}.parenthetical{width:45%;margin:auto;font-style:italic}.transition{text-align:right;font-weight:bold}</style></head><body>';M.flatten(state).forEach(b=>html+='<div class="'+b.type+'">'+(escapeHTML(b.text).replace(/\n/g,'<br>')||'&nbsp;')+'</div><br>');download(new Blob([html+'</body></html>'],{type:'application/msword'}),filename()+'.doc');}
async function openFile(file){try{const next=M.normalize(JSON.parse(await file.text()));if(!confirm('Open this screenplay? The current screenplay will be kept as a recovery copy.'))return;if(!backup()&&!confirm('Recovery copy could not be saved. Continue only if you have downloaded your current .wbs.'))return;storageBlocked=false;mutate(()=>{state=next;},false);}catch(e){alert('Invalid .wbs file. Current screenplay was not changed.');}}
$('title').oninput=e=>{beginEdit('title');state.title=e.target.value;scheduleSave();};$('title').onblur=()=>{editGroup=null;};
for(const key of ['synopsis','intention']){$(key).oninput=e=>{const s=activeScene();beginEdit(s.id+key);s[key]=e.target.value;scheduleSave();if(view==='outline')renderOutline();};$(key).onblur=()=>{editGroup=null;};}
$('addScene').onclick=()=>mutate(()=>M.addScene(state,activeScene().id),view==='editor');
$('undoBtn').onclick=()=>restoreHistory(undo,redo);$('redoBtn').onclick=()=>restoreHistory(redo,undo);
$('editorView').onclick=()=>switchView('editor');$('outlineView').onclick=()=>switchView('outline');
$('saveBtn').onclick=()=>persist(true);$('wbsBtn').onclick=exportWBS;$('wordBtn').onclick=()=>download(WriterBroDocx.make(state,M.flatten(state)),filename()+'.docx');$('fountainBtn').onclick=()=>download(new Blob([toFountain()],{type:'text/plain;charset=utf-8'}),filename()+'.fountain');
$('pdfBtn').onclick=()=>{if(view!=='editor')switchView('editor');renderPages();window.print();};
$('openBtn').onclick=()=>$('fileInput').click();$('fileInput').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)openFile(f);};
$('newBtn').onclick=()=>{if(!confirm('Start a new screenplay? Your current screenplay will be kept as a recovery copy.'))return;if(!backup()&&!confirm('Recovery copy unavailable. Continue only if you downloaded your current .wbs.'))return;storageBlocked=false;mutate(()=>{state=M.blank();state.active=state.scenes[0].heading.id;});};
$('recoverBtn').onclick=()=>{try{const previous=localStorage.getItem(RECOVERY);if(!previous){alert('No recovery copy is available.');return;}const next=M.normalize(JSON.parse(previous));if(!confirm('Restore previous recovery copy? Download your current .wbs first if needed.'))return;if(!backup())return;storageBlocked=false;mutate(()=>{state=next;},false);}catch(e){alert('Recovery copy unavailable or invalid.');}};
document.querySelectorAll('.fmt').forEach(b=>b.onclick=()=>{if(view!=='editor')switchView('editor');applyFormat(b.dataset.type);});
document.addEventListener('keydown',e=>{if(e.isComposing||composing||!(e.ctrlKey||e.metaKey))return;const k=e.key.toLowerCase();if(k==='s'){e.preventDefault();persist(true);}else if(k==='z'){e.preventDefault();e.shiftKey?restoreHistory(redo,undo):restoreHistory(undo,redo);}else if(k==='y'){e.preventDefault();restoreHistory(redo,undo);}else if(/^[1-6]$/.test(k)&&view==='editor'&&document.activeElement?.classList.contains('block')){e.preventDefault();applyFormat(M.TYPES[Number(k)-1]);}});
window.addEventListener('pagehide',()=>persist());document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
window.addEventListener('resize',()=>{clearTimeout(layoutTimer);layoutTimer=setTimeout(()=>{if(view==='editor'&&!composing){const current=document.activeElement;renderPages(current?.classList.contains('block'),caretOffset(current));updateStats();}},300);});
function setFormattingOpen(open){
  const visible=Boolean(open&&view==='editor');
  $('formatPanel').hidden=!visible;$('formatToggle').setAttribute('aria-expanded',String(visible));
}
$('formatToggle').onclick=()=>setFormattingOpen($('formatPanel').hidden);
$('closeFormat').onclick=()=>setFormattingOpen(false);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('formatPanel').hidden){setFormattingOpen(false);$('formatToggle').focus();}});
function applyBlockStyle(el,raw){
  const s=M.style(raw);
  if(s.font)el.style.fontFamily=s.font+', "Noto Sans Kannada", sans-serif';
  if(s.size)el.style.fontSize=s.size+'pt';
  if('bold' in s)el.style.fontWeight=s.bold?'700':'400';
  if('italic' in s)el.style.fontStyle=s.italic?'italic':'normal';
  if('underline' in s||'strike' in s)el.style.textDecoration=[s.underline?'underline':'',s.strike?'line-through':''].filter(Boolean).join(' ')||'none';
  if(s.align)el.style.textAlign=s.align;
  if(s.color){el.style.color=s.color;el.style.webkitTextFillColor=s.color;}
  if(s.highlight)el.style.backgroundColor=s.highlight;
  if(s.spacing)el.style.lineHeight=String(s.spacing);
  if('indent' in s)el.style.paddingLeft=s.indent+'px';
}
function syncRichbar(b){const s=b?.style||{};
  for(const k of ['font','size','align','spacing','indent'])$(k).value=s[k]??'';
  $('color').value=s.color||'#171717';$('highlight').value=s.highlight||'#fff1a5';
  for(const k of ['bold','italic','underline','strike','pageBreak'])$(k).setAttribute('aria-pressed',String(s[k]??(k==='bold'&&['scene','character','transition'].includes(b?.type)||k==='italic'&&b?.type==='parenthetical')));
}
function changeStyle(key,value){const f=M.find(state,state.active);if(!f)return;
  mutate(()=>{const s={...f.block.style};if(value===''||value===undefined)delete s[key];else s[key]=value;f.block.style=M.style(s);},false);
}
for(const k of ['font','size','align','spacing','indent','color','highlight'])$(k).onchange=e=>changeStyle(k,['size','spacing','indent'].includes(k)&&e.target.value!==''?Number(e.target.value):e.target.value);
for(const k of ['bold','italic','underline','strike','pageBreak'])$(k).onclick=()=>changeStyle(k,$(k).getAttribute('aria-pressed')!=='true');
$('clearFormat').onclick=()=>{const f=M.find(state,state.active);if(f)mutate(()=>{delete f.block.style;},false);};
function toFountain(){return M.flatten(state).map(b=>{const t=b.text;switch(b.type){case 'scene':return '.'+t;case 'character':return '@'+t;case 'transition':return '>'+t;case 'parenthetical':return t.startsWith('(')?t:'('+t+')';default:return t;}}).join('\n\n');}
document.addEventListener('keydown',e=>{if(e.isComposing||composing||!(e.ctrlKey||e.metaKey)||!document.activeElement?.classList.contains('block'))return;const k={b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()];if(k){e.preventDefault();const f=M.find(state,state.active);const id=f?.block.id;changeStyle(k,$(k).getAttribute('aria-pressed')!=='true');if(id)focusBlock(id);}});
load();
