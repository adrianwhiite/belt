// Link previews (Open Graph images, 1200×630): what letsbelt.com and shared song links look like in Messages,
// WhatsApp, Instagram DMs, Slack and X. Same stage look as the share cards. Only used by tools/previews.py, which
// renders them into files; the app itself never loads this.
//
// Readable at thumbnail size: few words, big type, high contrast; the Belter and the key line sit near the middle,
// because WhatsApp and some apps crop to a square from the centre.
import {belterImage} from './results.js';

const INK='#1d1631',PAPER='#fbf9ff',GOLD='#ffd27a',PINK='#ff5d8f';
const BRAND=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const FONT=(w,px)=>`${w} ${px}px "Bricolage Grotesque",system-ui,sans-serif`;
// a song's link and colour: the same rules the app uses
export const songSlug=t=>String(t).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
export const colorOf=id=>BRAND[[...id].reduce((a,c)=>a+c.charCodeAt(0),0)%BRAND.length];
function rnd(seed){let x=seed|0||1;return ()=>((x=Math.imul(x^x>>>15,2246822507)^Math.imul(x^x>>>13,3266489909),(x^=x>>>16)>>>0)/4294967296);}
const seedOf=s=>[...String(s)].reduce((a,c)=>a*31+c.charCodeAt(0)|0,7);

async function stage({glow,seed,cx}){
  await document.fonts.load('800 100px "Bricolage Grotesque"');await document.fonts.load('700 40px "Bricolage Grotesque"');
  const W=1200,H=630,cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d'),R=rnd(seed);
  let gr=g.createLinearGradient(0,0,W,H);gr.addColorStop(0,'#140c2a');gr.addColorStop(.6,'#3a1d6b');gr.addColorStop(1,'#1a0d30');g.fillStyle=gr;g.fillRect(0,0,W,H);
  // spotlight from above onto the singer, and its glow
  g.save();g.globalCompositeOperation='lighter';
  gr=g.createLinearGradient(0,0,0,560);gr.addColorStop(0,'rgba(255,255,255,.16)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;
  g.beginPath();g.moveTo(cx-60,0);g.lineTo(cx+60,0);g.lineTo(cx+230,560);g.lineTo(cx-230,560);g.closePath();g.fill();
  gr=g.createRadialGradient(cx,330,10,cx,330,330);gr.addColorStop(0,glow+'cc');gr.addColorStop(.45,glow+'40');gr.addColorStop(1,glow+'00');g.fillStyle=gr;g.fillRect(0,0,W,H);
  g.restore();
  // sparkle, kept to the edges
  for(let i=0,k=0;i<11&&k<200;k++){const x=40+R()*(W-80),y=30+R()*(H-200),r=4+R()*9;if(Math.abs(x-cx)<200||(x<660&&y>120&&y<520)||(x<320&&y<140))continue; // off the singer, the words and the wordmarki++;
    g.save();g.globalAlpha=.4+R()*.5;g.fillStyle='#fff';g.translate(x,y);g.beginPath();g.moveTo(0,-r);g.quadraticCurveTo(r*.15,-r*.15,r,0);g.quadraticCurveTo(r*.15,r*.15,0,r);g.quadraticCurveTo(-r*.15,r*.15,-r,0);g.quadraticCurveTo(-r*.15,-r*.15,0,-r);g.fill();g.restore();}
  // the equalizer, low along the bottom
  const n=30,gap=10,bw=(W-60-gap*(n-1))/n;
  for(let i=0;i<n;i++){const k=i/(n-1),h=40+120*Math.abs(Math.sin(k*8.1+seed%5))*(.5+.5*Math.sin(k*3.3+1))+R()*30,x=30+i*(bw+gap),y=H-h,c=BRAND[i%5];
    g.save();g.shadowColor=c;g.shadowBlur=24;gr=g.createLinearGradient(0,y,0,H);gr.addColorStop(0,c);gr.addColorStop(1,c+'10');g.fillStyle=gr;g.globalAlpha=.6;
    g.beginPath();g.roundRect(x,y,bw,h+20,[bw/2,bw/2,0,0]);g.fill();g.restore();}
  return {cv,g,W,H};
}
// the singer, mid-song, fading into the light at the shoulders
async function singer(g,cx,top,w){const im=await belterImage();if(!im)return;const h=Math.round(w*720/600),o=document.createElement('canvas');o.width=w;o.height=h;const c=o.getContext('2d');
  c.drawImage(im,0,0,w,h);c.globalCompositeOperation='destination-out';const gr=c.createLinearGradient(0,h*.8,0,h*.97);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,'#000');c.fillStyle=gr;c.fillRect(0,0,w,h);
  g.save();g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=30;g.shadowOffsetY=10;g.drawImage(o,cx-w/2,top);g.restore();}
const warm=(g,y0,y1)=>{const gr=g.createLinearGradient(0,y0,0,y1);gr.addColorStop(0,GOLD);gr.addColorStop(1,PINK);return gr;};
function fit(g,text,max,px0,min,w=800){let px=px0,lines;
  const wrap=()=>{g.font=FONT(w,px);g.letterSpacing=(-px*.035).toFixed(1)+'px';const ws=String(text).split(' ');lines=[''];for(const x of ws){const t=lines[lines.length-1]?lines[lines.length-1]+' '+x:x;if(g.measureText(t).width>max&&lines[lines.length-1])lines.push(x);else lines[lines.length-1]=t;}};
  for(wrap();(lines.length>2||lines.some(l=>g.measureText(l).width>max))&&px>min;px-=4,wrap());return {lines:lines.slice(0,2),px};}
function pill(g,text,x,y,px=30){g.font=FONT(800,px);g.letterSpacing='-.5px';const w=g.measureText(text).width+56,h=px*2.1;
  g.save();g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=20;g.fillStyle=PAPER;g.beginPath();g.roundRect(x,y,w,h,h/2);g.fill();g.restore();g.fillStyle=INK;g.fillText(text,x+28,y+h*.66);}
const jpeg=cv=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('no image')),'image/jpeg',.86));

// letsbelt.com: the wordmark, what Belt is in one line, the singer in the spotlight
export async function drawSite(){
  const {cv,g}=await stage({glow:PINK,seed:11,cx:890});
  await singer(g,890,70,420);
  g.textBaseline='alphabetic';g.fillStyle=PAPER;g.font=FONT(800,190);g.letterSpacing='-10px';g.fillText('belt',62,262);
  g.save();g.fillStyle=warm(g,300,380);g.shadowColor='rgba(255,93,143,.55)';g.shadowBlur=36;g.font=FONT(800,78);g.letterSpacing='-3px';g.fillText('Karaoke anywhere.',66,372);g.restore();
  g.fillStyle=PAPER;g.globalAlpha=.85;g.font=FONT(700,38);g.letterSpacing='-1px';g.fillText('Sing any song. Get scored. Level up.',68,436);g.globalAlpha=1;
  return jpeg(cv);
}
// a song: its title and artist with the singer; a challenge version leads with "Can you beat my score?"
export async function drawSong({title,artist,id,challenge}){
  const glow=colorOf(id),{cv,g}=await stage({glow,seed:seedOf(title)+(challenge?1:0),cx:910});
  await singer(g,910,80,400);
  g.textBaseline='alphabetic';g.fillStyle=PAPER;g.font=FONT(800,64);g.letterSpacing='-3px';g.fillText('belt',62,100);
  let y=196;
  if(challenge){g.save();g.fillStyle=warm(g,150,200);g.shadowColor='rgba(255,93,143,.55)';g.shadowBlur=30;g.font=FONT(800,52);g.letterSpacing='-1.5px';g.fillText('Can you beat my score?',64,y);g.restore();y+=34;}
  let t=fit(g,title,620,challenge?104:116,60);
  if(t.lines.length>1)t=fit(g,title,620,challenge?80:88,56); // two lines: a size down, so the artist and button still fit
  g.fillStyle=PAPER;
  t.lines.forEach((l,i)=>{g.font=FONT(800,t.px);g.letterSpacing=(-t.px*.035).toFixed(1)+'px';g.fillText(l,62,y+t.px*.92+i*t.px*1.0);});
  y+=t.px*.92+(t.lines.length-1)*t.px+54;
  if(artist){g.font=FONT(700,40);g.letterSpacing='-1px';g.globalAlpha=.78;g.fillText(String(artist).slice(0,34),66,y);g.globalAlpha=1;y+=30;}
  pill(g,'Sing it on letsbelt.com',62,Math.min(y+24,476));
  return jpeg(cv);
}
