// The live score while you sing: a small glass pill that never changes size (like a game HUD).
//   [bars] [score] [streak slot]
// The streak slot is a row of pips that fill as you land notes or lines in a row (Guitar Hero's multiplier meter).
// Fill them all and you're "on fire": "On fire!" flashes across the face of the pill for a moment, the slot becomes
// a gold "×9" badge of the same size, the pill glows pink to gold, and the stage lights warm up a touch.
// Catching fire throws a short burst of embers off the pill; while the streak lasts, the odd ember drifts up and the
// glow flickers like a flame. A miss drains the pips quietly and the fire goes out. The pill itself never moves.
// (Embers are tiny dots that only move and fade, so they're cheap on phones, and they're off for reduced motion.)
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export function liveMount(host,{unit='',fireAt=4,screen}){
  host.innerHTML=`<span class="lv-face"><small class="lv-k">Score</small><b class="lv-n idle">--</b><small class="lv-u">${unit}</small>`+
    `<span class="lv-st" aria-hidden="true"><span class="lv-pips">${'<i></i>'.repeat(fireAt)}</span><span class="lv-xn"></span></span></span>`+
    `<span class="lv-flash" aria-hidden="true">On fire!</span><span class="lv-clip" aria-hidden="true"><i class="lv-shine"></i></span><span class="lv-emb" aria-hidden="true"></span>`;
  host.classList.remove('run','fire','pop','bump');delete host.dataset.fired;host.hidden=false;host.setAttribute('role','status');host.setAttribute('aria-label','Live score');
  const n=host.querySelector('.lv-n'),xn=host.querySelector('.lv-xn'),pips=[...host.querySelectorAll('.lv-pips i')];
  let last=null,combo=0,fire=false,bumpT=0,popT=0,drift=0;
  const emb=host.querySelector('.lv-emb'),COL=['#ffd27a','#ffb020','#ff8a5c','#ff5d8f'];
  // one ember: a glowing dot that rises off the pill's edge, wanders a little, shrinks and fades
  const ember=(big)=>{if(reduce()||!host.isConnected)return;const e=document.createElement('i'),top=Math.random()<(big?.7:.85),sz=(big?3.5:2.5)+Math.random()*(big?4:3);
    e.style.cssText=`left:${(6+Math.random()*88).toFixed(1)}%;${top?'top':'bottom'}:${(Math.random()*4).toFixed(1)}px;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;`+
      `--c:${COL[Math.random()*COL.length|0]};--dx:${((Math.random()-.5)*(big?44:22)).toFixed(0)}px;--dy:${(top?-1:1)*((big?26:22)+Math.random()*(big?34:24)).toFixed(0)}px;`+
      `animation-duration:${(big?.8:1.1)+Math.random()*.7}s;animation-delay:${big?(Math.random()*.25).toFixed(2):0}s`;
    e.addEventListener('animationend',()=>e.remove());emb.appendChild(e);};
  const ignite=()=>{for(let i=0;i<18;i++)ember(true);clearInterval(drift);drift=setInterval(()=>{if(!fire||host.hidden){clearInterval(drift);return;}ember(false);if(Math.random()<.4)ember(false);},650);};
  const douse=()=>{clearInterval(drift);drift=0;};
  const paintPips=()=>pips.forEach((p,i)=>p.classList.toggle('on',i<Math.min(combo,fireAt)));
  const bump=()=>{if(reduce())return;host.classList.remove('bump');void host.offsetWidth;host.classList.add('bump');clearTimeout(bumpT);bumpT=setTimeout(()=>host.classList.remove('bump'),400);};
  return {
    combo:()=>combo,
    set(score){if(score==null)return;const v=Math.max(0,Math.min(100,Math.round(score)));if(v!==last){last=v;n.textContent=v;n.classList.remove('idle');}},
    // one more note or line landed: a pip fills (or the ×N badge counts up), the slot gives a little bump
    hit(){combo++;xn.textContent='×'+combo;paintPips();host.classList.toggle('run',combo>=2);bump();
      if(combo>=fireAt&&!fire){fire=true;host.dataset.fired='1';host.classList.add('fire','pop');screen&&screen.classList.add('onfire');clearTimeout(popT);popT=setTimeout(()=>host.classList.remove('pop'),1500);ignite();
        host.setAttribute('aria-label',`Live score, on fire, ${combo} in a row`);}},
    // missed one: the pips drain and the streak starts again
    miss(){combo=0;paintPips();host.classList.remove('run');if(fire){fire=false;douse();host.classList.remove('fire','pop');screen&&screen.classList.remove('onfire');host.setAttribute('aria-label','Live score');}},
    reset(){combo=0;last=null;n.textContent='--';n.classList.add('idle');paintPips();fire=false;douse();host.classList.remove('run','fire','pop','bump');screen&&screen.classList.remove('onfire');},
  };
}
export const liveFired=host=>!!(host&&host.dataset.fired);
export function liveHide(host,screen){if(host)host.hidden=true;if(screen)screen.classList.remove('onfire');}
