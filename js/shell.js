// The app shell: the top bar, the four tabs (Home, Songs, Coach, Party), the Coach tab and the settings sheet.
// The tabs only show on the four tab screens. While you sing, see results or run a drill, the bar steps away.
import {S} from './state.js';
import {$,esc,pref,reduceMotion,setPref} from './util.js';
import {show} from './audio.js';
import {openPicker,openWelcome,paintMe,paintTonight,poseBelter,singItem,stopPreview,wash} from './picker.js';
import {openParty} from './party.js';
import {openMine} from './account.js';
import {streakNow} from './profile.js';
import {FLAME} from './streak.js';
import {drillOpen,openWarmup} from './drill.js';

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

$('tabs').onclick=e=>{
  const b=e.target.closest('.tab');if(!b)return;
  const t=b.dataset.tab,on=document.querySelector('.screen.on').id;
  if(SCREEN_TAB[on]===t)return;
  if(t==='home'){show('home');paintTonight();}
  else if(t==='songs')wash(b,()=>openPicker());
  else if(t==='coach')show('coach');
  else if(t==='party')openParty();
};
$('homeMe').onclick=()=>openMine();

/* ---------- settings ---------- */
function openSettings(){$('setPv').checked=pref('pvOff','0')!=='1';$('scrim').classList.add('on');$('setSheet').classList.add('on');$('setClose').focus();}
export function closeSettings(){$('setSheet').classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');}
$('abGear').onclick=openSettings;$('setClose').onclick=closeSettings;
$('scrim').addEventListener('click',()=>{if($('setSheet').classList.contains('on'))closeSettings();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('setSheet').classList.contains('on'))closeSettings();});
$('setPv').onchange=()=>{setPref('pvOff',$('setPv').checked?'0':'1');if(!$('setPv').checked)stopPreview();};
$('setHow').onclick=()=>{closeSettings();setTimeout(openWelcome,reduceMotion?0:240);};

/* ---------- Home: the warm-up card starts Pitch Lock right here ---------- */
const warm=()=>{if(drillOpen())return;openWarmup(()=>{});};
$('warmUp').onclick=warm;

/* ---------- Coach tab ---------- */
// The six-step path. Pitch Lock is live; the rest say plainly that they're coming.
const PATH=[
  ['Pitch Lock','Hold a steady note on the beam',true],
  ['Clean Start','Land the first note of a line'],
  ['Steady Hold','Keep a long note from wobbling'],
  ['Even Phrase','Sing a whole line at the same strength'],
  ['Step & Jump','Move between notes with confidence'],
  ['Easy Top','Reach your high notes without strain']];
const tick='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const lockIc='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
const played=()=>pref('drillDone','0')==='1';
function paintCoachTab(){
  const last=S.coachLast,sk=PATH.map(([n,d,live],i)=>`<li class="path-it${live?' live':''}"><span class="path-n">${live&&played()?tick:i+1}</span><span class="path-t"><b>${esc(n)}</b><small>${esc(d)}</small></span>${live?'<button class="pill-warm" data-drill="1" type="button">Start</button>':`<span class="soon">${lockIc}Coming soon</span>`}</li>`).join('');
  $('coachBody').innerHTML=`
    <article class="upnext">
      <div class="un-art" aria-hidden="true"><svg class="belter" id="coachBelter" data-me="1" data-mic="none" viewBox="0 -4 120 140"></svg></div>
      <div class="un-main"><span class="today-kick">Up next</span><h2>Pitch Lock</h2><p>45 sec · Warm-up</p>
        <button class="btn-primary" id="coachStart" type="button">Start drill</button></div>
    </article>
    ${last?`<section class="last-strip" aria-label="From your last song"><span class="today-kick">From your last song</span><h3>${esc(last.head)}</h3>${last.fix?`<p>${esc(last.fix)}</p>`:''}<button class="pill-warm" id="lastGo" type="button">${last.drill&&!String(last.song).startsWith('yt:')?'Fix this':'Sing it again'}</button></section>`:''}
    <section class="path" aria-label="Your 6-drill path"><h3>Your 6-drill path</h3><ol>${sk}</ol></section>`;
  paintMe();
  $('coachStart').onclick=warm;
  $('coachBody').querySelector('[data-drill]').onclick=warm;
  const lg=$('lastGo');if(lg)lg.onclick=()=>{
    if(last.drill&&!String(last.song).startsWith('yt:'))return last.drill();
    const id=String(last.song||''),yid=id.startsWith('yt:')?id.slice(3):'',pool=S.yt?[...S.yt.saved(),...S.yt.starters()]:[];
    const it=pool.find(e=>e.yt&&e.yt.id===yid);if(it)singItem(it);else wash(lg,()=>openPicker());};
}
// the Belter on the Up next card nods along, like on the profile
function idle(t){
  if($('coach').classList.contains('on')){const s=$('coachBelter');if(s&&s._b&&!reduceMotion)poseBelter(s._b,Math.max(0,Math.sin(t/420))*.5,Math.max(0,Math.sin(t/1500)),t);}
  requestAnimationFrame(idle);
}
requestAnimationFrame(idle);
paintBar('home');
