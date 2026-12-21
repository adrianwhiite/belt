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
import {CATALOG,singItem} from './picker.js';
import {poster} from './posters.js';
import {LANE_LOOP,lyricAt,pitchLane} from './lane.js';
import {loadPerformances} from './profile.js';

const el=$('hdemo');
const fits=()=>innerHeight>420;
let t0=0,still=false;

/* ---------- The hum ---------- */
let field=null;
function build(){
  el.innerHTML='<canvas class="hs-field" aria-hidden="true"></canvas>'; // just the pitch ribbon, no caption under it
  // the lane's ends fade out, so notes drift in and out instead of popping at the edge
  field=pitchLane(el.querySelector('canvas'),{edge:true});
}
export function demoAt(t){if(field)field.draw(t);}
function frame(now){
  if(still||!$('home').classList.contains('on')||document.hidden||!fits()){running=false;return;}
  if(!t0)t0=now-T*1000;T=(now-t0)/1000;demoAt(T);requestAnimationFrame(frame);
}
// starts the loop if it isn't running (it stops itself when the tab is hidden or you leave home)
function run(){if(running||still||reduceMotion)return;running=true;t0=0;requestAnimationFrame(frame);}
let running=false,T=6;
// reduced motion: the voice resting on a lit note, the whole line filled
const STILL=1.4;

/* ---------- Under the hero: Jump back in ---------- */
// Two songs to start from: what you sang last, then Belt's first starter songs. A song you've sung wears your best.
function itemFor(row){
  if(!row||!row.song_id)return null;const id=String(row.song_id);
  if(id.startsWith('yt:')){const v=id.slice(3),list=[...(S.yt&&S.yt.saved?S.yt.saved():[]),...(S.yt&&S.yt.starters?S.yt.starters():[])];return list.find(e=>e.yt&&e.yt.id===v)||null;}
  return CATALOG.find(c=>c.song&&c.song.id===id)||null;
}
let painting=0,tries=0;
export async function paintHome(){
  const me=++painting;
  let rows=[];try{rows=await loadPerformances(1000);}catch(e){}
  if(me!==painting)return;
  S.suggest=null;
  const best=new Map();for(const r of rows){const v=r.score!=null?r.score:r.singalong;if(v!=null&&r.cover>=.3&&!(best.has(r.song_id)&&best.get(r.song_id).score>=v))best.set(r.song_id,{score:v});}
  const seen=new Set(),picks=[];
  for(const r of [...rows].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')))){
    if(picks.length>=2)break;if(seen.has(r.song_id))continue;seen.add(r.song_id);const it=itemFor(r);if(it)picks.push({it,row:best.get(r.song_id)});}
  const st=(S.yt&&S.yt.starters?S.yt.starters():[]).filter(e=>e.yt&&e.yt.ok&&!picks.some(p=>p.it===e));
  const first=!rows.length; // nobody has sung yet: offer a classic and a modern hit, not "jump back in"
  const norm=s=>String(s||'').toLowerCase().replace(/[’‘`]/g,"'").trim();
  const has=(e,g)=>(e.yt&&e.yt.genres||[]).includes(g);
  const named=(t,a)=>st.find(e=>norm(e.title)===norm(t)&&(!a||norm(e.artist).includes(norm(a))));
  if(first){
    const classic=named('Don’t Stop Believin’','Journey')||st.find(e=>has(e,'Classics'));
    const modern=named('Espresso','Sabrina')||st.find(e=>has(e,'New hits')&&e!==classic);
    for(const e of [classic,modern])if(e)picks.push({it:e,row:null});
    for(const e of st){if(picks.length>=2)break;if(!picks.some(p=>p.it===e))picks.push({it:e,row:null});}
  }else if(picks.length===1){
    // one song sung so far: pair it with a classic if it's a new hit, a new hit otherwise
    const want=has(picks[0].it,'New hits')?'Classics':'New hits';
    const e=st.find(x=>has(x,want))||st[0];if(e)picks.push({it:e,row:null});
  }
  for(const e of st){if(picks.length>=2)break;if(!picks.some(p=>p.it===e))picks.push({it:e,row:null});}
  // the song list may still be arriving: look again shortly
  if(picks.length<2&&tries++<6)setTimeout(()=>{if(me===painting)paintHome();},900);
  const head=first?'Popular to sing':'Jump back in',strip=$('homeStrip');
  strip.setAttribute('aria-label',head);const h3=strip.querySelector('h3');if(h3)h3.textContent=head;
  const list=$('jumpList');strip.hidden=!picks.length;
  list.innerHTML=picks.map(({it,row},i)=>`<button class="jump-it" type="button" data-i="${i}"><span class="jump-art">${poster(it)}</span><span class="jump-t"><b>${esc(it.title||'')}</b><small>${esc(it.artist||'')}</small></span>${row&&row.score!=null?`<span class="chip-best">Best ${Math.round(row.score)}</span>`:''}</button>`).join('');
  list.onclick=e=>{const b=e.target.closest('.jump-it');if(b)singItem(picks[+b.dataset.i].it);};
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
