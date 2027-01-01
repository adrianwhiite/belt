// Sing along to any song on YouTube.
//
// The video plays in YouTube's own player, so Belt never downloads or stores it. Belt listens on top:
// your Belter sings with you, your voice draws its line, and your take is recorded against the video's
// clock, so replay lines your voice up with the video again. There's no melody to score against, so a
// YouTube song gets the crowd's reaction and your highlights (highest note, longest note, time singing)
// instead of a percentage. Karaoke versions work best: the singer is gone and the words are on screen.
import {offerInstall} from './install.js';
import {offerSave} from './save.js';
import {streakNow,streakRow} from './profile.js';
import {isChallenge,loadBoard,rankLine,tookPart} from './challenge.js';
import {hiIcons,makeHilite} from './hilite.js';
import {celebrate,pinSVG} from './badges.js';
import {liveFired,liveHide,liveMount} from './live.js';
import {expectXP,noXP,reveal,revealStatic} from './reveal.js';
import {track} from './track.js';
import {S} from './state.js';
import {$,paintMeter,focusSheet,pref,setPref,songSlug,zoomOf,quietTip} from './util.js';
import {DASH,songTitle} from './titles.js';
import {analyser,ctx,detectPitch,ensureCtx,getMic,micStream,onBluetooth,releaseMic,show,stayAwake} from './audio.js';
import {bests,buildBelter,fmtLen,openPicker,paintTonight,poseBelter,renderWheel,stopPreview,openBoardSheet} from './picker.js';
import {getJSON,pickOwnFile} from './own-setup.js';
import {polish,speakerClean} from './echo.js';
import {captureStart,captureFinish,onGrid} from './capture.js';
import {paintCoach,hideCoach} from './coachcard.js';
import {openDrill,ytSource} from './drill.js';
import {findingsFor} from './coach/index.js';
import {labOn,labButton} from './lab.js';
import {heardSpeaker,micFor,speakerTip} from './listen.js';
import {parseLRC} from './own.js';
import {esc,isDesk} from './util.js';
import {btTip,drawLane,livePitch,pinsAfterSong} from './stage.js';
import {authFor,kv,toast,toWav,uploadTake} from './account.js';
import {CROWD,recordPerformance} from './profile.js';
import {drawCard,firstName,impulse,noteName,shareCard,shareLevel} from './results.js';
const reduceMotionNow=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  // no "Artist - Song" in the title: the channel is only the artist when it's clearly theirs (VEVO, "- Topic", Official, or named in the title);
  // an uploader called "Uploader Of Good Music" isn't an artist, so Belt leaves the artist blank rather than guess
  else if(!kara&&chan&&(/VEVO$|\s-\sTopic$|official/i.test(by)||lt(raw).includes(lt(chan))))artist=chan;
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
const tidy=x=>{const split=a=>/\s/.test(a)?a:a.replace(/([a-z])([A-Z])/g,'$1 $2');
  if(!DASH.test(x.name||''))return {...x,artist:split(x.artist||'')};
  const r=readTitle(x.name,x.artist||'');return {...x,name:r.name||x.name,artist:split(r.artist||x.artist||'')};}; // the artist in the name beats the uploader
const items=new Map(),saved=()=>{try{return (JSON.parse(pref('ytSongs','[]'))||[]).map(tidy);}catch(e){return [];}};
function remember(song){const l=saved().filter(x=>x.id!==song.id);l.unshift({id:song.id,name:song.name,artist:song.artist||'',kara:!!song.kara,dur:song.dur||0});setPref('ytSongs',JSON.stringify(l.slice(0,40)));}
// the lyrics library knows the song's real name and artist: use them from now on (live or acoustic versions keep their tag)
function rename(me,n){
  const tag=(me.name.match(/\s*\((?:live|acoustic|unplugged)[^)]*\)\s*$/i)||[''])[0];
  const name=songTitle(n.name,n.artist)+(tag&&!/live|acoustic|unplugged/i.test(n.name)?tag:''),artist=String(n.artist).trim();
  if(!name||(name===me.name&&artist===me.artist))return;
  me.name=name;me.artist=artist;$('ytSingTitle').textContent=name;$('ytSingBy').textContent=artist;
  if(saved().some(x=>x.id===me.id))remember(me);
}
function entry(key,make){if(!items.has(key))items.set(key,make());return items.get(key);}
// how hard a song is: starter songs have a level set in Supabase; your own songs get one from your voice once you've sung them
const measured=()=>{try{return JSON.parse(pref('ytLvl','{}'))||{};}catch(e){return {};}};
function learnLevel(id,h){if(!h||h.lo==null||h.hi==null||h.sung<20)return;const r=h.hi-h.lo,l=r<=7?1:r<=9?2:r<=12?3:r<=15?4:5,m=measured();if(m[id]===l)return;m[id]=l;setPref('ytLvl',JSON.stringify(m));}
function playable(e,song){
  Object.assign(e.yt,song,{ok:true,state:'ok',level:song.level||measured()[song.id]||0});e.title=song.name;e.artist=song.artist||'';
  const len=song.dur||song.len||0;e.meta=[song.artist||'YouTube',len?fmtLen(len):''].filter(Boolean).join(' · '); // like your own songs: artist · length (the YouTube mark sits in front)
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
    e.ready=check(e);return e;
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
// the mic was blocked: a plain next step (browsers keep the switch behind the icon by the address)
const MIC_OFF='Belt can’t hear you yet. Tap the icon next to the web address, allow the microphone, then try again.';
// Into the stage with a YouTube song: the mic first (it needs the tap), then remember it on the YouTube chip
async function singYT(song,btn){
  ensureCtx();const was=btn&&btn.textContent;if(btn){btn.disabled=true;btn.textContent='Getting the mic';}
  // headphones: the mic as it is; a speaker: the browser's echo cancelling on, and the replay cleaned after you sing
  const mode=await micFor(),ok=!!mode;S.listen=mode||'';
  if(btn){btn.disabled=false;btn.textContent=was;}
  if(!ok){toast(MIC_OFF,{above:btn,ms:7000});return false;}
  if(song.starter)logPlay(song.sid,'start');else remember(song); // starter songs stay on the shelf, not in your songs
  if($('q').value){$('q').value='';$('q').dispatchEvent(new Event('input'));}
  stage(song);return true;
}
async function choose(e){
  if(e.act==='find')return window.open('https://www.youtube.com/results?search_query='+encodeURIComponent([e.yt.find&&e.yt.find.artist,e.yt.find&&e.yt.find.name,'karaoke'].filter(Boolean).join(' ')),'_blank','noopener');
  if(e.act==='retry'){$('q').dispatchEvent(new Event('input'));return;}
  if(!e.yt.ok)return;
  const y=e.yt;if(y.starter)track('starter_picked',{song:y.name});singYT({id:y.id,name:y.name,artist:y.artist,kara:y.kara,dur:y.dur||knownDur(y.id),starter:!!y.starter,sid:y.sid||null,explicit:!!y.explicit,offset:y.offset||0},document.querySelector('#dlist .dr[aria-selected=true] .dr-sing'));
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

/* ---------- The starter shelf: popular karaoke videos from licensed channels, so a first visit has songs ---------- */
// The list lives in Supabase (starter_songs). Change a row there and it shows up on the next visit; no deploy.
// A copy is kept on the device for offline, and the list below covers a first visit before Supabase answers.
// a copy of the Supabase rows (Stingray Karaoke's official channel), for a first visit before it answers.
// tools/previews.py --from-supabase rewrites the JSON between the markers every night, so it stays current.
// duration_s: each song's length, shown on the song wheel before you've played it (Dancing Queen and Livin' on a
// Prayer as measured from plays, the rest the original recordings' lengths). The nightly rewrite keeps them.
const SHELF_FALLBACK=/*shelf*/[{"id":"19ad60a6-16d5-45f6-a3f1-8a967386ff83","position":10,"title":"Espresso","artist":"Sabrina Carpenter","youtube_id":"43PhCBPFNkE","explicit":true,"lyrics_offset":0,"genres":["Party","New hits"],"level":3,"duration_s":175},{"id":"adc9eba9-545f-4dbb-884e-bbd573cddffe","position":20,"title":"Pink Pony Club","artist":"Chappell Roan","youtube_id":"jeoa6Jdwa_A","explicit":false,"lyrics_offset":0,"genres":["Party","New hits"],"level":5,"duration_s":258},{"id":"407cf7ec-5746-46dc-a3bb-df3621cfe27a","position":30,"title":"drivers license","artist":"Olivia Rodrigo","youtube_id":"-WswYreb5io","explicit":true,"lyrics_offset":0,"genres":["Ballads","New hits"],"level":3,"duration_s":242},{"id":"b364b454-9d16-45a2-b89b-f71a69852277","position":40,"title":"Don’t Stop Believin’","artist":"Journey","youtube_id":"H9jyacXmVTQ","explicit":false,"lyrics_offset":0,"genres":["Party","Classics"],"level":5,"duration_s":251},{"id":"7f698b17-1358-45fc-b8a0-c753e6cb4080","position":50,"title":"Someone Like You","artist":"Adele","youtube_id":"9OCGGaKinQE","explicit":false,"lyrics_offset":0,"genres":["Ballads"],"level":3,"duration_s":285},{"id":"c7692f35-4e48-4b1d-9c8f-1c335fee0d1c","position":60,"title":"Shallow","artist":"Lady Gaga & Bradley Cooper","youtube_id":"E083XEZ26Cc","explicit":false,"lyrics_offset":0,"genres":["Ballads"],"level":5,"duration_s":215},{"id":"b56db84c-0b5f-4644-815e-a1b2970a649f","position":70,"title":"Dancing Queen","artist":"ABBA","youtube_id":"oSppTWQq-Ac","explicit":false,"lyrics_offset":0,"genres":["Party","Classics"],"level":3,"duration_s":235},{"id":"768a7ab0-f748-4441-87fe-9c26cbe9d290","position":80,"title":"Sweet Caroline","artist":"Neil Diamond","youtube_id":"-IKKC5YjjeE","explicit":false,"lyrics_offset":0,"genres":["Party","Classics"],"level":1,"duration_s":201},{"id":"9f9c1c40-fcc0-4321-aa1b-e49c2c523dba","position":90,"title":"Don’t Stop Me Now","artist":"Queen","youtube_id":"P3FUTrRHtVM","explicit":false,"lyrics_offset":0,"genres":["Party","Classics"],"level":5,"duration_s":209},{"id":"f89f27ea-602d-48d6-b924-a2ae0ee6529d","position":100,"title":"Flowers","artist":"Miley Cyrus","youtube_id":"44sUDIeocb8","explicit":false,"lyrics_offset":0,"genres":["New hits"],"level":1,"duration_s":200},{"id":"938ead38-5a99-4e7b-8866-f8740873fe47","position":110,"title":"Birds of a Feather","artist":"Billie Eilish","youtube_id":"BHFcIej7_CU","explicit":false,"lyrics_offset":0,"genres":["Ballads","New hits"],"level":1,"duration_s":210},{"id":"f5a18b24-394f-4d20-a82b-dc6e7b2ddd17","position":120,"title":"Livin’ on a Prayer","artist":"Bon Jovi","youtube_id":"FHO6JqggbXE","explicit":false,"lyrics_offset":0,"genres":["Party","Classics"],"level":5,"duration_s":258}]/*end shelf*/;
let shelf=[];
const durs=()=>{try{return JSON.parse(pref('ytDur','{}'))||{};}catch(e){return {};}};
const knownDur=id=>+durs()[id]||0;
// a starter song's length before it's been played here: Supabase's if it ever has one, else the built-in copy's.
// Only for showing: the stage waits for the player's exact length, which the words' timing depends on.
const FALLBACK_LEN=Object.fromEntries(SHELF_FALLBACK.map(r=>[r.youtube_id,+r.duration_s||0]));
function learnDur(id,d){if(!(d>20))return;const m=durs();if(Math.abs((m[id]||0)-d)<1)return;m[id]=Math.round(d);setPref('ytDur',JSON.stringify(m));}
const blocked=()=>{try{return JSON.parse(pref('shelfBlocked','[]'))||[];}catch(e){return [];}};
const shelfFrom=rows=>{const no=blocked();return (rows||[]).filter(r=>r&&/^[A-Za-z0-9_-]{11}$/.test(r.youtube_id||'')&&r.active!==false&&!no.includes(r.youtube_id))
  .map(r=>({sid:r.id||null,id:r.youtube_id,name:String(r.title||''),artist:String(r.artist||''),explicit:!!r.explicit,offset:+r.lyrics_offset||0,kara:true,starter:true,
    genres:Array.isArray(r.genres)?r.genres.map(String).slice(0,6):[],level:r.level>=1&&r.level<=5?+r.level:0,len:+r.duration_s||FALLBACK_LEN[r.youtube_id]||0}));};
function useShelf(rows){shelf=shelfFrom(rows);if($('pick').classList.contains('on'))renderWheel();}
export async function loadShelf(){
  let test=null;try{test=JSON.parse(pref('testShelf','null'));}catch(e){}
  if(test)return useShelf(test);
  let cached=null;try{cached=JSON.parse(pref('shelf','null'));}catch(e){}
  shelf=shelfFrom(cached||SHELF_FALLBACK);
  if(!S.sb)return;
  try{const {data,error}=await S.sb.from('starter_songs').select('id,position,title,artist,youtube_id,explicit,lyrics_offset,genres,level').order('position');
    if(!error&&Array.isArray(data)){setPref('shelf',JSON.stringify(data));useShelf(data);}}catch(e){}
}
// Which starter songs get sung (and how they score), so the shelf can be tuned. No user or device is attached.
export function logPlay(sid,event,score){
  if(!sid||!S.sb||pref('testShelf',''))return;
  try{S.sb.from('starter_plays').insert({song_id:sid,event,score:score==null?null:Math.max(0,Math.min(100,Math.round(score)))}).then(()=>{},()=>{});}catch(e){}
}
const starters=()=>{const mine=new Set(saved().map(x=>x.id));return shelf.filter(x=>!mine.has(x.id)).map(x=>{
  const e=entry('s:'+x.id,()=>({yt:{id:x.id},color:colorOf(x.id)}));playable(e,{...x,dur:knownDur(x.id)});return e;});};

S.yt={
  starters,loadShelf,starterIds:()=>shelf.map(x=>x.id),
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
    if(!list.length){const all=usable(await getJSON(`https://lrclib.net/api/search?track_name=${enc(name)}`,8000)); // the title alone, then the right artist
      list=all.filter(same);
      // the artist Belt guessed may be the uploader: the same title at the same length (within 3s) is the same recording
      if(!list.length&&+song.dur)list=all.filter(x=>x.duration&&Math.abs(x.duration-song.dur)<=3);}
  }catch(e){return null;}
  if(!list.length)return null;
  const dur=+song.dur||0,gap=x=>dur&&x.duration?Math.abs(x.duration-dur):99;
  list.sort((a,b)=>gap(a)-gap(b)||(!!b.syncedLyrics-!!a.syncedLyrics));
  const best=list[0],slack=song.starter?12:2.5,timed=!variant&&best.syncedLyrics&&gap(best)<=slack;
  // sure it's this song: the artist matches and the length is close, or the length matches almost exactly. Then the library's names are the real ones.
  const sure=!!(best.trackName&&best.artistName&&((a&&same(best)&&gap(best)<=8)||gap(best)<=3)),names=sure?{name:best.trackName,artist:best.artistName}:null;
  if(timed){const off=+song.offset||0,lines=parseLRC(best.syncedLyrics).filter(l=>l.text&&!/^[♪♫\s]+$/.test(l.text)).map(l=>({...l,t:l.t+off}));
    if(lines.length>3)return {timed:true,lines,gap:dur&&best.duration?Math.abs(best.duration-dur):0,names};}
  const plain=(best.plainLyrics||String(best.syncedLyrics||'').replace(/\[[^\]]*\]/g,'')).split(/\r?\n/).map(x=>x.trim());
  return {timed:false,lines:plain.map(text=>({text})),differs:variant||gap(best)>8,names};
}
function paintWords(){
  const w=Y&&Y.words,box=$('ytWords');
  if(!w){box.hidden=true;$('yt').classList.remove('words');return;}
  $('ytWordsBody').innerHTML=w.lines.map((l,i)=>l.text?`<p data-i="${i}">${esc(l.text)}</p>`:'<p class="gap"></p>').join('');
  $('ytWordsBody').classList.toggle('timed',!!w.timed);$('ytWordsBody').scrollTop=0;Y.wIdx=-1;
  $('ytWordsNote').textContent=w.timed?'Lyrics':w.differs?'Lyrics may differ in this version':'Lyrics · scroll along';
  showWords(Y.wordsOn);
}
function showWords(on){
  if(!Y)return;Y.wordsOn=on;const has=!!Y.words;
  // the Lyrics row stays put and only the lyrics fold away, so the button never moves
  $('ytWords').hidden=!has;$('ytWords').classList.toggle('off',!on);$('yt').classList.toggle('words',has&&on);
  $('ytWordsBtn').textContent=on?'Hide lyrics':'Show lyrics';$('ytWordsBtn').setAttribute('aria-expanded',String(on));
}
const wordsPref=()=>Y&&Y.starter?'ytWordsK':'ytWords';
$('ytWordsBtn').onclick=()=>{const on=!(Y&&Y.wordsOn);setPref(wordsPref(),on?'1':'0');showWords(on);};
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
  document.documentElement.style.setProperty('--song',colorOf(song.id));$('ytFrame').style.setProperty('--poster',`url(https://i.ytimg.com/vi/${song.id}/hqdefault.jpg)`);$('yt').classList.remove('vidplay','quiet');
  $('ytSingTitle').textContent=song.name;$('ytSingBy').textContent=song.artist||'';
  const amb=$('ytAmb');amb.onerror=()=>amb.removeAttribute('src');amb.src=`https://i.ytimg.com/vi/${song.id}/hqdefault.jpg`; // the video's own picture lights the stage
  recPill('ready');
  S.run={yt:true,rec:false,chunks:[],recT:null,pt0:null,trail:[],lvl:0,lastM:null,sm:null,disp:null,dispT:0,pop:null,range:'',dotY:null,rlo:null,rhi:null,sung:[],ns:new Map(),abuf:new Float32Array(2048)};
  setMode(take?'done':'load');hint('Loading the video');
  ['ytMe','ytCheer'].forEach(i=>buildBelter($(i)));
  show('yt');stayAwake(!take);if(!take&&S.listen==='speaker')speakerTip();
  else if(!take&&S.listen!=='phones'&&!song.kara&&!pref('ytEarTip',''))setTimeout(()=>{setPref('ytEarTip','1');toast('This video has the singer in it. For a recording that’s just you, sing with earphones in.',{ms:7000});},1800);
  if(take){take.revealed=true;take.fromSaved=true;paintDone();}
  Y.live=take?(liveHide($('ytLive'),$('yt')),null):liveMount($('ytLive'),{unit:'',fireAt:4,screen:$('yt')});
  // the words: from the song's name and artist, shown whenever Belt finds them. You can hide them, or the video; Belt remembers.
  Y.words=null;Y.wordsOn=song.starter?pref('ytWordsK','0')==='1':pref('ytWords','1')==='1';paintWords();videoOn(pref('ytVideo','1')==='1');
  // the words need the video's length to trust their timing: known already, or read from the player once it's ready
  const me=Y,words=()=>{if(take||Y!==me)return;
    if(!me.dur&&me.p&&me.p.getDuration){me.dur=+me.p.getDuration()||0;learnDur(me.id,me.dur);}
    if(!me.dur&&!me.waitedDur){me.waitedDur=true;me.getWords=words;return;} // some players only know the length once playing
    me.getWords=null;findWords(me).then(w=>{if(Y===me&&w){Y.words=w;paintWords();if(w.names&&!me.starter)rename(me,w.names);}});};
  if(song.dur)words();
  try{
    Y.p=await player($('ytFrame'),song.id,{state:onState,error:onError});
    if(!Y||Y.id!==song.id)return;
    if(!song.dur)words();
    if(!take){setMode('sing');hint('Tap play on the video and sing along. Belt listens while it plays.');try{Y.p.playVideo();}catch(e){}}
  }catch(e){if(Y&&Y.id===song.id){setMode(take?'done':'sing');hint('Couldn’t reach YouTube. Check your connection, then try again.');}}
  raf=requestAnimationFrame(loop);
}
function onError(code){
  if(!Y)return;
  // a starter video that won't play here (removed, or blocked from other sites or in this country) leaves this phone's shelf
  if(Y.starter&&[100,101,150].includes(+code)){const b=blocked();if(!b.includes(Y.id)){b.push(Y.id);setPref('shelfBlocked',JSON.stringify(b.slice(-50)));}}
  if(Y.mode==='done'){toast(why(code));return;}
  setMode('sing');hint(why(code));S.run.rec=false;
}
// Playing, paused, buffering, ended: recording runs only while the video plays, and each stretch of
// playing gets its own match between the phone's clock and the video's.
function onState(s){
  if(!Y)return;
  const was=Y.playing;Y.playing=s===1;paintPP();$('yt').classList.toggle('vidplay',Y.playing); // on results the video's picture covers the player unless it's playing
  if(Y.playing&&Y.getWords)Y.getWords();
  if(Y.mode==='sing'){
    if(Y.playing&&!Y.startTracked){Y.startTracked=true;track('song_started',{kind:Y.starter?'starter':'youtube',song:Y.starter?Y.name:''});}
    if(Y.playing&&!was){Y.seg={c0:ctx.currentTime,c1:null,offs:[]};Y.segs.push(Y.seg);if(!S.run.cap)S.run.cap=captureStart(ctx.sampleRate);S.run.rec=true;hint('Sing along!');}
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
  if(Y.playing){moments(r.disp,pm!=null?lvl:0,dt,now);if(Y.mode==='sing')liveYT(pm!=null,lvl,dt);}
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
// The live score on YouTube songs: the same three parts as the sing-along score, worked out as you go.
// Each line of timed words is checked as it ends: sung during it (or just around it), the streak grows; missed, it resets.
function liveYT(voiced,lvl,dt){
  const L=Y.live;if(!L)return;const vt=vNow(),q=Y.lq||(Y.lq={v:[],ls:0,lh:0,li:0,loud:0,clear:0,play:0,t0:null});
  q.play+=dt;if(q.t0==null)q.t0=vt;
  q.v.push([vt,voiced]);while(q.v.length&&q.v[0][0]<vt-40)q.v.shift();
  if(lvl>.004){q.loud++;if(voiced)q.clear++;}
  const w=Y.words,v=Y.v||{},clarity=q.loud>20?q.clear/q.loud:.5;
  const clearP=20*Math.max(0,Math.min(1,(clarity-.25)/.45));
  if(w&&w.timed){
    const lines=Y.lw||(Y.lw=w.lines.map((l,i,a)=>({a:l.t,b:Math.min(a[i+1]?a[i+1].t:l.t+5,l.t+8)})).filter(x=>x.b-x.a>=.6));
    if(q.li<lines.length&&vt<lines[q.li].a-5)q.li=Math.max(0,lines.findIndex(x=>x.b+.6>vt)); // jumped back in the video
    while(q.li<lines.length&&vt>lines[q.li].b+.6){
      const x=lines[q.li++];if(x.a<q.t0-.5)continue; // before you started: not counted
      let n=0,s=0;for(const [t,o] of q.v)if(t>=x.a-.4&&t<=x.b+.6){n++;if(o)s++;}
      q.ls++;if(n&&s/n>=.2){q.lh++;L.hit();}else L.miss();
    }
    if(q.ls)L.set(60*q.lh/q.ls+20*Math.min(1,(v.holds||0)/Math.max(3,q.ls/6))+clearP);
  }else if(q.play>5)L.set(60*Math.min(1,(v.sung||0)/Math.max(20,q.play*.45))+20*Math.min(1,(v.holds||0)/4)+clearP);
}
function moments(m,lvl,dt,now){
  const v=Y.v||(Y.v={pts:[],hold:0,holdM:null,best:0,high:null,sung:0,steady:0,msg:null,msgT:0,quietT:0,loudT:0,shown:''});
  v.pts.push({t:Y.lt,m:m??null,l:lvl});while(v.pts.length&&v.pts[0].t<Y.lt-6.2)v.pts.shift();
  if(m!=null){
    v.sung+=dt;
    if(v.holdM!=null&&Math.abs(m-v.holdM)<.65){v.hold+=dt;v.holdM+=(m-v.holdM)*.05;}
    else{if(v.hold>=1.5&&v.hold>v.best+.2&&v.best>0)pop('Longest note yet! '+v.hold.toFixed(1)+'s');if(v.hold>v.best)v.best=v.hold;if(v.hold>=1)v.holds=(v.holds||0)+1;v.hold=0;v.holdM=m;}
    v.steady=Math.abs(m-(v.lastM??m))<.4?v.steady+dt:0;v.lastM=m;
    // a new high only counts once it's held a moment, and after you've warmed up
    if(v.steady>.25&&(v.high==null||m>v.high)){if(v.high!=null&&v.sung>8&&m>v.high+.9)pop('New high note!');v.high=v.high==null?m:Math.max(v.high,m);}
  }else{if(v.hold>v.best)v.best=v.hold;if(v.hold)v.gap=(v.gap||0)+dt;if((v.gap||0)>.2){if(v.hold>=1)v.holds=(v.holds||0)+1;v.hold=0;v.holdM=null;v.gap=0;}}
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
  const dpr=Math.min(2,window.devicePixelRatio||1)*zoomOf(),w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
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
// audio clock time → video time (null when the video wasn't playing then): the same for the recording and the pitch frames
function videoClock(){
  const tr=micStream&&micStream.getAudioTracks()[0],ts=tr&&tr.getSettings?tr.getSettings():{},inLat=typeof ts.latency==='number'&&ts.latency<.5?ts.latency:0;
  const comp=(ctx.outputLatency||0)+(ctx.baseLatency||0)+inLat;
  return t=>{const sg=Y.segs.find(s=>t>=s.c0-.25&&t<=(s.c1??1e12)+.25),off=sg&&segOff(sg);return off==null?null:t+off-comp;};
}
function voiceOnVideo(){
  const r=S.run,sr=ctx.sampleRate,toVideo=videoClock();
  const placed=[];let last=0,first=1e9;
  for(const c of r.chunks){
    if(c.at==null)continue;const vt=toVideo(c.at);if(vt==null)continue;
    placed.push([vt,c]);first=Math.min(first,vt);last=Math.max(last,vt+c.length/sr);
  }
  if(!placed.length)return null;
  const voice=new Float32Array(Math.ceil((last+1)*sr)),gaps=[];let prevEnd=null;
  for(const [vt,c] of placed){const i0=Math.round(vt*sr);if(prevEnd!=null&&Math.abs(i0-prevEnd)>8)gaps.push(i0);prevEnd=i0+c.length;
    for(let i=0;i<c.length;i++){const j=i0+i;if(j>=0&&j<voice.length)voice[j]=c[i];}}
  try{polish(voice,sr,gaps);}catch(e){console.warn('belt: polish',e);}
  return {voice,first:Math.max(0,first),last};
}
// pitch: the pitch worker's frames on this grid (video time), when there are some; otherwise Belt detects them here
export function highlights(voice,sr,first,last,pitch){
  const from=Math.max(0,Math.floor(first*sr)),to=Math.min(voice.length,Math.ceil(last*sr)),step=4*512/sr;
  const fr=pitch&&pitch.length?pitch.filter(f=>f.t>=first&&f.t<=last).map(f=>({t:f.t-from/sr,m:f.m})):detectPitch(voice.subarray(from,to),sr,512);
  const ok=fr.filter(f=>f.m!=null&&f.m>36&&f.m<90),sung=ok.length*step;
  const ms=ok.map(f=>f.m).sort((a,b)=>a-b);
  let held=0,runS=null,runN=0,mean=0,gap=0,holds=0,runLen=0;const endRun=()=>{if(runN&&runLen>=1)holds++;}; // holds: notes kept going for a second or more
  for(const f of fr){
    if(f.m!=null&&f.m>36&&f.m<90&&(runN===0||Math.abs(f.m-mean)<=.75)){if(runN===0)runS=f.t;runN++;mean+=(f.m-mean)/Math.min(runN,8);gap=0;runLen=f.t-runS+step;held=Math.max(held,runLen);}
    else if(f.m==null&&runN&&gap<1)gap++;
    else{endRun();runN=0;gap=0;runLen=0;if(f.m!=null&&f.m>36&&f.m<90){runS=f.t;runN=1;mean=f.m;runLen=step;}}
  }
  endRun();
  const span=Math.max(0,last-first),lo=ms.length>8?pct(ms,.05):null,hi=ms.length>8?pct(ms,.95):null;
  const cover=Math.min(1,sung/Math.max(20,span*.45));
  const crowd=Math.round(100*(.6*cover+.25*Math.min(1,held/2.5)+.15*Math.min(1,lo!=null?(hi-lo)/12:0)));
  const h={sung,held,holds,lo,hi,cover,crowd,quiet:sung<4};
  Object.defineProperty(h,'frames',{value:fr.map(f=>({at:f.t+from/sr,m:f.m})),enumerable:false}); // for the score, not for saving
  Object.defineProperty(h,'step',{value:step,enumerable:false});
  return h;
}
// The sing-along score, out of 100. Belt never hears the YouTube track itself, so it doesn't pretend to score
// your notes. It scores what it can measure from your voice alone:
//   singing the words when they come (60): lines of the timed lyrics you sang during. Karaoke videos can start a
//     little earlier or later than the lyrics, so the words are first slid (a few seconds at most) to fit you.
//   holding notes (20): notes you kept going for a second or more
//   singing out clearly (20): how much of what Belt heard was a clear sung tone, and none of it distorted
// Without timed lyrics, the first part falls back to how much of the song you sang, and the score is marked lighter.
// On a speaker with the singer in the video, the mic hears them as well as you, and the browser can't tell the two
// voices apart (Belt never gets the video's sound to subtract). So that take counts half, and says why.
export function speakerCredit(sa,{speaker,kara}){
  if(!speaker||kara)return sa;
  const parts={words:Math.round(sa.parts.words/2),holds:Math.round(sa.parts.holds/2),clear:Math.round(sa.parts.clear/2)};
  return {...sa,parts,score:parts.words+parts.holds+parts.clear,halved:true};
}
export function singAlong(voice,sr,first,last,words,h){
  const out={score:0,lines:0,sung:0,shift:0,light:true,parts:{words:0,holds:0,clear:0}};
  if(!h||h.quiet||!h.frames)return out;
  const H=.05,hop=Math.round(sr*H),n=Math.floor(voice.length/hop),vo=new Uint8Array(n);
  for(const f of h.frames)if(f.m!=null&&f.m>36&&f.m<90)for(let k=Math.floor(f.at/H);k<=Math.floor((f.at+h.step)/H)&&k<n;k++)if(k>=0)vo[k]=1;
  const voicedIn=(a,b)=>{const ja=Math.max(0,Math.floor(a/H)),jb=Math.min(n,Math.ceil(b/H));if(jb<=ja)return 0;let c=0;for(let j=ja;j<jb;j++)c+=vo[j];return c/(jb-ja);};
  // 1. the words, on time
  let frac=null;
  if(words&&words.timed){
    const L=words.lines.map((l,i,a)=>({a:l.t,b:Math.min(a[i+1]?a[i+1].t:l.t+5,l.t+8)})).filter(x=>x.b-x.a>=.6);
    const range=Math.max(4,Math.min(10,(words.gap||0)+2));let best=-1;
    for(let sh=-range;sh<=range+1e-9;sh+=.25){
      let c=0,t=0;for(const w of L){const a=w.a+sh,b=w.b+sh;if(a<first-.5||b>last+.5)continue;t++;if(voicedIn(a,b)>=.2)c++;}
      if(t<3)continue;const f=c/t;
      if(f>best+1e-9||(Math.abs(f-best)<1e-9&&Math.abs(sh)<Math.abs(out.shift))){best=f;out.shift=sh;out.lines=t;out.sung=c;}
    }
    if(best>=0){frac=best;out.light=false;}
  }
  if(frac==null)frac=h.cover;
  // 2. held notes
  const target=out.light?4:Math.max(3,out.lines/6),holds=20*Math.min(1,h.holds/target);
  // 3. clear, undistorted singing
  const a0=Math.max(0,Math.floor(first*sr)),a1=Math.min(voice.length,Math.ceil(last*sr)),lv=[];let clip=0;
  for(let j=Math.floor(a0/hop);j<Math.min(n,Math.ceil(a1/hop));j++){let e=0;for(let i=j*hop;i<(j+1)*hop;i++){const x=voice[i];e+=x*x;if(x>.98||x<-.98)clip++;}lv.push([Math.sqrt(e/hop),vo[j]]);}
  const quiet=lv.map(x=>x[0]).filter(x=>x>1e-5).sort((a,b)=>a-b),floor=quiet.length?quiet[Math.floor(quiet.length*.15)]:0;
  const loud=lv.filter(x=>x[0]>floor*3),clarity=loud.length?loud.filter(x=>x[1]).length/loud.length:0;
  const clipF=clip/Math.max(1,a1-a0),clear=20*Math.max(0,Math.min(1,(clarity-.25)/.45))*(1-Math.min(1,clipF*50));
  out.parts={words:Math.round(60*frac),holds:Math.round(holds),clear:Math.round(clear)};
  out.score=Math.max(0,Math.min(100,out.parts.words+out.parts.holds+out.parts.clear));
  return out;
}
function finish(){
  if(!Y||Y.mode!=='sing')return;
  liveHide($('ytLive'),$('yt'));
  const r=S.run;r.rec=false;closeSeg();setMode('busy');stayAwake(false);
  try{Y.p.pauseVideo();}catch(e){}
  $('busy').classList.add('on');
  const asked=r.cap?captureFinish(4000):Promise.resolve(null);
  setTimeout(async()=>{
    try{
      const log=await asked.catch(()=>null),toVideo=videoClock(),sr=ctx.sampleRate,v=voiceOnVideo(),step=4*512/sr;
      // the pitch worker's frames, on the video's clock: the source of truth for the highlights and the findings
      const pitch=log&&log.t.length>20?onGrid(log,step,toVideo):null,masked=keep=>log?onGrid(log,step,toVideo,keep):null;
      if(!v){Y.take={voice:new Float32Array(sr),first:0,last:0,sr,h:{sung:0,held:0,lo:null,hi:null,cover:0,crowd:0,quiet:true}};}
      else Y.take={...v,sr,h:highlights(v.voice,sr,v.first,v.last,pitch),saved:false};
      Y.take.coach={tracker:log?log.tracker:'none',frames:log?log.t.length:0};
      let h=Y.take.h;const party=partyTurn();
      let sa=Y.take.sa=v?singAlong(v.voice,sr,v.first,v.last,Y.words,h):singAlong(null,sr,0,0,null,h);
      // Did the mic hear the song? On a speaker (or if it sounds like one), keep just the voice: for the replay and the score
      if(v&&!h.quiet&&Y.words&&Y.words.timed){
        const L=Y.words.lines,win=L.map((l,i)=>[l.t+sa.shift-.3,Math.min(L[i+1]?L[i+1].t:l.t+5,l.t+8)+sa.shift+.3]);
        const c=speakerClean(v.voice,sr,win,h.frames,v.first,v.last);Y.take.bleed={ratio:c.ratio,between:c.outVoiced};
        if(S.listen==='speaker'||c.heard){
          const h2=highlights(c.voice,sr,v.first,v.last,pitch&&masked(gateKeep(c)));Y.take.voice=c.voice;
          if(h2.quiet){ // the song was as loud as you all the way through: Belt can't pull your voice out, so it counts half
            Y.take.speaker=true;sa=Y.take.sa=speakerCredit(sa,{speaker:true,kara:false});
          }else{
            Y.take.h=h=h2;sa=singAlong(c.voice,sr,v.first,v.last,Y.words,h);Y.take.speaker=c.heard||(S.listen==='speaker'&&!Y.kara);
            sa=Y.take.sa=speakerCredit(sa,{speaker:Y.take.speaker,kara:Y.kara});
          }
          if(c.heard){heardSpeaker();track('speaker_detected',{mode:S.listen||'unknown',ratio:c.ratio,between:c.outVoiced,singer:Y.kara?'no':'yes'});}
        }
      }else if(v&&!h.quiet&&S.listen==='speaker'){ // no timed words: the gate still cleans what it can
        const c=speakerClean(v.voice,sr,null,h.frames,v.first,v.last);Y.take.voice=c.voice;Y.take.h=h=highlights(c.voice,sr,v.first,v.last,pitch&&masked(gateKeep(c)));sa=Y.take.sa=singAlong(c.voice,sr,v.first,v.last,Y.words,h);
      }
      if(log)try{Y.take.findings=ytFindings(log,toVideo,sa);}catch(e){console.warn('belt: findings',e);}
      if(labOn()&&v)try{ // the speaker test: the old tracker's highlights and score beside the new ones
        const ho=highlights(Y.take.voice,sr,v.first,v.last),so=speakerCredit(singAlong(Y.take.voice,sr,v.first,v.last,Y.words,ho),{speaker:!!Y.take.speaker,kara:Y.kara});
        Y.take.lab={log,old:{h:ho,sa:so}};}catch(e){console.warn('belt lab',e);}
      releaseMic();$('busy').classList.remove('on');
      if(!h.quiet){const b=bests(),k='yt:'+Y.id;if(!(b[k]>=sa.score)){b[k]=sa.score;setPref('best',JSON.stringify(b));}}
      if(Y.starter)logPlay(Y.sid,'finish',h.quiet?0:sa.score);
      track('song_finished',{kind:Y.starter?'starter':'youtube',song:Y.starter?Y.name:'',score:h.quiet?0:sa.score,party:party?'yes':''});
      if(Y.dur)learnDur(Y.id,Y.dur);if(!Y.starter&&!h.quiet)learnLevel(Y.id,h);
      if(h.quiet)noXP();else expectXP();
      if(!h.quiet){
        const row={song_id:'yt:'+Y.id,song_title:Y.name.slice(0,120),own:false,mode:party?'party':'youtube',score:null,singalong:sa.score,span_seconds:v?+Math.max(0,v.last-v.first).toFixed(1):0,cover:+h.cover.toFixed(3),
          sang_seconds:+h.sung.toFixed(1),finished:Y.ended,song_len:Y.dur?+Y.dur.toFixed(1):(+(Y.p&&Y.p.getDuration&&Y.p.getDuration())||null),
          low_midi:h.lo!=null?+h.lo.toFixed(1):null,high_midi:h.hi!=null?+h.hi.toFixed(1):null,key_shift:0,lines:[],sharp_flat:null,lag_ms:0,device:device(),speaker:!!Y.take.speaker}; // speaker takes stay off the weekly board
        setPref('sung',String(+pref('sung','0')+1));if(isChallenge(Y.id))tookPart(); // the weekly challenge song: you took part
        recordPerformance(row).then(()=>pinsAfterSong(row)).catch(e=>console.warn('belt: performance',e));
      }
      if(party){partyEmit({t:'done',yt:true,song:Y.name,pts:0,score:h.quiet?0:sa.score,cover:h.quiet?0:h.cover});leave(true);backToParty();return;}
      setMode('done');paintDone();track('results_viewed',{kind:Y.starter?'starter':'youtube',score:h.quiet?0:sa.score});
    }catch(e){console.error('belt: youtube finish',e);$('busy').classList.remove('on');leave();toast('Something went wrong with that take. Give it another go.');}
  },60);
}
// the speaker gate as a mask: keep pitch only where the gate let your voice through
const gateKeep=c=>c.gate?t=>{const g=c.gate[Math.floor(t/.02)];return g==null||g>=.5;}:null;
// What a vocal coach would point out, measured from the frames (null when the take can't support any claim).
// Before your first line the mic hears only the song (on a speaker), which sets the bleed floor.
function ytFindings(log,toVideo,sa){
  let lastVt=0;const toSong=t=>{const v=toVideo(t);if(v!=null)lastVt=v;return lastVt;};
  // frames while the video was paused don't count
  const frames={...log,c:log.c.map((c,i)=>toVideo(log.t[i])==null?0:c)};
  let introEnd;
  if(Y.words&&Y.words.timed&&Y.words.lines.length){const at=Y.words.lines[0].t+(sa.shift||0);const i=log.t.findIndex(t=>{const v=toVideo(t);return v!=null&&v>=at;});if(i>0)introEnd=log.t[i];}
  const r=findingsFor({frames,takeId:'yt_'+Y.id+'_'+Date.now().toString(36),song:{id:'yt:'+Y.id},headphones:S.listen==='phones',introEnd,toSongTime:toSong});
  if(r.errors.length)console.warn('belt: findings failed the schema',r.errors);
  return r.findings;
}
const device=()=>{const u=navigator.userAgent;return /iPhone|iPad|iPod/.test(u)?'ios':/Android/.test(u)?'android':/Mac/.test(u)?'mac':/Windows/.test(u)?'windows':'other';};

/* ---------- After the song: the crowd, your highlights, and your take over the video ---------- */
var PLAY='<path d="M8 5v14l11-7z"/>',PAUSE='<rect x="6" y="5" width="4.2" height="14" rx="1.4"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.4"/>';
// Details: opens, and brings the part the highlight was about into view
function openMore(k){const d=$('ytStatsSec');d.open=true;const t=k==='level'?$('ytXP'):d;
  setTimeout(()=>t.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'center'}),60);}
// "Fix this" on the coach card: the drill, then the same part of the video again (nothing from it is saved or scored)
function fixThisYT(){
  const me=Y;if(!me||!me.take)return;ensureCtx();
  // your recorded take mustn't play over the video while it's the song for the retry
  me.drilling=true;try{me.p.pauseVideo();}catch(e){}
  openDrill({findings:me.take.findings,source:ytSource({mic:async()=>{const m=await micFor();S.listen=m||S.listen||'';return !!m;},player:()=>me.p,headphones:()=>S.listen==='phones'}),
    onClose:()=>{me.drilling=false;try{me.p.pauseVideo();}catch(e){}}});
}
function paintDone(){
  const h=Y.take.h,crowd=CROWD.find(c=>h.crowd>=c[0])[1];
  $('ytVerdict').textContent=h.quiet?'That was a quiet one':crowd;
  $('ytSub').textContent=h.quiet?'Belt didn’t catch any singing, so there’s no score this time.':'';$('ytSub').hidden=!h.quiet;
  const ch=S.challenge; // sung from a friend's link: how you did against their score
  if(!h.quiet&&!Y.take.fromSaved&&Y.take.sa&&ch&&ch.yt&&ch.yt.id===Y.id&&ch.score!=null){const d=Y.take.sa.score-ch.score;
    $('ytSub').textContent=d>0?`You beat ${ch.by}’s ${ch.score}. Send it back.`:d===0?`Tied with ${ch.by} at ${ch.score}. Go again?`:`${-d} short of ${ch.by}’s ${ch.score}. Go again?`;$('ytSub').hidden=false;}
  if(h.quiet||Y.take.fromSaved)hideCoach($('ytCoach'));else paintCoach($('ytCoach'),Y.take.findings,()=>$('ytNew').click(),fixThisYT);
  $('yt').classList.toggle('quiet',!!h.quiet);$('ytQuietCard').hidden=!h.quiet;streakRow($('ytStreak'),!h.quiet&&!Y.take.fromSaved);
  // Your take and Your stats: closed on a phone, open on a laptop where there's room
  ['ytTakeSec','ytStatsSec'].forEach(i=>$(i).open=isDesk());$('ytStatsSec').querySelectorAll('.bd-rank').forEach(x=>x.remove());$('ytBoard').hidden=true;
  const tk=Y.take,hs=x=>x&&{crowd:x.crowd,sung_s:+(+x.sung||0).toFixed(1),held_s:+(+x.held||0).toFixed(2),holds:x.holds??null,low_midi:x.lo!=null?+x.lo.toFixed(1):null,high_midi:x.hi!=null?+x.hi.toFixed(1):null};
  const ss=x=>x&&{singalong:x.score,parts:x.parts,lines:x.lines,sung_lines:x.sung,halved:!!x.halved};
  labButton($('ytLab'),()=>({kind:'youtube',song:'yt:'+Y.id,log:tk.lab&&tk.lab.log,findings:tk.findings||null,
    scores:{new:{tracker:tk.coach?tk.coach.tracker:'none',...hs(tk.h),...ss(tk.sa)},old:{tracker:'detectPitch',...hs(tk.lab&&tk.lab.old.h),...ss(tk.lab&&tk.lab.old.sa)}}}));
  // one line under the score: the most important new thing (see hilite.js); the rest waits in Details
  const fresh=!h.quiet&&!Y.take.fromSaved,me=Y,hi=Y.take.hi=fresh?makeHilite($('ytReveal'),{onOpen:k=>openMore(k)}):null;
  if(hi){
    if(isChallenge(Y.id)){const paint=l=>{if(Y!==me||!Y.take||Y.take.hi!==hi)return;const mine=l.find(r=>r.is_me),open=()=>openBoardSheet(()=>$('ytAgain').click());
        hi.set('top',mine&&mine.rank===1?{icon:hiIcons.trophy,html:`<b>You’re #1</b> this week on ${esc(S.weekly.title)}`,open}:null);
        if(Y.take.speaker&&!$('ytReveal').querySelector('.rv-note')){const n=document.createElement('p');n.className='rv-note';n.textContent='Sing with headphones to get on the board.';const sc=$('ytReveal').querySelector('.rv-score');if(sc)sc.after(n);}
        hi.set('rank',mine&&mine.rank>1?{icon:hiIcons.trophy,html:rankLine(l).replace(/<span class="bd-ic[^]*?<\/span>|<span class="rk-go"[^]*?<\/span>/g,''),open}:null);
        // whatever the line shows, your place on the board is also in Details
        let rk=$('ytStatsSec').querySelector('.bd-rank');if(!rk){rk=document.createElement('button');rk.className='bd-rank';rk.onclick=open;$('ytStatsSec').querySelector('.more-in').append(rk);}
        rk.innerHTML=rankLine(l);};
      loadBoard().then(paint);setTimeout(()=>loadBoard(true).then(paint),2500);}
    const onPins=e=>{if(!Y||!Y.take||Y.take.hi!==hi)return removeEventListener('belt:pins',onPins);const p=(e.detail||[])[0];
      hi.set('pin',p?{icon:pinSVG(p,{size:28}),html:`<b>New pin:</b> ${esc(p.name)}${e.detail.length>1?` and ${e.detail.length-1} more`:''}`,open:()=>celebrate(e.detail,{view:true})}:null);};
    addEventListener('belt:pins',onPins);
  }
  if(h.quiet)$('ytQuietCard').querySelector('.quiet-tip').textContent=quietTip(); // no blank boxes: a calm card with a tip and Sing again
  $('ytHigh').textContent=h.hi!=null?noteName(h.hi):'–';
  $('ytHeld').textContent=h.held>=.3?h.held.toFixed(1)+'s':'–';
  $('ytTime').textContent=h.sung>=1?fmtLen(h.sung):'–';
  $('ytStats').classList.remove('go');void $('ytStats').offsetWidth;$('ytStats').classList.add('go');
  // the sing-along score: counts up, with what it's made of underneath
  const sa=Y.take.sa||{score:0,parts:{words:0,holds:0,clear:0},light:true};
  $('ytShare').hidden=h.quiet;
  // the results moment: a fresh take gets the full reveal; opening a saved take just shows where it landed
  if(!Y.take.revealed){Y.take.revealed=true;$('ytSaveBox').hidden=true;const me=Y.take;
    $('ytBal').value=Y.take.voice&&(S.listen==='speaker'||Y.take.speaker)?35:55; // on a speaker your voice sits lower over the original
    reveal($('ytReveal'),{score:sa.score,unit:'/100',label:Y.take.speaker?'Sing-along score · speaker detected':'Sing-along score',quiet:h.quiet,xpHost:$('ytXP'),
      onXP:xp=>{const hi=me.hi;if(hi&&xp&&xp.after.n>xp.before.n)hi.set('level',{icon:hiIcons.level(xp.after.n),html:`<b>Level up!</b> You’re now ${esc(xp.after.name)}`});},
      onShareLevel:L=>shareLevel(L,{song:Y.name,score:sa.score,unit:'/100'})})
      .then(xp=>{if(Y&&Y.take===me){offerSave($('ytSaveBox'),{xp,quiet:h.quiet,score:sa.score,unit:'/100',song:Y.name,fire:liveFired($('ytLive')),streak:streakNow()});offerInstall($('ytSaveBox'),{quiet:h.quiet});}});}
  else if(Y.take.fromSaved)revealStatic($('ytReveal'),{score:sa.score,unit:'/100',label:'Sing-along score',quiet:h.quiet||!Y.take.sa});
  if(!h.quiet){
    Y.take.card=null;const me=Y.take;
    drawCard({score:sa.score,pct:false,label:'sing-along score on',title:Y.name,artist:Y.artist,color:colorOf(Y.id),cta:'Beat me at letsbelt.com'}).then(b=>{me.card=b;}).catch(()=>{});
  }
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
  if(!Y.take||Y.take.h.quiet||!Y.playing||Y.drilling){return;}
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
  ensureCtx();const mode=await micFor();S.listen=mode||'';if(!mode){toast(MIC_OFF,{above:$('ytAgain'),ms:7000});return;}stage(song);
};
$('ytNew').onclick=()=>{leave();openPicker();};
$('ytQuietAgain').onclick=()=>$('ytAgain').click();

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
function leave(keepParty){liveHide($('ytLive'),$('yt'));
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
function askLeave(on,fn){const a=$('ytLeave');if(on){leaveFn=fn;a.classList.add('on');setTimeout(()=>focusSheet(a),60);}else{a.classList.remove('on');leaveFn=null;}}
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
setTimeout(()=>{if(window.belt)window.belt.yt={videoId,readTitle,highlights,get session(){return Y;},finish:()=>finish(),paintCoach:()=>paintCoach($('ytCoach'),Y.take.findings,()=>$('ytNew').click(),fixThisYT)};},0);

// Share: the card with your sing-along score, and a link that opens this video in Belt for a friend to try
$('ytShare').onclick=()=>{
  if(!Y||!Y.take||!Y.take.sa)return;const n=Y.take.sa.score;
  const me=firstName(),c=`${n}${me?'.'+encodeURIComponent(me):''}`; // the score to beat, and who set it, like Belt's own songs' links
  shareCard(Y.take.card,`I got a sing-along score of ${n} on ${Y.name}${Y.artist?' by '+Y.artist:''}. Beat me.`,Y.starter?`https://letsbelt.com/s/${songSlug(Y.name)}/beat/?c=${c}`:`https://letsbelt.com/?v=${Y.id}&c=${c}`,Y.starter?'starter':'youtube');
};
// Opened from a shared link (letsbelt.com/?v=VIDEO): straight to that song in the picker
// Opened from a shared link (nav.js read it into S.challenge): the song waits on the home screen under its clean
// name, a starter song's from the shelf and anyone else's from the video itself, the way a pasted link is checked.
export function openShared(){
  const c=S.challenge;if(!c||!c.yt)return;const id=c.yt.id,s=shelf.find(x=>x.id===id);
  if(s){const e=entry('s:'+id,()=>({yt:{id},color:colorOf(id)}));playable(e,{...s,dur:knownDur(id)});c.item=e;}
  else{c.item=linkItem('https://youtu.be/'+id);if(c.item.ready)c.item.ready.then(()=>paintTonight());}
  paintTonight();
}
// its Sing it: once the video's checked, onto the stage (the same way as Sing on the song wheel)
async function singShared(){const e=S.challenge&&S.challenge.item;if(!e)return;if(e.ready)await e.ready;return choose(e);}
S.yt.singShared=singShared;
