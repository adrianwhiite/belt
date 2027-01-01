// The home pitch lane (js/lane.js), floating on the background above Start singing, the same for everyone.
// It runs only while the home screen is on and the tab is visible.
//
// Reduced motion: a still lane, the voice resting on a lit note, the whole line filled. Very short screens keep the old bars.
import {$,reduceMotion} from './util.js';
import {LANE_LOOP,pitchLane} from './lane.js';

const el=$('hdemo');
const fits=()=>innerHeight>420;
let t0=0,still=false;

/* ---------- The hum ---------- */
let field=null;
function build(){
  el.innerHTML='<canvas class="hs-field" aria-hidden="true"></canvas>'; // just the pitch ribbon, no caption under it
  // the lane's ends fade out, so notes drift in and out instead of popping at the edge
  field=pitchLane(el.querySelector('canvas'),{edge:true,flat:true});
}
export function demoAt(t){if(field)field.draw(t);}
function frame(now){
  if(still||!$('home').classList.contains('on')||document.hidden||!fits()){running=false;return;}
  if(!t0)t0=now-T*1000;T=(now-t0)/1000;demoAt(T);requestAnimationFrame(frame);
}
// starts the loop if it isn't running (it stops itself when the tab is hidden or you leave home)
function run(){if(running||still||reduceMotion)return;running=true;t0=0;requestAnimationFrame(frame);}
let running=false,T=6;
// reduced motion: the voice resting on a lit note, the whole line filled
const STILL=1.4;

if(el){
  build();
  // reduced motion: one still silhouette (drawn once the canvas has a size)
  if(reduceMotion){still=true;requestAnimationFrame(()=>demoAt(STILL));}else run();
  addEventListener('belt:screen',e=>{if(e.detail==='home')run();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)run();});
  addEventListener('resize',()=>{if(still&&reduceMotion)demoAt(STILL);run();});
  const hook=()=>{if(window.belt){window.belt.demoAt=t=>{still=true;demoAt(t);};window.belt.lanePeak=()=>field&&field.peak();window.belt.laneLoop=LANE_LOOP;Object.defineProperty(window.belt,'humming',{get:()=>running,configurable:true});}};hook();addEventListener('load',hook);
}
