// Sing along to any song on YouTube.
//
// The video plays in YouTube's own player, so Belt never downloads or stores it. Belt listens on top:
// your Belter sings with you, your voice draws its line, and your take is recorded against the video's
// clock, so replay lines your voice up with the video again. There's no melody to score against, so a
// YouTube song gets the crowd's reaction and your highlights (highest note, longest note, time singing)
// instead of a percentage. Karaoke versions work best: the singer is gone and the words are on screen.
import {S} from './state.js';
import {$,paintMeter,pref,setPref} from './util.js';
import {DASH,songTitle} from './titles.js';
import {analyser,ctx,detectPitch,ensureCtx,getMic,micStream,onBluetooth,releaseMic,show,stayAwake} from './audio.js';
import {buildBelter,fmtLen,openPicker,poseBelter,renderWheel,stopPreview} from './picker.js';
import {getJSON,pickOwnFile} from './own-setup.js';
import {polish} from './echo.js';
import {parseLRC} from './own.js';
import {esc} from './util.js';
import {btTip,drawLane,livePitch,pinsAfterSong} from './stage.js';
import {authFor,kv,toast,toWav,uploadTake} from './account.js';
import {CROWD,recordPerformance} from './profile.js';
import {impulse,noteName} from './results.js';
import {backToParty,inParty,partyEmit,partyTurn} from './party.js';

/* ---------- Reading a link ---------- */
const ID=/^[\w-]{11}$/;
export function videoId(text){
  let s=String(text||'').trim();if(ID.test(s))return s;
  const m=s.match(/(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|youtu\.be)\/\S*/i);if(!m)return null;
  let u;try{u=new URL(/^https?:/i.test(m[0])?m[0]:'https://'+m[0]);}catch(e){return null;}
  const h=u.hostname.replace(/^(www|m|music)\./,'');
  if(h==='youtu.be'){const id=u.pathname.slice(1,12);return ID.test(id)?id:null;}
  const v=u.searchParams.get('v');if(v&&ID.test(v))return v;
  const p=u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/);return p?p[1]:null;
}
const KARAOKE=/karaoke|instrumental|backing track|sing[ -]?along|no vocals?|without vocals?|minus one|off vocal/i;
const KARAOKE_CHANNELS=/sing king|karafun|stingray|zoom karaoke|karaoke|singstar|lucky voice/i;
// "Rick Astley - Never Gonna Give You Up (Karaoke Version) | Sing King" → the song, the artist, and whether the singer is gone
export function readTitle(title,author){
  const raw=String(title||'').replace(/\s+/g,' ').trim(),by=String(author||'').trim();
  const kara=KARAOKE.test(raw)||KARAOKE_CHANNELS.test(by);
  let t=songTitle(raw.replace(/\s+(karaoke( version)?|instrumental|sing ?along)\s*$/i,''));
  const chan=by.replace(/VEVO$/i,'').replace(/\s-\sTopic$/i,'').replace(/\s*official$/i,'').replace(/([a-z])([A-Z])/g,'$1 $2').trim(); // TenaciousDVEVO → Tenacious D
  const lt=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,'');
  let artist='',name=t;const m=t.match(DASH);
  if(m){artist=m[1].trim();name=m[2].trim();
    if(chan&&lt(name)===lt(chan)&&lt(artist)!==lt(chan))[artist,name]=[name,artist]; // "Song - Artist"
    // "Shaggy feat. Rayvon - Angel": the guest goes with the song, like on the record
    const f=artist.match(/^(.+?)\s+(?:ft\.?|feat\.?|featuring)\s+(.+)$/i);if(f&&!/\(feat\./i.test(name)){artist=f[1].trim();name=`${name} (feat. ${f[2].trim()})`;}}
  else if(!kara)artist=chan;
  name=songTitle(name,artist)||raw||'Your YouTube song';
  return {name,artist,kara};
}

/* ---------- YouTube's player ---------- */
let apiP=null;
function ytApi(){
  if(window.YT&&window.YT.Player)return Promise.resolve(window.YT);
  if(apiP)return apiP;
  apiP=new Promise((res,rej)=>{
    const prev=window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady=()=>{try{if(prev)prev();}catch(e){}res(window.YT);};
    const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.async=true;
    s.onerror=()=>{apiP=null;rej(new Error('YouTube didn’t load'));};document.head.appendChild(s);
    setTimeout(()=>{if(!(window.YT&&window.YT.Player)){apiP=null;rej(new Error('YouTube didn’t load'));}},15000);
  });
  return apiP;
}
// a fresh player in `box`; resolves once it's ready
export function player(box,id,on={}){
  box.innerHTML='<div></div>';
  return ytApi().then(YT=>new Promise(res=>{
    const p=new YT.Player(box.firstChild,{videoId:id,width:'100%',height:'100%',
      playerVars:{playsinline:1,rel:0,fs:0,iv_load_policy:3,modestbranding:1,origin:location.origin},
      events:{onReady:()=>res(p),onStateChange:e=>on.state&&on.state(e.data,p),onError:e=>on.error&&on.error(e.data,p)}});
  }));
}
export const kill=p=>{try{p&&p.destroy();}catch(e){}};
const WHY={2:'That link doesn’t point to a video.',100:'That video is private or has been taken down.',101:'This video can’t play outside YouTube. Karaoke channels usually allow it, so try a karaoke version.',150:'This video can’t play outside YouTube. Karaoke channels usually allow it, so try a karaoke version.'};
const why=code=>WHY[code]||WHY[code===152||code===153?150:0]||'This video won’t play here. Try another link.';

/* ---------- On the song wheel: pasted links, saved YouTube songs, and "find it on YouTube" ---------- */
// The picker asks S.yt for these. Each is a wheel entry: {title, meta, color, go (button text), goOff, lvl, yt:{...}}.
// saved songs get today's cleanup too, so older names ("Tenacious D- Tribute") come out right
const tidy=x=>{const r=readTitle(x.artist?`${x.artist} - ${x.name}`:x.name,'');const a=r.artist||x.artist||'';return {...x,name:r.name||x.name,artist:/\s/.test(a)?a:a.replace(/([a-z])([A-Z])/g,'$1 $2')};};
const items=new Map(),saved=()=>{try{return (JSON.parse(pref('ytSongs','[]'))||[]).map(tidy);}catch(e){return [];}};
function remember(song){const l=saved().filter(x=>x.id!==song.id);l.unshift({id:song.id,name:song.name,artist:song.artist||'',kara:!!song.kara,dur:song.dur||0});setPref('ytSongs',JSON.stringify(l.slice(0,40)));}
function entry(key,make){if(!items.has(key))items.set(key,make());return items.get(key);}
function playable(e,song){
  Object.assign(e.yt,song,{ok:true,state:'ok'});e.title=song.name;e.artist=song.artist||'';
  e.meta=[song.artist||'YouTube',song.dur?fmtLen(song.dur):''].filter(Boolean).join(' · '); // like your own songs: artist · length (the YouTube mark sits in front)
  e.lvl=song.kara?'Karaoke':'With singer';e.go=`Sing ${song.name}`;e.goOff=false;e.act=null;
}
let probeP=null,checking=null;
function linkItem(text){
  const id=videoId(text);
  if(!id)return /youtu\.?be|youtube\./i.test(text)?entry('bad',()=>({yt:{state:'bad'},title:'That link isn’t a video',meta:'On the video, tap Share, then Copy link',color:'#ff5d8f',go:'Paste a different link',goOff:true})):null;
  const known=saved().find(x=>x.id===id);
  return entry('v:'+id,()=>{
    const e={yt:{id,state:'checking'},title:known?known.name:'Checking the video',meta:'YouTube',color:colorOf(id),go:'Checking the video',goOff:true};
    if(known){playable(e,known);return e;}
    check(e);return e;
  });
}
// Before anyone takes the stage, check the video really plays here: a muted, hidden player tries it.
function probe(id){
  return new Promise(async res=>{
    let done=false,p=null;const end=r=>{if(done)return;done=true;clearTimeout(to);
      let d={};try{d=p&&p.getVideoData?p.getVideoData()||{}:{};}catch(e){}
      const dur=p&&p.getDuration?+p.getDuration()||0:0;kill(p);if(probeP===p)probeP=null;res({...r,title:d.title||'',author:d.author||'',dur});};
    const to=setTimeout(()=>end({ok:true}),5000); // couldn't tell (some phones never autoplay): let the stage find out
    try{kill(probeP);p=await player($('ytProbe'),id,{state:s=>{if(s===1)end({ok:true});},error:c=>end({ok:false,code:c})});probeP=p;if(done){kill(p);return;}
      try{p.mute();p.playVideo();}catch(e){}}
    catch(e){end({ok:false,net:true});}
  });
}
async function check(e){
  const id=e.yt.id;checking=id;const r=await probe(id);
  if(r.net){items.delete('v:'+id);Object.assign(e,{title:'Couldn’t reach YouTube',meta:'Check your connection',go:'Try again',goOff:false,act:'retry'});}
  else if(!r.ok){const t=r.title?readTitle(r.title,r.author):null;e.yt.state='blocked';e.yt.find=t;
    Object.assign(e,{title:t?t.name:'This video',meta:why(r.code),lvl:'Can’t play here',go:'Find a karaoke version',goOff:false,act:'find'});}
  else{const t=readTitle(r.title,r.author);playable(e,{id,...t,dur:r.dur});
    if(!t.kara)toast('This one has the singer in it.',{label:'Find karaoke',ms:6000,fn:()=>window.open('https://www.youtube.com/results?search_query='+encodeURIComponent([t.artist,t.name,'karaoke'].filter(Boolean).join(' ')),'_blank','noopener')});}
  if(videoId($('q').value)===id&&$('pick').classList.contains('on'))renderWheel(e);
}
// Into the stage with a YouTube song: the mic first (it needs the tap), then remember it on the YouTube chip
async function singYT(song,btn){
  ensureCtx();const was=btn&&btn.textContent;if(btn){btn.disabled=true;btn.textContent='Getting the mic';}
  const ok=await getMic(false); // no phone-call echo cancelling: on Android it ducks the song whenever it hears a voice (even the singer's). Cleanup happens after you sing
  if(btn){btn.disabled=false;btn.textContent=was;}
  if(!ok){toast('Belt needs your microphone to hear you sing. Allow it for this site in your browser settings.');return false;}
  remember(song);if($('q').value){$('q').value='';$('q').dispatchEvent(new Event('input'));}
  stage(song);return true;
}
async function choose(e){
  if(e.act==='find')return window.open('https://www.youtube.com/results?search_query='+encodeURIComponent([e.yt.find&&e.yt.find.artist,e.yt.find&&e.yt.find.name,'karaoke'].filter(Boolean).join(' ')),'_blank','noopener');
  if(e.act==='retry'){$('q').dispatchEvent(new Event('input'));return;}
  if(!e.yt.ok)return;
  singYT({id:e.yt.id,name:e.yt.name,artist:e.yt.artist,kara:e.yt.kara,dur:e.yt.dur},$('pickGo'));
}

/* ---------- Add a song: From YouTube or From your files ---------- */
// "Use your own song" opens this. Files go straight to the phone's file picker; YouTube opens a paste box right here.
let addPick=null,addSeen=null,addTok=0,addT=0;
const addMsg=(t,warn)=>{const m=$('addMsg');m.textContent=t||'';m.classList.toggle('warn',!!warn);};
function addReset(){addPick=null;addSeen=null;$('addFound').hidden=true;$('addGo').disabled=true;$('addGo').textContent='Sing it';addMsg('');$('addHelp').hidden=false;$('addFind').textContent='Find a karaoke version on YouTube';}
export function openAdd(){
  stopPreview();const sh=$('addSheet');sh.dataset.v='pick';$('addYT').setAttribute('aria-pressed','false');
  $('addUrl').value='';addReset();$('scrim').classList.add('on');sh.classList.add('on');
}
export function closeAdd(){$('addSheet').classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');addTok++;}
async function addCheck(text){
  const t=++addTok,id=videoId(text);addReset();
  if(!String(text||'').trim())return;
  if(!id){addMsg('That doesn’t look like a YouTube link. On the video, tap Share, then Copy link.',true);return;}
  $('addHelp').hidden=true;$('addFound').hidden=false;$('addFound').classList.add('wait');
  $('addThumb').style.display='';$('addThumb').src=`https://i.ytimg.com/vi/${id}/mqdefault.jpg`;$('addName').textContent='Checking the video';$('addBy').textContent='';$('addTag').hidden=true;
  const known=saved().find(x=>x.id===id);
  const r=known?{ok:true,title:'',author:'',dur:known.dur}:await probe(id);if(t!==addTok)return;
  $('addFound').classList.remove('wait');
  if(r.net){$('addFound').hidden=true;addMsg('Couldn’t reach YouTube. Check your connection and try again.',true);return;}
  const info=known?{name:known.name,artist:known.artist,kara:known.kara}:readTitle(r.title,r.author);addSeen=info;
  if(!r.ok){$('addName').textContent=info.name||'This video';$('addBy').textContent='';addMsg(why(r.code),true);return;}
  addPick={id,...info,dur:r.dur};
  $('addName').textContent=info.name;$('addBy').textContent=[info.artist,r.dur?fmtLen(r.dur):''].filter(Boolean).join(' · ');
  const tag=$('addTag');tag.hidden=false;tag.textContent=info.kara?'Karaoke version':'Singer included';tag.classList.toggle('warn',!info.kara);
  if(!info.kara)addMsg('The original singer will sing along with you. For just your voice, find a karaoke version.');
  $('addFind').textContent=info.kara?'Find a different version':'Find a karaoke version on YouTube';
  $('addGo').disabled=false;$('addGo').textContent=`Sing ${info.name}`;
}
$('ownBtn').onclick=openAdd;$('emptyAdd').onclick=openAdd;
$('addYT').onclick=()=>{const sh=$('addSheet'),on=sh.dataset.v!=='yt';sh.dataset.v=on?'yt':'pick';$('addYT').setAttribute('aria-pressed',String(on));};  // no keyboard: most people arrive with a link copied, and Paste is one tap
$('addFiles').onclick=()=>{closeAdd();pickOwnFile();};
$('addClose').onclick=closeAdd;
$('scrim').addEventListener('click',()=>{if($('addSheet').classList.contains('on'))closeAdd();});
$('addThumb').onerror=()=>{$('addThumb').style.display='none';};
$('addUrl').addEventListener('input',()=>{clearTimeout(addT);addT=setTimeout(()=>addCheck($('addUrl').value),250);});
$('addUrl').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(!$('addGo').disabled)$('addGo').click();}});
// Paste reads the clipboard straight away (it must start inside the tap). iPhones show a small "Paste" bubble to allow it.
// Some browsers (Opera on Android, Firefox) never let a page read it: then Paste opens the box with the keyboard,
// where Android keyboards offer the copied link right above the keys. Belt remembers, so the next time is one tap.
function pasteByHand(){
  const box=$('addUrl');box.focus();
  addMsg(/android/i.test(navigator.userAgent)?'Tap your copied link just above the keyboard, or press and hold the box and choose Paste.':'Press and hold the box, then choose Paste.');
}
$('addPaste').onclick=()=>{
  $('addPaste').classList.remove('nudge');
  const cb=navigator.clipboard;
  if(!cb||!cb.readText||pref('noClip','0')==='1')return pasteByHand();
  let done=false;const wait=setTimeout(()=>{if(!done)addMsg('Tap Paste in the little bubble to let Belt read your link.');},400);
  cb.readText().then(t=>{
    done=true;clearTimeout(wait);t=String(t||'').trim();
    if(!t){addMsg('Nothing copied yet. On YouTube, tap Share under the video, then Copy link.',true);return;}
    const box=$('addUrl');box.value=t;box.blur();addCheck(t);
  },()=>{done=true;clearTimeout(wait);setPref('noClip','1');pasteByHand();});
};
// back from YouTube with a link copied: point at Paste (no keyboard)
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&$('addSheet').classList.contains('on')&&$('addSheet').dataset.v==='yt'&&!addPick){const b=$('addPaste');b.classList.remove('nudge');void b.offsetWidth;b.classList.add('nudge');}});
// when the keyboard does open, lift sheets above it so the box stays in view
if(window.visualViewport){const vv=visualViewport,fit=()=>{const kb=Math.max(0,innerHeight-vv.height-vv.offsetTop);document.documentElement.style.setProperty('--kb',kb>80?kb+'px':'0px');};vv.addEventListener('resize',fit);vv.addEventListener('scroll',fit);}
$('addUrl').addEventListener('focus',()=>setTimeout(()=>$('addUrl').scrollIntoView({block:'nearest',behavior:'smooth'}),320));
$('addGo').onclick=async()=>{if(!addPick)return;const p=addPick;if(await singYT(p,$('addGo')))closeAdd();};

S.yt={
  saved:()=>saved().map(x=>({...x,name:songTitle(x.name,x.artist)})).map(x=>{const e=entry('v:'+x.id,()=>({yt:{id:x.id},color:colorOf(x.id)}));playable(e,x);return e;}),
  linkItem,choose,openAdd,
};

/* ---------- The words: Belt finds them from the song's name and artist ---------- */
// LRCLIB has words for most songs, often timed. Timed words are only trusted when they're for the same
// recording (the lengths match within a couple of seconds, and it isn't a live or acoustic version);
// otherwise Belt shows the words without timing, to scroll through, and says they may differ.
const VERSION=/\b(live|acoustic|unplugged|remix|demo|stripped)\b/i;
export async function findWords(song){
  const name=String(song.name||'').replace(/\s*[([][^)\]]*[)\]]/g,'').replace(/\s+[-–—]\s+(live|acoustic|unplugged).*$/i,'').trim();
  if(!name)return null;const enc=encodeURIComponent,variant=VERSION.test(song.name||'');
  // artist names compared by their letters only: "TenaciousD", "Tenacious D" and "tenacious-d" are the same band
  const letters=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g,''),a=letters(song.artist);
  const same=x=>!a||letters(x.artistName).includes(a)||a.includes(letters(x.artistName));
  const usable=l=>(l||[]).filter(x=>!x.instrumental&&(x.syncedLyrics||x.plainLyrics));
  let list=[];
  try{
    if(song.artist)list=usable(await getJSON(`https://lrclib.net/api/search?track_name=${enc(name)}&artist_name=${enc(song.artist)}`,8000));
    if(!list.length)list=usable(await getJSON(`https://lrclib.net/api/search?q=${enc([song.artist,name].filter(Boolean).join(' '))}`,8000)).filter(same);
    if(!list.length)list=usable(await getJSON(`https://lrclib.net/api/search?track_name=${enc(name)}`,8000)).filter(same); // the title alone, then the right artist
  }catch(e){return null;}
  if(!list.length)return null;
  const dur=+song.dur||0,gap=x=>dur&&x.duration?Math.abs(x.duration-dur):99;
  list.sort((a,b)=>gap(a)-gap(b)||(!!b.syncedLyrics-!!a.syncedLyrics));
  const best=list[0],timed=!variant&&best.syncedLyrics&&gap(best)<=2.5;
  if(timed){const lines=parseLRC(best.syncedLyrics).filter(l=>l.text&&!/^[♪♫\s]+$/.test(l.text));if(lines.length>3)return {timed:true,lines};}
  const plain=(best.plainLyrics||String(best.syncedLyrics||'').replace(/\[[^\]]*\]/g,'')).split(/\r?\n/).map(x=>x.trim());
  return {timed:false,lines:plain.map(text=>({text})),differs:variant||gap(best)>8};
}
function paintWords(){
  const w=Y&&Y.words,box=$('ytWords');
  if(!w){box.hidden=true;$('ytWordsShow').hidden=true;$('yt').classList.remove('words');return;}
  $('ytWordsBody').innerHTML=w.lines.map((l,i)=>l.text?`<p data-i="${i}">${esc(l.text)}</p>`:'<p class="gap"></p>').join('');
  $('ytWordsBody').classList.toggle('timed',!!w.timed);$('ytWordsBody').scrollTop=0;Y.wIdx=-1;
  $('ytWordsNote').textContent=w.timed?'Words':w.differs?'Words may differ in this version':'Words · scroll along';
  showWords(Y.wordsOn);
}
function showWords(on){
  if(!Y)return;Y.wordsOn=on;const has=!!Y.words;
  $('ytWords').hidden=!(has&&on);$('ytWordsShow').hidden=!(has&&!on);$('yt').classList.toggle('words',has&&on);
}
$('ytWordsBtn').onclick=()=>{showWords(false);setPref('ytWords','0');};
$('ytWordsShow').onclick=()=>{showWords(true);setPref('ytWords','1');};
// timed words follow the video: the line being sung lights up and stays in view
function followWords(){
  const w=Y.words;if(!w||!w.timed||!Y.wordsOn)return;
  const vt=vNow()+.15;let i=-1;for(let k=0;k<w.lines.length;k++)if(w.lines[k].t<=vt)i=k;
  if(i===Y.wIdx)return;Y.wIdx=i;
  const body=$('ytWordsBody');body.querySelectorAll('p').forEach(p=>{const k=+p.dataset.i;p.classList.toggle('now',k===i);p.classList.toggle('past',p.dataset.i!=null&&k<i);});
  const el=body.querySelector('p.now')||body.querySelector('p');
  if(el)body.scrollTo({top:Math.max(0,el.getBoundingClientRect().top-body.getBoundingClientRect().top+body.scrollTop-body.clientHeight*.3),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}

/* ---------- The stage ---------- */
// Y is the session on the YouTube stage: the song, its player and your take.
let Y=null,raf=0;
const COLORS=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const colorOf=id=>COLORS[[...id].reduce((a,c)=>a+c.charCodeAt(0),0)%COLORS.length];
const vNow=()=>Y&&Y.p&&Y.p.getCurrentTime?+Y.p.getCurrentTime()||0:0;
function setMode(m){Y.mode=m;$('yt').dataset.mode=m;if(m!=='sing')$('yt').style.setProperty('--lvl','0');}
// top right: Ready, then Recording with the time you've recorded, or Paused
function recPill(st){
  const t=st==='rec'?'Recording '+fmtLen(recorded()):st==='paused'?'Paused':'Ready';
  if(Y&&Y.recS===t)return;if(Y)Y.recS=t;$('ytRec').dataset.s=st;$('ytRecT').textContent=t;
}
function hint(t){const h=$('ytHint');h.textContent=t;h.classList.remove('is-note');if(Y)Y.note=null;}
export async function stage(song,take){
  cancelAnimationFrame(raf);if(Y)kill(Y.p);stopVoice();
  Y={...song,mode:'load',p:null,playing:false,ended:false,segs:[],seg:null,lastVt:-1,lt:0,lastF:performance.now(),center:57,take:take||null,
    sent:false,note:'',lv:0,recS:'',v:null,vlo:null,vhi:null,song:{notes:[],minM:51,maxM:63,own:false,nowAt:.84,span:5,trail:5,light:true,accent:colorOf(song.id)}};
  document.documentElement.style.setProperty('--song',colorOf(song.id));
  $('ytSingTitle').textContent=song.name;$('ytSingBy').textContent=song.artist||'';
  const amb=$('ytAmb');amb.onerror=()=>amb.removeAttribute('src');amb.src=`https://i.ytimg.com/vi/${song.id}/hqdefault.jpg`; // the video's own picture lights the stage
  recPill('ready');
  S.run={yt:true,rec:false,chunks:[],recT:null,pt0:null,trail:[],lvl:0,lastM:null,sm:null,disp:null,dispT:0,pop:null,range:'',dotY:null,rlo:null,rhi:null,sung:[],ns:new Map(),abuf:new Float32Array(2048)};
  setMode(take?'done':'load');hint('Loading the video');
  ['ytMe','ytCheer'].forEach(i=>buildBelter($(i)));
  show('yt');stayAwake(!take);if(!take&&onBluetooth())btTip();
  else if(!take&&!song.kara&&!pref('ytEarTip',''))setTimeout(()=>{setPref('ytEarTip','1');toast('This video has the singer in it. For a recording that’s just you, sing with earphones in.',{ms:7000});},1800);
  if(take)paintDone();
  // the words: from the song's name and artist, shown whenever Belt finds them. You can hide them, or the video; Belt remembers.
  Y.words=null;Y.wordsOn=pref('ytWords','1')==='1';paintWords();videoOn(pref('ytVideo','1')==='1');
  if(!take){const me=Y;findWords(song).then(w=>{if(Y===me&&w){Y.words=w;paintWords();}});}
  try{
    Y.p=await player($('ytFrame'),song.id,{state:onState,error:onError});
    if(!Y||Y.id!==song.id)return;
    if(!take){setMode('sing');hint('Tap play on the video and sing along. Belt listens while it plays.');try{Y.p.playVideo();}catch(e){}}
  }catch(e){if(Y&&Y.id===song.id){setMode(take?'done':'sing');hint('Couldn’t reach YouTube. Check your connection, then try again.');}}
  raf=requestAnimationFrame(loop);
}
function onError(code){
  if(!Y)return;
  if(Y.mode==='done'){toast(why(code));return;}
  setMode('sing');hint(why(code));S.run.rec=false;
}
// Playing, paused, buffering, ended: recording runs only while the video plays, and each stretch of
// playing gets its own match between the phone's clock and the video's.
function onState(s){
  if(!Y)return;
  const was=Y.playing;Y.playing=s===1;paintPP();
  if(Y.mode==='sing'){
    if(Y.playing&&!was){Y.seg={c0:ctx.currentTime,c1:null,offs:[]};Y.segs.push(Y.seg);S.run.rec=true;hint('Sing along!');}
    if(!Y.playing&&was){closeSeg();S.run.rec=false;}
    if(s===2)hint('Paused. Tap play on the video to keep going.');
    if(s===0){Y.ended=true;finish();}
  }else if(Y.mode==='done'){
    if(!Y.playing)stopVoice();
    $('ytPlay').setAttribute('aria-label',Y.playing?'Pause your take':'Play your take');$('ytPlayIcon').innerHTML=Y.playing?PAUSE:PLAY;
  }
}
function closeSeg(){if(Y.seg){Y.seg.c1=ctx.currentTime;Y.seg=null;}}
// The video's clock is read in steps; the freshest reading right after a step is the most accurate,
// so each stretch keeps the readings taken the moment the clock moved.
function watchClock(){
  const vt=vNow();if(vt===Y.lastVt)return;Y.lastVt=vt;
  const off=vt-ctx.currentTime;if(!Y.seg)return;
  const o=Y.seg.offs;
  if(o.length>=3){const ref=med(o);if(Math.abs(off-ref)>.4){closeSeg();Y.seg={c0:ctx.currentTime,c1:null,offs:[]};Y.segs.push(Y.seg);}} // you scrubbed the video
  Y.seg.offs.push(off);
}
const med=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1];};
const pct=(s,q)=>s[Math.min(s.length-1,Math.max(0,Math.floor(s.length*q)))];
const segOff=sg=>{if(!sg.offs.length)return null;const s=[...sg.offs].sort((a,b)=>a-b);return pct(s,.8);};

const micBuf=new Float32Array(1024);let micLv=0;
function meter(){
  if(!analyser)return;analyser.getFloatTimeDomainData(micBuf);let e=0;for(let i=0;i<micBuf.length;i++)e+=micBuf[i]*micBuf[i];
  const db=20*Math.log10(Math.sqrt(e/micBuf.length)+1e-6),v=Math.max(0,Math.min(1,(db+58)/40));micLv=v>micLv?v:micLv*.9+v*.1;
  paintMeter($('ytMeter'),micLv);
}
let liveT=0;
function loop(){
  if(!Y||!$('yt').classList.contains('on'))return;
  const now=performance.now(),dt=Math.min(.1,(now-Y.lastF)/1000);Y.lastF=now;
  if(Y.mode==='done'){followVoice();poseBelter($('ytCheer')._b,Y.playing?.35+.3*Math.max(0,Math.sin(now/260)):0,0,now);raf=requestAnimationFrame(loop);return;}
  const r=S.run;let pm=null,lvl=0;
  if(Y.playing){
    Y.lt+=dt;watchClock();
    if(analyser){const a=r.abuf;analyser.getFloatTimeDomainData(a);let e=0;for(let i=0;i<a.length;i++)e+=a[i]*a[i];lvl=Math.sqrt(e/a.length);if(lvl>.008)pm=livePitch(a,ctx.sampleRate);}
    if(pm!=null&&(pm<36||pm>90))pm=null;
  }
  r.lvl=lvl;
  if(pm!=null){
    r.sm=r.sm==null||Math.abs(pm-r.sm)>1.5?pm:r.sm+(pm-r.sm)*.5;
    let mm=r.sm;const ref=r.lastM??Y.center;while(mm-ref>6)mm-=12;while(ref-mm>6)mm+=12;
    if(r.disp==null||Math.abs(mm-r.disp)>2.5)r.disp=mm;else r.disp+=(mm-r.disp)*(1-Math.exp(-dt/.13));
    r.trail.push({t:Y.lt,m:r.disp,ok:null});r.lastM=r.disp;
    // the lane follows your voice: it slowly re-centres on where you're singing
    Y.center+=(r.disp-Y.center)*.02;Y.song.minM=Y.center-6;Y.song.maxM=Y.center+6;
    r.sung.push(r.sm);
    if(r.sung.length%30===0&&r.sung.length>=90){const q=r.sung.slice(-400).sort((a,b)=>a-b),md=q[q.length>>1];r.range=RANGE.find(x=>md<x[0])[1]+' range';}
  }else if(Y.playing){r.sm=null;r.disp=null;r.trail.push({t:Y.lt,m:null,ok:null});}
  while(r.trail.length&&r.trail[0].t<Y.lt-5.2)r.trail.shift();
  const loud=pm!=null?Math.min(1,.25+lvl*12):0,lift=pm!=null?Math.max(0,Math.min(1,(r.disp-Y.song.minM)/12)):0;
  poseBelter($('ytMe')._b,loud,lift,now);
  Y.lv=Y.lv*.86+loud*.14;$('yt').style.setProperty('--lvl',Y.lv.toFixed(3)); // the light breathes with your voice
  recPill(Y.playing?'rec':Y.segs.length?'paused':'ready');
  if(Y.playing)moments(r.disp,pm!=null?lvl:0,dt,now);
  ribbon($('ytLane'),Y.lt);meter();followWords();
  // in a party, the room sees you singing
  if(partyTurn()&&now-liveT>300){liveT=now;
    if(!Y.sent){Y.sent=true;partyEmit({t:'pick',song:Y.name,artist:Y.artist||'',yt:true});}
    partyEmit({t:'live',loud:Math.min(1,lvl*12+(pm!=null?.25:0)),score:-1,line:''});}
  raf=requestAnimationFrame(loop);
}
/* ---------- Your voice, without a song to compare it to ---------- */
// No note names and no dots. A smooth ribbon of your voice (higher when you sing higher, thicker when you sing
// louder), the highest you've reached so far as a line to beat, and plain words for the moments that matter:
// holding a note, beating your longest or highest, and whether the mic can hear you well. The two counters are
// the same highlights you get at the end.
function moments(m,lvl,dt,now){
  const v=Y.v||(Y.v={pts:[],hold:0,holdM:null,best:0,high:null,sung:0,steady:0,msg:null,msgT:0,quietT:0,loudT:0,shown:''});
  v.pts.push({t:Y.lt,m:m??null,l:lvl});while(v.pts.length&&v.pts[0].t<Y.lt-6.2)v.pts.shift();
  if(m!=null){
    v.sung+=dt;
    if(v.holdM!=null&&Math.abs(m-v.holdM)<.65){v.hold+=dt;v.holdM+=(m-v.holdM)*.05;}
    else{if(v.hold>=1.5&&v.hold>v.best+.2&&v.best>0)pop('Longest note yet! '+v.hold.toFixed(1)+'s');if(v.hold>v.best)v.best=v.hold;v.hold=0;v.holdM=m;}
    v.steady=Math.abs(m-(v.lastM??m))<.4?v.steady+dt:0;v.lastM=m;
    // a new high only counts once it's held a moment, and after you've warmed up
    if(v.steady>.25&&(v.high==null||m>v.high)){if(v.high!=null&&v.sung>8&&m>v.high+.9)pop('New high note!');v.high=v.high==null?m:Math.max(v.high,m);}
  }else{if(v.hold>v.best)v.best=v.hold;if(v.hold)v.gap=(v.gap||0)+dt;if((v.gap||0)>.2){v.hold=0;v.holdM=null;v.gap=0;}}
  // is the mic hearing you well? quiet while the song plays, or into the red
  let pk=0;if(analyser){const a=S.run.abuf;for(let i=0;i<a.length;i+=4){const x=Math.abs(a[i]);if(x>pk)pk=x;}}
  v.quietT=m==null&&lvl<.004?v.quietT+dt:0;v.loudT=pk>.97?v.loudT+dt:Math.max(0,v.loudT-dt*.5); // too loud = close to distorting
  let say='',cls='';
  if(v.msg&&now-v.msgT<2200){say=v.msg;cls='pop';}
  else if(v.hold>=1.2){say=`Hold it… ${v.hold.toFixed(1)}s`;cls='hold';}
  else if(v.loudT>.8)say='A bit loud. Hold the phone a little further away';
  else if(v.sung>3&&v.quietT>6)say='Sing out a little louder';
  else say='Sing along!'; // steady: on a speaker Belt can't tell your voice from the singer's, so it doesn't claim to
  const k=say+'|'+cls;if(k!==v.shown){v.shown=k;const h=$('ytHint');h.textContent=say;h.className='yt-hint'+(cls?' '+cls:'');}
  const longest=Math.max(v.best,v.hold);$('ytLongest').textContent=longest>=.3?longest.toFixed(1)+'s':'–';$('ytSungT').textContent=fmtLen(v.sung);
}
function pop(t){if(!Y||!Y.v)return;Y.v.msg=t;Y.v.msgT=performance.now();}
function ribbon(cv,now){
  const dpr=Math.min(2,window.devicePixelRatio||1),w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
  const v=Y.v,pts=v?v.pts:[],span=6,nowX=w*.86,X=t=>nowX-(now-t)/span*nowX,pad=22;
  // the scale follows your own voice: roughly your last half minute, never squashed flat
  const ms=pts.filter(p=>p.m!=null).map(p=>p.m);let lo=Y.vlo??57,hi=Y.vhi??62;
  if(ms.length){const a=Math.min(...ms),b=Math.max(...ms,v.high??-Infinity);lo+=(Math.min(a,b-6)-1-lo)*.03;hi+=(Math.max(b,a+6)+1-hi)*.03;}
  Y.vlo=lo;Y.vhi=hi;const Yp=m=>h-pad-(m-lo)/(hi-lo)*(h-2*pad);
  g.font='700 12px system-ui,sans-serif';g.fillStyle='rgba(255,255,255,.45)';g.fillText('Higher',4,14);g.fillText('Lower',4,h-5);
  // your highest so far: a line to beat
  if(v&&v.high!=null&&v.sung>4){const y=Math.max(10,Yp(v.high));g.setLineDash([5,6]);g.strokeStyle='rgba(255,210,122,.75)';g.lineWidth=1.5;g.beginPath();g.moveTo(54,y);g.lineTo(w,y);g.stroke();g.setLineDash([]);
    g.fillStyle='rgba(255,210,122,.95)';g.font='800 12px system-ui,sans-serif';g.fillText('Your highest',58,y-6);}
  // the ribbon: drop flickers shorter than 0.15s, bridge breaks shorter than 0.3s, then smooth it
  const runs=[];let cur=null;
  for(const p of pts){if(p.m==null){if(cur){cur.end=p.t;}continue;}
    if(cur&&p.t-(cur.pts[cur.pts.length-1].t)<.3)cur.pts.push(p);else{cur={pts:[p]};runs.push(cur);}}
  const acc=Y.song.accent||'#ff5d8f';
  for(const run of runs){
    const q=run.pts;if(q[q.length-1].t-q[0].t<.15)continue;
    const sm=q.map((p,i)=>{let s=0,n=0;for(let j=Math.max(0,i-4);j<=Math.min(q.length-1,i+4);j++){s+=q[j].m;n++;}return {x:X(p.t),y:Yp(s/n),l:p.l};});
    // one smooth stroke per phrase (curves through the midpoints), as thick as you sang it, fading into the past
    const lw=3+Math.min(6,q.reduce((s,p)=>s+p.l,0)/q.length*100);
    const fade=g.createLinearGradient(0,0,nowX,0);fade.addColorStop(0,'rgba(255,255,255,0)');fade.addColorStop(.35,'rgba(255,255,255,.55)');fade.addColorStop(1,'#fff');
    g.beginPath();g.moveTo(sm[0].x,sm[0].y);
    for(let i=1;i<sm.length-1;i++){const mx=(sm[i].x+sm[i+1].x)/2,my=(sm[i].y+sm[i+1].y)/2;g.quadraticCurveTo(sm[i].x,sm[i].y,mx,my);}
    if(sm.length>1)g.lineTo(sm[sm.length-1].x,sm[sm.length-1].y);
    g.lineCap='round';g.lineJoin='round';
    g.strokeStyle=acc;g.globalAlpha=.3;g.lineWidth=lw+6;g.stroke();g.globalAlpha=1; // a soft glow in the song's colour
    g.strokeStyle=fade;g.lineWidth=lw;g.stroke();
  }
  // now: where your voice is, with a ring that fills while you hold a note
  const last=pts.length?pts[pts.length-1]:null,live=last&&last.m!=null;
  g.strokeStyle='rgba(255,255,255,.22)';g.lineWidth=1;g.beginPath();g.moveTo(nowX,6);g.lineTo(nowX,h-6);g.stroke();
  if(live){const y=Yp(last.m);g.fillStyle=acc;g.beginPath();g.arc(nowX,y,8,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=2.5;g.stroke();
    if(v.hold>.3){const f=Math.min(1,v.hold/3);g.strokeStyle='rgba(255,210,122,.95)';g.lineWidth=3.5;g.beginPath();g.arc(nowX,y,15,-Math.PI/2,-Math.PI/2+f*Math.PI*2);g.stroke();}}
}
const RANGE=[[48,'Bass'],[53,'Baritone'],[58,'Tenor'],[62,'Alto'],[66,'Mezzo'],[99,'Soprano']];

/* ---------- Finishing: line your voice up with the video, then find your highlights ---------- */
function voiceOnVideo(){
  const r=S.run,sr=ctx.sampleRate,tr=micStream&&micStream.getAudioTracks()[0],ts=tr&&tr.getSettings?tr.getSettings():{},inLat=typeof ts.latency==='number'&&ts.latency<.5?ts.latency:0;
  const comp=(ctx.outputLatency||0)+(ctx.baseLatency||0)+inLat;
  const placed=[];let last=0,first=1e9;
  for(const c of r.chunks){
    if(c.at==null)continue;const sg=Y.segs.find(s=>c.at>=s.c0-.25&&c.at<=(s.c1??1e12)+.25),off=sg&&segOff(sg);if(off==null)continue;
    const vt=c.at+off-comp;placed.push([vt,c]);first=Math.min(first,vt);last=Math.max(last,vt+c.length/sr);
  }
  if(!placed.length)return null;
  const voice=new Float32Array(Math.ceil((last+1)*sr)),gaps=[];let prevEnd=null;
  for(const [vt,c] of placed){const i0=Math.round(vt*sr);if(prevEnd!=null&&Math.abs(i0-prevEnd)>8)gaps.push(i0);prevEnd=i0+c.length;
    for(let i=0;i<c.length;i++){const j=i0+i;if(j>=0&&j<voice.length)voice[j]=c[i];}}
  try{polish(voice,sr,gaps);}catch(e){console.warn('belt: polish',e);}
  return {voice,first:Math.max(0,first),last};
}
export function highlights(voice,sr,first,last){
  const from=Math.max(0,Math.floor(first*sr)),to=Math.min(voice.length,Math.ceil(last*sr));
  const fr=detectPitch(voice.subarray(from,to),sr,512),step=4*512/sr;
  const ok=fr.filter(f=>f.m!=null&&f.m>36&&f.m<90),sung=ok.length*step;
  const ms=ok.map(f=>f.m).sort((a,b)=>a-b);
  let held=0,runS=null,runN=0,mean=0,gap=0;
  for(const f of fr){
    if(f.m!=null&&f.m>36&&f.m<90&&(runN===0||Math.abs(f.m-mean)<=.75)){if(runN===0)runS=f.t;runN++;mean+=(f.m-mean)/Math.min(runN,8);gap=0;held=Math.max(held,f.t-runS+step);}
    else if(f.m==null&&runN&&gap<1)gap++;
    else{runN=0;gap=0;if(f.m!=null&&f.m>36&&f.m<90){runS=f.t;runN=1;mean=f.m;}}
  }
  const span=Math.max(0,last-first),lo=ms.length>8?pct(ms,.05):null,hi=ms.length>8?pct(ms,.95):null;
  const cover=Math.min(1,sung/Math.max(20,span*.45));
  const crowd=Math.round(100*(.6*cover+.25*Math.min(1,held/2.5)+.15*Math.min(1,lo!=null?(hi-lo)/12:0)));
  return {sung,held,lo,hi,cover,crowd,quiet:sung<4};
}
function finish(){
  if(!Y||Y.mode!=='sing')return;
  const r=S.run;r.rec=false;closeSeg();setMode('busy');stayAwake(false);
  try{Y.p.pauseVideo();}catch(e){}
  $('busy').classList.add('on');
  setTimeout(()=>{
    try{
      const sr=ctx.sampleRate,v=voiceOnVideo();
      if(!v){Y.take={voice:new Float32Array(sr),first:0,last:0,sr,h:{sung:0,held:0,lo:null,hi:null,cover:0,crowd:0,quiet:true}};}
      else Y.take={...v,sr,h:highlights(v.voice,sr,v.first,v.last),saved:false};
      releaseMic();$('busy').classList.remove('on');
      const h=Y.take.h,party=partyTurn();
      if(!h.quiet){
        const row={song_id:'yt:'+Y.id,song_title:Y.name.slice(0,120),own:false,mode:party?'party':'youtube',score:null,cover:+h.cover.toFixed(3),
          sang_seconds:+h.sung.toFixed(1),finished:Y.ended,song_len:Y.dur?+Y.dur.toFixed(1):(+(Y.p&&Y.p.getDuration&&Y.p.getDuration())||null),
          low_midi:h.lo!=null?+h.lo.toFixed(1):null,high_midi:h.hi!=null?+h.hi.toFixed(1):null,key_shift:0,lines:[],sharp_flat:null,lag_ms:0,device:device()};
        setPref('sung',String(+pref('sung','0')+1));
        recordPerformance(row).then(pinsAfterSong).catch(e=>console.warn('belt: performance',e));
      }
      if(party){partyEmit({t:'done',yt:true,song:Y.name,pts:0,score:h.quiet?0:h.crowd,cover:h.quiet?0:h.cover});leave(true);backToParty();return;}
      setMode('done');paintDone();
    }catch(e){console.error('belt: youtube finish',e);$('busy').classList.remove('on');leave();toast('Something went wrong with that take. Give it another go.');}
  },60);
}
const device=()=>{const u=navigator.userAgent;return /iPhone|iPad|iPod/.test(u)?'ios':/Android/.test(u)?'android':/Mac/.test(u)?'mac':/Windows/.test(u)?'windows':'other';};

/* ---------- After the song: the crowd, your highlights, and your take over the video ---------- */
var PLAY='<path d="M8 5v14l11-7z"/>',PAUSE='<rect x="6" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4"/>';
function paintDone(){
  const h=Y.take.h,crowd=CROWD.find(c=>h.crowd>=c[0])[1];
  $('ytVerdict').textContent=h.quiet?'We couldn’t hear you':crowd;
  $('ytSub').textContent=h.quiet?'Check that the mic is allowed, then sing out a little louder.':'Hit play to hear your take over the video.';
  $('ytHigh').textContent=h.hi!=null?noteName(h.hi):'–';
  $('ytHeld').textContent=h.held>=.3?h.held.toFixed(1)+'s':'–';
  $('ytTime').textContent=h.sung>=1?fmtLen(h.sung):'–';
  $('ytStats').classList.remove('go');void $('ytStats').offsetWidth;$('ytStats').classList.add('go');
  $('ytTake').hidden=h.quiet;$('ytPlayIcon').innerHTML=PLAY;
  const sv=$('ytSave');sv.hidden=!S.sb||h.quiet;sv.disabled=!!Y.take.saved;sv.textContent=Y.take.saved?'Saved to My songs':'Save this take';
  const b=$('ytCheer')._b;if(b)poseBelter(b,0,0,performance.now());
}
// Your voice follows the video: whenever it plays, your take plays from the same moment.
let vsrc=null,vbuf=null,vgain=null,vchain=null;
function stopVoice(){if(vsrc){try{vsrc.stop();}catch(e){}vsrc.disconnect();vsrc=null;}}
function chain(){
  if(vchain)return vchain;
  const hp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=90;
  const comp=ctx.createDynamicsCompressor();comp.threshold.value=-24;comp.ratio.value=3;comp.knee.value=12;
  vgain=ctx.createGain();const rv=ctx.createConvolver();rv.buffer=impulse();const send=ctx.createGain();send.gain.value=.16;
  hp.connect(comp);comp.connect(vgain);vgain.connect(ctx.destination);vgain.connect(send);send.connect(rv);rv.connect(ctx.destination);
  vchain=hp;return hp;
}
function mixGains(){const b=+$('ytBal').value/100;return {music:Math.round(100*Math.min(1,(1-b)*1.6)),voice:Math.min(1,b*1.6)*1.4};}
function applyMix(){const {music,voice}=mixGains();try{Y.p.setVolume(music);}catch(e){}if(vgain)vgain.gain.setTargetAtTime(voice,ctx.currentTime,.05);}
let vAt=0,vOff=0,lastCheck=0;
function followVoice(){
  if(!Y.take||Y.take.h.quiet||!Y.playing){return;}
  watchClockDone();
  const vt=Y.est!=null?ctx.currentTime+Y.est:vNow();
  if(!vsrc){
    ensureCtx();if(!vbuf||vbuf._for!==Y.take){vbuf=ctx.createBuffer(1,Y.take.voice.length,ctx.sampleRate);const v=Y.take.voice,d=vbuf.getChannelData(0);let pk=0;for(let i=0;i<v.length;i+=2)pk=Math.max(pk,Math.abs(v[i]));const k=pk>1e-4?Math.min(4,.7/pk):1;for(let i=0;i<v.length;i++)d[i]=v[i]*k;vbuf._for=Y.take;}
    chain();applyMix();vsrc=ctx.createBufferSource();vsrc.buffer=vbuf;vsrc.connect(vchain);vAt=ctx.currentTime+.03;vOff=Math.max(0,vt+.03);
    if(vOff<vbuf.duration)vsrc.start(vAt,vOff);lastCheck=performance.now();return;
  }
  if(performance.now()-lastCheck>500){lastCheck=performance.now();const pos=vOff+(ctx.currentTime-vAt);if(Math.abs(pos-vt)>.12){stopVoice();}} // drifted: restart in step
}
function watchClockDone(){
  const vt=vNow();if(vt===Y.lastVt)return;Y.lastVt=vt;
  const off=vt-ctx.currentTime;Y.offs=(Y.offs||[]);
  if(Y.offs.length&&Math.abs(off-med(Y.offs))>.4)Y.offs=[];
  Y.offs.push(off);if(Y.offs.length>12)Y.offs.shift();
  Y.est=Y.offs.length>=2?pct([...Y.offs].sort((a,b)=>a-b),.8):null;
}
$('ytPlay').onclick=()=>{
  if(!Y||!Y.p)return;ensureCtx();
  if(Y.playing){try{Y.p.pauseVideo();}catch(e){}return;}
  const t=vNow();Y.offs=[];Y.est=null;
  if(t<Y.take.first-3||t>Y.take.last)try{Y.p.seekTo(Math.max(0,Y.take.first-2),true);}catch(e){}
  applyMix();try{Y.p.playVideo();}catch(e){}
  setTimeout(()=>{if(Y&&Y.mode==='done'&&!Y.playing)toast('Tap play on the video to hear your take.');},2500);
};
$('ytBal').oninput=applyMix;
$('ytSave').onclick=async()=>{
  if(!Y||!Y.take||Y.take.saved)return;
  const end=Math.min(Y.take.voice.length,Math.ceil((Y.take.last+1)*ctx.sampleRate));
  const t={songId:'yt:'+Y.id,title:Y.name.slice(0,120),score:null,key:0,blob:toWav(Y.take.voice.subarray(0,end),ctx.sampleRate)};
  if(!S.user){await kv('put','pending',t);authFor('takes');return;}
  const b=$('ytSave');b.disabled=true;b.textContent='Saving';
  try{await uploadTake(t);Y.take.saved=true;b.textContent='Saved to My songs';toast('Saved to My songs');}
  catch(e){b.disabled=false;b.textContent='Save this take';toast('Couldn’t save. Check your connection and try again.');}
};
$('ytAgain').onclick=async()=>{
  if(!Y)return;const song={id:Y.id,name:Y.name,artist:Y.artist,kara:Y.kara,dur:Y.dur};
  ensureCtx();const ok=await getMic(false);if(!ok){toast('Belt needs your microphone. Allow it in your browser settings.');return;}stage(song);
};
$('ytNew').onclick=()=>{leave();openPicker();};

/* ---------- Hide the video: just Belt's words and your voice ---------- */
// The video keeps playing (it's the music), it just folds away; a Play/Pause button stands in for its controls.
function videoOn(on){
  $('yt').classList.toggle('novid',!on);$('ytHideVid').setAttribute('aria-pressed',String(!on));$('ytHideVidT').textContent=on?'Hide video':'Show video';
  $('ytPlayPause').hidden=on;$('ytBig').hidden=!on;paintPP();
}
function paintPP(){const p=!!(Y&&Y.playing);$('ytPPIcon').innerHTML=p?PAUSE:PLAY;$('ytPPText').textContent=p?'Pause':'Play';$('ytPlayPause').setAttribute('aria-label',p?'Pause':'Play');}
$('ytHideVid').onclick=()=>{const on=$('yt').classList.contains('novid');videoOn(on);setPref('ytVideo',on?'1':'0');};
$('ytPlayPause').onclick=()=>{
  if(!Y||!Y.p)return;
  if(Y.playing){try{Y.p.pauseVideo();}catch(e){}return;}
  try{Y.p.playVideo();}catch(e){}
  setTimeout(()=>{if(Y&&!Y.playing){videoOn(true);toast('Tap play on the video to start.');}},2500); // some phones only start a video from a tap on it
};

/* ---------- Bigger video: for reading the words in a karaoke video ---------- */
// The video turns sideways and fills the screen, so you only have to turn the phone (it works with rotation lock on).
function big(on){$('yt').classList.toggle('big',on);$('ytBig').setAttribute('aria-pressed',String(on));}
$('ytBig').onclick=()=>big(true);
$('ytSmall').onclick=()=>big(false);

/* ---------- Leaving ---------- */
function leave(keepParty){
  cancelAnimationFrame(raf);stopVoice();stayAwake(false);releaseMic();
  big(false);askLeave(false);
  if(Y){kill(Y.p);Y=null;}$('ytFrame').innerHTML='';
  if(S.run&&S.run.yt)S.run=null;
}
const recorded=()=>S.run&&S.run.chunks?S.run.chunks.reduce((a,c)=>a+c.length,0)/(ctx?ctx.sampleRate:48000):0;
$('ytQuit').onclick=()=>{
  if(!Y){openPicker();return;}
  const out=()=>{const party=inParty();leave();if(party)backToParty();else openPicker();};
  if(Y.mode==='sing'&&recorded()>=2){try{Y.p.pauseVideo();}catch(e){}askLeave(true,out);return;} // once you've sung a little, it pauses and asks
  out();
};
// "Leave this song?" in the middle of the screen, so it can't be missed
let leaveFn=null;
function askLeave(on,fn){const a=$('ytLeave');if(on){leaveFn=fn;a.classList.add('on');setTimeout(()=>$('ytStay').focus(),60);}else{a.classList.remove('on');leaveFn=null;}}
$('ytStay').onclick=()=>{askLeave(false);try{Y&&Y.p.playVideo();}catch(e){}};
$('ytGoAway').onclick=()=>{const f=leaveFn;askLeave(false);if(f)f();};
$('ytFinishNow').onclick=()=>{askLeave(false);finish();}; // finish early: your highlights for what you sang
$('ytLeave').addEventListener('click',e=>{if(e.target===$('ytLeave'))$('ytStay').click();});
$('ytDone').onclick=()=>{if(!Y)return;if(recorded()<2){toast('Tap play on the video and sing first.');return;}finish();};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&Y&&Y.mode==='done'&&Y.playing)try{Y.p.pauseVideo();}catch(e){}});

/* ---------- Opening a saved take from your profile ---------- */
S.openYtTake=async(path,songId,title)=>{
  const id=String(songId).slice(3);if(!ID.test(id)){toast('Couldn’t open that take.');return;}
  ensureCtx();$('busy').classList.add('on');
  try{
    const {data,error}=await S.sb.storage.from('takes').download(path);if(error)throw error;
    const ab=await ctx.decodeAudioData(await data.arrayBuffer()),voice=ab.getChannelData(0),sr=ctx.sampleRate;
    let first=0,last=voice.length/sr;for(let i=0;i<voice.length;i+=256)if(Math.abs(voice[i])>.01){first=i/sr;break;}
    for(let i=voice.length-1;i>0;i-=256)if(Math.abs(voice[i])>.01){last=i/sr;break;}
    const v=new Float32Array(voice);
    const take={voice:v,first,last,sr,h:highlights(v,sr,first,last),saved:true};
    $('busy').classList.remove('on');stage({id,name:title||'Your YouTube song',artist:'',kara:true},take);
  }catch(e){$('busy').classList.remove('on');toast('Couldn’t open that take.');}
};


S.ytSession=()=>Y; // for the big screen

// debug handle for the tests
setTimeout(()=>{if(window.belt)window.belt.yt={videoId,readTitle,highlights,get session(){return Y;},finish:()=>finish()};},0);
