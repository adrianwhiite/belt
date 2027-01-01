// The app shell: the top bar, the four tabs (Home, Songs, Coach, Party), the Coach tab and the settings sheet.
// The tabs only show on the four tab screens. While you sing, see results or run a drill, the bar steps away.
import {S} from './state.js';
import {$,esc,focusSheet,returnFocus,trapTab,pref,reduceMotion,setPref} from './util.js';
import {show} from './audio.js';
import {openPicker,openWelcome,paintMe,paintTonight,stopPreview} from './picker.js';
import {openParty} from './party.js';
import {deleteAccount,openMine} from './account.js';
import {streakNow} from './profile.js';
import {FLAME} from './streak.js';
import {drillOpen,openWarmup} from './drill.js';
import './home.js';
import {LESSONS,SETLIST,SPRITES,VENUES,isDone,poseFor,reached,stopLesson,unlocked} from './tour.js';

const SCREEN_TAB={home:'home',pick:'songs',coach:'coach',party:'party'};
const TITLES={songs:'Songs',coach:'Coach',party:'Party'};

/* ---------- the bars ---------- */
function paintBar(id){
  const tab=SCREEN_TAB[id]||'';
  document.body.dataset.tab=tab;
  document.querySelectorAll('#tabs .tab').forEach(b=>{const on=b.dataset.tab===tab;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  $('abMark').hidden=tab!=='home';$('abTab').hidden=tab==='home';$('abTab').textContent=TITLES[tab]||'';
  paintStreak();
}
function paintStreak(){const n=streakNow(),el=$('abStreak');el.hidden=!(n>0);if(n>0){el.innerHTML=FLAME+`<b>${n}</b>`;el.setAttribute('aria-label',`${n} day${n===1?'':'s'} in a row`);}}
addEventListener('belt:screen',e=>{paintBar(e.detail);if(e.detail==='coach')paintCoachTab();});
addEventListener('belt:auth',paintStreak);

// Every tab switch does the same quick thing: the new screen fades in. It swaps at once (no snapshot to wait for), so rapid
// taps just land on the last tab and nothing can get stuck. Reduced motion skips the fade.
const goTab=t=>{
  if(t==='home'){show('home');paintTonight();}
  else if(t==='songs')openPicker();
  else if(t==='coach')show('coach');
  else if(t==='party')openParty();
};
$('tabs').onclick=e=>{
  const b=e.target.closest('.tab');if(!b)return;
  const t=b.dataset.tab;
  if(SCREEN_TAB[document.querySelector('.screen.on').id]===t)return;
  goTab(t);
  const s=document.querySelector('.screen.on');
  if(s&&!reduceMotion){s.classList.remove('tab-in');void s.offsetWidth;s.classList.add('tab-in');}
};
document.addEventListener('animationend',e=>{if(e.animationName==='tabIn')e.target.classList.remove('tab-in');});
$('homeMe').onclick=()=>openMine();

/* ---------- settings ---------- */
function openSettings(){$('setPv').checked=pref('pvOff','0')!=='1';resetDelete();$('setDelBox').hidden=!S.user;$('scrim').classList.add('on');$('setSheet').classList.add('on');focusSheet($('setSheet'));}
export function closeSettings(){const sh=$('setSheet'),a=document.activeElement,had=sh.classList.contains('on')&&(!a||a===document.body||sh.contains(a));sh.classList.remove('on');if(had)returnFocus($('abGear'));if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');}
trapTab(['quitSheet','setSheet']);
$('abGear').onclick=openSettings;$('setClose').onclick=closeSettings;
$('scrim').addEventListener('click',()=>{if($('setSheet').classList.contains('on'))closeSettings();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('setSheet').classList.contains('on'))closeSettings();});
$('setPv').onchange=()=>{setPref('pvOff',$('setPv').checked?'0':'1');if(!$('setPv').checked)stopPreview();};
/* Delete account: a quiet link, then one plain confirm in the sheet. The server does the deleting; this clears the device. */
function resetDelete(){$('delAsk').hidden=true;$('setDel').hidden=false;$('delErr').hidden=true;$('delYes').disabled=false;$('delYes').textContent='Yes, delete my account';}
$('setDel').onclick=()=>{$('setDel').hidden=true;$('delAsk').hidden=false;focusSheet($('delAsk'));$('delAsk').scrollIntoView({block:'nearest'});};
$('delNo').onclick=()=>{resetDelete();returnFocus($('setDel'));};
$('delYes').onclick=async()=>{
  const b=$('delYes');b.disabled=true;b.textContent='Deleting…';$('delErr').hidden=true;
  const ok=await deleteAccount();
  if(ok)return;
  b.disabled=false;b.textContent='Yes, delete my account';$('delErr').textContent='Couldn’t delete it just now. Check your connection and try again, or email hello@letsbelt.com.';$('delErr').hidden=false;
};
$('setHow').onclick=()=>{closeSettings();setTimeout(openWelcome,reduceMotion?0:240);};

/* ---------- Coach tab: the Tour (a pixel-art room that grows as you practise) ---------- */
// Data lives in js/tour.js. This only draws it: the room, Rio, the path, the action bar and the Setlist.
const lockIc='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
const tick='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const T={v:0,s:0,open:false};
const FX={t:0,n:0,nx:null,src:''}; // the plate crossfade in flight
const pad=n=>String(n).padStart(2,'0');
const venue=()=>VENUES[T.v];
const plateOf=(v,stop)=>v.plate(Math.min(stop+1,v.plates));
// Starting a drill: only Pitch Lock is real. Others never open anything.
const warm=()=>{if(drillOpen())return;openWarmup(()=>{if(document.querySelector('#coach.on'))paintCoachTab(true);});};

function paintCoachTab(keep,stay){
  clearTimeout(FX.t);FX.n++;FX.nx=null;
  // Opening the tab lands on the furthest venue the singer has opened. Picking a venue by hand stays put.
  if(!keep&&!stay)T.v=VENUES.reduce((m,_,i)=>unlocked(i)?i:m,0);
  if(!keep){T.s=reached(venue())-1;T.open=false;}
  const v=venue(),av=SPRITES[pref('avatar','rio')]||SPRITES.rio;
  const rail=v.stops.map((st,i)=>{const L=stopLesson(st),done=!L.boss&&isDone(L.id);
    return `<li><button type="button" class="tr-stop${done?' done':''}${L.boss?' boss':''}" data-i="${i}" aria-label="${L.boss?'Boss Gig':`Stop ${i+1}, ${esc(L.title)}`}${done?', done':''}"><i>${done?tick:L.boss?'★':pad(i+1)}</i><span>${esc(L.boss?'Boss Gig':L.short||L.title)}</span></button></li>`;}).join('');
  const sets=SETLIST.map(sec=>{const done=sec.ids.filter(isDone).length;
    return `<section class="tr-sec"><h4><span>${sec.n} ${esc(sec.name)}</span><em>${sec.custom?'Custom':`${done} / ${sec.ids.length}`}</em></h4><ul>${sec.ids.map(id=>{const L=LESSONS[id];
      return `<li><button type="button" class="tr-row" data-id="${id}"><b>${esc(L.title)}</b>${isDone(id)?`<span class="ok">${tick}Done</span>`:L.live?`<span>${L.min} min</span>`:`<span class="soon">${lockIc}Coming soon</span>`}</button></li>`;}).join('')}</ul></section>`;}).join('');
  const vens=VENUES.map((x,i)=>{const open=unlocked(i);return `<button type="button" class="tr-ven${i===T.v?' on':''}" data-v="${i}"${open?'':' disabled'}>${open?'':lockIc}${esc(x.name)}</button>`;}).join('');
  $('coachBody').innerHTML=`
    <div class="tour" id="tour">
      <div class="tr-room" id="trRoom"><img class="tr-plate" id="trPlate" alt="" draggable="false"></div>
      <div class="tr-who" id="trWho"><i aria-hidden="true"></i><img id="trSprite" alt="Rio, your singer" draggable="false"></div>
      <header class="tr-top"><div><h2 id="trTitle"></h2><p id="trSub"></p></div><button type="button" class="tr-set" id="setlistBtn" aria-haspopup="dialog">Setlist</button></header>
      <div class="tr-bottom">
        <ol class="tr-rail" id="trRail" aria-label="Your path">${rail}</ol>
        <div class="tr-bar"><div class="tr-info"><b id="trName"></b><small id="trMeta"></small></div><button type="button" class="btn-primary" id="coachStart">Start</button></div>
      </div>
      <div class="tr-scrim" id="trScrim"></div>
      <div class="tr-sheet" id="trSheet" role="dialog" aria-modal="true" aria-label="Setlist" aria-hidden="true">
        <div class="tr-sh-h"><h3>Setlist</h3><button type="button" class="tr-x" id="trClose" aria-label="Close Setlist"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="tr-vens" id="trVens">${vens}</div>
        <p class="tr-note" id="trNote" role="status"></p>
        <div class="tr-list">${sets}</div>
      </div>
    </div>`;
  paintMe();
  draw(false);
  const rl=$('trRail');
  rl.onclick=e=>{const b=e.target.closest('.tr-stop');if(b)pick(+b.dataset.i);};
  $('coachStart').onclick=()=>{const L=stopLesson(venue().stops[T.s]);if(L.live)warm();else{const m=$('trMeta');m.classList.remove('nudge');void m.offsetWidth;m.classList.add('nudge');}};
  $('setlistBtn').onclick=()=>sheet(true);$('trClose').onclick=()=>sheet(false);$('trScrim').onclick=()=>sheet(false);
  $('trVens').onclick=e=>{const b=e.target.closest('.tr-ven');if(b&&!b.disabled)goVenue(+b.dataset.v);};
  $('trSheet').querySelector('.tr-list').onclick=e=>{const b=e.target.closest('.tr-row');if(!b)return;
    const id=b.dataset.id;let vi=T.v,i=venue().stops.indexOf(id);
    if(i<0){vi=VENUES.findIndex(x=>x.stops.includes(id));i=vi<0?-1:VENUES[vi].stops.indexOf(id);}
    if(i<0){if(LESSONS[id].live){sheet(false);warm();}return;}
    if(!unlocked(vi)){const n=$('trNote');n.textContent=`${LESSONS[id].title} is in the ${VENUES[vi].name}. Finish the ${VENUES[vi-1].name} to open it.`;n.classList.remove('on');void n.offsetWidth;n.classList.add('on');return;}
    sheet(false);
    if(vi===T.v)pick(i);else{T.v=vi;paintCoachTab(false,true);T.s=i;draw(false);}};
  swipe($('tour'));
}
// Show the selected stop: the plate (crossfading), Rio's pose, the words and the action bar.
function draw(fade){
  const v=venue(),n=v.stops.length,st=v.stops[T.s],L=stopLesson(st),last=!!L.boss,av=SPRITES[pref('avatar','rio')]||SPRITES.rio;
  const src=plateOf(v,T.s),room=$('trRoom'),cur=$('trPlate');
  // A newer pick takes over from a fade still running: land the old fade's picture, drop its leftovers, start again.
  clearTimeout(FX.t);if(FX.nx){FX.nx.remove();FX.nx=null;if(FX.src)cur.src=FX.src;}
  const my=++FX.n;
  if(cur.getAttribute('src')!==src){
    if(fade&&!reduceMotion&&cur.getAttribute('src')){const nx=cur.cloneNode();nx.removeAttribute('id');nx.className='tr-plate fade';nx.src=src;room.appendChild(nx);FX.nx=nx;FX.src=src;
      const done=()=>{if(my!==FX.n)return;cur.src=src;nx.remove();FX.nx=null;};
      nx.decode?nx.decode().catch(()=>{}).then(()=>{if(my!==FX.n)return;nx.classList.add('in');FX.t=setTimeout(done,420);}):done();}
    else cur.src=src;
  }
  const pose=poseFor(T.s+1,last);
  $('trSprite').src=av[pose];$('tour').dataset.pose=pose;$('tour').dataset.venue=v.id;
  const an=v.anchor;$('trWho').style.cssText=`bottom:${an.bottom}%;height:${an.height}%`;
  $('trTitle').textContent=`${v.name} · Stage ${T.s+1}`;
  $('trSub').textContent=`${T.s+1}/${n} · ${v.unlocks[Math.min(T.s,v.unlocks.length-1)]}`;
  $('trName').textContent=last?'Boss Gig':`${pad(T.s+1)} ${L.title}`;
  const m=$('trMeta');m.classList.remove('nudge');
  if(L.live)m.textContent=`${L.min} min · ${L.cat}`;
  else m.innerHTML=`<span class="soon">${lockIc}Coming soon</span>`;
  const go=$('coachStart');go.textContent=last?'Play Gig':'Start';go.setAttribute('aria-disabled',L.live?'false':'true');go.classList.toggle('soon-btn',!L.live);
  document.querySelectorAll('#trRail .tr-stop').forEach((b,i)=>{const on=i===T.s;b.classList.toggle('on',on);if(on)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');});
  const on=document.querySelector('#trRail .tr-stop.on');if(on)requestAnimationFrame(()=>{const r=$('trRail');r.scrollTo({left:on.offsetLeft-(r.clientWidth-on.offsetWidth)/2,behavior:reduceMotion?'auto':'smooth'});});
}
function pick(i){if(i===T.s)return;T.s=i;draw(true);}
function goVenue(i){if(i===T.v||!unlocked(i))return;T.v=i;sheet(false);paintCoachTab(false,true);}
function sheet(on){
  T.open=on;const sh=$('trSheet');if(!sh)return;
  $('tour').classList.toggle('sheet-on',on);sh.setAttribute('aria-hidden',on?'false':'true');
  if(on)focusSheet(sh);else if(document.activeElement&&sh.contains(document.activeElement))returnFocus($('setlistBtn'));
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&T.open&&$('trSheet')){e.stopPropagation();sheet(false);}},true);
// A sideways swipe on the room moves between the venues you've opened.
function swipe(el){
  let x0=null,y0=0;
  el.addEventListener('pointerdown',e=>{x0=e.target.closest('.tr-rail,.tr-sheet,.tr-bar,button')?null:e.clientX;y0=e.clientY;});
  el.addEventListener('pointerup',e=>{if(x0===null)return;const dx=e.clientX-x0,dy=e.clientY-y0;x0=null;
    if(Math.abs(dx)<70||Math.abs(dx)<Math.abs(dy)*1.5)return;
    for(let i=T.v+(dx<0?1:-1);i>=0&&i<VENUES.length;i+=dx<0?1:-1){if(unlocked(i)){goVenue(i);break;}}});
  el.addEventListener('pointercancel',()=>{x0=null;});
}
paintBar('home');
