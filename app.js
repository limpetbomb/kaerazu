(()=>{
'use strict';
const $=id=>document.getElementById(id), A=GAME_ASSETS, VERSION=4, KEY='summer-secret-v1';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=x=>JSON.parse(JSON.stringify(x));
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(KEY+':'+key))??fallback}catch{return fallback}};
let warnedStorage=false;
const write=(key,value)=>{try{localStorage.setItem(KEY+':'+key,JSON.stringify(value));return true}catch{if(!warnedStorage){toast('保存できませんでした。ブラウザの保存設定をご確認ください。');warnedStorage=true}return false}};
let prefs={speed:30,size:21,autoDelay:2.5,sound:false,sceneSound:true,bgm:true,bgmVolume:12,...read('prefs',{})};
if(!read('reading-ui-v1',false)){if(prefs.size===23)prefs.size=21;write('prefs',prefs);write('reading-ui-v1',true)}
prefs.speed=Math.max(0,Math.min(80,Number(prefs.speed)||0));prefs.size=Math.max(18,Math.min(32,Number(prefs.size)||23));prefs.autoDelay=Math.max(1,Math.min(7,Number(prefs.autoDelay)||2.5));
// 従来のスマホ表示は「設定値 - 3px」で下限18px。旧初期値だけ新しい標準へ移す。
const smallScreen=matchMedia('(max-width: 700px), (max-width: 960px) and (max-height: 500px) and (pointer: coarse)');
const previousMobileSize=prefs.size===21?16:Math.max(18,prefs.size-3);
prefs.mobileSize=Number.isFinite(prefs.mobileSize)?Math.max(14,Math.min(29,prefs.mobileSize)):previousMobileSize;
prefs.bgmVolume=Number.isFinite(prefs.bgmVolume)?Math.max(0,Math.min(100,prefs.bgmVolume)):12;
function syncMusic(){
 const music=window.KaerazuMusic;
 if(!music)return;
 const name=playing?music.trackAt(chapter,index):null;
 music.set(name,prefs.bgm?prefs.bgmVolume:0);
}
let chapter='ch01',index=0,trail=[],playing=false,auto=false,typing=false,raf=0,autoTimer=0,toastTimer=0,headingTimer=0,currentText='',customArt={},db=null,audio=null;
let stage={bg:'village',place:'村へ向かうバス',day:'DAY 01',night:false,actors:[],expressions:{}};
let notes=[],modalCloseAction=null;
const visited=read('visited-v3',{}), seen=read('seen-v75',{});
let skip=false,skipTimer=0;
function stopSkip(){skip=false;clearTimeout(skipTimer);$('skip')?.setAttribute('aria-pressed','false')}
function moveTo(ch,label=null,reset=false){if(!STORY[ch])return;stopTimers();stopCinematic();chapter=ch;index=label?STORY[ch].findIndex(n=>n.label===label):0;if(index<0)index=0;trail=[];if(reset)notes=[];visited[ch]=true;write('visited-v3',visited);present();}
function notebook(){openModal('旅の手がかり',notes.length?notes.map(n=>`<div class="log-entry"><b>${escape(n.title)}</b><p>${escape(n.text)}</p></div>`).join(''):'<p>見つけた手がかりが、ここに残ります。</p>')}

let cameraAnimation=null,panBusy=false,activeShot=null;
let textPages=[],textPage=0;
function splitPages(text){
 const units=text.match(/[^。！？\n]+[。！？]*[」』）]?|[。！？]+|\n+/gu)||[text];
 const pages=[];let page='';
 for(const unit of units){if(page&&Array.from(page+unit).length>90){pages.push(page);page=''}
 let rest=unit;while(Array.from(rest).length>110){if(page){pages.push(page);page=''}const chars=Array.from(rest);let cut=chars.slice(0,100).join('').lastIndexOf('、')+1;if(cut<40)cut=90;pages.push(chars.slice(0,cut).join(''));rest=chars.slice(cut).join('')}page+=rest;}
 if(page)pages.push(page);return pages.length?pages:[''];
}
function shotAt(){for(let i=index;i>=0;i--){const n=STORY[chapter][i];if(n.cinematic){if(n.cinematic.still==='npcArrival')return null;return {key:chapter+':'+i,shot:n.cinematic};}if(n.speaker||n.scene||n.choice||n.card||n.end||n.jump||n.nextChapter)return null;}return null;}
function showTextPage(advance=false){
 const node=STORY[chapter][index], entrance=node.pageEntrance;
 if(entrance&&textPage===0){const upcoming=new Image();upcoming.src=portraitPath(entrance.id,entrance.expressions[entrance.id]||'neutral')}
 if(entrance&&textPage===1){
  stage.actors=[...entrance.actors];
  Object.assign(stage.expressions,entrance.expressions);
  renderActors();
  if(advance&&!skip){
   if(entrance.animate!==false) Array.from($('actors').children).find(box=>box.dataset.character===entrance.id)?.classList.add('quick-entrance');
   if(entrance.cue) sceneSound(entrance.cue);
  }
 }
 const line=textPages[textPage]||'';
 if(STORY[chapter][index].shutter){currentText=line;showAll()}
 else typeText(line);
 saveAuto();
}
function stopCinematic(){activeShot=null;if(cameraAnimation){cameraAnimation.onfinish=null;cameraAnimation.cancel();cameraAnimation=null}panBusy=false;$('cinematic').hidden=true;$('game-screen').classList.remove('cinematic-mode');$('dialogue').classList.remove('pan-running')}
function stillPath(key){return customArt['still:'+key]||A.stills[key]?.src||null}
function updateCinematicImage(shot){
 const still=shot.still?A.stills[shot.still]:null,source=shot.still?stillPath(shot.still):null;
 $('camera-image').style.backgroundImage=`url("${source||A.backgrounds[shot.background||still?.background||stage.bg]}")`;
 const placeholder=$('camera-placeholder');placeholder.hidden=!(still?.placeholder&&!source);
 if(!placeholder.hidden)placeholder.src=portraitPath(still.placeholder,'neutral');
}
function cinematic(shot){
 stopCinematic();$('cinematic').hidden=false;$('game-screen').classList.add('cinematic-mode');$('cinematic').classList.toggle('landscape-shot',!shot.still);updateCinematicImage(shot);
 const nightClose=shot.still==='almostKiss';
 $('cinematic').classList.toggle('night-close',nightClose);
 if(nightClose){$('camera-plane').style.transform='none';$('camera-image').style.backgroundPosition='center';return}
 const plane=$('camera-plane');
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const closeShrine=shot.still==='shrine'&&matchMedia('(max-width:700px) and (orientation:portrait)').matches;
 const frames=closeShrine?[{transform:'none'},{transform:'none'}]:shot.motion==='still'?[{transform:'scale(1)'},{transform:'scale(1)'}]:shot.motion==='up'?[{transform:'translateY(-4%) scale(1.1)'},{transform:'translateY(4%) scale(1.1)'}]:[{transform:'translateX(4%) scale(1.1)',backgroundPosition:'left center'},{transform:'translateX(-4%) scale(1.1)',backgroundPosition:'right center'}];
 // 祠は左側の石像から始め、少しだけ右に動かす。像の紹介中に画面外へ流さない。
 const from=closeShrine?'7% 50%':shot.motion==='still'?'50% 50%':shot.motion==='up'?'50% 90%':'0% 50%';
 const to=closeShrine?'14% 50%':shot.motion==='still'?'50% 50%':shot.motion==='up'?'50% 10%':'100% 50%';
 const image=$('camera-image');
 if(reduced){plane.style.transform='none';image.style.backgroundPosition=closeShrine?to:'center';return}
 image.style.backgroundPosition=from;
 panBusy=true;$('dialogue').classList.add('pan-running');
 cameraAnimation=plane.animate(frames,{duration:shot.duration||7000,easing:'ease-in-out',fill:'forwards'});
 const framing=closeShrine?[{backgroundPosition:from,offset:0},{backgroundPosition:from,offset:.24},{backgroundPosition:to,offset:1}]:[{backgroundPosition:from},{backgroundPosition:to}];
 const imageAnimation=image.animate(framing,{duration:shot.duration||7000,easing:'ease-in-out',fill:'forwards'});
 // 一つのコントローラで、背景位置と全体のカメラをまとめて操作する。
 const main=cameraAnimation;
 cameraAnimation={pause(){main.pause();imageAnimation.pause()},play(){main.play();imageAnimation.play()},finish(){main.finish();imageAnimation.finish()},cancel(){main.cancel();imageAnimation.cancel()},set onfinish(fn){main.onfinish=fn}};
 cameraAnimation.onfinish=()=>{panBusy=false;$('dialogue').classList.remove('pan-running');scheduleAuto()};
 if(document.hidden||$('modal').open)cameraAnimation.pause();
}
function finishPan(){if(cameraAnimation&&panBusy)cameraAnimation.finish()}
function syncCameraPlayback(){if(!cameraAnimation)return;if(document.hidden||$('modal').open)cameraAnimation.pause();else if(panBusy)cameraAnimation.play()}

let transitioning=false,transitionTimers=[],sceneSources=[];
// Each print belongs to a story line. Loading that line restores the print
// without triggering the shutter again or adding steps to existing saves.
const prints={
 friends:{src:'assets/day01-photo.png',alt:'旅館の前で驚く大輔と、笑っているタケルと凪。'},
 festival:{src:'assets/mizuokuri-photo.png',alt:'川辺で白い茶碗を手に、白い祭り装束の女の子が笑っている。'}
};
const warmed=new Map();
function loadPrintImage(src){
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(new Error('Could not load print asset'));
  img.src=src;
 });
}
async function composeFriendsPrint(){
 // The original PNG supplies only the paper border and caption. Reuse the
 // game's canonical portraits for the exposed area, at the original crop.
 const [frame,inn,daisuke,takeru,nagi]=await Promise.all([
  prints.friends.src,A.backgrounds.innExterior,
  A.characters.daisuke.images.surprised,A.characters.takeru.images.laugh,
  A.characters.npc.images.laugh
 ].map(loadPrintImage));
 const canvas=document.createElement('canvas');
 canvas.width=frame.naturalWidth;
 canvas.height=frame.naturalHeight;
 const ctx=canvas.getContext('2d');
 ctx.drawImage(frame,0,0);
 ctx.save();
 ctx.beginPath();
 ctx.rect(42,42,912,1038);
 ctx.clip();
 ctx.imageSmoothingQuality='high';
 const layer=(img,x,y,scale)=>ctx.drawImage(img,x,y,img.naturalWidth*scale,img.naturalHeight*scale);
 layer(inn,-942,42,1.723);
 layer(daisuke,-82,62,.623);
 layer(takeru,178,62,.623);
 layer(nagi,492,62,.623);
 ctx.restore();
 return canvas.toDataURL('image/png');
}
function warmPhoto(key){
 if(!warmed.has(key)){
  const ready=(key==='friends'?composeFriendsPrint():loadPrintImage(prints[key].src).then(img=>img.src))
   .catch(()=>{warmed.delete(key);return prints[key].src});
  warmed.set(key,ready);
 }
 return warmed.get(key);
}
let printRequest=0;
function clearPhoto(){
 const screen=$('game-screen'),stage=$('photo-stage');
 stage.hidden=true;
 stage.dataset.print='';
 printRequest++;
 $('photo-print').removeAttribute('src');
 for(const name of ['photo-mode','snapshot','expose','group-pose'])screen.classList.remove(name);
}
function alignPhoto(){
 const surface=$('photo-stage'),wrap=$('dialogue-wrap');
 if(surface.hidden||surface.dataset.snapshot==='yes')return;
 const bottom=wrap.hidden?0:Math.max(0,$('game-screen').getBoundingClientRect().bottom-wrap.getBoundingClientRect().top);
 surface.style.setProperty('--photo-bottom',bottom+'px');
}
function presentPhoto(n,play){
 const screen=$('game-screen'),surface=$('photo-stage'),print=$('photo-print');
 if(n.preloadPhoto)warmPhoto(n.preloadPhoto);
 if(!n.photo){
  if(!surface.hidden)clearPhoto();
  screen.classList.toggle('group-pose',!!n.groupPose);
  return;
 }
 screen.classList.remove('group-pose');
 const live=!!n.shutter&&play;
 screen.classList.add('photo-mode');
 screen.classList.toggle('snapshot',!!n.shutter);
 screen.classList.toggle('expose',live);
 if(surface.dataset.print!==n.photo){
  const photo=prints[n.photo];
  surface.dataset.print=n.photo;
  print.alt=photo.alt;
  if(n.photo==='friends'){
   const request=++printRequest;
   print.removeAttribute('src');
   warmPhoto(n.photo).then(src=>{
    if(request===printRequest&&surface.dataset.print==='friends')print.src=src;
   });
  }else{
   printRequest++;
   print.src=photo.src;
  }
 }
 surface.dataset.snapshot=n.shutter?'yes':'no';
 surface.hidden=false;
 alignPhoto();
 if(live)sceneSound('shutter');
}
// Keep reading possible even if a picture is missing from an upload.
$('photo-print').onerror=()=>{
 const n=STORY[chapter]?.[index];
 if(!playing||!n?.photo||$('photo-stage').hidden)return;
 clearPhoto();
 renderActors(n.character);
};

function stopSceneSound(){sceneSources.forEach(s=>{try{s.stop()}catch{}});sceneSources=[]}
function cancelTransition(){clearPhoto();stopCinematic();transitionTimers.forEach(clearTimeout);transitionTimers=[];stopSceneSound();transitioning=false;$('scene-transition').hidden=true;$('game-screen').inert=false}
function sceneSound(cue){
 if(!prefs.sceneSound||!cue)return;
 try{
  if(cue==='bell'){
   const clip=new Audio('assets/audio/bell.mp3');clip.volume=.7;
   const source={stop(){clip.pause();clip.currentTime=0}};sceneSources.push(source);
   const cleanup=()=>{sceneSources=sceneSources.filter(v=>v!==source)};
   clip.onended=cleanup;clip.onerror=cleanup;clip.play().catch(cleanup);return;
  }
  audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{});
  const now=audio.currentTime;
  function noise(at,duration,gain,frequency,type='lowpass'){
   const buffer=audio.createBuffer(1,Math.ceil(audio.sampleRate*duration),audio.sampleRate),data=buffer.getChannelData(0);
   for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
   const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),volume=audio.createGain();source.buffer=buffer;filter.type=type;filter.frequency.value=frequency;
   volume.gain.setValueAtTime(0,now+at);volume.gain.linearRampToValueAtTime(gain,now+at+.025);volume.gain.exponentialRampToValueAtTime(.0001,now+at+duration);
   source.connect(filter);filter.connect(volume);volume.connect(audio.destination);source.start(now+at);source.stop(now+at+duration);sceneSources.push(source);
   source.onended=()=>{source.disconnect();filter.disconnect();volume.disconnect();sceneSources=sceneSources.filter(v=>v!==source)};
  }
  if(cue==='shutter'){noise(0,.062,.20,3200,'highpass');noise(.022,.085,.12,1250);noise(.108,.073,.14,2200,'highpass');noise(.12,.11,.09,780)}
  else if(cue==='impact'){noise(.01,.14,.13,160)}else if(cue==='water'){noise(.01,1.5,.07,800)}else if(cue==='bell'){const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=1700;g.gain.setValueAtTime(.07,now);g.gain.exponentialRampToValueAtTime(.0001,now+.8);o.connect(g);g.connect(audio.destination);o.start(now);o.stop(now+.8);sceneSources.push(o)}else if(cue==='bus'){noise(.04,.9,.19,1900,'highpass');noise(.85,.18,.13,240)}
  else if(cue==='windchime'){
   [[.04,2400,.035],[.48,2850,.022]].forEach(([at,hz,level])=>{
    [1,2.76,4.1].forEach((ratio,i)=>{const o=audio.createOscillator(),g=audio.createGain(),t=now+at,d=1.6-i*.3;o.type='sine';o.frequency.value=hz*ratio;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level/(1+i*3),t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+d);sceneSources.push(o);o.onended=()=>{o.disconnect();g.disconnect();sceneSources=sceneSources.filter(v=>v!==o)}});
   });
  }
  else if(cue==='slide'){noise(.1,.65,.14,1300);noise(.76,.12,.13,220)}
  else if(cue==='shojiSlam'){noise(0,.13,.13,1650);noise(.105,.22,.27,245);noise(.11,.09,.11,1450)}
  else {const gravel=cue==='gravel';[.08,.42,.76].forEach(at=>{noise(at,.16,.18,180);noise(at+.015,gravel?.28:.12,gravel?.12:.04,gravel?2500:900)});if(cue==='room'){noise(1.05,.4,.1,1200);noise(1.44,.1,.1,240)}}
 }catch{}
}
function transitionScene(n,record){
 syncMusic();
 stopTimers();cancelTransition();transitioning=true;$('game-screen').inert=true;
 // 幕が透けている間に前の場面の人物を見せない。
 clearActors();
 $('dialogue-wrap').hidden=true;
 const overlay=$('scene-transition');overlay.classList.toggle('night',!!n.night);$('transition-day').textContent=n.day||'DAY 01';$('transition-caption').textContent=n.transition?.caption||'次の場所へ';$('transition-place').textContent=n.place;
 overlay.hidden=false;if(n.transition?.cue==='bus')sceneSound('bus');
 // 背景だけを幕の裏で切り替え、台詞とAUTOは幕が退いてから再開する。
 transitionTimers.push(setTimeout(()=>{applyNode(n);syncStage(null,false);$('scene-heading').classList.remove('visible')},500));
 transitionTimers.push(setTimeout(()=>{transitionTimers=[];transitioning=false;overlay.hidden=true;$('game-screen').inert=false;$('dialogue-wrap').hidden=false;present(record,true);$('dialogue').focus({preventScroll:true})},1800));
}
function toast(msg){$('toast').textContent=msg;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2600)}
function clickSound(){if(!prefs.sound)return;try{audio??=new (window.AudioContext||window.webkitAudioContext)();audio.resume().catch(()=>{});const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.setValueAtTime(750,audio.currentTime);o.frequency.exponentialRampToValueAtTime(500,audio.currentTime+.055);g.gain.setValueAtTime(.025,audio.currentTime);g.gain.exponentialRampToValueAtTime(.0001,audio.currentTime+.07);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.08)}catch{}}
function cancelAuto(){clearTimeout(autoTimer);autoTimer=0}
function stopTimers(){cancelAnimationFrame(raf);cancelAuto();clearTimeout(skipTimer);typing=false}
function scheduleAuto(){cancelAuto();if(auto&&playing&&!typing&&!transitioning&&!$('modal').open&&!$('dialogue-wrap').hidden&&!document.hidden&&!STORY[chapter][index]?.choice&&!STORY[chapter][index]?.end)autoTimer=setTimeout(next,Math.max(STORY[chapter][index]?.duration||0,prefs.autoDelay*1000+Array.from(currentText).length*30))}
function showAll(){cancelAnimationFrame(raf);typing=false;$('line-text').textContent=currentText;$('dialogue').setAttribute('aria-label',currentText+'　次の文章へ');scheduleAuto()}
function typeText(text){cancelAnimationFrame(raf);currentText=text;$('line-text').textContent='';$('dialogue').setAttribute('aria-label',text+'　次の文章へ');$('dialogue').scrollTop=0;const chars=Array.from(text);if(!prefs.speed||matchMedia('(prefers-reduced-motion: reduce)').matches){showAll();return}typing=true;const start=performance.now();function frame(t){const n=Math.floor((t-start)/prefs.speed);$('line-text').textContent=chars.slice(0,n).join('');if(n>=chars.length){typing=false;scheduleAuto()}else raf=requestAnimationFrame(frame)}raf=requestAnimationFrame(frame)}
function portraitPath(id,exp){return customArt[id+':'+exp]||A.characters[id]?.images[exp]||customArt[id+':neutral']||A.characters[id]?.images.neutral||`assets/characters/${id}-${exp}.svg`}
// Anchor the portrait fade to the text panel, excluding the floating name tab.
function alignPortraitFade(){
 alignPhoto();
 const host=$('actors'), panel=$('dialogue');
 const bounds=host.getBoundingClientRect(), box=panel.getBoundingClientRect();
 if(!bounds.height||!box.height)return;
 const end=Math.max(0,Math.min(bounds.height,box.top-bounds.top));
 // 台詞欄に接する最後の8〜16pxだけ透過させる。
 const length=Math.min(end,Math.max(8,Math.min(16,bounds.height*.018)));
 host.style.setProperty('--portrait-end',end+'px');
 host.style.setProperty('--portrait-start',(end-length)+'px');
}
if(typeof ResizeObserver!=='undefined'){
 const observer=new ResizeObserver(alignPortraitFade);
 for(const id of ['actors','dialogue-wrap','dialogue'])observer.observe($(id));
 window.addEventListener('resize',alignPortraitFade);
}else if(window.addEventListener){
 window.addEventListener('resize',alignPortraitFade);
}
function clearActors(){
 const host=$('actors');
 host.replaceChildren();
 host.dataset.count='0';
 host.classList.remove('stumble');
}
function renderActors(active=null){
 const host=$('actors');let visible=stage.actors.slice(0,3);
 if(!stage.castDirected&&active&&!visible.includes(active))visible=[...visible.slice(1),active];
 const current=Array.from(host.children);
 const same=current.length===visible.length&&current.every((box,i)=>box.dataset.character===visible[i]);
 if(!same)host.replaceChildren();
 const speaking=visible.includes(active)?active:null;
 host.dataset.count=visible.length;
 requestAnimationFrame(alignPortraitFade);
 visible.forEach((id,i)=>{const c=A.characters[id];if(!c)return;const exp=stage.expressions[id]||'neutral';
  const box=same?current[i]:document.createElement('div');
  box.className='actor '+(!speaking?'resting':id===speaking?'active':'inactive');box.style.setProperty('--actor-color',c.color);box.dataset.character=id;box.dataset.expression=exp;
  const img=same?box.children[0]:document.createElement('img');const src=portraitPath(id,exp);
  if(img.dataset.portraitSrc!==src){img.src=src;img.dataset.portraitSrc=src;}
  img.alt='';img.draggable=false;img.onerror=()=>{img.onerror=null;img.src=A.characters[id].images.neutral};
  if(!same){box.append(img);host.append(box);}
 });
}
function syncStage(active,showActors){
 const screen=$('game-screen');
 screen.classList.toggle('eyes-closed',stage.vision==='closed');
 screen.classList.toggle('eyes-waking',stage.vision==='waking');
 screen.classList.toggle('lights-out',stage.place==='客室・消灯後');
 screen.classList.toggle('neutral-backdrop',['dark','light'].includes(stage.bg));
 screen.classList.toggle('shrine-focus',stage.bg==='shrine'&&stage.place==='おかわりさまの祠');
 screen.classList.toggle('shrine-waterway-focus',stage.bg==='shrine'&&stage.place==='祠の脇・用水路');
 $('scene-bg').style.backgroundImage=`url("${A.backgrounds[stage.bg]}")`;
 screen.classList.toggle('night',stage.night);
 $('place-label').textContent=stage.place;
 $('day-label').textContent=stage.day;
 if(showActors)renderActors(active);
 else clearActors();
}
function applyNode(n){if(n.stageUpdate)Object.assign(stage,n.stageUpdate);if(n.exitActor)stage.actors=stage.actors.filter(id=>id!==n.exitActor);if(n.pair){for(const id of ['daisuke','takeru'])if(!stage.actors.includes(id))stage.actors.push(id);}if(n.scene){stage={...stage,vision:n.vision||null,bg:n.bg,place:n.place,day:n.day||'DAY 01',night:!!n.night,actors:n.actors||[],expressions:{}}}if(n.actors)stage.actors=[...n.actors];stage.castDirected=!!n.castDirected;if(n.expressions)Object.assign(stage.expressions,n.expressions);if(n.character){if(!n.castDirected&&!stage.actors.includes(n.character))stage.actors.push(n.character);stage.expressions[n.character]=n.expression||'neutral'} }
function snapshot(){return{version:VERSION,chapter,index,textPage,trail:[...trail],time:Date.now(),stage:clone(stage),notes:clone(notes)}}
function validSave(s){return s&&s.version===VERSION&&Object.hasOwn(STORY,s.chapter)&&Number.isInteger(s.index)&&s.index>=0&&s.index<STORY[s.chapter].length&&Array.isArray(s.trail)&&s.trail.length<=1000&&s.trail.every(i=>Number.isInteger(i)&&i>=0&&i<STORY[s.chapter].length)}
function saveAuto(){write('auto',snapshot());$('continue').disabled=false}
function showHeading(text){clearTimeout(headingTimer);$('scene-heading').textContent=text;$('scene-heading').classList.add('visible');headingTimer=setTimeout(()=>$('scene-heading').classList.remove('visible'),1700)}
function present(record=true,skipTransition=false){
 stopTimers();
 textPage=0;
 let n=STORY[chapter][index],guard=0;
 while(n&&guard++<50){
  if(n.nextChapter){moveTo(n.nextChapter);return}
  if(n.jump){index=STORY[chapter].findIndex(v=>v.label===n.jump);n=STORY[chapter][index];continue}
  if(n.note){if(!notes.some(v=>v.title===n.note.title)){notes.push(n.note);toast('手がかりを記録：'+n.note.title)}index++;n=STORY[chapter][index];continue}
  if(n.scene){if(!skipTransition){transitionScene(n,record);return}applyNode(n);index++;n=STORY[chapter][index];skipTransition=false;continue}
  break;
 }
 if(!n){throw new Error('Missing end node '+chapter)}
 // パンやスチル中も台本上の配役は更新し、通常の表示に戻った行で立ち絵を描く。
 syncMusic();
 const shot=shotAt();
 applyNode(n);syncStage(n.character,!shot&&!n.photo);
 $('water-map').hidden=!n.waterMap;$('game-screen').classList.toggle('water-map-mode',!!n.waterMap);
 $('rice-sign').hidden=!n.tableSign;
 const screen=$('game-screen');screen.classList.toggle('table-sign-mode',!!n.tableSign);screen.classList.toggle('horror-mode',n.mood==='horror');screen.classList.toggle('ghost-tale-mode',n.mood==='horror'&&n.speaker==='婆さん');screen.classList.toggle('silent-shot',!!n.silent);screen.classList.toggle('document-mode',!!n.document);
 $('story-card').hidden=!n.card;$('story-card').className='story-card '+(n.card||'');$('story-card-title').textContent=n.card==='ending'?(n.endingTitle||''):'';$('story-card-text').textContent=n.card==='ending'?n.text:'';
 $('choices').hidden=true;$('choices').replaceChildren();$('speaker').textContent=n.speaker||'旅の記録';$('speaker').classList.toggle('narration',!n.speaker);$('speaker').style.background=n.character?A.characters[n.character].color:'#dce3e5';$('speaker').hidden=!n.speaker;screen.classList.toggle('narration-mode',!n.speaker);$('dialogue-wrap').style.setProperty('--speaker-color',n.character?A.characters[n.character].color:'#b7c1c5');
 $('line-count').textContent=(index+1)+' / '+STORY[chapter].length;
 if(record&&trail.at(-1)!==index)trail.push(index);
 const wasSeen=!!seen[chapter+':'+index];seen[chapter+':'+index]=true;write('seen-v75',seen);saveAuto();
 const fast=skip&&wasSeen;
 presentPhoto(n,record&&!fast);
 if(n.cue)sceneSound(n.cue);
 $('actors').classList.toggle('stumble',!!n.effect);
 if(n.end||n.choice)stopCinematic();
 if(n.end){currentText=n.text;showAll();auto=false;stopSkip();$('auto').setAttribute('aria-pressed','false');endScene();return}
 if(n.choice){stopSkip();currentText=n.text;showAll();$('choices').hidden=false;n.options.forEach((o,k)=>{const b=document.createElement('button');b.textContent=o.text;b.onclick=()=>choose(k);$('choices').append(b)});return}
 if(shot){if(activeShot!==shot.key){cinematic(shot.shot);activeShot=shot.key}}else stopCinematic();
 textPages=n.textBeats|| (n.mood==='horror'&&n.speaker==='婆さん'?(n.text||'').split(/\n\s*\n/).filter(Boolean).flatMap(splitPages):splitPages(n.text||''));showTextPage();
 if(n.card){currentText=n.text||'';showAll()}
 if(skip){if(!wasSeen||n.reveal||n.card||n.silent){stopSkip()}else{showAll();finishPan();skipTimer=setTimeout(next,90)}}
}
function start(ch='ch01'){if(!Object.hasOwn(STORY,ch))return;cancelTransition();closeModal(false);stopTimers();chapter=ch;index=0;trail=[];notes=[];stopSkip();visited[ch]=true;write('visited-v3',visited);auto=false;playing=true;stage={bg:'village',place:'',day:'DAY 01',night:false,actors:[],expressions:{}};$('title-screen').hidden=true;$('game-screen').hidden=false;showUi();$('auto').setAttribute('aria-pressed','false');present();$('dialogue').focus({preventScroll:true})}
function next(){if(transitioning||!playing||$('modal').open||$('dialogue-wrap').hidden)return;if(typing){showAll();return}if(STORY[chapter][index]?.choice)return;if(STORY[chapter][index]?.end){endScene();return}clickSound();if(textPage+1<textPages.length){textPage++;showTextPage(true);if(skip){showAll();skipTimer=setTimeout(next,90)}return}index++;present()}
function choose(k){if(transitioning)return false;const n=STORY[chapter][index];if(!n?.choice||!Number.isInteger(k)||!n.options[k])return false;const o=n.options[k];clickSound();if(o.chapter){moveTo(o.chapter);return true}const dest=STORY[chapter].findIndex(v=>v.label===o.target);if(dest<0)return false;index=dest;present();$('dialogue').focus({preventScroll:true});return true}
function restore(s){if(!validSave(s)){toast('このデータは読み込めませんでした。');return false}cancelTransition();closeModal(false);stopTimers();chapter=s.chapter;index=s.index;trail=[...s.trail];notes=Array.isArray(s.notes)?s.notes:[];stage=s.stage&&A.backgrounds[s.stage.bg]?clone(s.stage):{bg:'village',place:'',day:'DAY 01',night:false,actors:[],expressions:{}};stopSkip();playing=true;auto=false;$('auto').setAttribute('aria-pressed','false');$('title-screen').hidden=true;$('game-screen').hidden=false;showUi();present(false,true);if(!STORY[chapter][index]?.choice&&!STORY[chapter][index]?.end){textPage=Math.max(0,Math.min(Number(s.textPage)||0,textPages.length-1));showTextPage()}return true}
function toTitle(){stopSkip();cancelTransition();stopTimers();auto=false;playing=false;syncMusic();closeModal(false);$('game-screen').hidden=true;$('title-screen').hidden=false;$('continue').disabled=!validSave(read('auto',null));$('start').focus({preventScroll:true})}
function openModal(title,html){stopSkip();if(typing)showAll();cancelAuto();modalCloseAction=null;$('modal-title').textContent=title;$('modal-content').innerHTML=html;if(!$('modal').open)$('modal').showModal();syncCameraPlayback()}
function closeModal(resume=true){if($('modal').open)$('modal').close();syncCameraPlayback();if(resume)scheduleAuto();if(modalCloseAction){const fn=modalCloseAction;modalCloseAction=null;fn()}}
function confirmAction(title,msg,fn){openModal(title,`<p>${escape(msg)}</p><div class="modal-actions"><button class="action-button" id="confirm-yes">進む</button><button class="action-button" id="confirm-no">戻る</button></div>`);$('confirm-yes').onclick=()=>{closeModal(false);fn()};$('confirm-no').onclick=()=>closeModal()}
function chapters(){const done=read('endings-v3',{});openModal('旅のしおり',`<p class="help">到達した章の冒頭から読み返せます。章を移動すると自動セーブが更新されます。</p>${Object.entries(CHAPTERS).filter(([id,c])=>!c.ending&&(visited[id]||id==='ch01')).map(([id,c])=>`<button class="chapter-card" data-chapter="${id}"><b>${escape(c.subtitle)}　${escape(c.title)}</b><span>${visited[id]?'読書中・読了':'未読'}</span></button>`).join('')}<h3>旅の結末</h3>${['end01','end02','true'].map(id=>`<p>${done[id]?escape(id==='true'?'ふたりぶんの夏休み。':CHAPTERS[id].title):'まだ見ていない結末'}</p>`).join('')}`);document.querySelectorAll('[data-chapter]').forEach(b=>b.onclick=()=>start(b.dataset.chapter))}
function endScene(){cancelAuto();stopSkip();const n=STORY[chapter][index],id=n.ending||'true',done=read('endings-v3',{});done[id]=true;write('endings-v3',done);openModal('旅のしおり',`<div class="end-card"><p>${id==='true'?'TRUE END':id==='end01'?'END 01':'END 02'}</p><strong>${escape(n.text)}</strong><p>お読みいただき、ありがとうございました。</p></div><p class="help">背景：画像生成／立ち絵：りむこ<br>BGM：OpenTracks（旧DOVA-SYNDROME）／わつぃ（原曲：ガレトコ）／PeriTune（CC BY 4.0）<br>非公式の二次創作作品です。</p><div class="modal-actions">${id!=='true'?'<button class="action-button" id="end-retry">分岐の直前へ</button>':''}<button class="action-button" id="end-chapters">旅のしおり</button><button class="action-button" id="end-title">タイトルへ</button></div>`);if($('end-retry'))$('end-retry').onclick=()=>{closeModal(false);const ch=id==='end01'?'ch05':'ch04',label=id==='end01'?'B1':'B0';chapter=ch;index=STORY[ch].findIndex(v=>v.label===label);trail=[];notes=[];stage={bg:'entrance',place:'旅館',day:'DAY 02',night:false,actors:[],expressions:{}};for(let j=0;j<index;j++){if(STORY[ch][j].scene)applyNode(STORY[ch][j]);if(STORY[ch][j].note)notes.push(STORY[ch][j].note)}present()};$('end-chapters').onclick=chapters;$('end-title').onclick=toTitle}
function slotScreen(mode){const slots=read('slots',{}),aut=read('auto',null);openModal(mode==='save'?'思い出を残す':'旅の続きを開く',`<p class="help">セーブはこのブラウザに保存されます。自動セーブは文章が進むたびに更新されます。</p><div class="save-grid">${(mode==='load'?['auto',1,2,3,4,5,6]:[1,2,3,4,5,6]).map(k=>{const s=k==='auto'?aut:slots[k],ok=validSave(s);return `<button class="save-card" data-slot="${k}" ${mode==='load'&&!ok?'disabled':''}><b>${k==='auto'?'AUTO SAVE':'SLOT '+String(k).padStart(2,'0')}</b><span>${ok?escape(CHAPTERS[s.chapter].title):'まだ記録がありません'}</span><small>${ok?new Date(s.time).toLocaleString('ja-JP')+' · '+(s.index+1)+'ページ':''}</small></button>`}).join('')}</div>`);document.querySelectorAll('[data-slot]').forEach(b=>b.onclick=()=>{const k=b.dataset.slot;if(mode==='load'){const s=k==='auto'?read('auto',null):read('slots',{})[k];if(validSave(s)&&playing)confirmAction('この記録を開きますか？','現在の場面から、選んだセーブの場面へ移動します。',()=>restore(s));else restore(s)}else{const commit=()=>{const all=read('slots',{});all[k]=snapshot();if(write('slots',all)){toast('SLOT '+k+' にセーブしました');slotScreen('save')}};if(validSave(read('slots',{})[k]))confirmAction('記録を上書きしますか？','SLOT '+k+' の記録を、現在の場面に更新します。',commit);else commit()}})}
function backlog(){const entries=trail.map(i=>STORY[chapter][i]).filter(n=>n.text&&!n.end);openModal('旅のことば',entries.length?entries.map(n=>`<div class="log-entry"><b>${escape(n.speaker||'旅の記録')}</b><p>${escape(n.text)}</p></div>`).join(''):'<p>まだ履歴はありません。</p>');$('modal').scrollTop=$('modal').scrollHeight}
function showUi(){$('dialogue-wrap').hidden=false;alignPhoto();$('game-header')?.classList.remove('hidden');$('show-ui').hidden=true;if(playing)scheduleAuto()}
function hideUi(){if(typing)showAll();cancelAuto();$('dialogue-wrap').hidden=true;$('show-ui').hidden=false;alignPhoto()}
function syncReadingSize(){
 const mobile=smallScreen.matches;
 const size=mobile?prefs.mobileSize:prefs.size;
 document.documentElement.style.setProperty('--text-size',size+'px');
 const slider=$('text-size');
 if(slider){
  slider.min=mobile?14:18;
  slider.max=mobile?29:32;
  slider.value=size;
  $('size-value').textContent=size+'px';
 }
}
function applyPrefs(){syncReadingSize();write('prefs',prefs)}
if(smallScreen.addEventListener)smallScreen.addEventListener('change',syncReadingSize);
else smallScreen.addListener?.(syncReadingSize);
function settings(){openModal('旅の設定',`<label class="setting">文字の速さ <input id="text-speed" type="range" min="0" max="80" step="5" value="${80-prefs.speed}" aria-label="文字の速さ"></label><label class="setting"><span>文字の大きさ <small id="size-value"></small></span><input id="text-size" type="range" step="1" aria-label="文字の大きさ"></label><label class="setting">AUTOの待ち時間 <input id="auto-delay" type="range" min="1" max="7" step=".5" value="${prefs.autoDelay}" aria-label="AUTOの待ち時間"></label><label class="setting">BGM <input id="bgm-toggle" type="checkbox" ${prefs.bgm?'checked':''} aria-label="BGM"></label><label class="setting"><span>BGM音量 <small id="bgm-value">${prefs.bgmVolume}%</small></span><input id="bgm-volume" type="range" min="0" max="100" step="1" value="${prefs.bgmVolume}" aria-label="BGM音量"></label><label class="setting">場面転換の効果音 <input id="scene-sound-toggle" type="checkbox" ${prefs.sceneSound?'checked':''} aria-label="場面転換の効果音"></label><label class="setting">操作音 <input id="sound-toggle" type="checkbox" ${prefs.sound?'checked':''} aria-label="操作音"></label><p class="help">クリック・Enter・Space：進む（表示中は全文表示）<br>L：履歴 ／ S：セーブ ／ A：AUTO ／ H：画面を隠す ／ Esc：メニュー<br>文字の速さを右端にすると、すぐ全文を表示します。<br>BGMは本編で流れます。ボイスは未収録です。</p>`);syncReadingSize();$('text-speed').oninput=e=>{prefs.speed=80-Number(e.target.value);applyPrefs()};$('text-size').oninput=e=>{prefs[smallScreen.matches?'mobileSize':'size']=Number(e.target.value);applyPrefs()};$('auto-delay').oninput=e=>{prefs.autoDelay=Number(e.target.value);applyPrefs()};
 $('bgm-volume').disabled=!prefs.bgm;
 $('bgm-toggle').onchange=e=>{
  prefs.bgm=e.target.checked;
  $('bgm-volume').disabled=!prefs.bgm;
  applyPrefs();syncMusic();
 };
 $('bgm-volume').oninput=e=>{
  prefs.bgmVolume=Number(e.target.value);
  $('bgm-value').textContent=prefs.bgmVolume+'%';
  applyPrefs();syncMusic();
 };
 $('scene-sound-toggle').onchange=e=>{prefs.sceneSound=e.target.checked;applyPrefs();if(!prefs.sceneSound)stopSceneSound()};$('sound-toggle').onchange=e=>{prefs.sound=e.target.checked;applyPrefs();clickSound()};}
function menu(){openModal('ひと休み',`<div class="modal-actions"><button class="action-button" id="menu-resume">ゲームに戻る</button><button class="action-button" id="menu-chapters">旅のしおり</button><button class="action-button" id="menu-settings">設定</button><button class="action-button" id="menu-title">タイトルへ</button></div>`);$('menu-resume').onclick=()=>closeModal();$('menu-chapters').onclick=chapters;$('menu-settings').onclick=settings;$('menu-title').onclick=()=>confirmAction('タイトルへ戻りますか？','現在の場面は自動セーブされています。',toTitle)}
function about(){openModal('この作品について',`<article class="work-notice">
<p><b>かえらずの夏</b><br><span lang="en">Summer's End</span><br>全１０章／３つのエンディング</p>
<h3>非公式の二次創作作品です</h3>
<p>本作は、個人が制作した非公式の二次創作ノベルゲームです。原作の権利者・制作会社・出版社・その他の公式関係者とは一切関係ありません。</p>
<p>原作のキャラクターや設定をもとに、独自の解釈・設定・展開を含みます。タケル×大輔のカップリング表現があり、原作とは異なる人物描写や関係性を含みます。</p>
<h3>生成AIの使用について</h3>
<p>本作の物語・シナリオおよび設定は、作者自身が考え、制作しています。キャラクターの立ち絵も作者自身が描いています。背景画像の制作とゲームシステムの制作・実装には、生成AIを使用しています。</p>
<p>AIによる生成物を含む作品であることをご確認のうえ、ご自身の判断で閲覧・プレイしてください。</p>
<h3>頒布形態について</h3>
<p>本作は、会場で頒布する資料集パンフレットに掲載したURLからプレイできる作品です。ゲーム自体の販売や、プレイ料金の徴収は行っていません。パンフレットの頒布価格は、資料集としての冊子に対して設定しています。</p>
<h3>URLのお取り扱いについて</h3>
<p>このURLは、会場でパンフレットを受け取ってくださった方に向けてご案内しています。</p>
<p><strong>URL・QRコードの第三者への共有、SNSやWebサイトへの掲載、転載はお控えください。</strong>パンフレットの写真を公開する場合も、URL・QRコードが写らないようお願いいたします。</p>
<p>下記のPeriTuneの楽曲を除き、ゲーム内の画像・音声・文章・プログラムなどの抽出、再配布、およびゲーム一式の転載・ミラー公開はお控えください。</p>
<h3>音楽</h3>
<p><a href="https://opentracks.com/help/articles/game_trpg/" target="_blank" rel="noopener noreferrer">OpenTracks（旧DOVA-SYNDROME）</a><br><a href="https://opentracks.com/bgm/detail/353" target="_blank" rel="noopener noreferrer">なんということはない日常</a>　こおろぎ<br><a href="https://opentracks.com/bgm/detail/22368" target="_blank" rel="noopener noreferrer">温泉街の夕べ</a>　のる<br><a href="https://opentracks.com/bgm/detail/11691" target="_blank" rel="noopener noreferrer">古話 -フルバナシ-</a>　MAKOOTO<br><a href="https://opentracks.com/bgm/detail/23123" target="_blank" rel="noopener noreferrer">霊能力</a>　ゆうり(Yuli Audio Craft)<br><a href="https://opentracks.com/bgm/detail/22683" target="_blank" rel="noopener noreferrer">おやすみの時間</a>　蒲鉾さちこ<br><a href="https://opentracks.com/bgm/detail/4882" target="_blank" rel="noopener noreferrer">夏祭りの露店通り</a>　KK</p>
<p>OpenTracksの音源を本作から抽出し、本作以外の用途に利用することを禁止します。プレイの際はこの利用条件をお守りください。</p>
<p><a href="https://garetoco.com/ja/material/96/" target="_blank" rel="noopener noreferrer">夏 / Summer</a>　作曲：わつぃ<br>原曲：ガレトコ（ゲーム用にループ編集）</p>
<p>BGM © <a href="https://peritune.com/" target="_blank" rel="noopener noreferrer">PeriTune</a> ／ <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a><br><a href="https://peritune.com/blog/2016/02/11/nostalgic/" target="_blank" rel="noopener noreferrer">Nostalgic</a> ／ <a href="https://peritune.com/blog/2022/05/03/recollection/" target="_blank" rel="noopener noreferrer">Recollection</a> ／ <a href="https://peritune.com/blog/2016/06/03/ominous/" target="_blank" rel="noopener noreferrer">Ominous</a> ／ <a href="https://peritune.com/blog/2016/08/11/suspense7/" target="_blank" rel="noopener noreferrer">Suspense7</a> ／ <a href="https://peritune.com/blog/2021/03/06/tatari/" target="_blank" rel="noopener noreferrer">Tatari</a></p>
<p>配布元のループ版を使用し、再生時に音量とフェードを調整しています。Ominous は M4A から MP3 に変換しました。 PeriTuneの楽曲には上記のライセンスが適用されます。</p>
<h3>内容に関するご注意</h3>
<p>本作には、閉鎖的な村の慣習、怪談、拘束、死や水難に関する描写など、不穏な内容を含みます。苦手な方はプレイをお控えください。実在の人物・地域・団体・風習を描写、批判する意図はありません。</p>
<h3>動作・公開について</h3>
<p>本作は個人制作のため、不具合や端末による表示の違いが生じる場合があります。内容の修正・更新や、公開の休止・終了を行う場合があります。</p>
<p>セーブデータは、この端末のブラウザ内に保存されます。ブラウザのデータを消去すると、セーブデータも失われます。</p>
<h3>ご感想・お問い合わせ</h3>
<p>ご感想や不具合のご連絡は、作者・りむこ（<a href="mailto:yakospon@gmail.com">yakospon@gmail.com</a>）までお願いいたします。</p>
<p>本作について、公式関係者へのお問い合わせはお控えください。</p>
</article>`)}

$('notes').onclick=notebook;$('skip').onclick=()=>{skip=!skip;$('skip').setAttribute('aria-pressed',String(skip));if(skip){auto=false;showAll();finishPan();next()}else stopSkip()};
$('start').onclick=()=>{if(validSave(read('auto',null)))confirmAction('最初から旅に出ますか？','自動セーブは新しい旅に更新されます。手動セーブは残ります。',()=>start());else start()};
$('continue').disabled=!validSave(read('auto',null));$('continue').onclick=()=>restore(read('auto',null));$('chapters').onclick=chapters;$('about').onclick=about;$('title-settings').onclick=settings;$('game-settings').onclick=settings;$('dialogue').onclick=next;$('game-menu').onclick=menu;$('backlog').onclick=backlog;$('save').onclick=()=>slotScreen('save');$('load').onclick=()=>slotScreen('load');$('auto').onclick=()=>{auto=!auto;$('auto').setAttribute('aria-pressed',String(auto));if(auto&&!typing)scheduleAuto();else cancelAuto()};$('hide-ui').onclick=hideUi;$('show-ui').onclick=showUi;$('close-modal').onclick=()=>closeModal();$('modal').addEventListener('cancel',e=>{e.preventDefault();closeModal()});$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});
document.addEventListener('keydown',e=>{if(transitioning||$('modal').open||!playing||e.repeat||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return;if(e.key==='Escape'){e.preventDefault();if($('dialogue-wrap').hidden)showUi();else menu();return}if(e.key.toLowerCase()==='h'){e.preventDefault();$('dialogue-wrap').hidden?showUi():hideUi();return}if($('dialogue-wrap').hidden)return;if((e.key===' '||e.key==='Enter')&&(e.target===document.body||e.target===$('dialogue'))){e.preventDefault();next()}else if(e.key==='ArrowRight'){e.preventDefault();next()}else if(e.key.toLowerCase()==='l'){e.preventDefault();backlog()}else if(e.key.toLowerCase()==='s'){e.preventDefault();slotScreen('save')}else if(e.key.toLowerCase()==='a'){e.preventDefault();$('auto').click()}});
document.addEventListener('visibilitychange',()=>{syncCameraPlayback();if(document.hidden)cancelAuto();else if(!typing)scheduleAuto()});
applyPrefs();
})();
