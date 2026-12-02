// The home demo: what Belt does, in six silent seconds. A score counts up as the bars rise, the bars burst,
// and the moment turns into the share card you'd send a friend (drawn by the same code as the real one).
// Phones only (laptops keep their quiet bars). Reduced motion gets one still frame: the share card.
import {$,reduceMotion} from './util.js';

const LOOP=6,SCORE=87,H=[.62,.42,.96,.56,.74],COLS=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const SONG={title:'Livin’ on a Prayer',artist:'Bon Jovi'};
const el=$('hdemo');
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),seg=(t,a,b)=>clamp((t-a)/(b-a));
const out3=p=>1-Math.pow(1-p,3),back=p=>{const c=1.6;return 1+(c+1)*Math.pow(p-1,3)+c*Math.pow(p-1,2);},inout=p=>p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2;
// sparks: three per bar, each with its own angle and reach (fixed, so every loop looks the same)
const SPARKS=[...Array(15)].map((_,k)=>{const i=k%5,a=-Math.PI/2+((k*137.5)%120-60)*Math.PI/180;return {i,dx:Math.cos(a),dy:Math.sin(a),r:56+(k*53)%64,s:5+(k*7)%6};});

if(el){
  el.innerHTML=`<div class="hd-glow"></div>
    <div class="hd-score"><span class="hd-song">${SONG.title} · ${SONG.artist}</span><div class="hd-num"><b>0</b><small>/100</small></div><span class="hd-label">Sing-along score</span></div>
    <div class="hd-bars">${COLS.map(c=>`<i style="background-color:${c}"></i>`).join('')}</div>
    <div class="hd-sparks">${SPARKS.map(s=>`<i style="background:${COLS[s.i]};width:${s.s}px;height:${s.s}px"></i>`).join('')}</div>
    <img class="hd-card" alt="" hidden>`;
}
const num=el&&el.querySelector('.hd-num b'),score=el&&el.querySelector('.hd-score'),bars=el?[...el.querySelectorAll('.hd-bars i')]:[],
  sparks=el?[...el.querySelectorAll('.hd-sparks i')]:[],card=el&&el.querySelector('.hd-card'),glow=el&&el.querySelector('.hd-glow');
let cardReady=false;

// one frame of the loop, at t seconds (0 to 6)
export function demoAt(t){
  if(!el)return;
  // the score: fades in, counts up, holds through the burst, then steps aside for the card
  const n=Math.round(SCORE*out3(seg(t,.35,2.05)));num.textContent=n;
  score.style.opacity=(seg(t,0,.35)*(1-seg(t,2.55,2.95))).toFixed(3);
  score.style.transform=`translateY(${(-10*seg(t,2.55,2.95)).toFixed(1)}px)`;
  // the bars: rise with the count, punch up on the burst, then settle low under the card
  const p=out3(seg(t,.35,2.05)),punch=Math.sin(Math.PI*seg(t,2.05,2.45)),sink=inout(seg(t,2.6,3.1)),back2=inout(seg(t,5.35,6));
  bars.forEach((b,i)=>{
    let h=.12+p*(H[i]-.12)+.05*Math.sin(t*9+i*2.1)*(1-p)*(t<2.05?1:0);
    h=h*(1+.22*punch);h=h+(.16-h)*sink;if(t>=5.35)h=.16+(.12-.16)*back2;
    b.style.transform=`scaleY(${clamp(h,.06,1).toFixed(4)})`;b.style.setProperty('--s',clamp(h,.06,1).toFixed(4));
  });
  // the burst: sparks fly off the top of each bar, and a flash of light behind
  const q=seg(t,2.05,2.95),w=el.clientWidth,bw=w/5;
  sparks.forEach((s,k)=>{const sp=SPARKS[k],e=out3(q),x=bw*(sp.i+.5)+sp.dx*sp.r*e,y=-(H[sp.i]*1.22)*el.querySelector('.hd-bars').clientHeight+sp.dy*sp.r*e;
    s.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${(1-.5*q).toFixed(3)})`;s.style.opacity=q>0&&q<1?(1-q).toFixed(3):'0';});
  glow.style.opacity=(Math.sin(Math.PI*seg(t,1.9,2.9))*.9).toFixed(3);
  // the share card: flies up off the stage, tilts into place, floats, then fades for the next loop
  if(cardReady){
    const a=seg(t,2.55,3.2),z=seg(t,5.3,5.8),k=back(a);
    const y=(1-k)*70+Math.sin(t*1.7)*3*(t>3.2?1:0)-8*z,s=.72+.28*k-.04*z,r=10-14*k;
    card.style.opacity=(clamp(a*1.6)*(1-z)).toFixed(3);card.style.transform=`translate(-50%,${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${s.toFixed(3)})`;
  }
}
// The card is the real share card for a sample score, drawn once the home screen has settled.
async function makeCard(){
  try{const {drawCard}=await import('./results.js');
    const b=await drawCard({score:SCORE,pct:false,label:'sing-along score on',title:SONG.title,artist:SONG.artist,color:'#9b8aff',cta:'Beat me at letsbelt.com'});
    card.src=URL.createObjectURL(b);await card.decode().catch(()=>{});card.hidden=false;cardReady=true;if(reduceMotion||still)demoAt(4.2);}catch(e){console.warn('belt: demo card',e);}
}
const phone=()=>!matchMedia('(min-width:1100px) and (min-height:620px) and (orientation:landscape)').matches&&innerHeight>600;
let t0=0,still=false;
function frame(now){
  requestAnimationFrame(frame);
  if(still||!$('home').classList.contains('on')||document.hidden||!phone())return;
  if(!t0)t0=now;demoAt(((now-t0)/1000)%LOOP);
}
if(el){
  // reduced motion: the score, full, until the card is ready; then the card
  if(reduceMotion){still=true;demoAt(2.5);}else requestAnimationFrame(frame);
  const go=()=>phone()&&makeCard();(window.requestIdleCallback||setTimeout)(go,{timeout:2500});
  if(window.belt)window.belt.demoAt=t=>{still=true;demoAt(t);};else addEventListener('load',()=>{if(window.belt)window.belt.demoAt=t=>{still=true;demoAt(t);};});
}
