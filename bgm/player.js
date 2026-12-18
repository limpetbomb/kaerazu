'use strict';
window.KaerazuMusic=(()=>{
 // 章の途中からのロード・分岐・既読スキップでも現在位置だけで復元できるようにする。
 const cues={
  ch01:[[0,"Daily"],[33,"Summer"],[72,"Inn"]],
  ch02:[[0,"Summer"],[79,"Furubanashi"],[180,"Summer"],[271,null],[309,"Summer"],[322,null],[330,"Spirit"],[331,null]],
  ch03:[[0,"Inn"],[35,"Sleep"],[52,null],[67,"Sleep"],[101,null],[109,"Inn"],[148,null],[181,"Sleep"],[207,null]],
  ch04:[[0,"Inn"],[19,null],[36,"Ominous"],[88,"Festival"],[97,null],[125,"Spirit"],[138,null],[166,"Ominous"]],
  ch05:[[0,"Ominous"],[21,"Suspense7"],[161,null],[206,"Spirit"]],
  ch06:[[0,"Ominous"],[68,"Suspense7"],[131,null],[178,"Ominous"]],
  ch07:[[0,"Ominous"],[75,null],[101,"Ominous"],[144,null],[147,"Spirit"]],
  ch08:[[0,"Suspense7"],[36,null],[42,"Suspense7"],[83,"Ominous"],[132,"Suspense7"]],
  ch09:[[0,"Suspense7"],[68,null],[86,"Recollection"]],
  ch10:[[0,"Nostalgic"],[52,null],[64,"Sleep"],[97,"Nostalgic"]],
  end01:[[0,"Spirit"],[22,"Tatari"],[27,null]],
  end02:[[0,"Festival"],[25,null],[46,"Nostalgic"],[67,null],[69,"Spirit"]]
 };
 function trackAt(chapter,index){
  let name=null;
  for(const [start,track] of cues[chapter]||[]){if(start>index)break;name=track}
  return name;
 }
 // 元音源ごとのラウドネス差を補正。怪談や緊張の場面はさらに少し抑える。
 const packed=new Set(["Daily","Inn","Spirit","Sleep","Festival","Furubanashi"]);
 const trim={Daily:0.63,Inn:1.68,Spirit:0.74,Sleep:0.84,Festival:0.61,Summer:.46,Nostalgic:.48,Furubanashi:.46,Recollection:.68,Ominous:.70,Suspense7:.43,Tatari:.42};
 const files=name=>name==='Summer'?'bgm/Summer.mp3':'bgm/PerituneMaterial_'+name+'_loop.mp3';
 let context=null,active=null,request=null,wanted=null,volume=0,hidden=document.hidden;
 const retiring=new Set();
 function level(name){
  const scale=trim[name],v=volume/100;
  // 小音量の原曲も、スライダーの上端まで滑らかに調整できるようにする。
  return scale<=1||v<=.4 ? scale*v : .4*scale+(1-.4*scale)*(v-.4)/.6;
 }
 const Context=window.AudioContext||window.webkitAudioContext;
 const local=window.location?.protocol==='file:'||!Context;
 function fade(item,target,seconds){
  if(item.gain){
   const now=context.currentTime,g=item.gain.gain;
   const value=g.value;
   g.cancelScheduledValues(now);
   g.setValueAtTime(value,now);
   g.linearRampToValueAtTime(target,now+seconds);
  }else{
   cancelAnimationFrame(item.frame);
   const start=performance.now(),from=item.clip.volume;
   function step(t){
    const f=Math.min(1,Math.max(0,(t-start)/(seconds*1000)));
    item.clip.volume=from+(target-from)*f;
    if(f<1)item.frame=requestAnimationFrame(step);
    else if(retiring.has(item))dispose(item);
   }
   item.frame=requestAnimationFrame(step);
  }
 }
 function dispose(item){
  retiring.delete(item);
  if(item.clip){
   cancelAnimationFrame(item.frame);
   item.clip.pause();item.clip.removeAttribute('src');item.clip.load();
   if(item.blobUrl)URL.revokeObjectURL(item.blobUrl);
  }else{
   item.source.onended=null;
   try{item.source.stop()}catch{}
   item.source.disconnect();item.gain.disconnect();
  }
 }
 function retire(seconds){
  if(!active)return;
  const item=active;active=null;
  if(hidden||!seconds){dispose(item);return}
  for(const old of retiring)dispose(old);
  retiring.add(item);
  fade(item,0,seconds);
  if(item.source){
   item.source.onended=()=>dispose(item);
   item.source.stop(context.currentTime+seconds+.02);
  }
 }
 function resume(){
  if(hidden||!wanted)return;
  if(context&&context.state!=='running')context.resume().catch(()=>{});
  if(active?.clip?.paused)active.clip.play().catch(()=>{});
 }
 function pause(value){
  hidden=value;
  if(!value){resume();return}
  for(const item of retiring)dispose(item);
  if(context)context.suspend().catch(()=>{});
  active?.clip?.pause();
 }
 function playFile(name,blobUrl){
  // ファイルを直接開いた場合は fetch のローカル制限を受けない音声要素を使う。
  const clip=new Audio(blobUrl||files(name));
  const item={clip,name,blobUrl};
  active=item;
  clip.loop=true;clip.volume=0;
  clip.onerror=()=>{if(active===item){active=null;wanted=null;dispose(item)}};
  fade(item,level(name),1.5);
  if(!hidden)resume();
 }
 // 読み込み元の要素ごとにデータを受け取る。中止した曲を後から再生しない。
 function readScore(name,signal){
  return new Promise((resolve,reject)=>{
   const tag=document.createElement('script');
   const cleanup=()=>{
    signal.removeEventListener('abort',cancel);
    tag.receiveTrack=tag.onload=tag.onerror=null;
    tag.remove();
   };
   const cancel=()=>{cleanup();reject(new Error('BGM load cancelled'))};
   tag.receiveTrack=encoded=>{
    cleanup();
    try{
     const raw=atob(encoded),data=new Uint8Array(raw.length);
     for(let i=0;i<raw.length;i++)data[i]=raw.charCodeAt(i);
     resolve(data.buffer);
    }catch(error){reject(error)}
   };
   tag.onerror=tag.onload=()=>{cleanup();reject(new Error('BGM data missing: '+name))};
   signal.addEventListener('abort',cancel,{once:true});
   tag.src='bgm/score/'+name+'.js?v=1';
   document.head.append(tag);
  });
 }
 async function readAudio(name,signal){
  if(packed.has(name))return readScore(name,signal);
  const result=await fetch(files(name),{signal});
  if(!result.ok)throw new Error('BGM '+result.status);
  return result.arrayBuffer();
 }
 async function load(name){
  const job=new AbortController();
  request=job;
  try{
   const data=await readAudio(name,job.signal);
   if(!Context&&request===job){
    playFile(name,URL.createObjectURL(new Blob([data],{type:'audio/mpeg'})));
    return;
   }
   if(request!==job)return;
   const buffer=await context.decodeAudioData(data);
   if(request!==job)return;
   const source=context.createBufferSource(),gain=context.createGain();
   source.buffer=buffer;source.loop=true;gain.gain.value=0;
   source.connect(gain);gain.connect(context.destination);
   active={name,source,gain};
   source.start();fade(active,level(name),1.5);
  }catch(error){
   if(request===job){wanted=null;console.warn('BGMを読み込めませんでした',name,error)}
  }finally{if(request===job)request=null}
 }
 function set(name,percent){
  const previous=volume;
  volume=Math.min(100,Math.max(0,Number(percent)||0));
  if(!volume||!Object.hasOwn(trim,name))name=null;
  if(!volume)for(const item of retiring)dispose(item);
  if(wanted===name){
   if(active&&previous!==volume)fade(active,level(name),.09);
   return;
  }
  wanted=name;
  if(request){request.abort();request=null}
  retire(!volume ? 0.07 : name ? 1.25 : active?.name==='Sleep' ? 0.18 : 0.45);
  if(!name)return;
  try{
   if(local&&!packed.has(name)){if(window.Audio)playFile(name);return}
   if(!Context){if(window.Audio)load(name);return}
   context??=new Context();
   if(hidden)pause(true);else resume();
   load(name);
  }catch(error){wanted=null;console.warn('BGM再生を開始できませんでした',error)}
 }
 document.addEventListener('visibilitychange',()=>pause(document.hidden));
 window.addEventListener('pagehide',()=>pause(true));
 window.addEventListener('pageshow',()=>pause(document.hidden));
 for(const event of ['click','keydown','touchend'])document.addEventListener(event,resume,true);
 return {trackAt,set};
})();
