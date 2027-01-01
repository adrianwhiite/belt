// The home hero: a karaoke pitch lane. Note bars drift right to left like a melody; a glowing dot (a voice)
// sits about 30% in and glides between them. When it's on a note, the note fills up to it and stays lit,
// with a tiny ring; about one note in five it lands a little off and the note stays dark, like real
// singing. Under the lane, one original lyric line fills word by word with the notes.
//
// Everything is a function of time t, so any frame can be drawn on its own (and the loop is seamless).
import {zoomOf} from './util.js';

// Original lines only. Each word is one note: [word, pitch 0..1, length in seconds]. off: lands a little off.
// A word ending in "-" runs into the next one (one word over two notes).
const PHRASES=[
  [['hit',.38,.9],['the',.48,.7],['high',.7,1],['note…',.92,1.8,'off']],
  [['the',.3,.7],['whole',.42,1.1],['room’s',.56,.8],['sing-',.64,.75],['ing…',.5,1.7]],
  [['one',.62,.8],['more',.5,.8],['time,',.34,1.3,'off'],['loud-',.58,.8],['er…',.8,1.8]],
];
const GAP=.22,REST=1.5;
// the melody, laid out in time
const NOTES=[];let LOOP=0;
PHRASES.forEach((ph,pi)=>{ph.forEach(([w,p,d,off],wi)=>{NOTES.push({pi,wi,w,p,a:LOOP,b:LOOP+d,off:!!off});LOOP+=d+GAP;});LOOP+=REST-GAP;});
const STOPS=[[0,[255,93,143]],[.5,[155,138,255]],[1,[68,211,195]]];
const mixc=(a,b,f)=>a.map((v,i)=>Math.round(v+(b[i]-v)*f));
const colourAt=x=>{x=Math.max(0,Math.min(1,x));for(let i=1;i<STOPS.length;i++){const [p,c]=STOPS[i],[q,d]=STOPS[i-1];if(x<=p)return mixc(d,c,(x-q)/(p-q));}return STOPS[2][1];};
const rgba=(c,a)=>`rgba(${c[0]},${c[1]},${c[2]},${a})`;
const smooth=x=>x*x*(3-2*x);
// an off note lands a little below a high note, a little above the rest (never off the lane)
const OFF=n=>n.off?(n.p>.75?-.1:.1):0;

// which note is under the dot at time t (in this loop), and the next one
function at(t){
  const u=((t%LOOP)+LOOP)%LOOP;
  for(let i=0;i<NOTES.length;i++){const n=NOTES[i];if(u>=n.a&&u<=n.b)return {i,on:n,u};}
  // in a gap: between the last note that ended and the next that starts
  let prev=NOTES[NOTES.length-1],next=NOTES[0];
  for(let i=0;i<NOTES.length;i++){if(NOTES[i].a>u){next=NOTES[i];prev=NOTES[(i-1+NOTES.length)%NOTES.length];break;}}
  return {i:-1,prev,next,u};
}
// the voice: on a note it sits there (a touch high or low on an off note, with a little vibrato on long ones);
// between notes it glides
export function voiceAt(t){
  const s=at(t);
  if(s.on){const n=s.on,vib=(n.b-n.a)>.8?Math.sin((s.u-n.a)*28)*.012*Math.min(1,(s.u-n.a)/.35):0,slide=Math.min(1,(s.u-n.a)/.12);
    return {p:n.p+OFF(n)*slide+vib,note:n,hit:!n.off};}
  let a=s.prev.b,b=s.next.a;if(b<a)b+=LOOP;let u=s.u;if(u<a)u+=LOOP;
  const f=smooth(Math.max(0,Math.min(1,(u-a)/Math.max(.01,b-a))));
  const from=s.prev.p+OFF(s.prev);return {p:from+(s.next.p-from)*f,note:null,hit:false};
}
// the lyric line at time t: which phrase, and how far each word has filled (0..1)
export function lyricAt(t){
  const u=((t%LOOP)+LOOP)%LOOP;
  // the phrase on screen is the one being sung, or the next one (it appears during the rest before it)
  let pi=NOTES.find(n=>n.b+REST*.45>u)?.pi;if(pi==null)pi=0;
  const ns=NOTES.filter(n=>n.pi===pi);
  return {pi,words:ns.map(n=>({w:n.w,f:Math.max(0,Math.min(1,(u-n.a)/(n.b-n.a)))}))};
}
export const LANE_LOOP=()=>LOOP;
export const LANE_PHRASES=PHRASES.map(ph=>ph.map(x=>x[0]).join(' '));

// edge: fade the left and right edges (a full-bleed lane on a phone). floor: where the lane ends, as a share of the height.
// flat: matte stage-gear look (flat gold bars, solid mint when locked, a thin playhead; no glow, no gradient, no reflections)
export function pitchLane(canvas,{edge=false,floor=.74,crossSecs=7,flat=false}={}){
  const g=canvas.getContext('2d');let W=0,H=0,dpr=1;
  function size(){
    const r=canvas.getBoundingClientRect(),z=zoomOf();dpr=Math.min(3,(window.devicePixelRatio||1)*z);
    W=r.width/z;H=r.height/z;if(!W||!H)return false;canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);return true;
  }
  function geo(){
    const base=H*floor,top=Math.max(20,H*.1),th=Math.max(9,Math.min(16,H*.055)),span=base-top-th;
    return {base,top,th,span,speed:W/crossSecs,dotX:W*.3,y:p=>top+th/2+(1-(p-.2)/.8)*span}; // the melody's range (.2 to 1) fills the lane
  }
  function note(x,y,len,th,fill){g.fillStyle=fill;g.beginPath();g.roundRect?g.roundRect(x,y-th/2,len,th,th/2):g.rect(x,y-th/2,len,th);g.fill();}
  function draw(t){
    if(!W&&!size())return;
    const G=geo(),{base,th,speed,dotX,y}=G,u=((t%LOOP)+LOOP)%LOOP,v=voiceAt(t);
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    if(flat){drawFlat(G,u,v);return;}
    const grad=g.createLinearGradient(0,0,W,0);STOPS.forEach(([p,c])=>grad.addColorStop(p,rgba(c,1)));
    // the floor line, faint
    const fl=g.createLinearGradient(0,0,W,0);fl.addColorStop(0,'rgba(251,249,255,0)');fl.addColorStop(.5,'rgba(251,249,255,.16)');fl.addColorStop(1,'rgba(251,249,255,0)');
    g.fillStyle=fl;g.fillRect(0,base+th*.9,W,1);
    // notes from the loop before, this one and the next, wherever they are on screen
    for(const k of [-1,0,1])for(const n of NOTES){
      const a=n.a+k*LOOP,b=n.b+k*LOOP,x=dotX+(a-u)*speed,len=(b-a)*speed;
      if(x>W+4||x+len<-4)continue;
      const ny=y(n.p),sung=b<=u,singing=a<=u&&u<=b,hit=!n.off,lit=hit&&(sung||singing),c=colourAt((x+len/2)/W);
      // reflection under the floor: short, faint, fading
      const ry=base+th+(base-ny)*.28,rg=g.createLinearGradient(0,base+th,0,base+th+(base-ny)*.5);rg.addColorStop(0,rgba(c,lit?.22:.12));rg.addColorStop(1,rgba(c,0));
      note(x,ry,len,th*.7,rg);
      // the note fills as it's sung, up to the voice (karaoke style); a sung note it hit stays lit
      g.globalAlpha=sung&&!hit?.32:.62;note(x,ny,len,th,grad);g.globalAlpha=1;
      if(lit){const fill=singing?Math.max(0,Math.min(len,dotX-x)):len;
        if(fill>0){g.save();g.beginPath();g.rect(x-th,ny-th*2,fill+th*(singing?1:2),th*4);g.clip();
          g.shadowColor=rgba(mixc(c,[255,255,255],.2),.9);g.shadowBlur=16;note(x,ny,len,th,grad);g.shadowBlur=0;
          g.globalAlpha=.38;note(x,ny,len,th,'#fff');g.restore();}}
    }
    // where you are in the song: a faint line, top to floor
    const pl=g.createLinearGradient(0,G.top,0,base);pl.addColorStop(0,'rgba(251,249,255,0)');pl.addColorStop(.5,'rgba(251,249,255,.13)');pl.addColorStop(1,'rgba(251,249,255,0)');
    g.fillStyle=pl;g.fillRect(dotX-.75,G.top,1.5,base-G.top);
    // the ring, when the voice lands on a note it hits
    const dy=y(v.p);
    if(v.note&&v.hit){const since=u-v.note.a;if(since>=0&&since<.6){const q=since/.6;g.strokeStyle=`rgba(255,255,255,${(.45*(1-q)).toFixed(3)})`;g.lineWidth=1.2;g.beginPath();g.arc(dotX,dy,th*.9+q*th*.9,0,Math.PI*2);g.stroke();}}
    // the voice: a round glow with a bright core and a thin ring, no tail
    const halo=g.createRadialGradient(dotX,dy,0,dotX,dy,th*1.7);halo.addColorStop(0,`rgba(255,255,255,${v.hit?.5:.3})`);halo.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=halo;g.beginPath();g.arc(dotX,dy,th*1.7,0,Math.PI*2);g.fill();
    g.save();g.shadowColor=v.hit?'rgba(255,255,255,.9)':'rgba(255,200,225,.6)';g.shadowBlur=v.hit?14:8;
    g.fillStyle='#fff';g.beginPath();g.arc(dotX,dy,th*.48,0,Math.PI*2);g.fill();g.restore();
    g.strokeStyle='rgba(255,255,255,.6)';g.lineWidth=1.5;g.beginPath();g.arc(dotX,dy,th*.82,0,Math.PI*2);g.stroke();
    // a full-bleed lane fades at the edges instead of looking cut off
    if(edge){const m=g.createLinearGradient(0,0,W,0),e=Math.min(.12,36/W);m.addColorStop(0,'rgba(0,0,0,0)');m.addColorStop(e,'#000');m.addColorStop(1-e,'#000');m.addColorStop(1,'rgba(0,0,0,0)');
      g.globalCompositeOperation='destination-in';g.fillStyle=m;g.fillRect(0,0,W,H);g.globalCompositeOperation='source-over';}
  }
  function drawFlat(G,u,v){
    const {base,th,speed,dotX,y}=G,bar=Math.max(8,th*.8);
    g.fillStyle='rgba(251,249,255,.14)';g.fillRect(0,Math.round(base+th*.9),W,1);
    for(const k of [-1,0,1])for(const n of NOTES){
      const a=n.a+k*LOOP,b=n.b+k*LOOP,x=dotX+(a-u)*speed,len=(b-a)*speed;
      if(x>W+4||x+len<-4)continue;
      const ny=y(n.p),sung=b<=u,singing=a<=u&&u<=b,hit=!n.off,lit=hit&&(sung||singing);
      g.fillStyle='#FFB84D';g.globalAlpha=sung&&!hit?.3:.7;g.fillRect(x,ny-bar/2,len,bar);g.globalAlpha=1;
      if(lit){const fill=singing?Math.max(0,Math.min(len,dotX-x)):len;if(fill>0){g.fillStyle='#2EE59D';g.fillRect(x,ny-bar/2,fill,bar);}}
    }
    g.fillStyle='#F6F1E5';g.fillRect(Math.round(dotX)-.5,G.top-4,1,base-G.top+8);
    const dy=y(v.p);g.fillStyle=v.hit?'#2EE59D':'#F6F1E5';g.fillRect(dotX-12,dy-bar/2,12,bar);
    if(edge){const m=g.createLinearGradient(0,0,W,0),e=Math.min(.12,36/W);m.addColorStop(0,'rgba(0,0,0,0)');m.addColorStop(e,'#000');m.addColorStop(1-e,'#000');m.addColorStop(1,'rgba(0,0,0,0)');
      g.globalCompositeOperation='destination-in';g.fillStyle=m;g.fillRect(0,0,W,H);g.globalCompositeOperation='source-over';}
  }
  let last=0;
  if(window.ResizeObserver)new ResizeObserver(()=>{if(size())draw(last);}).observe(canvas);
  // for tests: the highest the dot or any note reaches, in CSS pixels from the top
  const peak=()=>{if(!W&&!size())return null;const G=geo();return G.y(Math.max(...NOTES.map(n=>n.p+Math.max(0,OFF(n))+.015)))-G.th;};
  return {draw(t){last=t;draw(t);},size,peak};
}
