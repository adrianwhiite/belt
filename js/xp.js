// XP and singer levels. XP is worked out from your history of songs and pins (never stored as a separate counter),
// so existing singers start at the right level, and a signed-in singer has the same level on every device.
//
// Each song: finishing it +50 · your score +1 a point · a new best on that song +25 · first song of the day +20
// · a Party turn +20 (10 a day at most). Each pin you earn: +50.
// Short or silent takes (under a minute sung, or a score under 5) earn only the +50 for finishing.

export const LEVELS=[
  [0,'Shower Singer'],[100,'Hairbrush Hero'],[300,'Car-Ride Crooner'],[600,'Kitchen Concert'],[1000,'Living Room Legend'],
  [1600,'Open-Mic Regular'],[2400,'Karaoke Night MVP'],[3500,'Crowd Pleaser'],[5000,'Encore Machine'],[7000,'Headliner'],
  [10000,'Main Stage'],[14000,'Stadium Belter'],[20000,'Hall of Fame'],
];
export const XP={finish:50,best:25,firstToday:20,party:20,partyPerDay:10,pin:50,shortSeconds:60,lowScore:5};

const dayOf=r=>{const d=new Date(r.created_at||Date.now());return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`;};
export const scoreOf=r=>r.score!=null?r.score:r.singalong!=null?r.singalong:0;
const sungFor=r=>r.span_seconds!=null?r.span_seconds:(r.sang_seconds||0);

// rows: newest first (as loadPerformances returns them). Returns the total, and the breakdown for the newest row.
export function xpFrom(rows,pins=0){
  const list=rows.slice().sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
  const best=new Map(),days=new Set(),party=new Map();let total=pins*XP.pin,last=null;
  for(const r of list){
    const sc=scoreOf(r),short=sungFor(r)<XP.shortSeconds||sc<XP.lowScore,day=dayOf(r),lines=[['Finished the song',XP.finish]];
    if(!short){
      lines.push(['Your score',sc]);
      if(best.has(r.song_id)&&sc>best.get(r.song_id))lines.push(['New personal best',XP.best]);
      if(!days.has(day)){days.add(day);lines.push(['First song today',XP.firstToday]);}
    }
    if(r.mode==='party'){const n=party.get(day)||0;if(n<XP.partyPerDay){party.set(day,n+1);lines.push(['Party turn',XP.party]);}}
    best.set(r.song_id,Math.max(best.get(r.song_id)??-1,sc));
    const got=lines.reduce((a,l)=>a+l[1],0);total+=got;last={lines,got,short};
  }
  return {total,last};
}
export function levelOf(xp){
  let i=0;while(i+1<LEVELS.length&&xp>=LEVELS[i+1][0])i++;
  const [at,name]=LEVELS[i],next=LEVELS[i+1]||null;
  return {n:i+1,name,at,next:next?next[0]:null,nextName:next?next[1]:null,xp,
    into:xp-at,span:next?next[0]-at:1,frac:next?Math.min(1,(xp-at)/(next[0]-at)):1};
}
// What one new song did: XP before and after it, and the lines that make up the difference
export function xpForNewest(rows,pinsNow,freshPins){
  const after=xpFrom(rows,pinsNow),before=xpFrom(rows.slice(1),pinsNow-freshPins);
  const lines=[...(after.last?after.last.lines:[]),...Array.from({length:freshPins},()=>['New pin',XP.pin])];
  return {before:levelOf(before.total),after:levelOf(after.total),gained:after.total-before.total,lines,short:!!(after.last&&after.last.short)};
}
