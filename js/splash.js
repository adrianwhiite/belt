// The front door: a first-time, signed-out visitor sees this before Home. index.html decides that before anything
// paints (it adds .splashing to <html>); here we draw the stage window and handle the two buttons.
// Trying a song, or signing in from here, marks you as having entered, so the old welcome card never follows it.
import {S} from './state.js';
import {$,reduceMotion,setPref} from './util.js';
import {authFor} from './account.js';
import {poster} from './posters.js';
import {pitchLane,lyricAt} from './lane.js';

const root=document.documentElement,on=()=>root.classList.contains('splashing');
let raf=0,gone=false;
// keep Tab and screen readers off everything behind the splash (the sign-in sheet isn't in this list, so it still works)
const behind=()=>document.querySelectorAll('.screen,.appbar,.tabs,.sheet:not(#authSheet)');
const hold=v=>behind().forEach(e=>e.inert=v);

// The stage window: a tilted wall of Belt's own song posters, and one card with Belt's real pitch lane and a lyric line
// that fills word by word with it. Everything is a function of time, so reduced motion just draws one frame.
const SONGS=[['Espresso','Sabrina Carpenter'],['Pink Pony Club','Chappell Roan'],['drivers license','Olivia Rodrigo'],['Don’t Stop Believin’','Journey'],['Someone Like You','Adele'],['Shallow','Lady Gaga'],
  ['Dancing Queen','ABBA'],['Sweet Caroline','Neil Diamond'],['Don’t Stop Me Now','Queen'],['Flowers','Miley Cyrus'],['Birds of a Feather','Billie Eilish'],['Livin’ on a Prayer','Bon Jovi']];
const STILL=2.5; // mid-phrase, a note lit: the calm frame for reduced motion
let lane=null,lastKey='';
function build(){
  // 20 tiles a copy (12 songs, then the first 8 again) so a copy is whole rows at 4 columns and at 5
  const one=Array.from({length:20},(_,i)=>SONGS[i%12]).map(([title,artist])=>`<div class="sp-p">${poster({title,artist})}</div>`).join('');
  $('spWall').innerHTML=one+one+one; // three copies, so the drift loops without a seam
  lane=pitchLane($('spLane'),{edge:true,floor:.8,flat:true});
}
function paint(t){
  lane.draw(t);
  const L=lyricAt(t),key=L.pi+':'+L.words.map(x=>x.f>0?1:0).join('');
  if(key!==lastKey){lastKey=key;$('spLyric').innerHTML=L.words.map((x,i)=>`<span class="${x.f>0?'on':''}">${x.w}</span>${x.w.endsWith('-')?'':' '}`).join('');}
}
let t0=0;
function frame(now){
  raf=0;if(!on()||document.hidden)return;
  if(!t0)t0=now;paint((now-t0)/1000);
  raf=requestAnimationFrame(frame);
}
const run=()=>{if(!raf&&on()&&!document.hidden&&!reduceMotion)raf=requestAnimationFrame(frame);};

// leave for Home: remember it, then fade out
function enter(){
  if(gone)return;gone=true;setPref('entered','1');setPref('welcomed','1');try{localStorage.setItem('belt_seen_splash_v1','1')}catch(e){}
  const s=$('splash');s.classList.add('out');
  setTimeout(()=>{root.classList.remove('splashing');hold(false);$('authSheet').inert=false;s.classList.remove('out');if(raf)cancelAnimationFrame(raf);raf=0;
    const g=$('go');if(g&&g.offsetParent)g.focus({preventScroll:true});},reduceMotion?0:380);
}

if(on()){
  hold(true);build();paint(STILL);
  // the sign-in sheet sits off-screen while closed, so keep Tab out of it until it opens (account.js frees it on open)
  const auth=$('authSheet'),sync=()=>{auth.inert=on()&&!auth.classList.contains('on');};
  new MutationObserver(sync).observe(auth,{attributes:true,attributeFilter:['class']});sync();
  $('splashTry').onclick=enter;
  $('splashAuth').onclick=()=>authFor('hello');
  // signing in from here (or a saved session arriving a moment late) counts as entering
  addEventListener('belt:auth',()=>{if(S.user&&on())enter();});
  document.addEventListener('visibilitychange',run);
  addEventListener('resize',()=>{if(on()&&(reduceMotion||document.hidden))paint(STILL);});
  run();
}
