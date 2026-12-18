// The results moment, the same for every song: the score counts up while Belt's bars burst, then XP fills the bar
// toward your next level (with a level-up moment and a card to share it), then any new pins take their turn.
import {S} from './state.js';
import {esc,zoomOf} from './util.js';
import {LEVELS} from './xp.js';

const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const COLS=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const wait=ms=>new Promise(r=>setTimeout(r,reduce()?0:ms));
const ease=k=>1-Math.pow(1-k,3);
function countUp(el,from,to,ms,fmt=String){
  return new Promise(res=>{const t0=performance.now(),d=reduce()?0:ms;
    (function f(){const k=d?Math.min(1,(performance.now()-t0)/d):1;el.textContent=fmt(Math.round(from+(to-from)*ease(k)));if(k<1)requestAnimationFrame(f);else res();})();});
}
// XP comes from the saved history, a moment after the song is kept. Wait for it, but never for long.
export function expectXP(){let res;S.xpP=new Promise(r=>{res=r;});S.xpRes=v=>{if(res){res(v);res=null;}};setTimeout(()=>S.xpRes&&S.xpRes(null),6000);}
export function noXP(){if(S.xpRes)S.xpRes(null);else S.xpP=Promise.resolve(null);}

// Belt's bars burst out of the score: five big bars bounce up behind it, and a spray of little ones flies out
function burst(box,q){
  box.querySelectorAll('.rv-bars i').forEach((b,i)=>{b.style.setProperty('--h',(.45+.55*[.86,.5,.36,.74,.58][i]*Math.max(.35,q)).toFixed(2));});
  box.classList.add('pop');
  if(reduce())return;
  const r=box.getBoundingClientRect(),cv=document.createElement('canvas');cv.className='confetti';cv.setAttribute('aria-hidden','true');document.body.appendChild(cv);
  const dpr=Math.min(2,devicePixelRatio||1)*zoomOf(),W=innerWidth/zoomOf(),H=innerHeight/zoomOf();cv.width=W*dpr;cv.height=H*dpr;const g=cv.getContext('2d');g.scale(dpr,dpr);
  const n=Math.round(40+90*Math.max(0,Math.min(1,q))),x0=r.left+r.width*.3,y0=r.top+r.height*.55;
  const ps=[...Array(n)].map((_,i)=>{const a=-Math.PI/2+(Math.random()-.5)*1.9,v=7+Math.random()*9;
    return {x:x0+(Math.random()-.5)*r.width*.5,y:y0,vx:Math.cos(a)*v,vy:Math.sin(a)*v,w:6+Math.random()*5,h:13+Math.random()*16,r:Math.random()*6.3,vr:(Math.random()-.5)*.3,c:COLS[i%5]};});
  const t0=performance.now();
  (function f(now){const t=now-t0;g.clearRect(0,0,W,H);let live=0;
    for(const p of ps){p.vy+=.32;p.vx*=.992;p.x+=p.vx;p.y+=p.vy;p.r+=p.vr;if(p.y<H+40)live++;
      g.save();g.translate(p.x,p.y);g.rotate(p.r);g.globalAlpha=Math.max(0,Math.min(1,(3200-t)/600));g.fillStyle=p.c;
      g.beginPath();g.roundRect?g.roundRect(-p.w/2,-p.h/2,p.w,p.h,p.w/2):g.rect(-p.w/2,-p.h/2,p.w,p.h);g.fill();g.restore();}
    if(live&&t<3200)requestAnimationFrame(f);else cv.remove();})(t0);
}

// box: the empty .reveal element on a results screen. Returns when the whole moment has played.
// xpHost: where the level and its bar go, if not under the score (the YouTube results keep them in Details)
export async function reveal(box,{score,unit,label,quiet,onShareLevel,xpHost,onXP}){
  let got=null;
  const done=S.revealDone=(async()=>{
    const XP=`<div class="rv-xp" hidden>
        <div class="rv-lvl"><span class="rv-badge" aria-hidden="true"><b></b></span><div class="rv-lvl-t"><small class="rv-kicker">Level</small><b class="rv-name"></b></div><em class="rv-gain"></em></div>
        <div class="rv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><i></i></div>
        <p class="rv-next"></p>
        <button class="btn paper rv-share" hidden>Share my level</button>
      </div>`;
    box.innerHTML=`<div class="rv-bars" aria-hidden="true">${COLS.map(c=>`<i style="--c:${c}"></i>`).join('')}</div>
      <div class="rv-score"><b class="rv-num" aria-live="polite">${quiet?'–':'0'}</b>${quiet?'':`<small>${unit}</small>`}<span class="rv-label">${esc(label)}</span></div>${xpHost?'':XP}`;
    if(xpHost){xpHost.innerHTML=XP;xpHost.classList.remove('up');}
    const home=xpHost||box;
    box.classList.remove('pop','up');box.classList.toggle('wide',!quiet&&String(Math.round(score)).length>2); // 100 takes a size down to clear the bars
    if(quiet){S.xpP&&S.xpP.catch(()=>{});return;}
    await wait(120);burst(box,score/100);
    await countUp(box.querySelector('.rv-num'),0,score,900);
    const xp=await Promise.race([S.xpP||Promise.resolve(null),new Promise(r=>setTimeout(()=>r(null),4000))]);
    if(!xp||!box.isConnected)return;
    got=xp;
    if(onXP)try{onXP(xp);}catch(e){}
    const X=home.querySelector('.rv-xp'),bar=X.querySelector('.rv-bar'),fill=bar.querySelector('i'),badge=X.querySelector('.rv-badge b'),name=X.querySelector('.rv-name'),next=X.querySelector('.rv-next');
    const paint=L=>{badge.textContent=L.n;name.textContent=L.name;next.textContent=L.next?`${(L.next-L.xp).toLocaleString()} XP to ${L.nextName}`:'Top of the ladder. Legend.';};
    const to=(f,ms)=>{fill.style.transition=reduce()?'none':`width ${ms}ms cubic-bezier(.2,.8,.2,1)`;fill.style.width=(f*100).toFixed(1)+'%';bar.setAttribute('aria-valuenow',String(Math.round(f*100)));return wait(ms);};
    paint(xp.before);fill.style.transition='none';fill.style.width=(xp.before.frac*100)+'%';X.hidden=false;
    await wait(250);
    const gain=X.querySelector('.rv-gain');countUp(gain,0,xp.gained,900,v=>`+${v} XP`);
    if(xp.after.n>xp.before.n){
      await to(1,700);
      box.classList.add('up');home.classList.add('up');X.querySelector('.rv-kicker').textContent='Level up!';paint(xp.after);burst(box,.6);
      const sh=X.querySelector('.rv-share');sh.hidden=false;sh.onclick=()=>onShareLevel&&onShareLevel(xp.after);
      fill.style.transition='none';fill.style.width='0%';void fill.offsetWidth;
      await to(xp.after.frac,700);
    }else await to(xp.after.frac,900);
    await wait(300);
  })();
  try{await done;}catch(e){console.warn('belt: reveal',e);}
  return got;
}
export const ladder=()=>LEVELS;
// a saved take, opened again: the score where it landed, no fanfare
export function revealStatic(box,{score,unit,label,quiet}){
  box.classList.remove('pop','up');box.classList.toggle('wide',!quiet&&String(Math.round(score)).length>2);
  box.innerHTML=`<div class="rv-score"><b class="rv-num">${quiet?'–':score}</b>${quiet?'':`<small>${unit}</small>`}<span class="rv-label">${esc(label)}</span></div>`;
}
