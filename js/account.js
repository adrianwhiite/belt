import {S} from './state.js';
import {levelOf,xpFrom} from './xp.js';
import {pendingMoment,takeMoment,welcomeMoment} from './save.js';
import {track} from './track.js';
import {bestPerSong,flushPerformances,loadPerformances,nights,rangeOf,scoreTrend,streakPill,voiceLabel,voiceTraits,checkPins} from './profile.js';
import {TIER,celebrate,pinActions,pinSVG} from './badges.js';
import {boardHidden,syncBoardProfile} from './challenge.js';
import {$,esc,focusSheet,pref,reduceMotion,setPref,isDesk} from './util.js';
import {songTitle} from './titles.js';
import {SONGS} from './songs.js';
import {ctx,ensureCtx,show} from './audio.js';
import {CAST_KEYS,CATALOG,GENRES,bests,buildBelter,myGenre,openPicker,paintAuth,paintMe} from './picker.js';
import {openSheet,scoreTake,tracksFor} from './stage.js';
import {noteName,showResults,stopMix} from './results.js';

/* ---------- Accounts (Supabase + Google). Singing never needs an account; Save does. ---------- */
const SB_URL='https://wksewqwujfrqmqliltbn.supabase.co',SB_KEY='sb_publishable_-hWzU5dnarN0XczEFFpmOQ_NnHLooy5';
S.sb=null;S.user=null;
try{if(window.supabase)S.sb=window.supabase.createClient(SB_URL,SB_KEY);}catch(e){S.sb=null;}
export const SONG_BY_ID=Object.fromEntries(SONGS.map(s=>[s.id,s]));
// act: {label, fn} adds a button; {ms} keeps it up longer; {above: el} lifts it clear of a button it would cover
export function toast(msg,act){const t=$('toast');t.textContent=msg;t.classList.toggle('act',!!(act&&act.label));t.classList.toggle('long',msg.length>60&&!(act&&act.label));
  if(act&&act.label){const b=document.createElement('button');b.textContent=act.label;b.onclick=()=>{clearTimeout(toast.h);t.classList.remove('on','act');act.fn();};t.append(b);}
  const r=act&&act.above&&act.above.offsetParent?act.above.getBoundingClientRect():null;t.style.bottom=r&&r.top<innerHeight?`${Math.round(innerHeight-r.top+12)}px`:'';
  t.classList.add('on');clearTimeout(toast.h);toast.h=setTimeout(()=>{t.classList.remove('on','act');},act?act.ms||5000:2600);}

// Keep a take in this browser while Google sign-in leaves the page and comes back.
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open('belt',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
export async function kv(op,key,val){try{const db=await idb();return await new Promise((res,rej)=>{const tx=db.transaction('kv',op==='get'?'readonly':'readwrite'),st=tx.objectStore('kv');const r=op==='get'?st.get(key):op==='put'?st.put(val,key):st.delete(key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}catch(e){return null;}}

export function toWav(f32,srIn,srOut){
  const sr=srOut||22050,ratio=srIn/sr,n=Math.floor(f32.length/ratio),buf=new ArrayBuffer(44+n*2),v=new DataView(buf);
  const w=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
  w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){const x=i*ratio,a=Math.floor(x),f=x-a,s=(f32[a]||0)*(1-f)+(f32[a+1]||0)*f;v.setInt16(44+i*2,Math.max(-1,Math.min(1,s))*32767,true);}
  return new Blob([buf],{type:'audio/wav'});
}
export function setSaveState(){
  const b=$('save');b.hidden=S.demo||!S.sb;
  b.disabled=!!(S.last&&S.last.saved);b.textContent=S.last&&S.last.saved?'Saved to My songs':'Save this take';
}
export async function uploadTake(t){
  const path=`${S.user.id}/${Date.now()}-${t.songId}.wav`;
  const up=await S.sb.storage.from('takes').upload(path,t.blob,{contentType:'audio/wav'});
  if(up.error)throw up.error;
  const ins=await S.sb.from('takes').insert({song_id:t.songId,song_title:t.title,score:t.score,key_shift:t.key,audio_path:path});
  if(ins.error)throw ins.error;
}
async function saveTake(){
  if(!S.last||S.last.saved)return;
  const t={songId:S.last.song.id,title:S.last.song.title,score:Math.round(S.last.sc.acc*100),key:S.last.sc.key||0,blob:toWav(S.last.until!=null?S.last.voice.subarray(0,Math.ceil((S.last.until+1)*ctx.sampleRate)):S.last.voice,ctx.sampleRate)};
  if(!S.user){await kv('put','pending',t);authFor('takes');return;}
  const b=$('save');b.disabled=true;b.textContent='Saving';
  try{await uploadTake(t);S.last.saved=true;setSaveState();toast('Saved to My songs');}
  catch(e){b.disabled=false;b.textContent='Save this take';toast('Couldn’t save. Check your connection and try again.');}
}
// TEMPORARY, for testing song setup while Google sign-in is being sorted out: open letsbelt.com/?tester=1 once
// and adding your own song signs you in as a guest instead of asking for Google (?tester=0 turns it off).
// Needs "Allow anonymous sign-ins" switched on in Supabase. Remove once Google sign-in works again.
{const t=new URLSearchParams(location.search).get('tester');if(t==='1'||t==='0'){setPref('tester',t);const u=new URL(location.href);u.searchParams.delete('tester');history.replaceState(null,'',u);if(t==='1')setTimeout(()=>toast('Tester mode on: add songs without Google'),800);}}
export const testerMode=()=>pref('tester','0')==='1';
export async function guestSignIn(){
  if(!S.sb)return false;
  const {data,error}=await S.sb.auth.signInAnonymously();
  if(error){toast(/disabled|not enabled|anonymous/i.test(error.message)?'Guest sign-in is off. Turn on “Allow anonymous sign-ins” in Supabase.':'Couldn’t sign in as a guest: '+error.message);return false;}
  S.user=data.user;paintAuth();return true;
}
export function authFor(kind){
  // TEMPORARY: while Google sign-in is being fixed, adding a song can go ahead as a guest
  $('authGuest').hidden=kind!=='own';
  $('authTitle').textContent=kind==='own'?'Sign in to add your songs':kind==='hello'?'Sign in to Belt':'Keep your takes';
  $('authSub').textContent=kind==='own'?'Belt uses your account to take out the vocals and sync every word.':kind==='hello'?'Save your takes and add your own songs. You can also just start singing.':'Sign in once and your saved takes will be here next time.';
  openAuth();
}
function openAuth(){$('scrim').classList.add('on');$('authSheet').inert=false;$('authSheet').classList.add('on');focusSheet($('authSheet'));googleButton();}
// Google's own sign-in button: you sign in on letsbelt.com and Google hands Belt a token, so the
// Google screen names our site instead of the sign-in server's address. If Google's script can't
// load, the regular "Continue with Google" button (a redirect through Supabase) stays.
const GOOGLE_CLIENT_ID='847048926254-c7u0did0l5t6vbmmu1bhpcev58cu1b2o.apps.googleusercontent.com';
let gisP=null;
function loadGis(){
  if(gisP)return gisP;
  gisP=new Promise((res,rej)=>{const sc=document.createElement('script');sc.src='https://accounts.google.com/gsi/client';sc.async=true;
    sc.onload=()=>window.google&&google.accounts?res(google):rej(new Error('no gis'));sc.onerror=()=>rej(new Error('gis blocked'));
    document.head.appendChild(sc);setTimeout(()=>rej(new Error('gis timeout')),8000);});
  gisP.catch(()=>{gisP=null;});return gisP;
}
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
function googleButton(){return googleInto($('gbtn'),$('google'),null,'filled_black',$('authSheet').clientWidth-40);}
// Google's button in any box (the sign-in sheet, or the save card on results); the plain redirect button stays if it can't load
export async function googleInto(box,fallback,onStart,theme='outline',w=300){
  if(!GOOGLE_CLIENT_ID||!S.sb||!box)return;
  fallback.onclick=signIn;
  try{
    const g=await loadGis();
    const raw=hex(crypto.getRandomValues(new Uint8Array(16))),hashed=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)));
    g.accounts.id.initialize({client_id:GOOGLE_CLIENT_ID,nonce:hashed,ux_mode:'popup',itp_support:true,use_fedcm_for_button:true,
      callback:async r=>{if(onStart)onStart();const {error}=await S.sb.auth.signInWithIdToken({provider:'google',token:r.credential,nonce:raw});
        if(error){console.warn('google id token',error);toast('Google sign-in didn’t finish. Try again.');googleInto(box,fallback,onStart,theme,w);}}});
    box.innerHTML='';
    g.accounts.id.renderButton(box,{type:'standard',theme,size:'large',shape:'pill',text:'continue_with',logo_alignment:'center',width:Math.min(400,Math.max(240,w))});
    box.hidden=false;fallback.hidden=true;
  }catch(e){console.warn('google button',e);box.hidden=true;fallback.hidden=false;}
}
$('authGuest').onclick=async()=>{if(await guestSignIn()){closeAuth();setPref('tester','1');toast('Signed in as a guest. Tap Add your own song again.');}};
export function closeAuth(){$('authSheet').classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');}
async function signIn(){
  if(!S.sb){toast('Sign-in isn’t available here.');return;}
  const {error}=await S.sb.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+location.pathname}});
  if(error)toast('Google sign-in didn’t start. Try again.');
}
async function flushPending(){
  const t=await kv('get','pending');if(!t||!S.user)return;
  try{await uploadTake(t);await kv('del','pending');toast('Saved to My songs');openMine();}
  catch(e){toast('Couldn’t save your take. Try again from the song.');}
}
// Profile: your Belter, what your voice is like, a few numbers and your tickets. Works signed out too.
// A five-point web of what Belt hears in your singing. Bigger shape, more of that.
// a thumbnail of your own chart, for the button that opens it: you can see what's inside before you tap
function miniWeb(tr){
  const c=24,R=18,n=tr.length,pt=(i,r)=>{const a=-Math.PI/2+i*2*Math.PI/n;return (c+Math.cos(a)*r).toFixed(1)+','+(c+Math.sin(a)*r).toFixed(1);};
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><polygon points="${tr.map((_,i)=>pt(i,R)).join(' ')}" class="ring"/><polygon points="${tr.map((t,i)=>pt(i,R*t.v)).join(' ')}" class="you"/></svg>`;
}
function webSVG(tr){
  const W=260,H=210,cx=W/2,cy=106,R=70,n=tr.length,pt=(i,r)=>{const a=-Math.PI/2+i*2*Math.PI/n;return [cx+Math.cos(a)*r,cy+Math.sin(a)*r];};
  const ring=k=>tr.map((_,i)=>pt(i,R*k).map(v=>v.toFixed(1)).join(',')).join(' ');
  const shape=tr.map((t,i)=>pt(i,R*t.v).map(v=>v.toFixed(1)).join(',')).join(' ');
  const labels=tr.map((t,i)=>{const [x,y]=pt(i,R+18),anchor=Math.abs(x-cx)<4?'middle':x<cx?'end':'start';return `<text x="${x.toFixed(1)}" y="${(y+4).toFixed(1)}" text-anchor="${anchor}">${esc(t.k)}</text>`;}).join('');
  return `<svg class="web" viewBox="0 0 ${W} ${H}" role="img" aria-label="Your voice: ${tr.map(t=>t.k+' '+Math.round(t.v*100)+' out of 100').join(', ')}">
    ${[1,.66,.33].map(k=>`<polygon points="${ring(k)}" class="ring"/>`).join('')}${tr.map((_,i)=>{const [x,y]=pt(i,R);return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="ring"/>`;}).join('')}
    <g class="you" style="transform-origin:${cx}px ${cy}px"><polygon points="${shape}"/>${tr.map((t,i)=>{const [x,y]=pt(i,R*t.v);return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4"/>`;}).join('')}</g>${labels}</svg>`;
}
function paintVoice(rows){
  const rg=rangeOf(rows),card=$('voiceCard');
  if(!rg){card.classList.remove('has-chart');card.classList.add('is-empty');
    // a preview of what's coming: a faint voice map with your Belter in the middle (shown on bigger screens)
    const ghost=webSVG([{k:'On key',v:.78},{k:'Range',v:.6},{k:'Stamina',v:.7},{k:'Steady',v:.5},{k:'High notes',v:.66}]).replace('class="web"','class="web ghost"').replace(/role="img" aria-label="[^"]*"/,'aria-hidden="true"');
    card.innerHTML=`<div class="v-empty-art" aria-hidden="true">${ghost}<span class="av"><svg class="belter" data-genre="${myGenre()}" data-bust="head" viewBox="4 -2 112 112"></svg></span></div>
      <p class="v-kicker">Your voice</p><h4>Sing one song and Belt maps your voice</h4>
      <p class="v-sub">Your range, the kind of voice you have and how it grows. Just the notes, never a recording.</p>
      <button class="btn paper" id="firstSong">Pick your first song</button>`;
    card.querySelectorAll('svg.belter').forEach(buildBelter);
    $('firstSong').onclick=()=>openPicker();return;}
  card.classList.remove('is-empty');
  const v=voiceLabel(rg),tr=scoreTrend(rows,10);let trend='';
  if(tr.length>=4){const h=Math.floor(tr.length/2),a=tr.slice(0,h),b=tr.slice(h),avg=x=>x.reduce((s,y)=>s+y.score,0)/x.length,d=Math.round(avg(b)-avg(a));
    trend=d>=3?` Up ${d} points lately.`:d<=-3?' A few off nights lately. It happens.':' Holding steady.';}
  const traits=voiceTraits(rows)||[],sorted=traits.slice().sort((a,b)=>b.v-a.v),best=sorted[0],work=sorted[sorted.length-1];
  const lead=best?`Your strength is ${best.k.toLowerCase()}`+(work&&work!==best&&best.v-work.v>.12?`, and ${work.k.toLowerCase()} is the one to grow.`:'.'):'';
  // the headline and one line about your voice; the chart opens on request (and stays open if you left it open)
  const open=pref('voiceOpen',isDesk()?'1':'0')==='1'; // on a laptop there's room, so the chart starts open
  // the chart toggle is a small control in the card's corner, so opening and closing it doesn't add a big button to the page
  card.classList.toggle('has-chart',traits.length>0);
  card.innerHTML=`${traits.length?`<button class="v-more" id="voiceToggle" aria-expanded="${open}" aria-controls="voiceMore" aria-label="${open?'Hide':'Show'} your voice chart">${miniWeb(traits)}<span>Voice chart<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></button>`:''}
    <p class="v-kicker">Your voice</p><h4>${esc(v.where)}, ${esc(v.wide)}</h4><p class="v-sub">${esc(lead)}${trend}</p>
    ${traits.length?`<div id="voiceMore"${open?'':' hidden'}>${webSVG(traits)}<p class="v-notes">From your last ${rg.takes} ${rg.takes===1?'take':'takes'}, ${noteName(rg.low)} to ${noteName(rg.high)}.</p></div>`:''}`;
  const t=$('voiceToggle');if(t)t.onclick=()=>{const now=t.getAttribute('aria-expanded')!=='true',more=$('voiceMore');
    t.setAttribute('aria-expanded',String(now));t.setAttribute('aria-label',(now?'Hide':'Show')+' your voice chart');more.hidden=!now;setPref('voiceOpen',now?'1':'0');
    if(now){const w=more.querySelector('.web');w.replaceWith(w.cloneNode(true));}};
}
const ago=d=>{const days=Math.round((new Date().setHours(0,0,0,0)-new Date(d).setHours(0,0,0,0))/864e5);
  return days<=0?'Tonight':days===1?'Last night':days<7?days+' nights ago':days<14?'Last week':new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric'}).format(d);};
// A saved take as a ticket stub from that night's show: the song on the ticket, the date on the tear-off.
const tick=(r0,fmtD,fmtM)=>{const r={...r0,song_title:songTitle(r0.song_title)},s=SONG_BY_ID[r.song_id],d=new Date(r.created_at);return `<li class="take ticket" data-id="${r.id}" style="--c:${s?s.color:'#9b8aff'}">
  <button class="take-open tk" data-path="${esc(r.audio_path)}" data-song="${esc(r.song_id)}" aria-label="Play your take of ${esc(r.song_title)} from your show on ${fmtM.format(d)} ${fmtD.format(d)}">
    <span class="tk-main"><small class="tk-kick" aria-hidden="true">Belt Live · Admit one</small><span class="take-title">${esc(r.song_title)}</span>
      <span class="take-meta">${esc(ago(d))}${r.score!=null?' · '+r.score+'%':''}</span></span>
    <span class="tk-stub" aria-hidden="true"><b>${fmtD.format(d)}</b><small>${fmtM.format(d)}</small><span class="tk-play"><svg viewBox="0 0 24 24"><path d="M9 6.5v11l9-5.5z"/></svg></span></span></button>
  <button class="take-del" data-path="${esc(r.audio_path)}" aria-label="Delete this take of ${esc(r.song_title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`;};
// Your pins, worn on a denim jacket. Earned ones first, then the ones you're closest to.
let pinsOpen=false,pinCache=[];
async function paintPins(){
  let r;try{r=await checkPins();}catch(e){return;}
  const st=r.state.slice().sort((a,b)=>(b.earned-a.earned)||(b.have/b.need-a.have/a.need));pinCache=st;
  const got=st.filter(p=>p.earned).length;$('pinCount').textContent=`${got} of ${st.length}`;
  const show=pinsOpen?st:st.slice(0,10);
  $('pinGrid').innerHTML=show.map((p,i)=>`<button class="pinb${p.earned?'':' off'}" data-i="${i}" aria-label="${esc(p.name)}, ${p.earned?TIER[p.tier]+' pin, earned':'locked: '+p.desc}" style="--r:${((i*37)%11)-5}deg">${pinSVG(p,{locked:!p.earned,size:56})}<small>${esc(p.name)}</small></button>`).join('');
  $('pinAll').hidden=st.length<=10;$('pinAll').textContent=pinsOpen?'Show fewer':`See all ${st.length} pins`;$('pinAll').setAttribute('aria-expanded',String(pinsOpen));
  if(r.fresh.length)celebrate(r.fresh);
  paintLevel(r.state,r.rows);
  // the three rarest pins you've earned go on display on your card
  const rank={l:0,r:1,c:2},best=r.state.filter(p=>p.earned).sort((a,b)=>rank[a.tier]-rank[b.tier]).slice(0,3);
  $('showcase').hidden=!best.length;
  $('showcasePins').innerHTML=best.map(p=>`<button data-id="${p.id}" aria-label="${esc(p.name)}, ${TIER[p.tier]} pin">${pinSVG(p,{size:42})}</button>`).join('');
}
// Your level: the same XP and ladder as the results screen (js/xp.js), from your songs and pins.
function paintLevel(state,rows){
  const L=levelOf(xpFrom(rows,state.filter(p=>p.earned).length).total),pct=Math.round(L.frac*100);
  $('lvlN').textContent=L.n;$('lvlName').textContent=L.name;
  $('lvlXp').textContent=L.next?`${(L.next-L.xp).toLocaleString()} XP to ${L.nextName}`:`${L.xp.toLocaleString()} XP`;
  $('lvlBar').setAttribute('aria-valuenow',String(pct));$('lvlFill').style.width='0%';requestAnimationFrame(()=>requestAnimationFrame(()=>{$('lvlFill').style.width=pct+'%';}));
}
$('showcasePins').onclick=e=>{const b=e.target.closest('button');if(b)celebrate([pinCache.find(p=>p.id===b.dataset.id)],{view:true});};
// Voice, Pins and Shows share one panel; the tab you left open stays open.
const TABS={Voice:'voiceCard',Pins:'panelPins',Shows:'panelShows'};
function pickTab(name){for(const [t,id] of Object.entries(TABS)){const on=t===name;$('tab'+t).setAttribute('aria-selected',String(on));$('tab'+t).tabIndex=on?0:-1;$(id).hidden=!on;}setPref('meTab',name);}
for(const t of Object.keys(TABS))$('tab'+t).onclick=()=>pickTab(t);
document.querySelector('.ptabs').addEventListener('keydown',e=>{if(!/Arrow(Left|Right)/.test(e.key))return;const k=Object.keys(TABS),i=k.findIndex(t=>$('tab'+t).getAttribute('aria-selected')==='true'),n=k[(i+(e.key==='ArrowRight'?1:k.length-1))%k.length];pickTab(n);$('tab'+n).focus();});
pickTab(TABS[pref('meTab','Voice')]?pref('meTab','Voice'):'Voice');
$('pinGrid').onclick=e=>{const b=e.target.closest('.pinb');if(b)celebrate([pinCache[+b.dataset.i]],{view:true});};
$('pinAll').onclick=()=>{pinsOpen=!pinsOpen;paintPins();};
// the streak's shield explains itself when tapped
document.addEventListener('click',e=>{const b=e.target.closest('.st-sh');if(b)toast(b.getAttribute('aria-label'),{ms:4500});});
// a locked pin leads somewhere: most need singing; a few have their own place to start
pinActions(p=>{
  if(p.id==='songbook')return {label:'Pick a starter song',go:()=>{S.filter='Starter';openPicker();}};
  if(p.id==='bring_your_own'||p.id==='crate_digger')return {label:'Add your own song',go:()=>{openPicker();setTimeout(()=>S.yt&&S.yt.openAdd(),350);}};
  if(p.id==='party_starter'||p.id==='crowned')return {label:'Start a party',go:()=>{const m=document.querySelector('#modes [data-mode=party]');show('home');if(m)m.click();}};
  return {label:'Sing a song',go:()=>openPicker()};
});
// Profile's back button returns to the tab you came from (and says its name)
const TAB_OF={home:'Home',pick:'Songs',coach:'Coach',party:'Party'},TAB_ID={home:'home',pick:'songs',coach:'coach',party:'party'};
let mineFrom='pick';
function paintMineBack(){$('mineBackT').textContent=TAB_OF[mineFrom]||'Songs';}
export async function openMine(){
  const on=document.querySelector('.screen.on'),id=on?on.id:'';if(id!=='mine')mineFrom=TAB_OF[id]?id:'pick';paintMineBack();
  stopMix();show('mine');
  const name=S.user?(S.user.user_metadata&&(S.user.user_metadata.full_name||S.user.user_metadata.name)||String(S.user.email||'You').split('@')[0]):'You';
  $('meName').textContent=name.split(' ')[0];
  const since=S.user&&S.user.created_at?new Intl.DateTimeFormat(undefined,{month:'short',year:'numeric'}).format(new Date(S.user.created_at)):'';
  const setSub=(extra)=>{$('meSub').textContent=[GENRES[myGenre()].label||GENRES[myGenre()].name,extra||(since?'since '+since:'')].filter(Boolean).join(' · ');};setSub();
  $('signOut').textContent=S.user?'Sign out':'Sign in to keep your takes';$('signOut').hidden=!S.sb;
  $('shareSet').hidden=true;
  const all=Object.entries(bests()),b=all.filter(([k])=>!k.startsWith('yt:')).map(([,v])=>v),ya=all.filter(([k])=>k.startsWith('yt:')).map(([,v])=>v);
  $('stBest').textContent=b.length?Math.max(...b)+'%':ya.length?String(Math.max(...ya)):'–'; // pitch scores are %, sing-along scores are out of 100 (shown when there are no pitch scores)
  $('stNights').textContent='0';$('stSongs').textContent='0';
  paintPins();
  loadPerformances().then(rows=>{if(!$('mine').classList.contains('on'))return;
    paintVoice(rows);const n=nights(rows),best=bestPerSong(rows);
    $('stNights').textContent=String(n.count);$('stSongs').textContent=String(new Set(rows.map(r=>r.song_id)).size);
    // best score from your history too (a new device, or after signing in): pitch scores in %, else your best sing-along out of 100
    {const ps=rows.map(r=>r.score).filter(x=>x!=null),ss=rows.map(r=>r.singalong).filter(x=>x!=null),cur=$('stBest').textContent;
      if(ps.length||b.length)$('stBest').textContent=Math.max(...ps,...b,parseInt(cur.endsWith('%')?cur:'0')||0)+'%';
      else if(ss.length||ya.length)$('stBest').textContent=String(Math.max(...ss,...ya));}
    streakPill($('meStreak'),rows);
  });
  const list=$('takes');
  if(!S.user){list.innerHTML='<li class="empty">Sign in and every take you save becomes a ticket stub from that night’s show.</li>';return;}
  list.innerHTML='<li class="empty">Loading your past shows</li>';
  const {data,error}=await S.sb.from('takes').select('*').order('created_at',{ascending:false});
  if(error){list.innerHTML='<li class="empty">Couldn’t load your takes. Check your connection and try again.</li>';return;}
  mineTakes=data;$('shareSet').hidden=!data.length;
  const ts=data.map(r=>r.score).filter(x=>x!=null);if(ts.length){const cur=parseInt($('stBest').textContent)||0;$('stBest').textContent=Math.max(cur,...ts)+'%';}
  if(!data.length){list.innerHTML='<li class="empty">No past shows yet. After a song, tap Save this take to keep its ticket stub here.</li>';return;}
  const fmtD=new Intl.DateTimeFormat(undefined,{day:'numeric'}),fmtM=new Intl.DateTimeFormat(undefined,{month:'short'});
  list.innerHTML=data.map(r=>tick(r,fmtD,fmtM)).join('');
}
let mineTakes=[];
$('shareSet').onclick=async()=>{
  const best={};for(const r of mineTakes)if(!(best[r.song_title]>=r.score))best[r.song_title]=r.score;
  const text='My Belt setlist\n'+Object.entries(best).map(([t,v])=>`${t}: ${v??'–'}%`).join('\n');
  try{if(navigator.share){await navigator.share({title:'My Belt setlist',text});return;}await navigator.clipboard.writeText(text);toast('Setlist copied');}catch(e){}
};
function openCast(){
  {const on=!!(S.user&&!S.user.is_anonymous);$('hideRow').hidden=!on;if(on)boardHidden().then(h=>{$('hideMe').checked=h;});}
  $('cast').innerHTML=CAST_KEYS.map(k=>[k,GENRES[k]]).map(([k,G])=>`<button data-g="${k}" aria-pressed="${k===myGenre()}"><svg class="belter" data-genre="${k}" viewBox="0 0 120 140"></svg>${esc(G.name)}</button>`).join('');
  document.querySelectorAll('#cast svg').forEach(buildBelter);
  $('scrim').classList.add('on');$('castSheet').classList.add('on');
}
$('cast').onclick=e=>{const b=e.target.closest('button');if(!b)return;setPref('genre',b.dataset.g);syncBoardProfile();document.querySelectorAll('#cast button').forEach(x=>x.setAttribute('aria-pressed',x===b));paintMe();$('meSub').textContent=(GENRES[myGenre()].label||GENRES[myGenre()].name)+($('meSub').textContent.includes('since')?' · since'+$('meSub').textContent.split('since')[1]:'');};
export const closeCast=()=>{$('castSheet').classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');};
$('castDone').onclick=closeCast;$('editMe').onclick=openCast;
// Hide me from leaderboards: stored on your own row (only you can read or change it)
$('hideMe').onchange=()=>{syncBoardProfile({hidden:$('hideMe').checked});toast($('hideMe').checked?'You’re hidden from leaderboards':'You’re back on the leaderboards');};
$('scrim').addEventListener('click',()=>{if($('castSheet').classList.contains('on'))closeCast();});
async function openTake(path,songId,title){
  if(String(songId).startsWith('yt:')&&S.openYtTake)return S.openYtTake(path,songId,title); // sung over a YouTube video
  const song=SONG_BY_ID[songId];
  if(!song){toast(String(songId).startsWith('own-')?'Open this take on the device that has the track.':'That song isn’t here any more.');return;}
  ensureCtx();$('busy').classList.add('on');
  try{
    const {data,error}=await S.sb.storage.from('takes').download(path);if(error)throw error;
    const ab=await ctx.decodeAudioData(await data.arrayBuffer());
    S.tracks=await tracksFor(song);S.current=song;S.demo=false;
    document.documentElement.style.setProperty('--song',song.color);
    const total=Math.ceil(song.dur*ctx.sampleRate),voice=new Float32Array(total);voice.set(ab.getChannelData(0).subarray(0,total));
    const until=ab.duration<song.dur-1?ab.duration:null;
    S.last={song,voice,sc:scoreTake(song,voice,ctx.sampleRate,until),until,saved:true};
    $('busy').classList.remove('on');showResults();
  }catch(e){$('busy').classList.remove('on');toast('Couldn’t open that take.');}
}
$('takes').onclick=async e=>{
  const o=e.target.closest('.take-open');if(o){openTake(o.dataset.path,o.dataset.song,o.querySelector('.take-title').textContent);return;}
  const d=e.target.closest('.take-del');if(!d)return;
  // Delete straight away, with a few seconds to undo; the take is only really removed once that passes.
  const li=d.closest('.take'),next=li.nextSibling,list=$('takes');li.remove();
  if(!list.querySelector('.take'))list.insertAdjacentHTML('beforeend','<li class="empty" data-tmp>No past shows yet. After a song, tap Save this take to keep it here.</li>');
  let undone=false;
  toast(`Deleted ${li.querySelector('.take-title').textContent}`,{label:'Undo',ms:5000,fn:()=>{undone=true;const e2=list.querySelector('[data-tmp]');if(e2)e2.remove();list.insertBefore(li,next&&next.isConnected?next:null);}});
  setTimeout(async()=>{if(undone)return;
    await S.sb.storage.from('takes').remove([d.dataset.path]);
    const {error}=await S.sb.from('takes').delete().eq('id',li.dataset.id);
    if(error){toast('Couldn’t delete that take. It’s back in your list.');const e2=list.querySelector('[data-tmp]');if(e2)e2.remove();list.prepend(li);}
  },5200);
};
$('save').onclick=saveTake;
$('google').onclick=signIn;
$('authCancel').onclick=async()=>{await kv('del','pending');closeAuth();};
$('mineBtn').onclick=openMine;
$('mineBack').onclick=()=>{const t=document.querySelector(`.tab[data-tab=${TAB_ID[mineFrom]||'songs'}]`);if(t)t.click();else openPicker();};
$('signOut').onclick=async()=>{if(!S.user){authFor('takes');return;}await S.sb.auth.signOut();S.user=null;paintAuth();openMine();toast('Signed out');};
$('scrim').addEventListener('click',closeAuth);
if(S.sb){
  S.sb.auth.onAuthStateChange((ev,session)=>{const was=S.user;S.user=session?session.user:null;paintAuth();if(S.user&&!was){sweepLeftovers();
    // signed in from the save card (maybe after a redirect or an email link): carry the moment into the new profile
    const fromCard=!S.user.is_anonymous&&pendingMoment();newAccount(S.user,fromCard);syncBoardProfile();const open=$('authSheet').classList.contains('on');closeAuth();
    if(fromCard){const m=takeMoment(),isNew=Date.now()-new Date(S.user.created_at).getTime()<10*60*1000;flushPerformances().finally(()=>welcomeMoment(m,openMine,isNew));flushPending();return;}
    if(open)toast('You’re signed in');flushPending();flushPerformances();}});
}


// counts a sign-up once, only for an account made just now (not for signing back in)
function newAccount(u,fromCard){try{const age=Date.now()-new Date(u.created_at).getTime(),k='belt.signup.'+u.id;
  if(!u.is_anonymous&&age>=0&&age<10*60*1000&&!localStorage.getItem(k)){localStorage.setItem(k,'1');track('sign_up',{how:(u.app_metadata&&u.app_metadata.provider)||'',from:fromCard?'save_card':''});}}catch(e){}}

/* Delete account: the server removes this person's files, rows and login (belt-ai, delete_account). Then this device forgets Belt
   (Belt's own storage, saved songs and the sign-in) and the page reloads at the front door. Returns false if it didn't work. */
export async function deleteAccount(){
  if(!S.sb||!S.user)return false;
  try{const {data,error}=await S.sb.functions.invoke('belt-ai',{body:{action:'delete_account'}});if(error||!data||!data.deleted)return false;}catch(e){return false;}
  try{await S.sb.auth.signOut();}catch(e){}
  S.user=null;
  try{Object.keys(localStorage).filter(k=>/^(belt[._]|sb-)/.test(k)).forEach(k=>localStorage.removeItem(k));}catch(e){}
  try{sessionStorage.clear();}catch(e){}
  try{await new Promise(res=>{const r=indexedDB.deleteDatabase('belt');r.onsuccess=r.onerror=r.onblocked=()=>res();setTimeout(res,1500);});}catch(e){}
  location.replace('/');
  return true;
}

// If a song upload was interrupted, its file can be left in private storage. On the next visit, clear this person's split/ and align/ files older than a day.
async function sweepLeftovers(){
  try{const uid=S.user.id,old=Date.now()-864e5,gone=[];
    for(const dir of ['split','align'])for(let off=0;;off+=100){ // page through, 100 files at a time
      const {data,error}=await S.sb.storage.from('takes').list(`${uid}/${dir}`,{limit:100,offset:off});if(error)break;
      for(const f of data||[])if(f.id&&f.created_at&&new Date(f.created_at).getTime()<old)gone.push(`${uid}/${dir}/${f.name}`);
      if((data||[]).length<100)break;}
    for(let i=0;i<gone.length;i+=100)await S.sb.storage.from('takes').remove(gone.slice(i,i+100));}catch(e){}
}
