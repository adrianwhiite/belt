// The daily streak: sing one song a day to keep it going. Each week (Monday to Sunday) comes with one free
// miss: skip a day and the shield covers it, so the streak carries on. Miss a second day that week and it
// starts again. The count is the days you sang; a covered day keeps the streak but doesn't add to it.
// Today never breaks a streak: until midnight there's still time to sing.
const dayKey=d=>{const x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
const weekKey=d=>{const x=new Date(d);x.setHours(12,0,0,0);x.setDate(x.getDate()-((x.getDay()+6)%7));return dayKey(x);}; // the Monday of that week

export function streakOf(rows,now=new Date()){
  const sung=new Set((rows||[]).filter(r=>r&&r.created_at).map(r=>dayKey(r.created_at)));
  const today=dayKey(now),thisWeek=weekKey(now);
  if(!sung.size)return {days:0,best:0,shield:true,today:false,covered:null};
  const first=[...sung].sort()[0];
  const d=new Date(first+'T12:00:00'),end=new Date(today+'T12:00:00'),used=new Set();
  let run=0,best=0,covered=null;
  for(;d<=end;d.setDate(d.getDate()+1)){
    const k=dayKey(d);
    if(sung.has(k)){run++;best=Math.max(best,run);continue;}
    if(k===today)break; // still time to sing today
    if(run>0){const w=weekKey(d);if(!used.has(w)){used.add(w);covered=k;}else{run=0;covered=null;}}
  }
  return {days:run,best,shield:!used.has(thisWeek),today:sung.has(today),covered:run?covered:null};
}

// the little icons, drawn in code like everything else
export const FLAME='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 3.6-1.6 5.3-1.6 8 0 1.3.8 2.2 1.9 2.2 1.5 0 2.2-1.4 1.8-3.4 2.6 1.6 4.4 4.3 4.4 7.1A6.5 6.5 0 0 1 12 22.5 6.5 6.5 0 0 1 5.5 16c0-5 4.8-7.6 6.5-14z" fill="currentColor"/></svg>';
export const SHIELD='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l7.5 2.8v6.1c0 4.8-3.2 8.6-7.5 10.1-4.3-1.5-7.5-5.3-7.5-10.1V5.3z" fill="currentColor"/><path d="M8.5 12l2.4 2.4 4.6-4.8" fill="none" stroke="#1d1631" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// the line under your results, and the pill on your profile
export function streakLine(s){
  if(!s.days)return '';
  const n=s.days,next=n+1;
  return n===1?'Day 1 of your streak. Sing tomorrow to keep it going.':`${n}-day streak. Back tomorrow to make it ${next}.`;
}
export function shieldLabel(s){return s.shield?'Free miss ready: skip one day this week and your streak is safe':'Free miss used this week';}
