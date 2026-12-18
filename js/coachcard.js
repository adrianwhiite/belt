import {S} from './state.js';
import {$,esc} from './util.js';
import {ai,aiOn} from './ai.js';
import {fallbackCoach,validateCoach,bestFix,DRILL_INTRO} from './coach/index.js';

/* The coach card on the results screens: a headline, one win, one fix (or a clean-take or couldn't-hear note).
   Signed in, a Haiku-class model phrases the take's findings (never audio) on the server, where the same check
   that runs here has already passed it. Signed out, offline or on any error, plain template words built from the
   same findings appear instead, so the card always has something true to say. */
const ICON={
  win:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  fix:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/></svg>',
  clean:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.5 5.4 5.9.7-4.4 4 1.2 5.8-5.2-3-5.2 3 1.2-5.8-4.4-4 5.9-.7z"/></svg>',
  drill:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14h3l2-6 3 10 2.5-7 1.5 3h4"/></svg>',
  hear:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/></svg>'};
const row=(k,text,tone)=>`<p class="cc-row ${tone}"><span class="cc-ic" aria-hidden="true">${ICON[k]}</span><span class="cc-tx">${esc(text)}</span></p>`;
// ms: how long the server gets before the template takes over
const TIMEOUT=7000;
let ticket=0;
const bare=c=>({headline:c.headline,win:c.win,fix:c.fix,drill_intro:c.drill_intro});

function draw(host,c,onNew,fix,song){
  const clean=c.state==='clean',hear=c.state==='abstain';
  host.dataset.state=c.state;host.dataset.source=c.source;host.classList.remove('wait');host.setAttribute('aria-busy','false');
  host.innerHTML=`<p class="cc-kick">Your coach</p><h3 class="cc-head">${esc(c.headline)}</h3>`+
    (hear?row('hear',c.drill_intro,'hear'):(c.win?row('win',c.win.text,'win'):'')+(c.fix?row('fix',c.fix.text,'fix'):'')+(clean?row('clean',c.drill_intro,'clean'):''))+
    (fix?row('drill',c.drill_intro||DRILL_INTRO,'cc-dr')+'<button class="coach-btn cc-btn cc-fix" type="button">Fix this</button>':'')+
    (clean?'<button class="coach-btn cc-btn" type="button">Pick a harder song</button>':'');
  const b=host.querySelector('.cc-btn');if(b)b.onclick=fix?fix.open:onNew;
  if(c.state==='coach'&&host.id!=='coachTest')S.coachLast={head:c.headline,fix:c.fix&&c.fix.text||'',song:song&&song.id||'',drill:fix?fix.open:null}; // the Coach tab's "From your last song" strip
  host.hidden=false;host.classList.remove('in');void host.offsetWidth;host.classList.add('in');
}
// "Fix this" is offered when the take has a drill and it's about the very thing the card says to fix
const fixFor=(findings,plain,onFix)=>{const x=onFix&&plain.state==='coach'&&findings.drill&&bestFix(findings);return x&&x.id===findings.drill.finding_id?{open:onFix}:null;};
// host: the card's element; findings: the take's Findings JSON (null for a take with nothing to coach, which hides the card)
// onFix: opens the Fix this drill (js/drill.js) for this take
export function paintCoach(host,findings,onNew,onFix){
  const mine=++ticket;
  host.hidden=true;host.classList.remove('in','wait');
  if(!findings||!Array.isArray(findings.findings))return Promise.resolve(null);
  const plain=fallbackCoach(findings),fx=fixFor(findings,plain,onFix);
  // a take that needs no words from a model (clean, or too noisy to coach) is answered on the spot, and so is a
  // guest's: nothing waits on the network
  if(plain.state!=='coach'||!aiOn()){draw(host,plain,onNew,fx,findings.song);return Promise.resolve(plain);}
  host.hidden=false;host.classList.add('wait');host.setAttribute('aria-busy','true');
  host.innerHTML='<p class="cc-kick">Your coach</p><h3 class="cc-head cc-sk" aria-label="Thinking about your take"><i></i></h3><p class="cc-sk2"><i></i><i></i></p>';
  const ask=Promise.race([ai('coach',{findings}),new Promise((_,rej)=>setTimeout(()=>rej(new Error('coach timed out')),TIMEOUT))]);
  return ask.then(r=>{
    const c=r&&r.coach;
    // belt and braces: the server has already checked it, and the app checks again before showing anything
    if(!c||validateCoach(bare(c),findings).length)throw new Error('coach answer failed the check');
    return {...c,state:plain.state,source:c.source==='llm'?'llm':'template'};
  }).catch(e=>{console.warn('belt: coach',e&&e.message||e);return plain;})
    .then(c=>{if(mine===ticket)draw(host,c,onNew,fx,findings.song);return c;});
}
export const hideCoach=host=>{ticket++;host.hidden=true;host.classList.remove('in','wait');};
