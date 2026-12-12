// Before a song: is the sound going to headphones or a speaker? It decides how the mic is set up, whether the
// replay gets cleaned, and how the score treats what the mic heard. Device names decide when they can; otherwise
// Belt asks once and remembers (and asks again if a "headphones" take turns out to have the song all over it).
import {$} from './util.js';
import {ensureCtx,getMic,listenPref,listenSeen,micReport,releaseMic,setListen} from './audio.js';
import {toast} from './account.js';
import {track} from './track.js';
import {labOn,setLab,nextSetting,takeSetting} from './lab.js';

const device=()=>{const u=navigator.userAgent;return /iPhone|iPad|iPod/.test(u)?'ios':/Android/.test(u)?'android':/Mac/.test(u)?'mac':/Windows/.test(u)?'windows':'other';};
let asking=null;
function ask(){
  if(asking)return asking;
  asking=new Promise(res=>{
    const sh=$('listenSheet'),done=m=>{sh.classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');asking=null;res(m);};
    $('listenPhones').onclick=()=>done('phones');$('listenSpeaker').onclick=()=>done('speaker');
    $('scrim').classList.add('on');sh.classList.add('on');$('listenPhones').focus();
  });
  return asking;
}
// Gets the mic set up for where the sound is going. Returns 'phones' or 'speaker', or false with no mic.
export async function micFor(){
  let mode=listenPref(),how=mode?'remembered':'';
  if(!await getMic(mode==='speaker',true))return false;
  const seen=await listenSeen();
  if(seen){if(seen!==mode)setListen(seen);mode=seen;how='names';}
  else if(!mode){mode=await ask();setListen(mode);how='asked';}
  // the speaker test: speaker takes alternate between A (all on, as today) and B (all off)
  const setting=mode==='speaker'?(labOn()?nextSetting():'A'):'off';
  if(!await getMic(setting==='A',true))return false; // no change if it's already set up that way
  const r=micReport();
  takeSetting({setting,listen:mode,mic:r?{asked:r.asked,got:{...r.got},out_lat:r.outLat}:null});
  if(r)track('mic_settings',{mode,how,device:device(),ec:String(r.got.ec),ns:String(r.got.ns),agc:String(r.got.agc),asked_ec:r.asked.ec,sr:r.got.sr,lat:r.got.lat,out_lat:r.outLat});
  return mode;
}
// On a speaker, a gentle tip before the first few songs
export function speakerTip(){
  let n=0;try{n=+(localStorage.getItem('belt.spkTip')||0);localStorage.setItem('belt.spkTip',String(n+1));}catch(e){}
  if(n<3)setTimeout(()=>toast('Best with headphones, or turn the speaker down a bit.',{ms:6000}),1200);
}
// A take on "headphones" that was full of the song: next time, ask again
export function heardSpeaker(){if(listenPref()==='phones')setListen('');}

/* ---------- The mic check (letsbelt.com/?mic): what this browser really does to the mic ----------
   Asks for the mic the headphones way (everything off) and the speaker way (echo cancelling, noise suppression and
   level control on), and shows what the browser applied each time, from getSettings(). For testing on real phones. */
async function runCheck(){
  const out=$('micOut'),lines=[];const say=t=>{lines.push(t);out.textContent=lines.join('\n');};
  out.textContent='Checking…';ensureCtx();
  say(navigator.userAgent.replace(/\) .*/, ')'));
  for(const [name,aec] of [['Headphones way (all off)',false],['Speaker way (all on)',true]]){
    if(!await getMic(aec,true)){say(`${name}: no microphone (blocked or missing)`);continue;}
    const r=micReport();
    say(`\n${name}\n  asked:   echo ${r.asked.ec}, noise ${r.asked.ns}, level ${r.asked.agc}\n  applied: echo ${r.got.ec}, noise ${r.got.ns}, level ${r.got.agc}\n  rate ${r.got.sr||'?'} Hz, channels ${r.got.ch||'?'}, input delay ${r.got.lat??'?'} s\n  mic: ${r.label||'(no name)'}`);
  }
  try{const ds=await navigator.mediaDevices.enumerateDevices();say('\nDevices');for(const d of ds)say(`  ${d.kind}: ${d.label||'(no name)'}${d.deviceId==='default'?' [default]':''}`);}catch(e){say('\nDevices: not available');}
  const {ctx}=await import('./audio.js');say(`\nOutput delay ${ctx?((ctx.outputLatency||0)+(ctx.baseLatency||0)).toFixed(3):'?'} s`);
  const seen=await listenSeen();say(`Belt thinks: ${seen==='phones'?'headphones':seen==='speaker'?'a speaker':'can’t tell from the names'} · your answer: ${listenPref()||'not asked yet'}`);
  releaseMic();$('micCopy').hidden=false;
}
export function openMicCheck(){$('scrim').classList.add('on');$('micSheet').classList.add('on');}
if(document.getElementById('micSheet')){
  $('micRun').onclick=runCheck;
  $('micCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('micOut').textContent);$('micCopy').textContent='Copied';}catch(e){toast('Press and hold the text to copy it.');}};
  const ab=$('micAB');if(ab){ab.checked=labOn();ab.onchange=()=>{setLab(ab.checked);toast(ab.checked?'Speaker test on: speaker songs alternate A and B.':'Speaker test off.');};}
  $('micClose').onclick=()=>{$('micSheet').classList.remove('on');if(!document.querySelector('.sheet.on'))$('scrim').classList.remove('on');};
  if(new URLSearchParams(location.search).has('mic'))setTimeout(openMicCheck,600);
}
