// The front door: a first-time, signed-out visitor sees this before Home. index.html decides that before anything
// paints (it adds .splashing to <html>); here we run the pitch ribbon and Rio, and handle the two buttons.
// Trying a song, or signing in from here, marks you as having entered, so the old welcome card never follows it.
import {S} from './state.js';
import {$,reduceMotion,setPref} from './util.js';
import {buildBelter,poseBelter} from './picker.js';
import {authFor} from './account.js';
import {pitchLane} from './lane.js';

const root=document.documentElement,on=()=>root.classList.contains('splashing');
let raf=0,lane=null,rio=null,gone=false;
// keep Tab and screen readers off everything behind the splash (the sign-in sheet isn't in this list, so it still works)
const behind=()=>document.querySelectorAll('.screen,.appbar,.tabs,.sheet:not(#authSheet)');
const hold=v=>behind().forEach(e=>e.inert=v);

function frame(now){
  raf=0;if(!on()||document.hidden)return;
  const t=now/1000;
  if(lane)lane.draw(t+2);
  if(rio&&!reduceMotion)poseBelter(rio,Math.max(0,Math.sin(now/420))*.5,Math.max(0,Math.sin(now/1500)),now);
  raf=requestAnimationFrame(frame);
}
const run=()=>{if(!raf&&on()&&!document.hidden&&!reduceMotion)raf=requestAnimationFrame(frame);};

// leave for Home: remember it, then fade out
function enter(){
  if(gone)return;gone=true;setPref('entered','1');setPref('welcomed','1');
  const s=$('splash');s.classList.add('out');
  setTimeout(()=>{root.classList.remove('splashing');hold(false);s.classList.remove('out');if(raf)cancelAnimationFrame(raf);raf=0;
    const g=$('go');if(g&&g.offsetParent)g.focus({preventScroll:true});},reduceMotion?0:380);
}

if(on()){
  hold(true);
  rio=buildBelter($('spRio'));
  lane=pitchLane($('spLane'),{edge:true,floor:.8,crossSecs:9});
  lane.draw(4); // reduced motion: a calm still frame
  poseBelter(rio,.15,.2,0);
  $('splashTry').onclick=enter;
  $('splashAuth').onclick=()=>authFor('hello');
  // signing in from here (or a saved session arriving a moment late) counts as entering
  addEventListener('belt:auth',()=>{if(S.user&&on())enter();});
  document.addEventListener('visibilitychange',run);
  addEventListener('resize',()=>{if(on()&&lane&&(reduceMotion||document.hidden))lane.draw(4);});
  run();
}
