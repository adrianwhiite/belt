// The front door: a first-time, signed-out visitor sees this before Home. index.html decides that before anything
// paints (it adds .splashing to <html>); here we draw the small pitch lane and handle the two buttons.
// Trying a song, or signing in from here, marks you as having entered, so the old welcome card never follows it.
import {S} from './state.js';
import {$,reduceMotion,setPref} from './util.js';
import {authFor} from './account.js';

const root=document.documentElement,on=()=>root.classList.contains('splashing');
let raf=0,gone=false;
// keep Tab and screen readers off everything behind the splash (the sign-in sheet isn't in this list, so it still works)
const behind=()=>document.querySelectorAll('.screen,.appbar,.tabs,.sheet:not(#authSheet)');
const hold=v=>behind().forEach(e=>e.inert=v);

// The centrepiece: faint guide lines, a few target-note bars, and one voice trace gliding across them.
// The dot is mint while it sits on a note and coral while it moves between them. Flat shapes only, no glow.
const BARS=[[.06,.22,.62],[.28,.44,.38],[.5,.64,.5],[.7,.82,.22],[.86,.96,.4]]; // x from, x to, height (0 top, 1 bottom)
const lerp=(a,b,f)=>a+(b-a)*f,ease=f=>f*f*(3-2*f);
function voiceY(x){
  for(let i=0;i<BARS.length;i++){const [a,b,y]=BARS[i];if(x<=b){
    if(x>=a)return y+Math.sin((x-a)*60)*.012;
    const p=BARS[i-1]?BARS[i-1][2]:y,pb=BARS[i-1]?BARS[i-1][1]:a-.1;return lerp(p,y,ease((x-pb)/(a-pb)));}}
  return BARS[BARS.length-1][2];
}
const onBar=x=>BARS.some(([a,b])=>x>=a&&x<=b);
function draw(p){
  const c=$('spLane'),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
  const d=Math.min(devicePixelRatio||1,2);if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d);}
  const g=c.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);
  const P=10,Y=y=>P+y*(h-2*P),x1=Math.min(1,p);
  g.strokeStyle='rgba(251,249,255,.08)';g.lineWidth=1;
  for(let i=0;i<5;i++){const y=Math.round(Y(i/4))+.5;g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke();}
  const bh=Math.max(10,h*.075);
  BARS.forEach(([a,b,y])=>{g.fillStyle=p>=a&&p<=b?'#2EE59D':'rgba(251,249,255,.24)';g.beginPath();g.roundRect(a*w,Y(y)-bh/2,(b-a)*w,bh,bh/2);g.fill();});
  g.strokeStyle='#FF6B8B';g.lineWidth=3;g.lineCap=g.lineJoin='round';g.beginPath();
  for(let x=0;x<=x1;x+=.004){const px=x*w,py=Y(voiceY(x));x?g.lineTo(px,py):g.moveTo(px,py);}g.stroke();
  g.fillStyle=onBar(x1)?'#2EE59D':'#FF6B8B';g.beginPath();g.arc(x1*w,Y(voiceY(x1)),6,0,7);g.fill();
}
const CROSS=7; // seconds to cross, then a short rest
function frame(now){
  raf=0;if(!on()||document.hidden)return;
  draw(((now/1000)%(CROSS+1.2))/CROSS);
  raf=requestAnimationFrame(frame);
}
const run=()=>{if(!raf&&on()&&!document.hidden&&!reduceMotion)raf=requestAnimationFrame(frame);};

// leave for Home: remember it, then fade out
function enter(){
  if(gone)return;gone=true;setPref('entered','1');setPref('welcomed','1');try{localStorage.setItem('belt_seen_splash_v1','1')}catch(e){}
  const s=$('splash');s.classList.add('out');
  setTimeout(()=>{root.classList.remove('splashing');hold(false);s.classList.remove('out');if(raf)cancelAnimationFrame(raf);raf=0;
    const g=$('go');if(g&&g.offsetParent)g.focus({preventScroll:true});},reduceMotion?0:380);
}

if(on()){
  hold(true);
  draw(.62); // reduced motion: a calm still frame
  $('splashTry').onclick=enter;
  $('splashAuth').onclick=()=>authFor('hello');
  // signing in from here (or a saved session arriving a moment late) counts as entering
  addEventListener('belt:auth',()=>{if(S.user&&on())enter();});
  document.addEventListener('visibilitychange',run);
  addEventListener('resize',()=>{if(on()&&(reduceMotion||document.hidden))draw(.62);});
  run();
}
