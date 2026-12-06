// The home stage. Belt's first impression is its own cast, not a song list or a pretend score.
//
// First visit, the lineup: a spotlight finds each Belter in turn. They step in, sing, and the crowd answers in
// big type ("Standing ovation"), with confetti on the best nights. Six Belters and four reactions, so the
// pairings keep changing. Under it: "Pick your Belter. Sing anything. Hear the crowd."
//
// Coming back, your stage: your own Belter in the spotlight, your streak, your level, and what's next (this
// week's challenge, or a best score to beat). Tapping what's next goes straight to it.
//
// Reduced motion gets one still frame. Very short screens keep the bars.
import {$,esc,reduceMotion} from './util.js';
import {S} from './state.js';
import {CAST_KEYS,GENRES,buildBelter,myGenre,openBoardSheet,openPicker,poseBelter} from './picker.js';
import {CHARS} from './toons.js';
import {checkPins,loadPerformances} from './profile.js';
import {streakOf,FLAME,SHIELD,shieldLabel} from './streak.js';
import {levelOf,xpFrom,scoreOf} from './xp.js';
import {endsIn,loadBoard,loadChallenge} from './challenge.js';
import {tileSVG} from './art.js';

const el=$('hdemo');
const REACT=['Standing ovation','Lighters up','Big cheers','Warm applause'],BEAT=3.6;
const COLS=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const glowOf=k=>(CHARS[(GENRES[k]||{}).char]||CHARS.vex).glow;
const fits=()=>innerHeight>600; // very short screens keep the bars
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),seg=(t,a,b)=>clamp((t-a)/(b-a));
const back=p=>{const c=1.7;return 1+(c+1)*Math.pow(p-1,3)+c*Math.pow(p-1,2);};
let mode='',bel=[],t0=0,still=false,me=null;
const CONF=[...Array(18)].map((_,i)=>({x:((i*37)%100)/100,dx:((i*53)%60-30),r:(i*97)%360,d:.55+((i*29)%40)/100}));

/* ---------- First visit: the lineup ---------- */
function lineup(){
  mode='lineup';el.dataset.mode='lineup';el.setAttribute('role','img');
  el.setAttribute('aria-label','Belt’s singers take the stage one by one, and the crowd cheers each of them');
  el.innerHTML=`<div class="hs-beam"></div><div class="hs-floor"></div>
    <p class="hs-react" aria-hidden="true"></p>
    <div class="hs-cast">${CAST_KEYS.map(k=>`<div class="hs-b" data-k="${k}"><svg class="belter" data-genre="${k}" viewBox="0 -4 120 140"></svg></div>`).join('')}</div>
    <p class="hs-name" aria-hidden="true"></p>
    <div class="hs-conf" aria-hidden="true">${CONF.map((_,i)=>`<i style="background:${COLS[i%5]}"></i>`).join('')}</div>`;
  bel=[...el.querySelectorAll('.hs-b')].map(d=>({d,k:d.dataset.k,b:buildBelter(d.querySelector('svg'))}));
  const tag=document.querySelector('#home .tag');if(tag)tag.textContent='Pick your Belter. Sing anything. Hear the crowd.';
}
function lineupAt(t){
  const n=bel.length,i=Math.floor(t/BEAT)%n,lap=Math.floor(t/BEAT/n),u=t%BEAT,cur=bel[i];
  const react=REACT[(i+lap)%REACT.length],big=react===REACT[0]||react===REACT[1],g=glowOf(cur.k);
  el.style.setProperty('--c1',g[0]);el.style.setProperty('--c2',g[1]);
  // the spotlight: brightens as they arrive, dims as they go
  const out=seg(u,BEAT-.5,BEAT);el.style.setProperty('--lit',(seg(u,0,.5)*(1-out)).toFixed(3));
  bel.forEach((x,j)=>{if(j!==i){x.d.style.opacity='0';return;}
    const a=back(seg(u,.05,.6)),bob=u>.6&&u<BEAT-.5?Math.sin(u*5.2)*3:0;
    x.d.style.opacity=(seg(u,.05,.35)*(1-out)).toFixed(3);
    x.d.style.transform=`translate(${((1-a)*46-out*46).toFixed(1)}px,${(bob+(1-a)*10).toFixed(1)}px) scale(${(.9+.1*a).toFixed(3)})`;
    const singing=u>.5&&u<BEAT-.4;poseBelter(x.b,singing?.35+.45*Math.abs(Math.sin(u*4.1+i)):0,singing&&u>1.1?.7:0,t*1000);});
  // the crowd answers
  const r=el.querySelector('.hs-react'),ra=seg(u,1,1.45),rz=seg(u,BEAT-.6,BEAT-.2);
  if(r.textContent!==react)r.textContent=react;
  r.style.opacity=(ra*(1-rz)).toFixed(3);r.style.transform=`scale(${(1.25-.25*back(ra)).toFixed(3)}) translateY(${(-6*rz).toFixed(1)}px)`;
  const nm=el.querySelector('.hs-name'),G=GENRES[cur.k],tx=`<b>${esc(G.name)}</b> · ${esc(G.label)}`;
  if(nm.innerHTML!==tx)nm.innerHTML=tx;nm.style.opacity=(seg(u,.35,.7)*(1-out)).toFixed(3);
  // confetti on the best nights
  const q=seg(u,1.05,2.9),w=el.clientWidth,h=el.clientHeight;
  el.querySelectorAll('.hs-conf i').forEach((p,k)=>{const c=CONF[k],on=big&&q>0&&q<1;
    p.style.opacity=on?(1-q*q).toFixed(3):'0';if(!on)return;
    p.style.transform=`translate(${(c.x*w+c.dx*q).toFixed(1)}px,${(-10+q*h*c.d).toFixed(1)}px) rotate(${(c.r+q*360).toFixed(0)}deg)`;});
}

/* ---------- Coming back: your stage ---------- */
async function yourStage(rows){
  mode='mine';el.dataset.mode='mine';
  let pins=0;try{const r=await checkPins();pins=r.state.filter(p=>p.earned).length;}catch(e){}
  const k=myGenre(),G=GENRES[k]||GENRES.vex,g=glowOf(k);el.style.setProperty('--c1',g[0]);el.style.setProperty('--c2',g[1]);el.style.setProperty('--lit','1');
  const s=streakOf(rows),L=levelOf(xpFrom(rows,pins).total);
  const day=s.days?(s.today?`Sing tomorrow for day ${s.days+1}`:`Sing today for day ${s.days+1}`):'Sing today to start one';
  el.removeAttribute('role'); // it has a button in it now, so it's a group, not a picture
  el.setAttribute('role','group');el.setAttribute('aria-label',`${G.name}, your Belter. ${s.days?`Day ${s.days} of your streak.`:'No streak yet.'} Level ${L.n}, ${L.name}.`);
  el.innerHTML=`<div class="hs-beam"></div><div class="hs-floor"></div>
    <div class="hs-me"><svg class="belter" data-genre="${k}" viewBox="0 -4 120 140"></svg></div>
    <div class="hs-side">
      <div class="hs-streak${s.days?'':' off'}"><span class="st-fl${s.days?'':' off'}">${FLAME}</span><span class="hs-st"><b>${s.days?`Day ${s.days}`:'No streak yet'}</b><small>${day}</small></span>${s.days&&s.shield?`<button class="st-sh" aria-label="${shieldLabel(s)}" title="${shieldLabel(s)}">${SHIELD}</button>`:''}</div>
      <div class="hs-lvl"><span class="hs-lvn">${L.n}</span><span class="hs-lt"><b>${esc(L.name)}</b><small>${L.next?`${(L.next-L.xp).toLocaleString()} XP to ${esc(L.nextName)}`:`${L.xp.toLocaleString()} XP`}</small></span>
        <i class="hs-bar"><i style="width:${Math.max(4,Math.round(L.frac*100))}%"></i></i></div>
    </div>
    <button class="hs-next" type="button" hidden></button>`;
  me=buildBelter(el.querySelector('.hs-me svg'));
  const tag=document.querySelector('#home .tag');if(tag)tag.textContent='Pick a song. Sing it loud.';
  paintNext(rows);
}
// what's next: this week's challenge if there is one, otherwise your best to beat
async function paintNext(rows){
  const btn=el.querySelector('.hs-next');if(!btn)return;
  let c=S.weekly;for(let i=0;!c&&i<6;i++){c=await loadChallenge();if(!c)await new Promise(r=>setTimeout(r,700));}
  if(mode!=='mine'||!btn.isConnected)return;
  if(c){
    const list=await loadBoard().catch(()=>[]),top=(list||[]).find(r=>r.rank===1),mine=(list||[]).find(r=>r.is_me);
    const line=[mine?`You’re #${mine.rank}`:top?`Top score ${top.score}`:'Be the first on the board',endsIn()].filter(Boolean).join(' · ');
    btn.innerHTML=`<span class="hs-art">${tileSVG({title:c.title,artist:c.artist})}</span><span class="hs-nt"><small>This week’s challenge</small><b>${esc(c.title)}</b><em>${esc(line)}</em></span><span class="hs-go" aria-hidden="true">›</span>`;
    btn.onclick=()=>openBoardSheet();btn.hidden=false;return;
  }
  const best=rows.filter(r=>r.song_title&&scoreOf(r)>0).sort((a,b)=>scoreOf(b)-scoreOf(a))[0];
  if(best){const unit=best.score!=null?'%':'/100';
    btn.innerHTML=`<span class="hs-art">${tileSVG({title:best.song_title})}</span><span class="hs-nt"><small>Beat your best</small><b>${esc(best.song_title)}</b><em>${scoreOf(best)}${unit} to beat</em></span><span class="hs-go" aria-hidden="true">›</span>`;
    btn.onclick=()=>openPicker();btn.hidden=false;}
}
function mineAt(t){
  if(!me)return;const sv=el.querySelector('.hs-me');if(!sv)return;
  sv.style.transform=`translateY(${(Math.sin(t*2.2)*3).toFixed(1)}px)`;
  poseBelter(me,Math.max(0,Math.sin(t*1.7))*.5,Math.max(0,Math.sin(t*.6))*.5,t*1000);
}

/* ---------- Running it ---------- */
export function demoAt(t){if(mode==='lineup')lineupAt(t);else if(mode==='mine')mineAt(t);}
function frame(now){
  requestAnimationFrame(frame);
  if(still||!$('home').classList.contains('on')||document.hidden||!fits())return;
  if(!t0)t0=now;demoAt((now-t0)/1000);
}
// call again after a song, so coming home shows your stage
export async function paintStage(){
  if(!el)return;
  let rows=[];try{rows=await loadPerformances(1000);}catch(e){}
  if(rows.length)await yourStage(rows);else lineup();
  if(reduceMotion){still=true;demoAt(mode==='lineup'?1.8:0);}
}
if(el){
  paintStage();
  // back home after a song: your stage (or the lineup turning into it after your first)
  addEventListener('belt:screen',e=>{if(e.detail==='home')paintStage();});
  if(!reduceMotion)requestAnimationFrame(frame);
  const hook=()=>{if(window.belt){window.belt.demoAt=t=>{still=true;demoAt(t);};window.belt.paintStage=paintStage;}};hook();addEventListener('load',hook);
}
