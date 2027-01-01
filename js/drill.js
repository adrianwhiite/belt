import {S} from './state.js';
import {$,focusSheet,pref,reduceMotion,setPref} from './util.js';
import {ctx,ensureCtx,getMic,releaseMic,micStream} from './audio.js';
import {captureStart,captureFinish,captureLive} from './capture.js';
import {DRILL,drillWords as W,retryWords,newDrill,stepDrill,tickDrill,centsFromTarget,noteHz,retryDelta,analyzeTake} from './coach/index.js';

/* "Fix this": a 30-second Pitch Lock drill, then the same part of the song again.
   1. Belt plays the flagged note as a soft tone (Web Audio, no files), then listens: Belt's live pitch tracker (the
      same SwiftF0 that scored the take) says whether you're low, locked in or high, and a ring fills while you hold it.
   2. Three holds in a row (or 30 seconds, whichever comes first) and it offers the song again.
   3. "Retry that part" plays the song from just before the note, measures that take with the same coach, and says
      whether the note got closer to the middle. It never saves anything: no score, no streak, no performance.
   Nothing here shows a note name or a number. Everything is let go on close: tone, song, mic, timers. */

// source: {kind:'belt'|'yt', mic():Promise<bool>, headphones():bool, tracks():Promise<{back}> (belt), player():YT player (yt)}
let D=null;
const q=s=>$('drill').querySelector(s),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const volume=()=>{const v=+pref('vol','100')/100;return v*v;};

/* ---------- the reference tone: a warm, soft note with a gentle start and end, so it never clicks ---------- */
function playTone(hz,secs=1.4){
  stopTone();
  const t=ctx.currentTime,o=ctx.createOscillator(),lp=ctx.createBiquadFilter(),g=ctx.createGain(),peak=.2*volume()+.001;
  o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0,1,.42,.2,.09]),new Float32Array(5))); // fundamental plus a few soft overtones
  o.frequency.value=hz;lp.type='lowpass';lp.frequency.value=2200;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+.07);g.gain.setValueAtTime(peak,t+secs-.3);g.gain.linearRampToValueAtTime(0,t+secs);
  o.connect(lp);lp.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+secs+.05);
  o.onended=()=>{try{o.disconnect();lp.disconnect();g.disconnect();}catch(e){}};
  D.tone={o,g,end:t+secs};
  return t+secs;
}
function stopTone(){
  const k=D&&D.tone;if(!k)return;D.tone=null;
  try{const t=ctx.currentTime;k.g.gain.cancelScheduledValues(t);k.g.gain.setValueAtTime(k.g.gain.value,t);k.g.gain.linearRampToValueAtTime(0,t+.04);k.o.stop(t+.06);}catch(e){}
}

/* ---------- the screen ---------- */
function phase(p){D.phase=p;const d=$('drill');d.dataset.phase=p;}
function words(head,sub){if(head!=null)$('drHead').textContent=head;if(sub!=null)$('drSub').textContent=sub;}
function buttons(primary,ghost){
  for(const [id,t,fn] of [['drPrimary',...(primary||[])],['drGhost',...(ghost||[])]]){const b=$(id);b.hidden=!t;if(t){b.textContent=t;b.onclick=fn;}}
}
const setText=(el,t)=>{if(el.textContent!==t)el.textContent=t;};
const COL={gold:[255,184,77],coral:[255,107,139],lock:[46,229,157]};
const mix=(a,b,k)=>a.map((x,i)=>Math.round(x+(b[i]-x)*k)),rgb=(c,al=1)=>`rgba(${c[0]},${c[1]},${c[2]},${al})`;
// the pitch ribbon: your voice scrolls left from a bright dot. Gold to coral the further off the middle, mint when it sits on the beam.
function ribbon(sing){
  const cv=$('drCanvas'),r=cv.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1),W=Math.round(r.width*dpr),H=Math.round(r.height*dpr);
  if(!W||!H)return;
  if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
  const g=cv.getContext('2d'),now=performance.now(),tol=D.spec.tolerance_cents,cy=H/2,span=H*.4,lead=W*.84,SPAN_MS=4000;
  g.clearRect(0,0,W,H);
  g.fillStyle='rgba(255,255,255,.06)';g.fillRect(0,cy-span/2,W,span); // the target beam
  g.fillStyle='rgba(255,255,255,.22)';g.fillRect(0,cy-1*dpr,W,2*dpr);
  const h=D.hist;while(h.length&&now-h[0].t>SPAN_MS)h.shift();
  if(!sing)return;
  const pt=e=>[lead-(now-e.t)/SPAN_MS*lead,cy-clamp(e.c/(2*tol),-1,1)*span];
  g.lineCap='round';g.lineWidth=9*dpr;
  for(let i=1;i<h.length;i++){
    const a=h[i-1],b=h[i];if(a.c==null||b.c==null)continue;
    const off=Math.min(1,Math.abs(b.c)/(2*tol)),col=Math.abs(b.c)<=tol?COL.lock:mix(COL.gold,COL.coral,off);
    const [x0,y0]=pt(a),[x1,y1]=pt(b);g.strokeStyle=rgb(col,Math.max(.1,x1/lead));g.beginPath();g.moveTo(x0*1,y0);g.lineTo(x1,y1);g.stroke();
  }
  const e=h[h.length-1];
  if(e&&e.c!=null){
    const [x,y]=pt(e),on=Math.abs(e.c)<=tol,col=on?COL.lock:mix(COL.gold,COL.coral,Math.min(1,Math.abs(e.c)/(2*tol)));
    g.shadowColor=rgb(col,.9);g.shadowBlur=(on?26:14)*dpr;g.fillStyle=rgb(col);g.beginPath();g.arc(x,y,(on?12:10)*dpr,0,7);g.fill();
    g.shadowBlur=0;g.fillStyle='#fff';g.beginPath();g.arc(x,y,4.5*dpr,0,7);g.fill();
  }
}
function paint(){
  if(!D)return;
  const st=D.st,sing=D.phase==='sing'&&D.listening,zone=sing?st.zone:'quiet';
  const d=$('drill');if(d.dataset.zone!==zone)d.dataset.zone=zone;
  const live=sing||D.phase==='retry'?'1':'0';if(d.dataset.listening!==live)d.dataset.listening=live;
  D.hist.push({t:performance.now(),c:sing?D.cents:null});
  ribbon(sing);
  let frac=D.phase==='sing'?st.held/D.spec.hold_s:D.phase==='done'?1:D.phase==='retry'?(performance.now()-D.rt0)/(D.rsecs*1000):0;
  frac=clamp(frac,0,1);$('drBar').parentNode.style.setProperty('--p',frac.toFixed(3));
  setText($('drTimer'),D.phase==='sing'?st.held.toFixed(1)+' s':'');
  $('drProg').setAttribute('aria-valuenow',String(Math.round(frac*100)));
  q('.dr-dots').querySelectorAll('i').forEach((e,i)=>e.classList.toggle('on',i<st.rep));
  setText($('drKick'),D.phase==='sing'||D.phase==='prep'?`Pitch lock · Rep ${Math.min(st.rep+1,D.spec.reps)} of ${D.spec.reps}`:'Pitch lock');
  if(sing){ // plain words for where you are: never a note name or a number
    const T={locked:['Nice lock!','Right on center. Keep it steady.','Locked on'],low:['Hold the note','Slide a little higher','A little low'],high:['Hold the note','Slide a little lower','A little high'],quiet:['Hold the note',W.quiet,'Listening']}[zone];
    setText($('drHead'),T[0]);setText($('drSub'),T[1]);setText($('drZone'),T[2]);
  }
  D.raf=requestAnimationFrame(paint);
}

/* ---------- the drill ---------- */
function beginRep(){
  if(!D||D.st.phase!=='sing')return;
  D.gap=false;phase('sing');toneThenListen();
}
function toneThenListen(){
  D.listening=false;D.listenFrom=Infinity;
  words('Listen first',W.tone);$('drZone').textContent='';
  const end=playTone(D.hz);
  // the mic hears the tone too, so Belt only starts listening a moment after it ends
  D.listenFrom=end+.3;
  clearTimeout(D.lt);
  const tok=D.token;D.lt=setTimeout(()=>{if(D&&D.token===tok&&D.st.phase==='sing'){D.listening=true;words('Hold the note',W.quiet);$('drZone').textContent='Listening';}},Math.max(0,(end-ctx.currentTime)*1000));
  D.timers.push(D.lt);
}
// "Hear the note": the tone again, only while singing the drill (not between reps, and never on the retry or result)
function hearAgain(){
  if(!D||D.phase!=='sing'||D.st.phase!=='sing'||D.gap||!D.mic)return;
  toneThenListen();
}
function onLive(m){
  if(!D||D.phase!=='sing'||D.st.phase!=='sing'||!D.listening)return;
  for(let i=0;i<m.t.length;i++){
    if(m.t[i]<D.listenFrom)continue;
    const ok=m.c[i]>=DRILL.minConf&&m.f0[i]>0;
    D.cents=ok?centsFromTarget(m.f0[i],D.hz):null;
    stepDrill(D.st,D.spec,DRILL.frameS,D.cents);
    if(D.st.repDone){
      D.listening=false;D.listenFrom=Infinity;D.gap=true;
      if(D.st.phase==='done')return endDrill('done');
      words('Nice lock!',W.repDone);$('drZone').textContent='';const tok=D.token;D.timers.push(setTimeout(()=>{if(D&&D.token===tok)beginRep();},900));
      return;
    }
  }
}
function endDrill(how){
  if(!D)return;
  stopTone();captureLive(null);D.listening=false;D.cheer=how==='done';
  captureFinish(300).catch(()=>{}); // the drill's frames aren't kept
  phase(how);$('drZone').textContent='';
  words(how==='done'?W.doneHead:W.timeHead,how==='done'?W.doneSub:W.timeSub);
  if(D.src.warm){ // a warm-up has no song to go back to
    if(how==='done')setPref('drillDone','1');
    words(how==='done'?'Nice warm-up':'Good practice',how==='done'?'Your voice is warm. Pick a song when you’re ready.':'Notes like that get easier each time. Try again tomorrow.');
    buttons(['Done',()=>closeDrill(false)],['Go again',()=>openWarmup(D.onClose)]);
  }else buttons(['Retry that part',startRetry],['Not now',()=>closeDrill(false)]);
  focusSheet($('drill'));
}

/* ---------- the same part of the song, again ---------- */
async function startRetry(){
  if(!D)return;const tok=++D.token;
  stopTone();captureLive(null);D.listening=false;D.cheer=false;D.cents=null;
  const f=D.finding,seek=Math.max(0,D.drill.retry_seek_s||0),secs=clamp((f.t_end??f.t_start??seek)-seek+1.5,3,12);
  phase('count');words('Now the real thing',W.getReady);buttons(null,null);$('drZone').textContent='';$('drCount').textContent='';
  $('drBar').parentNode.style.setProperty('--p','0');
  const alive=()=>D&&D.token===tok;
  ensureCtx();if(ctx.state!=='running')try{await ctx.resume();}catch(e){}
  let started=false;
  for(const n of ['3','2','1']){
    $('drCount').textContent=n;
    // the mic starts listening during the count-in: the quiet before the song is how Belt tells the room from you
    if(n==='2')started=captureStart(ctx.sampleRate,false);
    await new Promise(r=>D.timers.push(setTimeout(r,reduceMotion?600:800)));if(!alive())return;
  }
  $('drCount').textContent='';
  let run=null;try{run=await D.src.play(seek,secs);}catch(e){console.warn('belt: retry play',e);}
  if(!alive()){if(run)run.stop();return;}
  if(!started||!run){if(run)run.stop();captureFinish(300).catch(()=>{});return showResult({verdict:'unheard',direction:null},true);}
  D.run=run;D.rt0=performance.now();D.rsecs=secs;phase('retry');words('Sing it',null);$('drSub').textContent='Belt is listening. Sing that part with the song.';
  await run.done(secs);
  if(!alive()){run.stop();return;}
  phase('measure');words('Listening back',' ');buttons(null,null);
  const log=await captureFinish(4000).catch(()=>null);
  const toSong=run.toSong();run.stop();D.run=null;
  if(!alive())return;
  showResult(judge(log,toSong),false);
}
// frames from the retry, on the song's clock, through the very same note-finder the take was measured with
function judge(log,toSong){
  let notes=[];
  try{
    if(log&&log.t.length>30){
      const a=analyzeTake({frames:{...log,t:log.t.map(toSong)},takeId:'retry',song:{id:'retry'},headphones:D.src.headphones()});
      if(a.findings.capture.quality!=='poor')notes=a.notes.map(n=>({name:n.name,t0:n.t0,t1:n.t1,dur:n.dur,offCents:n.offCents}));
    }
  }catch(e){console.warn('belt: retry measure',e);}
  return retryDelta(D.finding,D.spec,notes);
}
function showResult(delta,failed){
  if(!D)return;
  const w=retryWords(delta),good=delta.verdict==='locked'||delta.verdict==='closer';
  phase('result');$('drill').dataset.verdict=delta.verdict;D.cheer=good;D.lastVerdict=delta.verdict;
  words(w.head,failed?'Belt couldn’t start the song. Try again in a moment.':w.line);
  const again=['Run it back',()=>startRetry()],done=['Done',()=>closeDrill(false)];
  buttons(good?done:again,good?again:done);
  const b=$('drill');b.classList.remove('bloom');void b.offsetWidth;if(good)b.classList.add('bloom');
  focusSheet($('drill'));
}

/* ---------- ways to play the song again ---------- */
// Belt and your own songs: the backing track from a few seconds before the note. toSong turns the mic's clock into the song's.
export function beltSource(song,{mic,tracks,headphones}){
  return {kind:'belt',mic,headphones,
    async play(seek,secs){
      const tr=await tracks(),buf=tr&&tr.back;if(!buf||seek>=buf.duration)throw new Error('no song to play');
      const g=ctx.createGain();g.gain.value=volume();g.connect(ctx.destination);
      const s=ctx.createBufferSource();s.buffer=buf;s.connect(g);const at=ctx.currentTime+.15;s.start(at,seek);
      const tr0=micStream&&micStream.getAudioTracks()[0],ts=tr0&&tr0.getSettings?tr0.getSettings():{},inLat=typeof ts.latency==='number'&&ts.latency<.5?ts.latency:0;
      const comp=(ctx.outputLatency||0)+(ctx.baseLatency||0)+inLat;let stopped=false;
      const stop=()=>{if(stopped)return;stopped=true;try{const t=ctx.currentTime;g.gain.cancelScheduledValues(t);g.gain.setValueAtTime(g.gain.value,t);g.gain.linearRampToValueAtTime(0,t+.05);s.stop(t+.08);}catch(e){}setTimeout(()=>{try{g.disconnect();}catch(e){}},200);};
      return {stop,toSong:()=>t=>t-(at-seek)-comp,done:ms=>new Promise(r=>D&&D.timers.push(setTimeout(r,(at-ctx.currentTime+ms+.4)*1000)))};
    }};
}
// YouTube: the player seeks and plays; its clock is read while it runs (the way the stage does it) to line the mic up
export function ytSource({mic,player,headphones}){
  return {kind:'yt',mic,headphones,
    async play(seek,secs){
      const p=player();if(!p)throw new Error('no video');
      const offs=[];let last=-1,stopped=false,begun=false;
      const sample=()=>{try{const vt=+p.getCurrentTime();if(isFinite(vt)&&vt>=seek-.3&&vt!==last){last=vt;begun=true;offs.push(vt-ctx.currentTime);if(offs.length>40)offs.shift();}return isFinite(vt)?vt:-1;}catch(e){return -1;}};
      try{p.unMute&&p.unMute();p.setVolume&&p.setVolume(100);p.seekTo(seek,true);p.playVideo();}catch(e){throw new Error('video would not play');}
      const iv=setInterval(sample,80);
      const stop=()=>{if(stopped)return;stopped=true;clearInterval(iv);try{p.pauseVideo();}catch(e){}};
      const tr0=micStream&&micStream.getAudioTracks()[0],ts=tr0&&tr0.getSettings?tr0.getSettings():{},inLat=typeof ts.latency==='number'&&ts.latency<.5?ts.latency:0;
      const comp=(ctx.outputLatency||0)+(ctx.baseLatency||0)+inLat;
      const med=()=>{if(!offs.length)return 0;const s=[...offs].sort((a,b)=>a-b);return s[Math.floor(.8*(s.length-1))];};
      return {stop,toSong:()=>{const o=med();return t=>t+o-comp;},
        // the window is over when the video clock has played it (or it never started: give up after a few seconds)
        done:ms=>new Promise(r=>{const t0=performance.now(),chk=setInterval(()=>{const vt=sample();if(!D||(vt>=seek+ms)||performance.now()-t0>(ms+5)*1000||(!begun&&performance.now()-t0>4000)){clearInterval(chk);r();}},100);D&&D.timers.push(chk);})};
    }};
}

/* ---------- opening and closing ---------- */
// Today's warm-up on its own, with no song behind it: the same Pitch Lock on one easy note. It only listens, and saves nothing.
export function openWarmup(onClose){
  const findings={findings:[{id:'warm',note:'A3'}],drill:{type:'pitch_lock',finding_id:'warm',target_note:'A3',tolerance_cents:25,hold_s:1.5,reps:3,retry_seek_s:0}};
  return openDrill({findings,source:{kind:'warm',warm:true,mic:()=>getMic(true),headphones:()=>false},onClose});
}
export function openDrill({findings,source,onClose}){
  const dr=findings&&findings.drill,f=dr&&findings.findings.find(x=>x.id===dr.finding_id),hz=dr&&noteHz(dr.target_note);
  if(!dr||!f||!hz||!source)return false;
  if(D)closeDrill(true);
  ensureCtx();
  const token=(D&&D.token||0)+1;
  D={token,drill:dr,finding:f,hz,src:source,onClose,spec:{tolerance_cents:dr.tolerance_cents,hold_s:dr.hold_s,reps:dr.reps},st:newDrill(),
     tone:null,timers:[],raf:0,listening:false,listenFrom:Infinity,cents:null,cheer:false,phase:'prep',opened:true,prevFocus:document.activeElement,mic:false,hist:[],rt0:0,rsecs:1};
  const d=$('drill');d.hidden=false;d.dataset.zone='quiet';d.dataset.verdict='';d.classList.remove('bloom');
  document.body.classList.add('drill-open');
  $('drBar').parentNode.style.setProperty('--p','0');
  q('.dr-dots').innerHTML='<i></i>'.repeat(dr.reps);
  words('Listen first','');$('drZone').textContent='';$('drCount').textContent='';
  phase('prep');paint();
  buttons(null,source.warm?null:['Retry that part',()=>startRetry()]);
  const tok=token,maxS=+pref('drillMax',String(DRILL.maxS))||DRILL.maxS;
  (async()=>{
    const ok=await source.mic().catch(()=>false);
    if(!D||D.token!==tok){
      // closed (or replaced) while the permission prompt was open: let go of the mic we just got, unless a newer drill already holds it
      if(ok&&!(D&&D.mic)){try{captureLive(null);if(micStream)releaseMic();}catch(e){}}
      return;
    }
    D.mic=!!ok; // only once the mic is really granted
    if(!ok||!captureStart(ctx.sampleRate,true)){
      phase('nomic');words('Mic is off',W.noMic);buttons(['Close',()=>closeDrill(false)],null);focusSheet($('drill'));return;
    }
    captureLive(onLive);
    D.timers.push(setInterval(()=>{if(!D||D.token!==tok)return;tickDrill(D.st,.25,maxS);if(D.st.phase==='timeout'&&D.phase==='sing')endDrill('timeout');},250));
    beginRep();
  })();
  focusSheet($('drill'));
  return true;
}
// everything let go: the tone, the song, the mic, the clocks. quiet: another drill is about to open on top.
export function closeDrill(quiet){
  if(!D)return;
  const k=D;D=null;
  k.token++;
  try{const t=k.tone;if(t){const now=ctx.currentTime;t.g.gain.cancelScheduledValues(now);t.g.gain.setValueAtTime(t.g.gain.value,now);t.g.gain.linearRampToValueAtTime(0,now+.04);t.o.stop(now+.06);}}catch(e){}
  k.timers.forEach(t=>{clearTimeout(t);clearInterval(t);});cancelAnimationFrame(k.raf);
  captureLive(null);if(k.mic)captureFinish(300).catch(()=>{});
  try{k.run&&k.run.stop();}catch(e){}
  try{if(k.mic&&micStream)releaseMic();}catch(e){}
  $('drill').hidden=true;document.body.classList.remove('drill-open');
  if(!quiet){try{k.prevFocus&&k.prevFocus.focus&&k.prevFocus.focus();}catch(e){}if(k.onClose)k.onClose(k.lastVerdict||null);}
}
export const drillOpen=()=>!!D;
$('drClose').onclick=()=>closeDrill(false);
$('drHear').onclick=hearAgain;
addEventListener('keydown',e=>{if(D&&e.key==='Escape'){e.preventDefault();closeDrill(false);}});
// leaving for another view or another app ends the drill and lets go of the mic
addEventListener('belt:screen',()=>{if(D)closeDrill(true);});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&D)closeDrill(false);});
