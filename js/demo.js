// The home hero: a karaoke pitch lane (js/lane.js) with one original lyric line filling word by word under it,
// the same for everyone. It runs only while the home screen is on and the tab is visible.
//
// Under it, who you are decides what's next:
//   - first visit or signed out with no songs: the headline, and Start singing suggests an easy first song
//   - coming back (songs on this device) or signed in: a compact strip with your level, this week's
//     challenge, and Sing again for your last song
//
// Reduced motion: a still lane, the voice resting on a lit note, the whole line filled. Very short screens keep the old bars.
import {$,esc,isDesk,reduceMotion} from './util.js';
import {S} from './state.js';
import {CATALOG,openBoardSheet,singItem} from './picker.js';
import {LANE_LOOP,lyricAt,pitchLane} from './lane.js';
import {builtInIds,loadPerformances} from './profile.js';
import {pinState} from './badges.js';
import {levelOf,xpFrom} from './xp.js';
import {endsIn,loadBoard,loadChallenge} from './challenge.js';
import {tileSVG} from './art.js';

const el=$('hdemo');
const fits=()=>innerHeight>600; // very short screens keep the bars
let t0=0,still=false;

/* ---------- The hum ---------- */
let field=null,lyr=null,shown=-1;
function build(){
  el.innerHTML='<canvas class="hs-field" aria-hidden="true"></canvas><p class="hs-lyric" aria-hidden="true"></p>';
  // the lane's ends fade out, so notes drift in and out instead of popping at the edge
  field=pitchLane(el.querySelector('canvas'),{edge:true});lyr=el.querySelector('.hs-lyric');
}
// the lyric line under the lane: words fill with the gradient as they're sung
function lyricFrame(t,full){
  const L=lyricAt(t);
  // each word carries its own slice of the gradient, so the filled line reads pink to violet to teal
  if(L.pi!==shown){shown=L.pi;const n=L.words.length,c=x=>{const S=[[255,93,143],[155,138,255],[68,211,195]],q=x*2,i=Math.min(1,Math.floor(q)),f=q-i;return `rgb(${S[i].map((v,k)=>Math.round(v+(S[i+1][k]-v)*f)).join(',')})`;};
    lyr.innerHTML=L.words.map((w,i)=>`<span style="--g:linear-gradient(90deg,${c(i/n)},${c((i+1)/n)})">${esc(w.w.replace(/-$/,''))}</span>${/-$/.test(w.w)||i===n-1?'':' '}`).join('');}
  const sp=lyr.children;L.words.forEach((w,i)=>{if(sp[i])sp[i].style.setProperty('--p',`${Math.round((full?1:w.f)*100)}%`);});
}
export function demoAt(t){if(field)field.draw(t);if(lyr)lyricFrame(t,reduceMotion&&still);}
function frame(now){
  if(still||!$('home').classList.contains('on')||document.hidden||!fits()){running=false;return;}
  if(!t0)t0=now-T*1000;T=(now-t0)/1000;demoAt(T);requestAnimationFrame(frame);
}
// starts the loop if it isn't running (it stops itself when the tab is hidden or you leave home)
function run(){if(running||still||reduceMotion)return;running=true;t0=0;requestAnimationFrame(frame);}
let running=false,T=6;
// reduced motion: the voice resting on a lit note, the whole line filled
const STILL=1.4;

/* ---------- Under the stage: first visit, or coming back ---------- */
// (not when you've added songs of your own: the list opens on yours, as it always has)
const suggestion=()=>{if(CATALOG.some(c=>c.song))return null;const all=(S.yt&&S.yt.starters)?S.yt.starters():[];const ok=all.filter(e=>e.yt&&e.yt.ok);
  return ok.find(e=>e.yt.level===1)||ok.find(e=>e.yt.level&&e.yt.level<=2)||ok[0]||null;};
const LV=['','Easy','Easy','Medium','Stretchy','Big voice'];
function itemFor(row){
  if(!row||!row.song_id)return null;const id=String(row.song_id);
  if(id.startsWith('yt:')){const v=id.slice(3),list=[...(S.yt&&S.yt.saved?S.yt.saved():[]),...(S.yt&&S.yt.starters?S.yt.starters():[])];return list.find(e=>e.yt&&e.yt.id===v)||null;}
  return CATALOG.find(c=>c.song&&c.song.id===id)||null;
}
let painting=0;
export async function paintHome(){
  const me=++painting;
  let rows=[];try{rows=await loadPerformances(1000);}catch(e){}
  if(me!==painting)return;
  const back=rows.length>0||!!(S.user&&!S.user.is_anonymous),head=$('homeHead'),strip=$('homeStrip'),go=$('go'),sub=go&&go.querySelector('span');
  head.hidden=back;strip.hidden=!back;document.getElementById('home').classList.toggle('back',back);
  if(!back){ // first visit: the headline, and an easy first song under Start singing
    const s=suggestion();S.suggest=s;
    if(sub)sub.textContent=s?`Try ${s.title} · ${LV[s.yt.level]||'Easy'}`:'Score yourself on any song';
    if(!s)setTimeout(()=>{if(me===painting&&!S.suggest)paintHome();},1200);
    return;
  }
  S.suggest=null;if(sub)sub.textContent='Score yourself on any song';
  // count earned pins without marking any as seen (that would steal the celebration from the profile)
  let pins=0;try{pins=pinState(rows,builtInIds()).filter(p=>p.earned).length;}catch(e){}
  if(me!==painting)return;
  const L=levelOf(xpFrom(rows,pins).total),last=rows.reduce((a,r)=>!a||String(r.created_at||'')>String(a.created_at||'')?r:a,null),item=itemFor(last);
  // the song list may still be arriving: look again shortly for the last song
  if(last&&!item&&(paintHome.tries=(paintHome.tries||0)+1)<6)setTimeout(()=>{if(me===painting)paintHome();},900);
  strip.innerHTML=`<div class="hst hst-lvl"><span class="hs-lvn">${L.n}</span><span class="hst-t"><small>Level ${L.n}</small><b>${esc(L.name)}</b><i class="hs-bar"><i style="width:${Math.max(4,Math.round(L.frac*100))}%"></i></i></span></div>
    <button class="hst hst-chal" type="button" hidden></button>
    ${item?`<button class="hst hst-again" type="button"><span class="hst-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg></span><span class="hst-t"><small>Sing again</small><b>${esc(item.title||last.song_title||'')}</b></span></button>`:''}`;
  const again=strip.querySelector('.hst-again');if(again)again.onclick=()=>singItem(item);
  strip.classList.toggle('two',!item);
  // this week's challenge, once it's known
  let c=S.weekly;for(let i=0;!c&&i<6;i++){c=await loadChallenge();if(!c)await new Promise(r=>setTimeout(r,700));if(me!==painting)return;}
  const ch=strip.querySelector('.hst-chal');if(!c||!ch)return;
  const list=await loadBoard().catch(()=>[]),mine=(list||[]).find(r=>r.is_me);
  ch.innerHTML=`<span class="hs-art" aria-hidden="true">${tileSVG({title:c.title,artist:c.artist})}</span><span class="hst-t"><small>${mine?`You’re #${mine.rank} this week`:'Challenge'}</small><b>${esc(c.title)}</b></span>`;
  ch.setAttribute('aria-label',`This week’s challenge: ${c.title}. ${endsIn()||''}`);ch.onclick=()=>openBoardSheet();ch.hidden=false;
}

if(el){
  build();
  // reduced motion: one still silhouette (drawn once the canvas has a size)
  if(reduceMotion){still=true;requestAnimationFrame(()=>demoAt(STILL));}else run();
  paintHome();
  addEventListener('belt:screen',e=>{if(e.detail==='home'){paintHome();run();}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)run();});
  addEventListener('resize',()=>{if(still&&reduceMotion)demoAt(STILL);run();});
  addEventListener('belt:auth',()=>paintHome());
  const hook=()=>{if(window.belt){window.belt.demoAt=t=>{still=true;demoAt(t);};window.belt.paintHome=paintHome;window.belt.lanePeak=()=>field&&field.peak();window.belt.laneLoop=LANE_LOOP;Object.defineProperty(window.belt,'humming',{get:()=>running,configurable:true});}};hook();addEventListener('load',hook);
}
