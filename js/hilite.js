// The one line under the score: the single most important new thing from this song, in this order:
// #1 on the weekly challenge, a level up, a new pin, your place on the challenge board. (Your streak has its own
// row right under the score card, every time, so it's never repeated here.)
// Each arrives when it's known (the board, the XP, the pins), and the line shows whichever ranks highest.
// Tapping it opens what it's about. Everything else waits in Details.
import {esc} from './util.js';
import {FLAME} from './streak.js';

const TROPHY='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v3a5 5 0 0 1-10 0z"/><path d="M7 5H4.5v1.5A3.5 3.5 0 0 0 8 10M17 5h2.5v1.5A3.5 3.5 0 0 1 16 10M12 12v4M8.5 20h7M10 16h4v4h-4z"/></svg>';
const ORDER=['top','level','pin','rank'];

export function makeHilite(card,{onOpen}={}){
  const have={};let el=null,shown='';
  function paint(){
    const k=ORDER.find(x=>have[x]);
    if(!k){if(el){el.remove();el=null;shown='';}return;}
    if(!card.isConnected)return;
    const sc=card.querySelector('.rv-score');if(!sc)return;
    if(!el||!el.isConnected){el=document.createElement('button');el.type='button';el.className='res-hi';sc.after(el);}
    const d=have[k];
    el.dataset.k=k;el.innerHTML=`<span class="hi-ic${k==='streak'?' fl':''}">${d.icon||''}</span><span class="hi-t">${d.html}</span><span class="hi-go" aria-hidden="true">›</span>`;
    el.onclick=()=>{d.open?d.open():onOpen&&onOpen(k);};
    if(shown!==k){el.classList.remove('in');void el.offsetWidth;el.classList.add('in');shown=k;}
  }
  return {
    // what: 'top'|'level'|'pin'|'rank'|'streak'; d: {html, icon, open} or null to clear
    set(what,d){have[what]=d||null;paint();},
    now:()=>ORDER.find(x=>have[x])||'',
    repaint:paint,
  };
}
export const hiIcons={trophy:TROPHY,flame:FLAME,level:n=>`<b class="hi-lvl">${esc(String(n))}</b>`};
