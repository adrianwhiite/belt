import {S} from './state.js';
import {offerInstall} from './install.js';
import {offerSave} from './save.js';
import {liveFired} from './live.js';
import {streakRow,streakNow} from './profile.js';
import {reveal} from './reveal.js';
import {hiIcons,makeHilite} from './hilite.js';
import {celebrate,pinSVG} from './badges.js';
import {isDesk} from './util.js';
import {track} from './track.js';
import {currentMode} from './modes.js';
import {CROWD,lineStatsFor} from './profile.js';
import {$,esc,pref,quietTip,reduceMotion,setPref,zoomOf} from './util.js';
import {ctx,ensureCtx,getMic,micReport,show} from './audio.js';
import {stageMic,labButton} from './lab.js';
import {buildBelter,myGenre,openPicker,poseBelter} from './picker.js';
import {inKeyMode,readySong,tracksFor} from './stage.js';
import {setSaveState,toast} from './account.js';
import {paintCoach,hideCoach} from './coachcard.js';
import {openDrill,beltSource} from './drill.js';

/* ---------- Results ---------- */
function verdictFor(sc){
  if(sc.cover<.15)return ['We couldn’t hear you','Check that the mic is allowed, then sing out a little louder.'];
  const c=sc.acc*Math.min(1,sc.cover/.6);
  const v=c>=.85?'Studio ready':c>=.7?'The crowd’s on its feet':c>=.5?'Warming up nicely':c>=.3?'Brave and loud':'A shower-stage debut';
  const k=sc.key?` Scored in your own key, ${Math.abs(sc.key)} ${Math.abs(sc.key)===1?'step':'steps'} ${sc.key>0?'above':'below'} the original.`:'';
  return [v,`You sang through ${Math.round(sc.cover*100)}% of the song.${k}`];
}
const FUN=['That was a whole moment','Encore!','Main character energy','That one goes on the fridge','The crowd goes wild','Somebody call the label','Pure, unfiltered you'];
const coachPref=()=>{try{return localStorage.getItem('belt.coach')==='on';}catch(e){return false;}};
const setCoachPref=v=>{try{localStorage.setItem('belt.coach',v?'on':'off');}catch(e){}};
export function showResults(){
  // a mode can take over what happens after a song (Party shows the room's scoreboard instead of this page)
  try{const m=currentMode();if(m.onResult&&S.last&&m.onResult(S.last)===true)return;}catch(e){console.warn('belt: mode',e);}
  const {song,sc}=S.last;
  $('resSong').textContent=song.title;
  if(S.demo)return noMic(song); // no microphone, no score: a made-up number would mean nothing
  $('result').classList.remove('nomic');$('micCard').hidden=true;
  // the mic was on but heard nothing: no blank score boxes, just a calm card with a tip and Sing again
  {const q=S.last.sc.cover<.15;$('result').classList.toggle('quiet',q);$('quietCard').hidden=!q;if(q)$('quietCard').querySelector('.quiet-tip').textContent=quietTip();}
  streakRow($('resStreak'),S.last.sc.cover>=.15&&!S.last.saved); // a fresh take that counts keeps the streak going; the row shows either way
  track('results_viewed',{kind:song.own?'file':'built-in',score:Math.round(sc.acc*100)});
  const quiet=sc.cover<.15;
  $('verdict').textContent=quiet?'That was a quiet one':FUN[Math.floor(Math.random()*FUN.length)];
  $('sub').textContent=quiet?'Belt didn’t catch any singing, so there’s no score this time.':''; // only says something when it matters (a quiet take, or a friend's score to beat)
  if(!quiet&&S.challenge&&S.challenge.song===song){const me=Math.round(sc.acc*100),d=me-S.challenge.score;
    $('sub').textContent=d>0?`You beat ${S.challenge.by}’s ${S.challenge.score}%. Send it back.`:d===0?`Tied with ${S.challenge.by} at ${me}%. Go again?`:`${-d} short of ${S.challenge.by}’s ${S.challenge.score}%. Go again?`;}
  $('sub').hidden=!$('sub').textContent;
  // Your take and Your stats: closed on a phone; on a laptop there's room, so they start open beside the score
  ['resTakeSec','resStatsSec'].forEach(i=>$(i).open=isDesk());
  $('shareScore').hidden=quiet;S.last.card=null;if(!quiet)scoreCard().then(b=>{if(S.last&&S.last.song===song)S.last.card=b;}).catch(()=>{});
  $('demoNote').classList.toggle('on',S.demo);
  setSaveState();
  show('result');setCoach(coachPref()&&!quiet,false);cheer(!quiet);paintStats(quiet);
  $('resSave').hidden=true;
  if(quiet||S.last.saved)hideCoach($('resCoach'));else paintCoach($('resCoach'),S.last.findings,()=>$('another').click(),()=>fixThis(S.last)); // words about the take, from its findings
  const sum=x=>x&&{score:Math.round(x.acc*100),accuracy:+x.acc.toFixed(3),cover:+x.cover.toFixed(3),key:x.key};
  labButton($('resLab'),()=>({kind:song.own?'file':'built-in',song:String(song.id),log:take.lab&&take.lab.log,findings:take.findings||null,
    scores:{new:{tracker:take.coach?take.coach.tracker:'none',batch:!!(take.coach&&take.coach.batch),...sum(take.sc)},old:{tracker:'detectPitch',...sum(take.lab?take.lab.old:null)}}}));
  // one line under the score: a level up, a new pin, or your streak (see hilite.js)
  const take=S.last,hi=quiet?null:makeHilite($('resReveal'),{onOpen:k=>openResMore(k)});take.hi=hi;
  if(hi){const onPins=e=>{if(S.last!==take)return removeEventListener('belt:pins',onPins);const p=(e.detail||[])[0];
      hi.set('pin',p?{icon:pinSVG(p,{size:28}),html:`<b>New pin:</b> ${esc(p.name)}${e.detail.length>1?` and ${e.detail.length-1} more`:''}`,open:()=>celebrate(e.detail,{view:true})}:null);};
    addEventListener('belt:pins',onPins);
}
  reveal($('resReveal'),{score:Math.round(sc.acc*100),unit:'%',label:inKeyMode(song)?'In tune':'On pitch',quiet,xpHost:$('resXP'),
    onXP:xp=>{if(hi&&xp&&xp.after.n>xp.before.n)hi.set('level',{icon:hiIcons.level(xp.after.n),html:`<b>Level up!</b> You’re now ${esc(xp.after.name)}`});},
    onShareLevel:L=>shareLevel(L,{song:song.title,score:Math.round(sc.acc*100),unit:'%'})})
    .then(xp=>{if(S.last&&S.last.song===song){offerSave($('resSave'),{xp,quiet,score:Math.round(sc.acc*100),unit:'%',song:song.title,fire:liveFired($('singLive')),streak:streakNow()});offerInstall($('resSave'),{quiet});}});
}
// "Fix this" on the coach card: the drill, then the same part of the song again (nothing from it is saved or scored)
function fixThis(take){
  const song=take.song;ensureCtx();
  // the mic comes from getMic, not stageMic: the drill must not advance the tester lab's A/B turn or overwrite this take's recorded setting
  openDrill({findings:take.findings,source:beltSource(song,{mic:()=>getMic(!$('monitor').checked),tracks:()=>tracksFor(song),headphones:()=>!!$('monitor').checked})});
}
function openResMore(k){const d=$('resStatsSec');d.open=true;const t=k==='level'?$('resXP'):d;
  setTimeout(()=>t.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'center'}),60);}
// The mic was blocked, so Belt heard nothing: instead of a pretend score, one clear card that turns the mic on
// and starts the song again. If the browser has it blocked for good, it says where to change that.
function noMic(song){
  track('results_viewed',{kind:song.own?'file':'built-in',nomic:true});
  $('resStreak').hidden=true;$('result').classList.add('nomic');$('result').classList.remove('quiet');$('quietCard').hidden=true;$('micCard').hidden=false;$('micSteps').hidden=true;
  $('verdict').textContent='Your mic is off';$('sub').textContent='Belt couldn’t hear you, so there’s no score this time.';
  $('demoNote').classList.remove('on');$('resSave').hidden=true;$('shareScore').hidden=true;$('save').hidden=true;
  show('result');setCoach(false,false);cheer(false);hideCoach($('resCoach'));
  try{navigator.permissions&&navigator.permissions.query({name:'microphone'}).then(p=>{if(p.state==='denied')$('micSteps').hidden=false;}).catch(()=>{});}catch(e){}
}
$('quietAgain').onclick=()=>$('again').click();
$('micOn').onclick=async()=>{
  ensureCtx();const b=$('micOn');b.disabled=true;
  try{const ok=await stageMic(getMic,micReport,!$('monitor').checked);
    if(!ok){$('micSteps').hidden=false;return;}
    S.demo=false;stopMix();S.current=S.last.song;S.tracks=await tracksFor(S.current);readySong();
  }finally{b.disabled=false;}
};
// Sharing: a picture of your score plus a link. For Belt's own songs the link is a challenge: it opens
// the same song for your friend with your score to beat. (Your own songs live on your device, so those just share the score.)
const SITE='https://letsbelt.com';
export const firstName=()=>{const m=S.user&&S.user.user_metadata,n=m&&(m.full_name||m.name)||'';return String(n).trim().split(/\s+/)[0].replace(/[^\p{L}\-]/gu,'').slice(0,16);};
function shareLink(){const {song,sc}=S.last,n=firstName();return song.own?SITE:`${SITE}/?c=${song.id}.${Math.round(sc.acc*100)}${n?'.'+encodeURIComponent(n):''}`;}
function scoreCard(){const {song,sc}=S.last;return drawCard({score:Math.round(sc.acc*100),pct:true,label:inKeyMode(song)?'in tune on':'on pitch on',title:song.title,artist:song.own?song.artist:'',color:song.color,cta:song.own?'Sing yours at letsbelt.com':'Beat me at letsbelt.com'});}
// Share cards are 9:16, sized for Stories, TikTok and Messages: 1080×1920, with the important parts kept
// clear of the top and bottom where Stories put their own buttons (roughly the top 250 and bottom 250).
// The look: a stage at night. A deep gradient in Belt's colours, a spotlight on your Belter mid-song,
// a little sparkle and grain, and Belt's bars as a glowing equalizer, like the song is still playing.
const INKC='#1d1631',PAPERC='#fbf9ff',GOLD='#ffd27a',FONT=(w,px)=>`${w} ${px}px "Bricolage Grotesque","Avenir Next","Segoe UI",system-ui,sans-serif`;
const BRAND=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
// your Belter, singing: built fresh with a mic, mouth open and brows up, then copied out as a picture
export async function belterImage(){
  const host=document.createElement('div');host.style.cssText='position:fixed;left:-9999px;top:0;width:600px;height:720px;pointer-events:none';host.setAttribute('aria-hidden','true');
  host.innerHTML='<svg class="belter" data-me="1" viewBox="0 -4 120 140" width="600" height="720"></svg>';document.body.appendChild(host);
  try{
    const src=host.firstChild;src.dataset.genre=myGenre();const b=buildBelter(src);
    if(b){let t=2600;for(let i=0;i<40;i++)poseBelter(b,.9,1,t);} // let the mouth open fully; a moment with no blink
    const svg=src.cloneNode(true);svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
    const a=[...src.querySelectorAll('*')],c=[...svg.querySelectorAll('*')];
    a.forEach((el,i)=>{const cs=getComputedStyle(el),t=c[i];if(!t||!t.style)return;for(const k of ['fill','stroke','opacity','stroke-width'])if(!t.getAttribute(k)&&cs[k]&&cs[k]!=='none')t.style[k]=cs[k];});
    // on a card the mic sits in front of the face, so it gets a dark metal head with a light rim to stand out
    svg.querySelectorAll('.arm circle, .mic circle').forEach(h=>{h.setAttribute('fill','#2f2745');h.setAttribute('stroke','#fbf9ff');h.setAttribute('stroke-width','1.6');});
    svg.querySelectorAll('.arm path, .mic path').forEach(p=>{p.setAttribute('stroke','#8f86ad');p.setAttribute('opacity','1');});
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
    try{const im=new Image();im.src=url;await im.decode();return im;}catch(e){return null;}finally{setTimeout(()=>URL.revokeObjectURL(url),2000);}
  }finally{host.remove();}
}
// a fixed pattern, so the same take always makes the same card
function rnd(seed){let x=seed|0||1;return ()=>((x=Math.imul(x^x>>>15,2246822507)^Math.imul(x^x>>>13,3266489909),(x^=x>>>16)>>>0)/4294967296);}
async function stage916({top,mid,glow,seed}){
  if(document.fonts&&document.fonts.load)try{await Promise.all([document.fonts.load('800 100px "Bricolage Grotesque"'),document.fonts.load('700 50px "Bricolage Grotesque"')]);}catch(e){}
  const W=1080,H=1920,cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d'),R=rnd(seed);
  // the room: deep at the top, warming toward the stage
  let gr=g.createLinearGradient(0,0,0,H);gr.addColorStop(0,top);gr.addColorStop(.55,mid);gr.addColorStop(1,'#12091f');g.fillStyle=gr;g.fillRect(0,0,W,H);
  // a spotlight beam from above, and its glow where the singer stands
  g.save();g.globalCompositeOperation='lighter';
  gr=g.createLinearGradient(0,0,0,1000);gr.addColorStop(0,'rgba(255,255,255,.16)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;
  g.beginPath();g.moveTo(W/2-90,0);g.lineTo(W/2+90,0);g.lineTo(W/2+360,1000);g.lineTo(W/2-360,1000);g.closePath();g.fill();
  gr=g.createRadialGradient(W/2,620,20,W/2,620,520);gr.addColorStop(0,glow+'cc');gr.addColorStop(.45,glow+'44');gr.addColorStop(1,glow+'00');g.fillStyle=gr;g.fillRect(0,0,W,1300);
  g.restore();
  // sparkle: a few soft four-point stars, mostly up in the dark
  for(let i=0,k=0;i<16&&k<200;k++){const x=60+R()*(W-120),y=90+R()*690,r=5+R()*13;if(Math.abs(x-W/2)<250||(x<300&&y>230&&y<350))continue;i++;g.save();g.globalAlpha=.35+R()*.5;g.fillStyle='#fff';g.translate(x,y);
    g.beginPath();g.moveTo(0,-r);g.quadraticCurveTo(r*.15,-r*.15,r,0);g.quadraticCurveTo(r*.15,r*.15,0,r);g.quadraticCurveTo(-r*.15,r*.15,-r,0);g.quadraticCurveTo(-r*.15,-r*.15,0,-r);g.fill();g.restore();}
  // the equalizer: Belt's bars, many and narrow, glowing, at the heights of a song mid-chorus
  const n=22,gap=12,bw=(W-80-gap*(n-1))/n;
  for(let i=0;i<n;i++){const k=i/(n-1),h=90+190*Math.abs(Math.sin(k*7.3+seed%7))*(.55+.45*Math.sin(k*3.1+1.3))+R()*50,x=40+i*(bw+gap),y=H-h,c=BRAND[i%5];
    g.save();g.shadowColor=c;g.shadowBlur=36;gr=g.createLinearGradient(0,y,0,H);gr.addColorStop(0,c);gr.addColorStop(1,c+'22');g.fillStyle=gr;g.globalAlpha=.85;
    g.beginPath();g.roundRect?g.roundRect(x,y,bw,h+20,[bw/2,bw/2,0,0]):g.rect(x,y,bw,h);g.fill();g.restore();}
  // film grain, very light, so it feels printed rather than flat
  const img=g.getImageData(0,0,W,H),d=img.data,G=rnd(seed+7);for(let i=0;i<d.length;i+=4){const v=(G()-.5)*14;d[i]+=v;d[i+1]+=v;d[i+2]+=v;}g.putImageData(img,0,0);
  g.textBaseline='alphabetic';g.fillStyle=PAPERC;g.font=FONT(800,84);g.letterSpacing='-4px';g.fillText('belt',84,318);
  return {cv,g,W,H};
}
// the singer melts into the light at the shoulders instead of ending in a hard edge
async function belterAt(g,cx,top,w){const im=await belterImage();if(!im)return;const h=Math.round(w*720/600),o=document.createElement('canvas');o.width=w;o.height=h;const c=o.getContext('2d');
  c.drawImage(im,0,0,w,h);c.globalCompositeOperation='destination-out';const gr=c.createLinearGradient(0,h*.82,0,h*.97);gr.addColorStop(0,'rgba(0,0,0,0)');gr.addColorStop(1,'rgba(0,0,0,1)');c.fillStyle=gr;c.fillRect(0,0,w,h);
  g.save();g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=40;g.shadowOffsetY=14;g.drawImage(o,cx-w/2,top);g.restore();}
function fitTitle(g,text,max,px0,min){let px=px0,lines;
  const wrap=()=>{g.font=FONT(800,px);g.letterSpacing=(-px*.04).toFixed(1)+'px';const ws=String(text).split(' ');lines=[''];for(const w of ws){const t=lines[lines.length-1]?lines[lines.length-1]+' '+w:w;if(g.measureText(t).width>max&&lines[lines.length-1])lines.push(w);else lines[lines.length-1]=t;}};
  for(wrap();(lines.length>2||lines.some(l=>g.measureText(l).width>max))&&px>min;px-=6,wrap());return {lines:lines.slice(0,2),px};}
function pillC(g,text,cx,y,{fill=PAPERC,ink=INKC,px=50}={}){g.font=FONT(800,px);g.letterSpacing='-1px';const w=g.measureText(text).width+96,h=px*2.3;
  g.save();g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=30;g.fillStyle=fill;g.beginPath();g.roundRect?g.roundRect(cx-w/2,y,w,h,h/2):g.rect(cx-w/2,y,w,h);g.fill();g.restore();
  g.fillStyle=ink;g.textAlign='center';g.fillText(text,cx,y+h*.66);g.textAlign='left';}
const toBlob=cv=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('no card')),'image/png'));
const seedOf=s=>[...String(s)].reduce((a,c)=>a*31+c.charCodeAt(0)|0,7);
// the score card: the score is the hero, with your Belter singing above it, then the song
export async function drawCard({score,pct,label,title,artist,color,cta}){
  const {cv,g,W}=await stage916({top:'#140c2a',mid:'#3a1d6b',glow:color||'#ff5d8f',seed:seedOf(title+score)});
  await belterAt(g,W/2,270,504);
  g.textAlign='center';
  // a two-line title moves everything up a little, so the button stays clear of the Stories reply bar
  const t=fitTitle(g,title,W-180,96,52),two=t.lines.length>1;if(two){const t2=fitTitle(g,title,W-180,80,48);t.lines=t2.lines;t.px=t2.px;}const dy=two?-80:0;
  // the number, huge, in a warm gold-to-pink with a glow
  g.font=FONT(800,400);g.letterSpacing='-24px';const num=String(score),nw=g.measureText(num).width;
  g.font=FONT(800,pct?150:96);g.letterSpacing='-4px';const uw=g.measureText(pct?'%':'/100').width,x0=W/2-(nw+uw+14)/2;
  g.textAlign='left';g.save();const gr=g.createLinearGradient(0,880+dy,0,1220+dy);gr.addColorStop(0,GOLD);gr.addColorStop(1,'#ff5d8f');
  g.shadowColor='rgba(255,93,143,.55)';g.shadowBlur=60;g.fillStyle=gr;g.font=FONT(800,400);g.letterSpacing='-24px';g.fillText(num,x0,1200+dy);g.restore();
  g.fillStyle=PAPERC;g.globalAlpha=.9;g.font=FONT(800,pct?150:96);g.letterSpacing='-4px';g.fillText(pct?'%':'/100',x0+nw+14,1200+dy);g.globalAlpha=1;
  g.textAlign='center';g.fillStyle=PAPERC;g.font=FONT(700,50);g.letterSpacing='-1px';g.globalAlpha=.75;g.fillText(label,W/2,1286+dy);g.globalAlpha=1;
  g.font=FONT(800,t.px);g.letterSpacing=(-t.px*.04).toFixed(1)+'px';t.lines.forEach((l,i)=>g.fillText(l,W/2,1392+dy+i*t.px*1.02));
  let y=1392+dy+(t.lines.length-1)*t.px*1.02;
  if(artist){g.font=FONT(700,46);g.letterSpacing='-1px';g.globalAlpha=.72;g.fillText(String(artist).slice(0,36),W/2,y+66);g.globalAlpha=1;y+=66;}
  g.textAlign='left';pillC(g,cta,W/2,Math.min(1530,Math.max(1480,y+44)));
  return toBlob(cv);
}
// the level-up card: your Belter in the spotlight, the new level, one brag (the song that got you there, or your XP)
export async function drawLevelCard(L,brag){
  const {cv,g,W}=await stage916({top:'#120a26',mid:'#4a1f78',glow:'#ff5d8f',seed:seedOf(L.name)});
  g.textAlign='center';g.fillStyle=GOLD;g.font=FONT(800,58);g.letterSpacing='-1px';g.fillText('Level up!',W/2,420);
  await belterAt(g,W/2,430,480);
  g.textAlign='center';g.fillStyle=PAPERC;g.font=FONT(800,66);g.letterSpacing='-2px';g.globalAlpha=.85;g.fillText(`Level ${L.n}`,W/2,1030);g.globalAlpha=1;
  const t=fitTitle(g,L.name,W-150,140,70);g.textAlign='center';
  // the level name gets a gentle version of the score's gold-to-pink: a warm tint and a pink glow
  g.save();const lg=g.createLinearGradient(0,1160-t.px,0,1160+(t.lines.length-1)*t.px);lg.addColorStop(0,'#fff0cf');lg.addColorStop(1,'#ffc9dc');
  g.fillStyle=lg;g.shadowColor='rgba(255,93,143,.6)';g.shadowBlur=56;t.lines.forEach((l,i)=>g.fillText(l,W/2,1160+i*t.px*1.0));g.restore();
  const y=1160+(t.lines.length-1)*t.px;
  const line=brag&&brag.song&&brag.score!=null?`Unlocked with ${brag.score}${brag.unit==='%'?'%':''} on ${String(brag.song).slice(0,26)}`:`${(L.xp||0).toLocaleString()} XP and counting`;
  pillC(g,line,W/2,y+60,{fill:'rgba(255,255,255,.14)',ink:PAPERC,px:40});
  pillC(g,'Sing with me at letsbelt.com',W/2,Math.max(1480,y+200));
  return toBlob(cv);
}
// Share a card and a line of text: as a picture where the phone allows it, otherwise the link, otherwise copied.
export async function shareCard(card,text,url,kind,what='score'){
  track('share_tapped',{what,kind});
  const copy=async()=>{try{await navigator.clipboard.writeText(text+' '+url);toast('Link copied. Paste it to a friend.');}catch(e){toast('Sharing isn’t available in this browser.');}};
  try{
    const file=card?new File([card],'belt-score.png',{type:'image/png'}):null;
    if(file&&navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],text:text+' '+url});return;}
    if(navigator.share){await navigator.share({text,url});return;}
    await copy();
  }catch(e){if(!(e&&e.name==='AbortError'))await copy();}
}
$('shareScore').onclick=()=>{
  if(!S.last)return;const {song,sc}=S.last,score=Math.round(sc.acc*100);
  shareCard(S.last.card,song.own?`I scored ${score}% on ${song.title} on Belt.`:`I scored ${score}% on ${song.title}. Beat me.`,shareLink(),song.own?'file':'built-in');
};
// The numbers: score counts up, then your top note and longest note (or how much you sang).
function paintStats(quiet){
  const {song,sc}=S.last,own=inKeyMode(song),key=sc.key||0,box=$('rstats');
  // how a room full of people would react, in words anyone gets
  const pc=Math.round(sc.acc*100);
  $('rsCrowd').textContent=quiet?'Still waiting':CROWD.find(c=>pc>=c[0])[1];
  // your best line, quoted back to you
  const st=S.last.lineStats||(S.last.lineStats=lineStats()),sungL=st.filter(x=>x.sung),best=sungL.slice().sort((a,b)=>b.pct-a.pct)[0];
  $('rsLineBox').hidden=quiet||!best;
  if(best){const w=best.L.text.trim().replace(/[,.;:]+$/,''),p=Math.round(best.pct*100);
    $('rsLine').textContent='\u201c'+(w.length>60?w.slice(0,59)+'\u2026':w)+'\u201d';
    $('rsLineSub').textContent=p>=95?'Every note, right on':p>=70?`${p}% on pitch. Sing them all like this`:`Your strongest moment, ${p}% on pitch`;}
  box.classList.remove('go');void box.offsetWidth;if(!reduceMotion)box.classList.add('go');
}
// Level up: a 9:16 card with the new level, your Belter and letsbelt.com, through the same share flow as the score
export async function shareLevel(L,brag){
  let card=null;try{card=await drawLevelCard(L,brag);}catch(e){}
  shareCard(card,`I just reached Level ${L.n}, ${L.name}, on Belt. Come sing with me.`,SITE,'level','level');
}
// One burst of confetti in Belt's colors when the results arrive. More for a better take. Never loops.
function confetti(q){
  if(reduceMotion)return;
  const cv=document.createElement('canvas');cv.className='confetti';cv.setAttribute('aria-hidden','true');document.body.appendChild(cv);
  const dpr=Math.min(2,window.devicePixelRatio||1)*zoomOf(),W=innerWidth/zoomOf(),H=innerHeight/zoomOf();cv.width=W*dpr;cv.height=H*dpr;
  const g=cv.getContext('2d');g.scale(dpr,dpr);
  const cols=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0','#fbf9ff'],n=Math.round(70+110*Math.max(0,Math.min(1,q)));
  const ps=[...Array(n)].map((_,i)=>{const side=i%2?1:-1;return {x:W/2+side*W*(.15+Math.random()*.3),y:-20-Math.random()*H*.35,
    vx:(Math.random()-.5)*3.2,vy:2+Math.random()*3.5,r:Math.random()*6.3,vr:(Math.random()-.5)*.25,flip:Math.random()*6.3,vf:.08+Math.random()*.12,
    w:5+Math.random()*4,h:10+Math.random()*8,round:Math.random()<.3,c:cols[i%cols.length]};});
  const t0=performance.now();
  const step=now=>{
    const t=(now-t0)/1000;g.clearRect(0,0,W,H);let alive=0;
    for(const p of ps){
      p.vy=Math.min(p.vy+.09,4.6);p.vx*=.99;p.x+=p.vx+Math.sin(t*2+p.flip)*.6;p.y+=p.vy;p.r+=p.vr;p.flip+=p.vf;
      if(p.y>H+30)continue;alive++;
      g.save();g.translate(p.x,p.y);g.rotate(p.r);g.scale(Math.cos(p.flip),1);g.fillStyle=p.c;g.globalAlpha=Math.max(0,Math.min(1,3.6-t));
      if(p.round){g.beginPath();g.arc(0,0,p.w*.55,0,6.3);g.fill();}
      else{g.beginPath();g.roundRect?g.roundRect(-p.w/2,-p.h/2,p.w,p.h,p.w/2):g.rect(-p.w/2,-p.h/2,p.w,p.h);g.fill();}
      g.restore();
    }
    if(alive&&t<4&&$('result').classList.contains('on'))requestAnimationFrame(step);else cv.remove();
  };
  requestAnimationFrame(step);
}
// You did it: your Belter keeps clapping while you're on this page (still, with reduced motion).
function cheer(on){
  const b=$('cheerMe')._b;if(!b)return;
  const place=(gap,y)=>{if(!b.hl)return;b.hl.setAttribute('cx',(60-gap).toFixed(1));b.hr.setAttribute('cx',(60+gap).toFixed(1));b.hl.setAttribute('cy',y.toFixed(1));b.hr.setAttribute('cy',y.toFixed(1));};
  const token=cheer.t=(cheer.t||0)+1,t0=performance.now();
  if(!on||reduceMotion){place(22,110);poseBelter(b,on?.25:0,on?.3:0,t0);return;}
  const step=now=>{
    if(cheer.t!==token||!$('result').classList.contains('on'))return;
    const e=(now-t0)/1000,p=Math.abs(Math.sin(e*Math.PI*2.1));
    place(8.5+p*16,103-p*3);poseBelter(b,.55+.2*Math.sin(e*1.3),.5,now);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function setCoach(open,remember){
  $('coach').hidden=!open;$('coachBtn').setAttribute('aria-expanded',open);
  if(remember!==false)setCoachPref(open);
  if(!open)return;
  gSel=null;
  renderCards();drawGraph(null);
}
$('coachBtn').onclick=()=>{setCoach(true);$('coach').scrollIntoView({behavior:'smooth',block:'start'});};
$('coachHide').onclick=()=>{setCoach(false);$('coachBtn').focus();$('result').scrollTo({top:0,behavior:reduceMotion?'auto':'smooth'});};

/* Notes from the booth: one thing you did well, one thing to try, one fun fact. Each can replay its moment. */
const NAMES=['C','C\u266f','D','E\u266d','E','F','F\u266f','G','A\u266d','A','B\u266d','B'];
export const noteName=m=>NAMES[((Math.round(m)%12)+12)%12]+(Math.floor(Math.round(m)/12)-1);
function boothNotes(song,sc){
  const per=sc.per.filter(o=>o.frames>=3),key=sc.key||0;
  const lineOf=n=>song.lines.find(L=>n.t>=L.start-.01&&n.t<L.end+.01)||song.lines[0];
  const lines=song.lines.map(L=>{const ps=per.filter(o=>lineOf(o.n)===L);const fr=ps.reduce((a,o)=>a+o.frames,0),vo=ps.reduce((a,o)=>a+o.voiced,0),hi=ps.reduce((a,o)=>a+o.hits,0),ds=ps.reduce((a,o)=>a+o.dsum,0);return {L,fr,vo,hi,hit:vo?hi/vo:0,cov:fr?vo/fr:0,bias:vo?ds/vo:0};}).filter(x=>x.fr>=6);
  const quote=L=>'\u201c'+L.text.trim().replace(/[,.!]+$/,'')+'\u201d';
  const mom=L=>({t0:L.start,t1:L.end});
  const out=[];
  // what you did well
  const longs=inKeyMode(song)?[]:per.filter(o=>o.n.d>=.75&&o.voiced>=6).sort((a,b)=>b.hits/b.voiced-a.hits/a.voiced);
  const bestLine=[...lines].filter(x=>x.cov>.5).sort((a,b)=>b.hit-a.hit)[0];
  if(longs.length&&longs[0].hits/longs[0].voiced>=.8){const o=longs[0];out.push({tag:'Your best bit',c:'#3ddc97',line:'You held that long note like a pro',sub:`${quote(lineOf(o.n))}, ${o.n.d.toFixed(1)} seconds, right on pitch.`,m:{t0:o.n.t-1,t1:o.n.t+o.n.d}});}
  else if(bestLine&&bestLine.hit>=.6)out.push({tag:'Your best bit',c:'#3ddc97',line:`You owned ${quote(bestLine.L)}`,sub:'That line was spot on. Sing the rest like that.',m:mom(bestLine.L)});
  else if(sc.cover>=.8)out.push({tag:'Your best bit',c:'#3ddc97',line:'You never stopped singing',sub:'Commitment is half of karaoke. You had it.',m:null});
  else out.push({tag:'Your best bit',c:'#3ddc97',line:'You showed up and sang',sub:'That\u2019s the hardest part done.',m:null});
  // one thing to try
  const quietLine=[...lines].sort((a,b)=>a.cov-b.cov)[0];
  const worst=[...lines].filter(x=>x.vo>=6).sort((a,b)=>a.hit-b.hit)[0];
  if(quietLine&&quietLine.cov<.45)out.push({tag:'Try next',c:'#ffb020',line:`Big breath before ${quote(quietLine.L)}`,sub:'You went quiet there. Sing it out, even if you\u2019re unsure of it.',m:mom(quietLine.L)});
  else if(worst&&worst.hit<.75){const dir=worst.bias<-.25?'Aim a touch higher':worst.bias>.25?'Relax down a touch':'Listen for the guide';const why=worst.bias<-.25?'You slid a little flat on this line.':worst.bias>.25?'You pushed a little sharp on this line.':'The tune wandered a bit here.';out.push({tag:'Try next',c:'#ffb020',line:`${dir} on ${quote(worst.L)}`,sub:why,m:mom(worst.L)});}
  else if(inKeyMode(song))out.push({tag:'Try next',c:'#ffb020',line:'Go again and lean into the big notes',sub:'You\u2019re in tune. Now push the volume.',m:null});
  else out.push({tag:'Try next',c:'#ffb020',line:song.own?'Turn off the guide vocal':'Turn off the guide melody',sub:'You\u2019ve got this one. See if you can do it on your own.',m:null});
  // fun fact
  const sung=sc.pts.filter(p=>p.ok).map(p=>p.m+key);
  const held=inKeyMode(song)?null:per.filter(o=>o.hits>=4).sort((a,b)=>b.n.d-a.n.d)[0];
  if(key)out.push({tag:'Fun fact',c:'#9b8aff',line:`You sang it ${Math.abs(key)} ${Math.abs(key)===1?'step':'steps'} ${key>0?'higher':'lower'} than the original`,sub:'Your key, your rules. We scored you in it.',m:null});
  else if(sung.length>8){const hi=Math.max(...sung),lo=Math.min(...sung);out.push({tag:'Fun fact',c:'#9b8aff',line:`Your highest note: ${noteName(hi)}`,sub:`You covered ${Math.round(hi-lo)+1} notes, from ${noteName(lo)} up to ${noteName(hi)}.`,m:null});}
  else if(held)out.push({tag:'Fun fact',c:'#9b8aff',line:`Longest note you held: ${held.n.d.toFixed(1)} seconds`,sub:'Lungs of steel.',m:{t0:held.n.t-1,t1:held.n.t+held.n.d}});
  return out;
}
function renderCards(){
  const notes=boothNotes(S.last.song,S.last.sc);S.last.booth=notes;
  $('cards').innerHTML=notes.map((n,i)=>`<div class="card" style="--c:${n.c}"><span class="card-tag">${esc(n.tag)}</span><p class="card-line">${esc(n.line)}</p><p class="card-sub">${esc(n.sub)}</p>${n.m?`<button class="card-hear" data-i="${i}">Hear it</button>`:''}</div>`).join('');
}
$('cards').onclick=e=>{const b=e.target.closest('.card-hear');if(!b)return;const m=S.last.booth[+b.dataset.i].m;playMix(Math.max(0,m.t0-.4),m.t1+.6);};
// Line by line: one bar per line of the song you reached. Taller and greener means more of that line was on pitch.
// Tap a bar to see the words and hear yourself sing it.
let gSel=null;
const lineStats=()=>lineStatsFor(S.last.song,S.last.sc,S.last.until);
const lineCol=x=>!x.sung?'rgba(251,249,255,.16)':x.pct>=.7?'#3ddc97':x.pct>=.4?'#ffb020':'#ff7a59';
function drawGraph(playT){
  const cv=$('graph'),dpr=(window.devicePixelRatio||1)*zoomOf();
  const w=cv.clientWidth,h=cv.clientHeight;if(w<20||h<20)return; // not on screen yet
  cv.width=w*dpr;cv.height=h*dpr;
  const g=cv.getContext('2d');g.scale(dpr,dpr);g.clearRect(0,0,w,h);
  const st=S.last.lineStats||(S.last.lineStats=lineStats()),n=st.length;if(!n)return;
  const gap=n>36?1.5:n>18?3:5,bw=Math.min(34,(w-gap*(n-1))/n),x0=(w-(bw*n+gap*(n-1)))/2,base=h-4,top=8;
  g.fillStyle='rgba(251,249,255,.1)';g.fillRect(0,top,w,1);g.fillRect(0,top+(base-top)/2,w,1);
  let playing=-1;if(playT!=null)playing=st.findIndex(x=>playT>=x.L.start-.3&&playT<=x.L.end+.3);
  st.forEach((x,i)=>{const bh=x.sung?Math.max(8,x.pct*(base-top)):6,X=x0+i*(bw+gap),on=i===gSel||i===playing;
    g.globalAlpha=gSel!=null&&!on&&playing<0?.45:1;g.fillStyle=lineCol(x);g.beginPath();const r=Math.min(6,bw/2);g.roundRect?g.roundRect(X,base-bh,bw,bh,[r,r,2,2]):g.rect(X,base-bh,bw,bh);g.fill();
    if(on){g.globalAlpha=1;g.fillStyle='#fbf9ff';g.beginPath();g.arc(X+bw/2,Math.max(4,base-bh-7),2.5,0,7);g.fill();}});
  g.globalAlpha=1;cv._geo={x0,bw,gap,n};
  const tips=st.filter(x=>x.sung),good=tips.filter(x=>x.pct>=.7).length;
  if(gSel==null)$('graphLine').textContent=tips.length?`${good} of ${st.length} lines on pitch. Tap a bar to hear that line.`:'Sing a line or two and they’ll show up here.';
}
$('graph').onclick=e=>{
  const cv=$('graph'),q=cv._geo,st=S.last&&S.last.lineStats;if(!q||!st)return;
  const x=e.clientX-cv.getBoundingClientRect().left,i=Math.max(0,Math.min(q.n-1,Math.floor((x-q.x0+q.gap/2)/(q.bw+q.gap))));
  gSel=i;const s1=st[i],words=s1.L.text.trim();
  $('graphLine').textContent=`\u201c${words.length>44?words.slice(0,43)+'\u2026':words}\u201d ${s1.sung?Math.round(s1.pct*100)+'% on pitch':'you didn’t sing this one'}`;
  playMix(Math.max(0,s1.L.start-.4),s1.L.end+.6);
};
export function impulse(){
  const sr=ctx.sampleRate,len=Math.floor(sr*1.6),b=ctx.createBuffer(2,len,sr);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3);}
  return b;
}
function setPlayIcon(on){$('playIcon').innerHTML=on?'<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>':'<path d="M8 5v14l11-7z"/>';$('play').setAttribute('aria-label',on?'Pause':'Play your performance');}
function balGains(){const v=+$('bal').value/100,a=v*Math.PI/2;return {music:Math.max(.035,1.15*Math.cos(a)),voice:Math.max(.05,2*Math.sin(a))};}
export function stopMix(){
  stopTail();
  if(!S.mix)return;
  try{S.mix.b.stop();S.mix.v.stop();}catch(e){}
  S.mix=null;setPlayIcon(false);if(S.last&&!$('coach').hidden)drawGraph(null);
}
// One-tap voice sounds. Each preset sets filter gains and effect sends on one shared chain,
// so switching while it plays is instant.
const FX={
  natural:{hp:60,lp:20000,low:0,pres:0,air:0,thr:0,short:0,long:0,echo:0},
  studio:{hp:110,lp:20000,low:-2,pres:4,air:3,thr:-24,short:.2,long:0,echo:0},
  radio:{hp:380,lp:3300,low:-6,pres:7,air:0,thr:-30,short:.04,long:0,echo:0}
};
// Rooms change where the whole performance happens, music and voice together.
// wet/dry: how much of the room you hear; lp: muffles the speakers; rate: the empty mall plays it slowed;
// clap: a crowd at the end of the song (people, seconds).
const ROOMS={
  bedroom:{name:'Bedroom',ir:null,wet:0,dry:1,lp:20000,rate:1},
  shower:{name:'Shower',ir:[1.6,2.6,9000,.006],wet:.55,dry:.85,lp:20000,rate:1},
  bar:{name:'Karaoke bar',ir:[.9,3.2,3200,.012],wet:.38,dry:.9,lp:6500,rate:1,clap:[14,3.4]},
  mall:{name:'Empty mall',ir:[5.2,1.7,4200,.03],wet:.85,dry:.45,lp:2400,rate:.9},
  arena:{name:'Arena',ir:[3.6,2,5200,.06],wet:.6,dry:.75,lp:20000,rate:1,clap:[70,5.5]}
};
let fxName=FX[pref('voiceFx','studio')]?pref('voiceFx','studio'):'studio',roomName=ROOMS[pref('room','bedroom')]?pref('room','bedroom'):'bedroom',IR=null;
const roomIR={};
// A room's echo: decaying noise, darker as it fades (lp), after a short gap before the first reflections (pre).
function roomImpulse(key){
  if(roomIR[key])return roomIR[key];
  const [sec,decay,lp,pre]=ROOMS[key].ir,sr=ctx.sampleRate,len=Math.floor(sr*(sec+pre)),b=ctx.createBuffer(2,len,sr),p0=Math.floor(pre*sr);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);let y=0;for(let i=p0;i<len;i++){const k=(i-p0)/(len-p0),a=Math.exp(-2*Math.PI*lp*(1-.6*k)/sr);y=(1-a)*(Math.random()*2-1)+a*y;d[i]=y*Math.pow(1-k,decay)*3;}}
  return roomIR[key]=b;
}
// Applause: lots of short, bright noise bursts, building up then fading out.
const clapBufs={};
function applause(key){
  if(clapBufs[key])return clapBufs[key];
  const [people,sec]=ROOMS[key].clap,sr=ctx.sampleRate,len=Math.floor(sr*sec),b=ctx.createBuffer(2,len,sr);
  for(let c=0;c<2;c++){const d=b.getChannelData(c);
    for(let p=0;p<people/2;p++){const rate=3.2+Math.random()*2.4,f=900+Math.random()*1800,a=Math.exp(-2*Math.PI*f/sr),loud=.5+Math.random()*.5;
      let t=Math.random()*.35;
      while(t<sec-.05){const env=Math.min(1,t/.5)*Math.min(1,Math.pow((sec-t)/(sec*.55),1.6)),st=Math.floor(t*sr),n=Math.floor(.03*sr);let y=0;
        for(let i=0;i<n&&st+i<len;i++){y=(1-a)*(Math.random()*2-1)+a*y;const x=Math.random()*2-1;d[st+i]+=(x-y)*Math.exp(-i/(sr*.007))*loud*env*.5/Math.sqrt(people/14);}
        t+=1/rate*(.85+Math.random()*.3);}
    }}
  return clapBufs[key]=b;
}
let tail=null;
function stopTail(){if(tail){try{tail.stop();}catch(e){}tail=null;}}
function impulseLen(sec,decay){const sr=ctx.sampleRate,len=Math.floor(sr*sec),b=ctx.createBuffer(2,len,sr);for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,decay);}return b;}
function applyFx(m,instant){
  const f=FX[fxName],now=ctx.currentTime,set=(p,v)=>instant?p.setValueAtTime(v,now):p.setTargetAtTime(v,now,.04);
  set(m.hp.frequency,f.hp);set(m.lp.frequency,f.lp);set(m.low.gain,f.low);set(m.pres.gain,f.pres);set(m.air.gain,f.air);
  set(m.comp.threshold,f.thr);set(m.comp.ratio,f.thr?4:1);
  set(m.sShort.gain,f.short);set(m.sLong.gain,f.long);set(m.sEcho.gain,f.echo);
}
function playMix(from,until){
  ensureCtx();stopMix();
  const {song,voice}=S.last;
  if(!IR)IR={short:impulseLen(1.2,3),long:impulseLen(3.2,2.2)};
  // an even level: quiet takes come up, loud ones come down, so the voice sits the same against the music every time
  if(S.last.lvl==null){let pk=0;for(let i=0;i<voice.length;i+=2){const x=Math.abs(voice[i]);if(x>pk)pk=x;}S.last.lvl=pk>1e-4?Math.min(4,.7/pk):1;}
  const vb=ctx.createBuffer(1,voice.length,ctx.sampleRate),vd=vb.getChannelData(0),lvl=S.last.lvl;for(let i=0;i<voice.length;i++)vd[i]=voice[i]*lvl;
  const b=ctx.createBufferSource();b.buffer=S.tracks.back;
  const v=ctx.createBufferSource();v.buffer=vb;
  const gb=ctx.createGain(),gv=ctx.createGain(),{music,voice:vg}=balGains();gb.gain.value=music;gv.gain.value=vg;
  const bq=(type,f,q)=>{const n=ctx.createBiquadFilter();n.type=type;n.frequency.value=f;if(q)n.Q.value=q;return n;};
  const hp=bq('highpass',90),lp=bq('lowpass',20000,.7),low=bq('lowshelf',250),pres=bq('peaking',3200,.9),air=bq('highshelf',10000);
  const comp=ctx.createDynamicsCompressor();comp.knee.value=12;
  const rvS=ctx.createConvolver();rvS.buffer=IR.short;const rvL=ctx.createConvolver();rvL.buffer=IR.long;
  const sShort=ctx.createGain(),sLong=ctx.createGain(),sEcho=ctx.createGain();
  const dl=ctx.createDelay(1);dl.delayTime.value=.28;const fb=ctx.createGain();fb.gain.value=.3;
  // everything plays into the room: music, voice and the voice's own effects
  const R=ROOMS[roomName],room=ctx.createGain(),muff=bq('lowpass',R.lp,.7),rDry=ctx.createGain(),rWet=ctx.createGain();
  // a limiter at the very end: music, voice and reverb together can add up past full volume, and that clips (crackles)
  const lim=ctx.createDynamicsCompressor();lim.threshold.value=-4;lim.knee.value=2;lim.ratio.value=20;lim.attack.value=.002;lim.release.value=.12;lim.connect(ctx.destination);
  rDry.gain.value=R.dry;rWet.gain.value=R.wet;room.connect(muff);muff.connect(rDry);rDry.connect(lim);
  if(R.ir){const cv=ctx.createConvolver();cv.buffer=roomImpulse(roomName);muff.connect(cv);cv.connect(rWet);rWet.connect(lim);}
  b.connect(gb);gb.connect(room);
  v.connect(hp);hp.connect(lp);lp.connect(low);low.connect(pres);pres.connect(air);air.connect(comp);comp.connect(gv);gv.connect(room);
  gv.connect(sShort);sShort.connect(rvS);rvS.connect(room);
  gv.connect(sLong);sLong.connect(rvL);rvL.connect(room);
  gv.connect(sEcho);sEcho.connect(dl);dl.connect(fb);fb.connect(dl);dl.connect(room);
  const rate=R.rate;b.playbackRate.value=rate;v.playbackRate.value=rate;
  const off=from!=null?from:Math.max(0,song.firstT-(song.own?2:song.spb*1.5)),at=ctx.currentTime+.08,end=until!=null?until:Math.min(song.own?song.endT:song.lastEnd+.8,S.last.until!=null?S.last.until+.8:1e9);
  b.start(at,off);v.start(at,off);
  S.mix={b,v,gb,gv,at,off,song,hp,lp,low,pres,air,comp,sShort,sLong,sEcho,room};applyFx(S.mix,true);setPlayIcon(true);
  // a crowd that claps when the whole song ends (not for the short "Hear it" clips)
  const whole=until==null;
  if(whole&&R.clap){const c=ctx.createBufferSource();c.buffer=applause(roomName);const cg=ctx.createGain();cg.gain.value=roomName==='arena'?.9:.7;c.connect(cg);cg.connect(room);c.start(at+(end-off)/rate-.15);tail=c;}
  b.onended=()=>{if(S.mix&&S.mix.b===b)endMix();};
  const tick=()=>{if(!S.mix||S.mix.b!==b)return;const t=(ctx.currentTime-(ctx.outputLatency||0)-at)*rate+off;if(!$('coach').hidden)drawGraph(t);if(t>end){endMix();return;}requestAnimationFrame(tick);};
  requestAnimationFrame(tick);
}
// the song finished on its own: stop the music but let the crowd's applause ring out
function endMix(){const t=tail;tail=null;stopMix();tail=t;}
function paintSound(){
  document.querySelectorAll('#fxVoice button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.fx===fxName));
  document.querySelectorAll('#fxRoom button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.room===roomName));
}
paintSound();
document.querySelectorAll('#fxVoice button').forEach(bt=>bt.onclick=()=>{
  fxName=bt.dataset.fx;setPref('voiceFx',fxName);paintSound();
  if(S.mix)applyFx(S.mix,false);else playMix();
});
// a new room rebuilds the sound, so playback restarts from where you were
document.querySelectorAll('#fxRoom button').forEach(bt=>bt.onclick=()=>{
  roomName=bt.dataset.room;setPref('room',roomName);paintSound();
  if(S.mix){const t=Math.max(S.mix.off,(ctx.currentTime-S.mix.at)*(S.mix.b.playbackRate.value)+S.mix.off);playMix(t);}else playMix();
});

$('play').onclick=()=>S.mix?stopMix():playMix();
$('bal').oninput=()=>{if(!S.mix)return;const {music,voice}=balGains();S.mix.gb.gain.setTargetAtTime(music,ctx.currentTime,.05);S.mix.gv.gain.setTargetAtTime(voice,ctx.currentTime,.05);};
$('again').onclick=async()=>{stopMix();ensureCtx();S.current=S.last.song;S.tracks=await tracksFor(S.current);const ok=await stageMic(getMic,micReport,!$('monitor').checked);S.demo=!ok;readySong();};
$('another').onclick=$('resBack').onclick=()=>{stopMix();openPicker();}; // openPicker, not show: you may have come from a ticket on your profile, before the list was ever drawn
window.addEventListener('resize',()=>{if(S.last&&$('result').classList.contains('on')&&!$('coach').hidden)drawGraph(null);});

