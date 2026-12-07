// A field of Belt's rounded bars, drawn on a canvas: the home page's hum, and (fed by the mic) the same bars
// coming alive when you sing. Bars are coloured across the field in the brand gradient (pink to violet to
// teal), lit a little brighter at the top, with a soft reflection under the floor line. The canvas is sized by
// CSS (no layout shift) and redrawn at the screen's pixel density.
import {zoomOf} from './util.js';

const STOPS=[[0,[255,93,143]],[.5,[155,138,255]],[1,[68,211,195]]]; // pink, violet, teal (#44d3c3: between Belt's blue and green)
const mix=(a,b,f)=>a.map((v,i)=>Math.round(v+(b[i]-v)*f));
function colourAt(x){for(let i=1;i<STOPS.length;i++){const [p,c]=STOPS[i],[q,d]=STOPS[i-1];if(x<=p)return mix(d,c,(x-q)/(p-q));}return STOPS[STOPS.length-1][1];}
const rgb=(c,a=1)=>`rgba(${c[0]},${c[1]},${c[2]},${a})`;

// heights(t, n) → array of n values from 0 to 1. floor: where the bars stand, as a share of the height.
// The tallest a bar can be leaves headroom above it (at least 20px, for its glow), so nothing ever touches the
// top edge. edge: how many bars at each end fade out, so a full-bleed field doesn't look cut off.
export function barField(canvas,{bar=9,gap=6,floor=.8,heights,edge=0}){
  const g=canvas.getContext('2d');let W=0,H=0,dpr=1,n=0,cols=[];
  function size(){
    const r=canvas.getBoundingClientRect(),z=zoomOf();dpr=Math.min(3,(window.devicePixelRatio||1)*z);
    W=r.width/z;H=r.height/z;if(!W||!H)return false;
    canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
    n=Math.max(8,Math.floor((W+gap)/(bar+gap)));cols=[...Array(n)].map((_,i)=>colourAt(n>1?i/(n-1):.5));
    return true;
  }
  function draw(t){
    if(!W&&!size())return;
    const hs=heights(t,n),base=H*floor,step=(W-(n*bar+(n-1)*gap))/2,top=base-Math.max(20,H*.1);
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    for(let i=0;i<n;i++){
      const h=Math.max(bar,Math.min(1,hs[i])*top),x=step+i*(bar+gap),c=cols[i],r=bar/2,e=Math.min(i,n-1-i);
      g.globalAlpha=e<edge?(e+1)/(edge+1):1;
      // the bar: brighter at the top, its own colour at the floor
      const gr=g.createLinearGradient(0,base-h,0,base);gr.addColorStop(0,rgb(mix(c,[255,255,255],.32)));gr.addColorStop(1,rgb(c));
      g.fillStyle=gr;g.beginPath();g.roundRect?g.roundRect(x,base-h,bar,h,r):g.rect(x,base-h,bar,h);g.fill();
      // its reflection on the floor, short and fading
      const rh=Math.min(H-base,h*.32),rg=g.createLinearGradient(0,base+2,0,base+2+rh);rg.addColorStop(0,rgb(c,.3));rg.addColorStop(1,rgb(c,0));
      g.fillStyle=rg;g.beginPath();g.roundRect?g.roundRect(x,base+2,bar,rh,[0,0,r,r]):g.rect(x,base+2,bar,rh);g.fill();
    }
  }
  // for tests: the highest point any bar reaches at time t, in CSS pixels from the top
  const peak=t=>{if(!W&&!size())return null;const hs=heights(t,n),base=H*floor,top=base-Math.max(20,H*.1);return base-Math.max(...hs.map(v=>Math.max(bar,Math.min(1,v)*top)));};
  if(window.ResizeObserver)new ResizeObserver(()=>{if(size())draw(last);}).observe(canvas);
  let last=0;
  return {draw(t){last=t;draw(t);},size,peak};
}

// The home hum: slow layered waves, taller in the middle, like a room full of people humming along.
// Nothing moves faster than about one cycle every five seconds.
export function hum(t,n){
  const out=new Array(n);
  for(let i=0;i<n;i++){
    const x=n>1?i/(n-1):.5,env=.42+.58*Math.pow(Math.sin(Math.PI*(.06+x*.88)),.9);
    const w=.52+.2*Math.sin(6.1*x+.55*t)+.15*Math.sin(13.7*x-.83*t+1.3)+.09*Math.sin(27.3*x+1.17*t+2.1)+.07*Math.sin(3.1*x-.31*t);
    out[i]=Math.max(.06,Math.min(1,env*w*1.18));
  }
  return out;
}
// Reduced motion: one still shape, a gentle rise and fall across the field
export function silhouette(n){
  return [...Array(n)].map((_,i)=>{const x=n>1?i/(n-1):.5;return Math.max(.1,.2+.72*Math.pow(Math.sin(Math.PI*(.04+x*.92)),1.3)*(.86+.14*Math.sin(x*19+.6)));});
}
