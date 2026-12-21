// The Belt mark: the word "belt" and a mic that has just been dropped, sitting on the same baseline.
// Every [data-wordmark] element gets one; each copy gets its own gradient ids so copies never fight.
// data-wordmark="icon" draws the mic alone (the favicon's picture), anything else draws the word and the mic.
let n=0;
// Origin is the middle of the mic head (r 33); the bottom of the head (y 33) is the text baseline.
// The collar and the word take their colours from --wm-bg and --wm-ink, so one mark works on dark and light surfaces.
const micSvg=id=>`<svg class="wm-mic" viewBox="-50 -128 215 161" aria-hidden="true" focusable="false"><defs>
<linearGradient id="${id}h" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#FF5E84"/><stop offset="40%" stop-color="#FF6B8B"/><stop offset="100%" stop-color="#FFB84D"/></linearGradient>
<linearGradient id="${id}d" x1="15%" y1="85%" x2="85%" y2="15%"><stop offset="0%" stop-color="#FF547E"/><stop offset="100%" stop-color="#FF788E"/></linearGradient></defs>
<g transform="rotate(-45)"><path d="M 41,-24 L 154,-13.5 A 13.5,13.5 0 0 1 154,13.5 L 41,24 Z" fill="url(#${id}h)"/></g>
<circle r="41" style="fill:var(--wm-bg,#131124)"/><circle r="33" fill="url(#${id}d)"/>
<g stroke="#FFB84D" stroke-width="8.5" stroke-linecap="round"><line x1="-10" y1="-48" x2="-12" y2="-84"/><line x1="-30" y1="-40" x2="-46" y2="-66"/><line x1="48" y1="22" x2="86" y2="25"/><line x1="46" y1="1" x2="76" y2="-8"/></g></svg>`;
export function paintWordmarks(root=document){
  root.querySelectorAll('[data-wordmark]').forEach(el=>{
    if(el.dataset.done)return;el.dataset.done='1';
    const id='wm'+(++n),mic=micSvg(id);
    el.innerHTML=el.dataset.wordmark==='icon'?mic:`<span class="wm-word">belt</span>${mic}`;
    el.setAttribute('role','img');el.setAttribute('aria-label','Belt');
  });
}
paintWordmarks();
