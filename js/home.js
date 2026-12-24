// Home: a small singing dashboard built only from what Belt already keeps (your saved takes and finished drills).
// A brand-new singer sees the starter view that is in index.html. Once there's a take or a finished drill, this draws
// your Voice snapshot, what to do next and your last three songs into #homeDash.
import {S} from './state.js';
import {$,esc} from './util.js';
import {show} from './audio.js';
import {CATALOG,openPicker,singItem,wash} from './picker.js';
import {SONG_BY_ID} from './account.js';
import {loadPerformances,rangeOf,scoreTrend,voiceLabel} from './profile.js';
import {FLAME,streakOf} from './streak.js';
import {VENUES,isDone,reached,stopLesson,unlocked} from './tour.js';

const pad=n=>String(n).padStart(2,'0');
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
let seq=0;

// The Coach stop the singer is on: the furthest venue they've opened, at the first lesson they haven't finished.
function coachStop(){
  const vi=VENUES.reduce((m,_,i)=>unlocked(i)?i:m,0),v=VENUES[vi],i=reached(v)-1,L=stopLesson(v.stops[i]);
  return {text:`${v.name} · ${L.boss?'Boss Gig':pad(i+1)+' '+L.title}`,venue:v.name,done:Math.min(i,v.stops.length),total:v.stops.length};
}
const anyDrill=()=>VENUES.some(v=>v.stops.some(s=>typeof s==='string'&&isDone(s)));

// A song row from your history back to something the picker can sing (or null for one that's gone from this device).
function itemFor(id){
  if(String(id).startsWith('yt:')){const y=id.slice(3);return [...(S.yt?S.yt.starters():[]),...(S.yt?S.yt.saved():[])].find(e=>e.yt&&e.yt.id===y)||null;}
  return CATALOG.find(c=>c.song&&c.song.id===id)||null;
}
const colorOf=r=>{const it=itemFor(r.song_id);return (it&&it.color)||(SONG_BY_ID[r.song_id]&&SONG_BY_ID[r.song_id].color)||'#9b8aff';};
const when=t=>{const d=Math.round((new Date().setHours(12,0,0,0)-new Date(t).setHours(12,0,0,0))/864e5);return d<=0?'Today':d===1?'Yesterday':d<7?`${d} days ago`:new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric'});};

// the trend as a line: no axes, no numbers, just the shape of how you've been doing
function spark(pts){
  if(pts.length<2)return '';
  const W=132,H=44,p=5,lo=Math.min(...pts),hi=Math.max(...pts),span=Math.max(hi-lo,12),mid=(hi+lo)/2;
  const xy=pts.map((v,i)=>[p+i*(W-2*p)/(pts.length-1),H/2-(v-mid)/span*(H-2*p)]);
  const d=xy.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join('');
  const e=xy[xy.length-1];
  return `<svg class="hs-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}"/><circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="4"/></svg>`;
}

function snapshot(rows){
  const tr=scoreTrend(rows,5).map(x=>x.score),n=tr.length,st=streakOf(rows).days,rg=voiceLabel(rangeOf(rows));
  let main='';
  if(n){
    const a=Math.round(avg(tr)),dl=n>1?Math.round(tr[n-1]-avg(tr.slice(0,-1))):null;
    const chip=dl===null?'':Math.abs(dl)<2?'<em class="hs-d">Last take in line</em>':dl>0?`<em class="hs-d up">Last take up ${dl}</em>`:`<em class="hs-d">Last take down ${-dl}</em>`;
    main=`<div class="hs-main"><div><small>${n>1?`On pitch, last ${n} songs`:'On pitch, your first song'}</small><b class="hs-num">${a}<i>%</i></b>${chip}</div>${spark(tr)}</div>`;
  }
  // no scored song yet (a singer who has only done Coach drills): show real Coach progress, never an empty card
  if(!n){const c=coachStop();main=`<div class="hs-main"><div><small>Coach, ${esc(c.venue)}</small><b class="hs-num">${c.done}<i>/${c.total} done</i></b><em class="hs-d">Next: sing a song</em></div></div>`;}
  const meta=[];
  if(!n)meta.push('<li><small>After your first song</small><b>Your trend and voice</b></li>');
  if(st>0)meta.push(`<li class="hs-streak">${FLAME}<b>${st}</b> ${st===1?'day':'days'} in a row</li>`);
  if(rg)meta.push(`<li><small>Your voice</small><b>${esc(rg.where)}</b></li>`);
  return `<section class="hs" aria-label="Your voice snapshot">${main}${meta.length?`<ul class="hs-meta">${meta.join('')}</ul>`:''}</section>`;
}

function nextUp(last){
  const c=coachStop(),it=last&&itemFor(last.song_id);
  const song=last&&it?{k:'song',main:`Beat ${last.score}% on ${last.song_title}`}:null;
  // singing leads (your last song, else the song list). Your current Coach stop is always the other way in.
  const a=song||{k:'songs',main:last?'Sing a song':'Sing your first song'},b={k:'coach',main:c.text};
  return `<section class="hs-next" aria-label="Next up"><small>Next up</small><button type="button" class="btn-primary" id="nextGo" data-k="${a.k}">${esc(a.main)}</button>${b?`<button type="button" class="hs-alt" id="nextAlt" data-k="${b.k}"><span>${esc(b.main)}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5 15.5 12 9 18.5"/></svg></button>`:''}</section>`;
}

function recent(rows){
  const seen=new Set(),out=[];
  for(const r of rows){if(r.score==null||r.cover<.3||seen.has(r.song_id))continue;seen.add(r.song_id);out.push(r);if(out.length===3)break;}
  if(!out.length)return '';
  return `<section class="hs-rec" aria-label="Recent songs"><h3>Recent songs</h3><ul>${out.map(r=>{const it=itemFor(r.song_id),t=esc(r.song_title||'A song');
    const inner=`<i style="--c:${colorOf(r)}" aria-hidden="true"></i><span><b>${t}</b><small>${when(r.created_at)}</small></span><em>${r.score}%</em>${it?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>':''}`;
    return `<li>${it?`<button type="button" class="hs-row" data-id="${esc(r.song_id)}" aria-label="Sing ${t} again, ${r.score}% on pitch">${inner}</button>`:`<div class="hs-row">${inner}</div>`}</li>`;}).join('')}</ul></section>`;
}

const go=(el,fn)=>wash(el,fn);
function wire(box,rows){
  const lastRow=rows.find(r=>r.score!=null&&r.cover>=.3);
  const act=(el,k)=>{
    if(k==='coach')go(el,()=>show('coach'));
    else if(k==='song'){const it=lastRow&&itemFor(lastRow.song_id);go(el,()=>it?singItem(it):openPicker());}
    else go(el,()=>openPicker());
  };
  box.querySelectorAll('#nextGo,#nextAlt').forEach(b=>{b.onclick=()=>act(b,b.dataset.k);});
  box.querySelectorAll('.hs-row[data-id]').forEach(b=>{b.onclick=()=>{const it=itemFor(b.dataset.id);if(it)go(b,()=>singItem(it));};});
}

// Decide which Home to show. Safe to call any time: a late answer from an older call is dropped.
export async function paintHome(){
  const my=++seq;let rows=[];
  try{rows=await loadPerformances(200);}catch(e){}
  if(my!==seq)return;
  const back=rows.length>0||anyDrill(),box=$('homeDash');
  $('homeNew').hidden=back;box.hidden=!back;document.body.classList.toggle('home-back',back);
  if(!back){box.innerHTML='';return;}
  box.innerHTML=snapshot(rows)+nextUp(rows.find(r=>r.score!=null&&r.cover>=.3))+recent(rows);
  wire(box,rows);
}
addEventListener('belt:screen',e=>{if(e.detail==='home')paintHome();});
addEventListener('belt:auth',paintHome);
paintHome();
