'use strict';
window.KaerazuMusic=(()=>{
 // 章の途中からのロード・分岐・既読スキップでも現在位置だけで復元できるようにする。
 const cues={
  ch01:[[0,'Summer']],
  ch02:[[0,'Summer'],[79,'Otogi3'],[271,null],[309,'Summer'],[322,null],[330,'Tatari'],[331,null]],
  ch03:[[0,'Summer'],[49,null],[67,'Recollection'],[101,null],[109,'Summer'],[181,'Recollection'],[207,null]],
  ch04:[[0,'Otogi3'],[19,null],[36,'Ominous'],[88,'Otogi3'],[93,null],[166,'Ominous']],
  ch05:[[0,'Ominous'],[21,'Suspense7'],[161,null],[206,'Ominous']],
  ch06:[[0,'Ominous'],[68,'Suspense7'],[131,null],[178,'Ominous']],
  ch07:[[0,'Ominous'],[75,null],[101,'Ominous'],[144,null],[147,'Suspense7']],
  ch08:[[0,'Suspense7'],[36,null],[42,'Suspense7'],[83,'Ominous'],[132,'Suspense7']],
  ch09:[[0,'Suspense7'],[68,null],[86,'Recollection']],
  ch10:[[0,'Nostalgic'],[52,null],[64,'Recollection'],[97,'Nostalgic']],
  end01:[[0,'Ominous'],[22,'Tatari'],[27,null]],
  end02:[[0,null],[9,'Otogi3'],[46,'Nostalgic'],[67,null],[69,'Ominous']]
 };
 function trackAt(chapter,index){
  let name=null;
  for(const [start,track] of cues[chapter]||[]){if(start>index)break;name=track}
  return name;
 }
 // 元音源ごとのラウドネス差を補正。怪談や緊張の場面はさらに少し抑える。
 const trim={Summer:.46,Nostalgic:.48,Otogi3:.36,Recollection:.68,Ominous:.70,Suspense7:.43,Tatari:.42};
 const files=name=>name==='Summer'?'bgm/Summer.mp3':'bgm/PerituneMaterial_'+name+'_loop.mp3';
 let context=null,active=null,request=null,wanted=null,volume=0,hidden=document.hidden;
 const retiring=new Set();
 const level=name=>trim[name]*volume/100;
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
 function playFile(name){
  // ファイルを直接開いた場合は fetch のローカル制限を受けない音声要素を使う。
  const clip=new Audio(files(name));
  const item={clip,name};
  active=item;
  clip.loop=true;clip.volume=0;
  clip.onerror=()=>{if(active===item){active=null;wanted=null;dispose(item)}};
  fade(item,level(name),1.5);
  if(!hidden)resume();
 }
 async function load(name){
  const job=new AbortController();
  request=job;
  try{
   const result=await fetch(files(name),{signal:job.signal});
   if(!result.ok)throw new Error('BGM '+result.status);
   const data=await result.arrayBuffer();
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
  retire(!volume ? 0.07 : name ? 1.25 : 0.45);
  if(!name)return;
  try{
   if(local){if(window.Audio)playFile(name);return}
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
