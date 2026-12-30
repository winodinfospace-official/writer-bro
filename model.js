/* Writer Bro V2.1 — scene-centric project model, independent of the DOM. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.WriterBroModel=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const TYPES=['scene','action','character','dialogue','parenthetical','transition'];
  const uid=()=>typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const FONTS=['Noto Sans Kannada','Noto Serif Kannada','Nirmala UI','Tunga','Arial','Georgia','Courier New'];
  function style(v){const o={};if(!v||typeof v!=='object')return o;
    if(FONTS.includes(v.font))o.font=v.font;
    if(Number.isFinite(v.size)&&v.size>=8&&v.size<=36)o.size=v.size;
    for(const k of ['bold','italic','underline','strike','pageBreak'])if(typeof v[k]==='boolean')o[k]=v[k];
    if(['left','center','right','justify'].includes(v.align))o.align=v.align;
    for(const k of ['color','highlight'])if(typeof v[k]==='string'&&/^#[0-9a-f]{6}$/i.test(v[k]))o[k]=v[k];
    if(Number.isFinite(v.spacing)&&v.spacing>=1&&v.spacing<=3)o.spacing=v.spacing;
    if(Number.isFinite(v.indent)&&v.indent>=0&&v.indent<=100)o.indent=v.indent;
    return o;
  }
  const block=(type='action',text='')=>({id:uid(),type,text});
  const scene=(heading='',blocks=[])=>({id:uid(),heading:block('scene',heading),synopsis:'',intention:'',blocks});
  const blank=()=>({version:2,title:'',scenes:[scene()],active:null});
  const copy=x=>JSON.parse(JSON.stringify(x));
  function normalize(raw){
    if(!raw || typeof raw!=='object'||Array.isArray(raw) || (raw.title!=null&&typeof raw.title!=='string')) throw Error('Invalid screenplay');
    const used=new Set();
    function id(value){let v=typeof value==='string'&&value.length<=128&&value&&!used.has(value)?value:uid(); while(used.has(v))v=uid();used.add(v);return v;}
    function readBlock(b,heading=false){
      if(!b||typeof b.text!=='string'||!TYPES.includes(b.type)||heading!==(b.type==='scene'))throw Error('Invalid screenplay block');
      const result={id:id(b.id),type:b.type,text:b.text};const formatting=style(b.style);if(Object.keys(formatting).length)result.style=formatting;return result;
    }
    const out={version:2,title:raw.title||'',scenes:[],active:typeof raw.active==='string'?raw.active:null};
    if(Array.isArray(raw.scenes)){
      if(!raw.scenes.length)throw Error('No scenes');
      out.scenes=raw.scenes.map(s=>{
        if(!s||!Array.isArray(s.blocks)||!s.heading|| (s.synopsis!=null&&typeof s.synopsis!=='string')||(s.intention!=null&&typeof s.intention!=='string'))throw Error('Invalid scene');
        return {id:id(s.id),heading:readBlock(s.heading,true),synopsis:s.synopsis||'',intention:s.intention||'',blocks:s.blocks.map(b=>readBlock(b))};
      });
    }else if(Array.isArray(raw.blocks)&&raw.blocks.length){
      for(const b of raw.blocks){
        if(b?.type==='scene'){
          const s=scene(); s.id=id(s.id); s.heading=readBlock(b,true);out.scenes.push(s);
        }else{
          if(!out.scenes.length){const s=scene();s.id=id(s.id);s.heading.id=id(s.heading.id);out.scenes.push(s);}
          out.scenes.at(-1).blocks.push(readBlock(b));
        }
      }
    }else throw Error('Invalid .wbs file');
    if(!find(out,out.active))out.active=out.scenes[0].heading.id;
    return out;
  }
  function flatten(p){return p.scenes.flatMap(s=>[s.heading,...s.blocks]);}
  function find(p,id){for(const s of p.scenes){if(s.heading.id===id)return {scene:s,block:s.heading,index:-1};const i=s.blocks.findIndex(b=>b.id===id);if(i>=0)return {scene:s,block:s.blocks[i],index:i};}return null;}
  function addScene(p,afterId){const s=scene();const i=p.scenes.findIndex(s=>s.id===afterId);p.scenes.splice(i<0?p.scenes.length:i+1,0,s);p.active=s.heading.id;return s;}
  function moveScene(p,id,to){const i=p.scenes.findIndex(s=>s.id===id);if(i<0||!Number.isInteger(to)||to<0||to>=p.scenes.length||i===to)return false;const [s]=p.scenes.splice(i,1);p.scenes.splice(to,0,s);return true;}
  function insert(p,id,type){const f=find(p,id);if(!f)return null;if(type==='scene')return addScene(p,f.scene.id).heading;const b=block(type);f.scene.blocks.splice(f.index+1,0,b);p.active=b.id;return b;}
  function format(p,id,type){
    const f=find(p,id);if(!f||!TYPES.includes(type)||f.block.type===type)return false;
    if(f.index===-1)return false; // A heading is the permanent scene anchor.
    if(type==='scene'){
      const s=scene();s.heading={...f.block,type:'scene'};s.blocks=f.scene.blocks.splice(f.index+1);f.scene.blocks.splice(f.index,1);
      p.scenes.splice(p.scenes.indexOf(f.scene)+1,0,s);p.active=s.heading.id;
    }else f.block.type=type;
    return true;
  }
  function removeEmpty(p,id){const f=find(p,id);if(!f||f.block.text.trim())return false;
    if(f.index===-1){if(f.scene.blocks.length||f.scene.synopsis||f.scene.intention||p.scenes.length===1)return false;const i=p.scenes.indexOf(f.scene);p.scenes.splice(i,1);p.active=p.scenes[Math.max(0,i-1)].heading.id;}
    else{f.scene.blocks.splice(f.index,1);p.active=f.scene.blocks[f.index-1]?.id||f.scene.heading.id;}return true;
  }
  function nextType(t){return ({scene:'action',character:'dialogue',dialogue:'action',parenthetical:'dialogue',transition:'scene',action:'action'})[t]||'action';}
  function exportProject(p){return {...copy(p),blocks:copy(flatten(p))};}
  return {TYPES,FONTS,style,block,scene,blank,copy,normalize,flatten,find,addScene,moveScene,insert,format,removeEmpty,nextType,exportProject};
});
