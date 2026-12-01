// Big screen: sing on a TV.
//
// The phone stays the mic and the sound; a TV (or a laptop plugged into one) shows the stage big:
// the music video, the words, your Belter and your score. Three ways to get there:
//   - any TV with a web browser, or a computer: open letsbelt.com, it shows a code and a QR code, the phone joins
//   - Chromecast / Google TV from Chrome: one tap casts that same page to the TV
//   - Apple TV: Screen Mirroring (a website can't put its own screen on an Apple TV), with a sideways stage
// The phone streams what's happening over a realtime channel (the same kind Party uses); the TV keeps
// its own clock in step with the phone's, so the words light up in time with the music from the phone.
import {S} from './state.js';
import {$,esc,pref,setPref,reduceMotion} from './util.js';
import {ctx,show,stayAwake} from './audio.js';
import {buildBelter,myGenre,openPicker,poseBelter} from './picker.js';
import {songTime} from './stage.js';
import {toast} from './account.js';
import {player,kill} from './youtube.js';
import {qrSVG} from './qr.js';

const ABC='ACDEFHJKMNPRTWXY3479'; // no look-alikes: no 0/O, 1/I/L, 2/Z, 5/S, 8/B
const newCode=()=>Array.from({length:4},()=>ABC[Math.floor(Math.random()*ABC.length)]).join('');
const cleanCode=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4);
const topic=code=>'belt-tv:'+code;
const send=(ch,m)=>{try{ch&&ch.send({type:'broadcast',event:'m',payload:m});}catch(e){}};
function open(code,on){
  return new Promise((res,rej)=>{
    if(!S.sb)return rej(new Error('offline'));
    const ch=S.sb.channel(topic(code),{config:{broadcast:{self:false}}});
    ch.on('broadcast',{event:'m'},e=>{try{on(e.payload||{});}catch(err){console.warn('belt: tv',err);}});
    const to=setTimeout(()=>rej(new Error('timeout')),10000);
    ch.subscribe(s=>{if(s==='SUBSCRIBED'){clearTimeout(to);res(ch);}else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'){clearTimeout(to);rej(new Error(s));}});
  });
}

/* =================== On the TV =================== */
const TV_UA=/SmartTV|SMART-TV|Tizen|Web0S|WebOS|NetCast|HbbTV|BRAVIA|\bAFT[A-Z]|CrKey|GoogleTV|Google TV|Android TV|AndroidTV|Roku|VIDAA|Opera TV|Viera|Xbox|PlayStation/i;
export const isTV=()=>TV_UA.test(navigator.userAgent);
const D={ch:null,code:'',last:0,off:null,offs:[],song:null,lines:[],idx:-1,spans:[],f:null,view:'',yt:null,ytId:'',ytF:null,raf:0,pingT:0,pings:0,lv:0};
function view(v){if(D.view===v)return;D.view=v;$('tv').dataset.view=v;if(v!=='yt'){kill(D.yt);D.yt=null;D.ytId='';$('tvYt').innerHTML='';}if(v!=='sing')$('tvBg').pause();}
export async function startTV(code){
  show('tv');document.documentElement.classList.add('tv-mode');stayAwake(true);
  D.code=cleanCode(code)||cleanCode(pref('tvCode',''))||newCode();setPref('tvCode',D.code);
  $('tvCode').textContent=D.code.split('').join(' ');
  const url=location.origin+'/?join='+D.code;$('tvQr').innerHTML=qrSVG(url);$('tvUrl').textContent=location.host||'letsbelt.com';
  ['tvMe','tvCheer'].forEach(i=>{$(i).dataset.genre='vex';buildBelter($(i));});
  view('wait');
  try{D.ch=await open(D.code,tvGot);}catch(e){$('tvWaitNote').textContent='Can’t reach Belt right now. Check this screen’s internet connection.';return;}
  send(D.ch,{t:'here'});
  cancelAnimationFrame(D.raf);D.raf=requestAnimationFrame(tvLoop);
}
// phone's clock = ours + off. Each ping's round trip gives an estimate; the quickest round trips are the truest.
function tvGot(m){
  D.last=Date.now();
  if(m.t==='hello'){send(D.ch,{t:'here'});if(D.view==='wait')view('idle');$('tvIdleT').textContent=m.name?`${m.name}’s phone is connected`:'Your phone is connected';
    if(m.who&&m.who!==D.who){D.who=m.who;['tvMe','tvCheer'].forEach(i=>{$(i).dataset.genre=m.who;buildBelter($(i));});}D.pings=0;return;}
  if(m.t==='pong'){const now=Date.now(),rtt=now-m.t0;D.offs.push([rtt,m.tp-(m.t0+now)/2]);D.offs.sort((a,b)=>a[0]-b[0]);D.offs=D.offs.slice(0,6);D.off=D.offs[0][1];return;}
  if(m.t==='idle'){view('idle');return;}
  if(m.t==='bye'){view('wait');return;}
  if(m.t==='song'){D.song=m.song;D.lines=m.song.lines.map(([s,e,syl])=>({start:s,end:e,syl:syl.map(([text,a,b])=>({text,start:a,end:b}))}));D.idx=-1;D.f=null;
    $('tvTitle').textContent=m.song.title;$('tvArtist').textContent=m.song.artist||'';$('tvScore').textContent='';
    const bg=$('tvBg');if(m.song.scene&&!reduceMotion){if(bg.dataset.scene!==m.song.scene){bg.dataset.scene=m.song.scene;bg.poster=`/backdrops/${m.song.scene}.jpg`;bg.src=`/backdrops/${m.song.scene}.mp4`;}}else{bg.removeAttribute('src');}
    document.documentElement.style.setProperty('--tv-c',m.song.color||'#ff5d8f');view('sing');const p=bg.play();if(p&&p.catch)p.catch(()=>{});return;}
  if(m.t==='f'){D.f={...m,got:Date.now()};if(D.view!=='sing'&&D.song&&m.k===D.song.k)view('sing');return;}
  if(m.t==='ytsong'){D.ytSong=m;$('tvTitle').textContent=m.title;$('tvArtist').textContent=m.artist||'';$('tvScore').textContent='';document.documentElement.style.setProperty('--tv-c',m.color||'#ff5d8f');view('yt');tvYouTube(m.id);return;}
  if(m.t==='yf'){D.ytF={...m,got:Date.now()};if(D.view!=='yt'&&D.ytSong&&D.ytSong.id===m.id){view('yt');tvYouTube(m.id);}return;}
  if(m.t==='res'){$('tvVerdict').textContent=m.verdict||'';$('tvSub').textContent=m.sub||'';$('tvResSong').textContent=m.title||'';view('res');return;}
}
const phoneNow=()=>Date.now()+(D.off||0);
// the song's position now: the phone's last word on it, moved on by the time since
function tvSongT(){const f=D.f;if(!f)return null;return f.run?f.st+(phoneNow()-f.at)/1000:f.st;}
async function tvYouTube(id){
  if(D.ytId===id)return;D.ytId=id;kill(D.yt);D.yt=null;
  try{const p=await player($('tvYt'),id,{});if(D.ytId!==id){kill(p);return;}D.yt=p;try{p.mute();}catch(e){}}catch(e){}
}
function tvLoop(){
  const now=performance.now();D.raf=requestAnimationFrame(tvLoop);
  // keep the clocks matched: quickly at first, then now and then
  if(D.ch&&D.view!=='wait'&&now-D.pingT>(D.pings<8?700:8000)){D.pingT=now;D.pings++;send(D.ch,{t:'ping',t0:Date.now()});}
  if(D.view!=='wait'&&Date.now()-D.last>20000)view('wait'); // the phone has gone
  if(D.view==='sing')tvSing(now);
  if(D.view==='yt')tvYt(now);
}
function setLine(i){
  D.idx=i;const L=D.lines[i],N=D.lines[i+1];
  $('tvNow').innerHTML=L?L.syl.map(s=>`<span>${esc(s.text)}</span>`).join(''):'';$('tvNext').textContent=N?N.syl.map(s=>s.text).join(''):'';
  D.spans=[...$('tvNow').children];
}
function tvSing(now){
  const t=tvSongT(),f=D.f;if(t==null||!D.lines.length)return;
  let idx=0;for(let i=0;i<D.lines.length;i++)if(D.lines[i].start-.35<=t)idx=i;
  {const L=D.lines[idx],N=D.lines[idx+1];if(N&&t>L.end+.3&&N.start-L.end>=4)idx++;}
  if(idx!==D.idx)setLine(idx);
  const L=D.lines[D.idx];
  L.syl.forEach((s,i)=>{const p=Math.max(0,Math.min(1,(t-s.start)/Math.max(.08,s.end-s.start))),sp=D.spans[i];if(!sp)return;sp.style.setProperty('--p',(p*100).toFixed(1)+'%');sp.classList.toggle('lit',p>0);});
  const end=D.song.lastEnd||D.lines[D.lines.length-1].end,st=D.song.lead||0;
  $('tvProg').style.width=Math.max(0,Math.min(100,(t-st)/(end-st)*100))+'%';
  const fresh=f&&Date.now()-f.got<1200,loud=fresh?f.lvl:0;D.lv=D.lv*.8+loud*.2;
  poseBelter($('tvMe')._b,D.lv,fresh&&f.lift!=null?f.lift:.4,now);
  if(f&&f.sc!=null)$('tvScore').textContent=f.sc+'%';
}
function tvYt(now){
  const f=D.ytF,p=D.yt;if(!f||!p)return;
  const fresh=Date.now()-f.got<1500,loud=fresh?f.lvl:0;D.lv=D.lv*.8+loud*.2;poseBelter($('tvMe')._b,D.lv,.4,now);
  // the TV's copy of the video follows the phone's (muted: the sound comes from the phone)
  if(now-(D.ytSync||0)<400)return;D.ytSync=now;
  try{
    const want=f.playing?f.vt+(phoneNow()-f.at)/1000:f.vt,st=p.getPlayerState?p.getPlayerState():-1;
    if(f.playing&&st!==1)p.playVideo();if(!f.playing&&st===1)p.pauseVideo();
    if(Math.abs((+p.getCurrentTime()||0)-want)>.6)p.seekTo(want,true);
  }catch(e){}
}

/* =================== On the phone =================== */
const P={ch:null,code:'',on:false,heard:0,song:null,res:null,yt:'',timer:0,cast:null,castOK:false};
export const tvOn=()=>P.on;
function paintPill(){const b=$('tvBtn');b.classList.toggle('on',P.on);$('tvBtnT').textContent=P.on?'On your TV':'Sing on your TV';b.setAttribute('aria-label',P.on?'Your TV is connected':'Sing on your TV');if($('tvSheet').classList.contains('on'))paintSheet();}
function phoneGot(m){
  if(m.t==='here'){P.heard=Date.now();if(!P.on){P.on=true;paintPill();if(!$('tvSheet').classList.contains('on'))toast('Your TV is connected');P.song=null;P.res=null;P.yt='';}return;}
  if(m.t==='ping'){send(P.ch,{t:'pong',t0:m.t0,tp:Date.now()});return;}
}
export async function joinTV(code){
  code=cleanCode(code);if(code.length!==4)return false;
  if(P.ch&&P.code===code)return true;
  await leaveTV(true);P.code=code;
  try{P.ch=await open(code,phoneGot);}catch(e){P.ch=null;P.code='';return false;}
  hello();clearInterval(P.timer);P.timer=setInterval(phoneTick,150);
  return true;
}
const firstName=()=>pref('pname','')||(S.user&&S.user.user_metadata&&(S.user.user_metadata.full_name||'').split(' ')[0])||'';
function hello(){send(P.ch,{t:'hello',who:myGenre(),name:firstName()});P.helloT=Date.now();}
export async function leaveTV(quiet){
  clearInterval(P.timer);if(P.ch){send(P.ch,{t:'bye'});try{P.ch.unsubscribe();}catch(e){}}
  try{P.cast&&P.cast.terminate();}catch(e){}
  P.ch=null;P.code='';P.cast=null;const was=P.on;P.on=false;if($('tvBtn'))paintPill();if(was&&!quiet)toast('TV disconnected');
}
// what the phone is showing, sent to the TV a few times a second
function phoneTick(){
  if(!P.ch)return;
  if(Date.now()-P.helloT>4000)hello();
  if(P.on&&Date.now()-P.heard>15000){P.on=false;paintPill();toast('Lost the TV. It reconnects when the TV is back.');}
  const scr=document.querySelector('.screen.on'),id=scr&&scr.id,r=S.run;
  if(id==='sing'&&(r&&r.song&&!r.yt||!r&&S.current&&S.current.lines)){
    const s=r?r.song:S.current; // on the ready screen there's no run yet: the TV shows the song, waiting
    if(P.song!==s){P.song=s;P.res=null;s._tvk=s._tvk||Math.random().toString(36).slice(2,8);
      const r2=x=>Math.round(x*100)/100;
      send(P.ch,{t:'song',song:{k:s._tvk,title:s.title,artist:s.artist||'',color:s.color,scene:$('bgvid').dataset.scene||'',lead:r2(s.lead||0),lastEnd:r2(s.lastEnd||0),
        lines:s.lines.map(L=>[r2(L.start),r2(L.end),L.syl.map(x=>[x.text,r2(x.start),r2(x.end)])])}});}
    if(!r){send(P.ch,{t:'f',k:s._tvk,st:-5,at:Date.now(),run:false,lvl:0,lift:.4,sc:null});return;}
    let n=0,ok=0;for(const p of r.trail||[])if(p.m!=null){n++;if(p.ok)ok++;}
    let st=0;try{st=songTime();}catch(e){}
    const lift=r.lastM!=null&&s.maxM>s.minM?Math.max(0,Math.min(1,(r.lastM-s.minM)/(s.maxM-s.minM))):.4;
    send(P.ch,{t:'f',k:s._tvk,st:Math.round(st*1000)/1000,at:Date.now(),run:!!(ctx&&ctx.state==='running')&&$('sing').classList.contains('live'),lvl:+Math.min(1,(r.lvl||0)*12+(r.lastM!=null?.25:0)).toFixed(2),lift:+lift.toFixed(2),sc:n?Math.round(ok/n*100):null});
    return;
  }
  const y=S.ytSession&&S.ytSession();
  if(id==='yt'&&y){
    if(y.mode==='done'){sendRes($('ytVerdict').textContent,$('ytSub').textContent,y.name);return;}
    if(P.yt!==y.id||P.res){P.yt=y.id;P.res=null;P.song=null;send(P.ch,{t:'ytsong',id:y.id,title:y.name,artist:y.artist||'',color:getComputedStyle(document.documentElement).getPropertyValue('--song').trim()});}
    let vt=0;try{vt=+y.p.getCurrentTime()||0;}catch(e){}
    send(P.ch,{t:'yf',id:y.id,vt,at:Date.now(),playing:!!y.playing,lvl:+Math.min(1,(S.run&&S.run.lvl||0)*12).toFixed(2)});
    return;
  }
  if(id==='result'&&S.last){sendRes($('verdict').textContent,S.last.sc&&S.last.sc.cover>=.15?Math.round(S.last.sc.acc*100)+'% on pitch':'',S.last.song&&S.last.song.title);return;}
  if(P.song||P.yt||P.res||!P.idleT||Date.now()-P.idleT>3000){P.song=null;P.yt='';P.res=null;P.idleT=Date.now();send(P.ch,{t:'idle'});}
}
function sendRes(verdict,sub,title){const k=verdict+'|'+sub+'|'+title;if(P.res===k)return;P.res=k;P.song=null;P.yt='';send(P.ch,{t:'res',verdict,sub,title});}

/* ---------- The phone's TV sheet: one question, then only the steps for that TV ---------- */
const isApple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
let req=null;
try{if(window.PresentationRequest&&!isApple){req=new PresentationRequest([location.origin+'/?screen=']);req.getAvailability().then(a=>{P.castOK=a.value;a.onchange=()=>{P.castOK=a.value;if($('tvSheet').classList.contains('on')&&$('tvSheet').dataset.v==='choose')paintSheet();};}).catch(()=>{P.castOK=false;});}}catch(e){req=null;}
let sheetV='choose';
function ways(){return [P.castOK&&'cast',isApple&&'apple','other'].filter(Boolean);}
function paintSheet(){
  const sh=$('tvSheet');let v=P.on?'on':sheetV;
  if(v==='choose'&&ways().length===1)v=ways()[0];
  sh.dataset.v=v;
  sh.querySelectorAll('[data-way]').forEach(b=>b.hidden=!ways().includes(b.dataset.way));
  $('tvBack').hidden=v==='choose'||v==='on'||ways().length===1;
}
export function openTVSheet(){sheetV='choose';paintSheet();$('scrim').classList.add('on');$('tvSheet').classList.add('on');}
export function closeTVSheet(){$('tvSheet').classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');}
$('tvBtn').onclick=openTVSheet;
$('tvSheet').addEventListener('click',e=>{const w=e.target.closest('[data-way]');if(w){sheetV=w.dataset.way;paintSheet();const i=$('tvCodeIn');if(sheetV==='other')setTimeout(()=>i.focus({preventScroll:true}),300);}});
$('tvBack').onclick=()=>{sheetV='choose';paintSheet();};
$('tvClose').onclick=closeTVSheet;$('tvAppleDone').onclick=closeTVSheet;
$('scrim').addEventListener('click',()=>{if($('tvSheet').classList.contains('on'))closeTVSheet();});
$('tvCodeIn').addEventListener('input',e=>{const v=cleanCode(e.target.value);if(e.target.value!==v)e.target.value=v;$('tvJoin').disabled=v.length!==4;$('tvErr').textContent='';});
$('tvCodeIn').addEventListener('keydown',e=>{if(e.key==='Enter'&&!$('tvJoin').disabled)$('tvJoin').click();});
$('tvJoin').onclick=async()=>{
  const b=$('tvJoin');b.disabled=true;b.textContent='Connecting';$('tvErr').textContent='';
  const ok=await joinTV($('tvCodeIn').value);
  // wait a moment for the TV to answer
  if(ok)for(let i=0;i<30&&!P.on;i++)await new Promise(r=>setTimeout(r,200));
  b.textContent='Connect';b.disabled=false;
  if(!P.on){$('tvErr').textContent=ok?'No TV answered that code. Check the letters on the TV and try again.':'Couldn’t connect. Check your internet connection and try again.';if(ok)leaveTV(true);return;}
  $('tvCodeIn').value='';paintSheet();
};
$('tvCast').onclick=async()=>{
  if(!req)return;const code=newCode();
  try{const r=new PresentationRequest([location.origin+'/?screen='+code]);P.cast=await r.start();
    $('tvCast').textContent='Connecting';await joinTV(code);
    for(let i=0;i<50&&!P.on;i++)await new Promise(r=>setTimeout(r,200));
    $('tvCast').textContent='Cast to TV';paintSheet();
  }catch(e){$('tvCast').textContent='Cast to TV';if(e&&e.name!=='AbortError'&&e.name!=='NotAllowedError')toast('Couldn’t reach the TV. Check it’s on and on the same Wi-Fi.');}
};
$('tvOff').onclick=()=>{leaveTV();closeTVSheet();};
$('tvPick').onclick=()=>{closeTVSheet();if(!$('pick').classList.contains('on'))openPicker();};
$('homeTV').onclick=()=>startTV();$('homeBigTV').onclick=()=>startTV();

/* ---------- Arriving ---------- */
// ?screen=CODE: this is the TV (opened by casting, or by hand). ?join=CODE: this is the phone, from the TV's QR code.
// A smart TV's own browser goes straight to the TV screen. Big screens get a button on the home page.
{
  const q=new URLSearchParams(location.search),scr=q.get('screen'),join=q.get('join');
  const strip=()=>{try{history.replaceState(null,'',location.pathname);}catch(e){}};
  if(scr!=null){strip();setTimeout(()=>startTV(scr),0);}
  else if(join){strip();setTimeout(async()=>{openPicker();const ok=await joinTV(join);if(!ok)toast('Couldn’t reach the TV. Check your internet connection.');},300);}
  else if(isTV())setTimeout(()=>startTV(),0);
}
setTimeout(()=>{if(window.belt)window.belt.tv={get phone(){return P;},get screen(){return D;},joinTV,leaveTV,startTV,isTV};},0);
