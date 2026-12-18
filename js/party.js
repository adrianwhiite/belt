// Party: sing together from anywhere, each on your own phone.
//
// One person hosts and gets a code. Everyone who joins with the code (and the password, if the host set one)
// shares a live room. You take turns: the singer's phone plays the song and listens to them as usual, and
// sends the room a few numbers a second (how loud, the score so far, the line they're on). Nobody's voice
// leaves their phone. The host's phone keeps the party's state (who's in, whose turn, the points) and
// repeats it to the room every few seconds; nothing is stored on a server.
import {S} from './state.js';
import {$,esc,pref,setPref} from './util.js';
import {show} from './audio.js';
import {CATALOG,buildBelter,myGenre,openPicker,poseBelter} from './picker.js';
import {rotateFacts} from './facts.js';
import {pinsAfterSong} from './stage.js';
import {toast} from './account.js';
import {crowdFor} from './profile.js';
import {MODES,renderModes} from './modes.js';
import {qrSVG} from './qr.js';
import {openTVSheet} from './tv.js';

const LETTERS='ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L or O (and no digits), so codes are easy to read aloud and type
const MAX=8,CHEERS=['Yes!','Encore!','Sing it!','Wow'];
const myId=()=>{let v=null;try{v=sessionStorage.getItem('belt.pid');if(!v){v=Math.random().toString(36).slice(2,10);sessionStorage.setItem('belt.pid',v);}}catch(e){v=v||Math.random().toString(36).slice(2,10);}return v;};
const me={id:myId()};
let P=null;          // {role:'host'|'guest',code,st} once you're in a party
let form={tab:'host',name:'',code:'',pw:'',err:'',busy:false};
let ch=null,beat=0,sig='',seen={},banned=new Set(),lastState=0,live={loud:0,score:0,line:''},sentPick=false,advT=0;

const cleanName=s=>String(s||'').replace(/[^\p{L}\p{N} .'\-]/gu,'').trim().slice(0,14);
const defaultName=()=>cleanName(pref('pname','')||(S.user&&S.user.user_metadata&&(S.user.user_metadata.full_name||'').split(' ')[0])||'');
async function topicFor(code,pw){
  if(!pw)return 'party-'+code;
  const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code+':'+pw));
  return 'party-'+code+'-'+[...new Uint8Array(h)].slice(0,8).map(b=>b.toString(16).padStart(2,'0')).join('');
}

/* ---------- The room ---------- */
function connect(topic){return new Promise((res,rej)=>{
  if(!S.sb||!S.sb.channel)return rej(new Error('offline'));
  ch=S.sb.channel(topic,{config:{broadcast:{self:false}}});
  ch.on('broadcast',{event:'m'},e=>{try{receive(e.payload);}catch(err){console.warn('belt: party',err);}});
  const to=setTimeout(()=>rej(new Error('timeout')),8000);
  ch.subscribe(s=>{if(s==='SUBSCRIBED'){clearTimeout(to);res();}else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'){clearTimeout(to);rej(new Error(s));}});
});}
function disconnect(){clearInterval(beat);clearTimeout(advT);if(ch){try{S.sb.removeChannel(ch);}catch(e){}ch=null;}}
// Say something to the room. The host also acts on its own messages, since the room doesn't echo them back.
function emit(m){m.from=me.id;if(ch)ch.send({type:'broadcast',event:'m',payload:m});if(P&&P.role==='host')hostHandle(m);}
function receive(m){
  if(!P||!m||m.from===me.id)return;
  if(P.role==='host')hostHandle(m);
  else if(m.t==='state'){if(m.st.players[me.id]){P.st=m.st;lastState=Date.now();render();}else if(P.st)leave('You’re no longer in this party.');}
  else if(m.t==='no'&&m.to===me.id&&!P.st){const why={locked:'That party is locked.',full:'That party is full.',started:'That party has already started.'}[m.why]||'Couldn’t join that party.';leave();form.err=why;render();}
  if(m.t==='live'&&P.st&&m.from===singerId()){live=m;paintLive();}
  if(m.t==='cheer')showCheer(m);
}

/* ---------- Host: keeps the party's state ---------- */
const singerId=()=>P&&P.st&&P.st.order[P.st.turn];
const push=()=>{if(ch)ch.send({type:'broadcast',event:'m',payload:{t:'state',st:P.st,from:me.id}});render();};
function hostHandle(m){
  const st=P.st,pl=st.players[m.from];seen[m.from]=Date.now();
  if(m.t==='join'){
    if(pl){pl.name=m.name;pl.av=m.av;pl.away=false;return push();}
    const why=banned.has(m.from)||st.locked?'locked':st.phase!=='lobby'?'started':st.order.length>=MAX?'full':'';
    if(why)return ch.send({type:'broadcast',event:'m',payload:{t:'no',to:m.from,why,from:me.id}});
    st.players[m.from]={name:m.name,av:m.av,pts:0};st.order.push(m.from);return push();
  }
  if(!pl)return;
  if(pl.away){pl.away=false;push();}
  if(m.t==='bye'){if(st.phase==='lobby'){delete st.players[m.from];st.order=st.order.filter(x=>x!==m.from);}else{pl.away=true;if(m.from===singerId()&&(st.phase==='pick'||st.phase==='sing'))return advance();}return push();}
  // a YouTube song has no melody to score, so the room scores it: every cheer counts (up to 5 from each person)
  if(m.t==='cheer'&&st.phase==='sing'&&st.now&&st.now.yt&&m.from!==singerId()){st.cheers=st.cheers||{};st.cheers[m.from]=Math.min(5,(st.cheers[m.from]||0)+1);return push();}
  if(m.from!==singerId())return;
  if(m.t==='pick'&&st.phase==='pick'){st.phase='sing';st.cheers={};st.now={song:String(m.song).slice(0,60),artist:String(m.artist||'').slice(0,60),yt:!!m.yt};push();}
  if(m.t==='done'&&(st.phase==='pick'||st.phase==='sing')){
    const cheers=Object.values(st.cheers||{}).reduce((a,n)=>a+n,0);
    // YouTube turns: the sing-along score, plus up to 15 bonus points from the room's cheers
    const pts=m.yt?Math.min(100,Math.max(0,Math.round(+m.score||0))+Math.min(15,cheers*3)):Math.max(0,Math.min(100,Math.round(m.pts)||0));pl.pts+=pts;
    st.phase='result';st.last={id:m.from,song:String(m.song).slice(0,60),pts,score:Math.max(0,Math.min(100,Math.round(m.score)||0)),cheers:m.yt?cheers:null};st.cheers={};st.now=null;push();
    clearTimeout(advT);advT=setTimeout(advance,6500);
  }
}
function advance(){
  clearTimeout(advT);const st=P.st;let i=st.turn;
  for(;;){i++;if(i>=st.order.length){i=0;st.round++;}
    if(st.round>st.rounds){st.phase='final';st.now=null;return push();}
    if(!st.players[st.order[i]].away)break;}
  st.turn=i;st.phase='pick';st.now=null;st.cheers={};push();
}
function hostTick(){
  const st=P.st,now=Date.now();
  for(const id of st.order)if(id!==me.id){const away=now-(seen[id]||0)>12000;if(away!==!!st.players[id].away)st.players[id].away=away;}
  if((st.phase==='pick'||st.phase==='sing')&&st.players[singerId()].away)return advance();
  push();
}
function startGame(){const st=P.st;if(st.order.length<2)return;for(const id of st.order)st.players[id].pts=0;st.round=1;st.turn=0;st.phase='pick';st.now=null;st.last=null;st.locked=true;push();}

/* ---------- Getting in and out ---------- */
async function host(){
  const name=cleanName(form.name);if(!name){form.err='Add your name first.';return render();}
  form.busy=true;form.err='';render();setPref('pname',name);
  const code=Array.from({length:6},()=>LETTERS[Math.floor(Math.random()*LETTERS.length)]).join('');
  try{await connect(await topicFor(code,form.pw.trim()));}catch(e){form.busy=false;form.err='Couldn’t open a party. Check your connection and try again.';disconnect();return render();}
  form.busy=false;seen={};banned=new Set();
  P={role:'host',code,hasPw:!!form.pw.trim(),st:{phase:'lobby',rounds:2,round:1,turn:0,order:[me.id],players:{[me.id]:{name,av:myGenre(),pts:0,host:true}},locked:false,now:null,last:null}};
  S.mode='party';beat=setInterval(hostTick,3000);render();
}
async function join(){
  const name=cleanName(form.name),code=form.code.toUpperCase().replace(/[^A-Z]/g,'').slice(0,6);
  if(!name){form.err='Add your name first.';return render();}
  if(code.length!==6){form.err='Party codes are 6 letters.';return render();}
  form.busy=true;form.err='';render();setPref('pname',name);
  try{await connect(await topicFor(code,form.pw.trim()));}catch(e){form.busy=false;form.err='Couldn’t reach the party. Check your connection and try again.';disconnect();return render();}
  P={role:'guest',code,st:null};S.mode='party';lastState=Date.now();
  const hello=()=>emit({t:P.st?'hi':'join',name,av:myGenre()});hello();beat=setInterval(()=>{hello();render();},4000);
  setTimeout(()=>{if(P&&P.role==='guest'&&!P.st){leave();form.err='Couldn’t find that party. Check the code'+(form.pw?' and password':'')+', and that the host has it open.';render();}},7000);
}
function leave(msg){
  if(P&&ch)emit({t:'bye'});disconnect();P=null;sig='';form.busy=false;S.mode='karaoke';
  if(msg)toast(msg);render();
}
export function partyBack(){
  if(P&&P.st&&P.st.phase!=='final'&&P.st.phase!=='lobby'){toast(P.role==='host'?'Leaving ends the party for everyone.':'Leave the party?',{label:'Leave',ms:5000,fn:()=>{leave();show('home');}});return;}
  if(P)leave();S.mode='karaoke';show('home');
}

/* ---------- Your turn: tell the room what's happening on your stage ---------- */
const mine=()=>P&&P.st&&singerId()===me.id&&(P.st.phase==='pick'||P.st.phase==='sing');
setInterval(()=>{
  if(!mine()){sentPick=false;return;}
  const r=S.run;if(!r||r.yt||!$('sing').classList.contains('on'))return;
  if(!sentPick){sentPick=true;const c=CATALOG.find(x=>x.song===r.song);emit({t:'pick',song:r.song.title,artist:(c&&c.artist)||''});}
  let n=0,ok=0;for(const p of r.trail)if(p.m!=null){n++;if(p.ok)ok++;}
  emit({t:'live',loud:Math.min(1,(r.lvl||0)*12+(r.lastM!=null?.25:0)),score:n?Math.round(ok/n*100):0,line:(r.spans&&r.spans[0]?r.spans[0].parentNode.textContent:'').replace(/\s+/g,' ').trim().slice(0,80)});
},300);
const levelOf=s=>{const r=(s.maxM||0)-(s.minM||0);return r<=7?1:r<=9?2:r<=12?3:r<=15?4:5;};
// Party points out of 100: mostly pitch, plus singing the whole thing, plus a little for a harder song.
export const partyPoints=(song,sc)=>Math.round(60*sc.acc+25*Math.min(1,sc.cover/.7)+15*(levelOf(song)-1)/4);
function onResult(last){
  if(!mine())return false;
  const quiet=last.sc.cover<.15;emit({t:'done',song:last.song.title,pts:quiet?0:partyPoints(last.song,last.sc),score:Math.round(last.sc.acc*100)});
  show('party');render();return true;
}

/* ---------- What you see ---------- */
// A lit stage: dim in the lobby, brighter while someone sings, fullest on the winner. The code is a ticket with a
// scan-to-join QR, the lineup is numbered, "Up next" shows who's coming, and the scoreboard ranks everyone with a bar.
const BRANDC=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const tint=s=>BRANDC[[...String(s||'')].reduce((a,c)=>a+c.charCodeAt(0),0)%BRANDC.length];
const head=(av,cls='mini')=>`<span class="${cls}"><svg class="belter" data-genre="${esc(av)}" data-bust="head" viewBox="4 -2 112 112"></svg></span>`;
const bust=av=>`<span class="av"><svg class="belter" id="pSinger" data-genre="${esc(av)}" viewBox="0 -4 120 140"></svg></span>`;
const CROWN='<svg class="p-crown" viewBox="0 0 24 16" aria-hidden="true"><path d="M2 14 1 3l6 5 5-7 5 7 6-5-1 11z" fill="#ffd27a" stroke="#1d1631" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const TV_ICON='<svg viewBox="0 0 48 40" aria-hidden="true"><rect x="3" y="4" width="42" height="27" rx="5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M17 37h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><g fill="currentColor"><rect x="12" y="17" width="4" height="9" rx="2"/><rect x="19" y="12" width="4" height="14" rx="2"/><rect x="26" y="15" width="4" height="11" rx="2"/><rect x="33" y="19" width="4" height="7" rx="2"/></g></svg>';
// the lineup in the lobby: numbered, the host marked, the host can remove someone
function lineup(st){
  return `<ol class="p-lineup">${st.order.map((id,i)=>{const p=st.players[id];return `<li class="p-row${p.away?' away':''}"><span class="p-n">${i+1}</span>${head(p.av)}<b>${esc(p.name)}${id===me.id?' <span class="p-you">you</span>':''}</b>
    ${p.away?'<small>Away</small>':p.host?'<small class="p-host">Host</small>':''}${P.role==='host'&&id!==me.id?`<button data-kick="${id}" aria-label="Remove ${esc(p.name)}">×</button>`:''}</li>`;}).join('')}</ol>`;
}
// the scoreboard: ranked, the leader crowned, each score with a bar
function board(st){
  const ids=[...st.order].sort((a,b)=>st.players[b].pts-st.players[a].pts),top=Math.max(1,st.players[ids[0]].pts);
  return `<ol class="p-board">${ids.map((id,i)=>{const p=st.players[id],lead=st.players[ids[0]].pts>0&&p.pts===st.players[ids[0]].pts;
    return `<li class="p-row${p.away?' away':''}${lead?' lead':''}"><span class="p-n">${i+1}</span><span class="p-av">${head(p.av)}${lead?CROWN:''}</span>
      <span class="p-who"><b>${esc(p.name)}${id===me.id?' <span class="p-you">you</span>':''}</b><i class="p-bar"><i style="width:${(p.pts/top*100).toFixed(0)}%;--c:${tint(p.name)}"></i></i></span><em>${p.pts}</em></li>`;}).join('')}</ol>`;
}
// who sings after the current singer (skipping anyone away), up to three, as long as the party lasts
function upNext(st,k=3){
  const out=[];let i=st.turn,r=st.round;
  for(let n=0;n<st.order.length*3&&out.length<k;n++){i++;if(i>=st.order.length){i=0;r++;}if(r>st.rounds)break;const id=st.order[i];if(!st.players[id].away&&!(id===singerId()&&st.phase!=='result'))out.push(id);}
  return out;
}
function nextStrip(st){
  const ids=upNext(st);if(!ids.length)return '<div class="p-next"><small>Up next</small><span class="p-last">Last song of the party</span></div>';
  return `<div class="p-next"><small>Up next</small><div class="p-q">${ids.map((id,i)=>{const p=st.players[id];return `<span class="p-qi${i===0?' first':''}">${head(p.av)}<b>${esc(id===me.id?'You':p.name)}</b></span>`;}).join('')}</div></div>`;
}
const sec=(t,extra,body)=>`<section class="p-sec"><h4>${t}${extra?`<span>${extra}</span>`:''}</h4>${body}</section>`;
function view(){
  if(!P){const f=form,hosting=f.tab==='host';return `<div class="p-hero intro"><div class="p-spot" aria-hidden="true"></div><p class="lede">Sing together from anywhere. Everyone joins on their own phone and you take turns.</p></div>
    <div class="p-tabs"><button data-tab="host" aria-pressed="${hosting}">Host</button><button data-tab="join" aria-pressed="${!hosting}">Join</button></div>
    <label class="p-field">Your name<input id="pName" maxlength="14" autocomplete="given-name" value="${esc(f.name)}" placeholder="What should we call you?"></label>
    ${hosting?'':`<label class="p-field">Party code<input id="pCode" maxlength="6" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(f.code)}" placeholder="6 letters"></label>`}
    <label class="p-field">${hosting?'Room password (optional)':'Password, if the host set one'}<input id="pPw" maxlength="24" autocomplete="off" value="${esc(f.pw)}" placeholder="${hosting?'Leave empty for none':''}"></label>
    ${f.err?`<p class="p-err" role="alert">${esc(f.err)}</p>`:''}
    <button class="btn p-go" id="pGo"${f.busy?' disabled':''}>${f.busy?'Connecting…':hosting?'Host a party':'Join the party'}</button>
    ${S.sb&&S.sb.channel?'':'<p class="p-note">Party needs a connection. Check that you’re online and reload.</p>'}`;}
  const st=P.st;if(!st)return `<div class="p-hero intro"><div class="p-spot" aria-hidden="true"></div><h2>Joining ${esc(P.code)}</h2><p class="lede">Looking for the party…</p></div>`;
  const sid=singerId(),sp=st.players[sid],isHost=P.role==='host',hostName=(Object.values(st.players).find(p=>p.host)||{}).name||'the host';
  const lost=!isHost&&Date.now()-lastState>12000?`<p class="p-err" role="alert">Lost touch with ${esc(hostName)}. Waiting for them to come back…</p>`:'';
  const round=`Round ${Math.min(st.round,st.rounds)} of ${st.rounds}`;
  if(st.phase==='lobby'){const join=`${location.origin}/?party=${P.code}`;
    return `<div class="p-ticket"><div class="p-spot" aria-hidden="true"></div>
        <div class="p-tk-l"><small>Party code</small><b>${esc(P.code)}</b>${P.hasPw?'<span class="p-chip">Password on</span>':''}</div>
        <div class="p-qr" role="img" aria-label="QR code to join party ${esc(P.code)}">${qrSVG(join)}<small>Scan to join</small></div></div>
      <div class="p-send"><span class="ps-t"><small>Text this to friends</small><b>${esc(join.replace(/^https?:\/\//,''))}</b></span>
        <button class="ps-b" id="pCopy">Copy</button>${navigator.share?'<button class="ps-b ps-share" id="pShare">Share</button>':''}</div>
      ${sec('Lineup',`${st.order.length} of ${MAX}`,lineup(st))}
      <p class="p-how">Everyone sings one song per round, in this order. The host’s phone keeps score.</p>
      ${isHost?`<div class="p-opts"><span>Rounds</span><span class="p-seg">${[1,2,3].map(n=>`<button data-rounds="${n}" aria-pressed="${st.rounds===n}">${n}</button>`).join('')}</span></div>
        <div class="p-opts"><span>Lock the room</span><span class="p-seg"><button data-lock="0" aria-pressed="${!st.locked}">Open</button><button data-lock="1" aria-pressed="${!!st.locked}">Locked</button></span></div>`:''}
      <button class="p-tv" id="pTV">${TV_ICON}<span><b>Put the party on the big screen</b><small>Everyone sees who’s singing, the words and the scores.</small></span><i aria-hidden="true">›</i></button>
      ${isHost?`<button class="btn p-go" id="pStart"${st.order.length<2?' disabled':''}>${st.order.length<2?'Waiting for friends…':'Start the party'}</button>
`
       :`<p class="p-note">Waiting for ${esc(hostName)} to start the party.</p>`}<div class="trivia dark" id="pTrivia" aria-live="polite" hidden></div>${lost}`;}
  if(st.phase==='final'){const ids=[...st.order].sort((a,b)=>st.players[b].pts-st.players[a].pts),w=st.players[ids[0]],tie=ids[1]&&st.players[ids[1]].pts===w.pts;
    if(ids[0]===me.id&&!tie&&w.pts>0&&!P.won){P.won=true;setPref('partyWins',String(+pref('partyWins','0')+1));setTimeout(()=>pinsAfterSong(),300);}
    return `<div class="p-stage win"><div class="p-spot" aria-hidden="true"></div><div class="p-burst" aria-hidden="true">${BRANDC.map(c=>`<i style="--c:${c}"></i>`).join('')}</div>
        ${tie?'':CROWN}${bust(w.av)}<small class="p-kick">${tie?'What a finish':'Winner'}</small><h3>${tie?'It’s a tie at the top':esc(w.name)+' wins the party'}</h3><p class="p-pts"><b>${w.pts}</b> points</p></div>
      ${sec('Final scores','',board(st))}
      ${isHost?'<button class="btn p-go" id="pAgain">Play again</button>':`<p class="p-note">${esc(hostName)} can start another round.</p>`}<button class="p-link" id="pLeave">Leave the party</button>`;}
  if(st.phase==='result'&&st.last){const lp=st.players[st.last.id]||{name:'',av:'vex'};
    return `<div class="p-stage done" style="--song:${tint(lp.name)}"><div class="p-spot" aria-hidden="true"></div>${bust(lp.av)}<small class="p-kick">${esc(st.last.song)}</small><h3>${esc(lp.name)}</h3>
        <p class="p-pts"><b>+${st.last.pts}</b> points</p><p class="p-sub">${esc(crowdFor(st.last.score))}${st.last.cheers!=null?` · ${st.last.cheers} ${st.last.cheers===1?'cheer':'cheers'}`:''}</p></div>
      ${nextStrip(st)}${sec('Scoreboard',round,board(st))}`;}
  if(sid===me.id)return `<div class="p-stage me" style="--song:${tint(sp.name)}"><div class="p-spot" aria-hidden="true"></div>${bust(sp.av)}<small class="p-kick">You’re up</small><h3>${esc(sp.name)}, take the stage</h3><p class="p-sub">${st.phase==='sing'?'Your song is waiting.':'Pick any song. Everyone’s watching.'}</p><button class="btn p-go" id="pSing">${st.phase==='sing'?'Back to your song':'Pick your song'}</button></div>
    ${nextStrip(st)}${sec('Scoreboard',round,board(st))}${lost}`;
  const singing=st.phase==='sing';
  return `<div class="p-stage${singing?' live':''}" style="--song:${tint(sp.name)}"><div class="p-spot" aria-hidden="true"></div>${bust(sp.av)}
      <small class="p-kick">${singing?'Now singing':'Picking a song'}</small><h3>${esc(sp.name)}</h3>${singing?`<p class="p-song">${esc(st.now.song)}${st.now.artist?` <span>${esc(st.now.artist)}</span>`:''}</p>`:'<p class="p-sub">Get ready to cheer.</p>'}
      ${singing?(st.now.yt?`<p class="p-line">Singing along to YouTube. Cheers add bonus points.</p><div class="p-score" id="pScore" aria-label="Cheers so far">${cheerCount(st)} ${cheerCount(st)===1?'cheer':'cheers'}</div>`:`<p class="p-line" id="pLine" aria-live="off"></p><div class="p-score" id="pScore" aria-label="Score so far">0%</div>`):''}</div>
    <div class="p-cheers">${CHEERS.map((c,i)=>`<button data-cheer="${i}" style="--c:${BRANDC[i]}">${c}</button>`).join('')}</div>
    ${nextStrip(st)}${singing?'<div class="trivia dark" id="pTrivia" aria-live="polite" hidden></div>':''}
    ${sec('Scoreboard',round,board(st))}
    ${isHost?`<button class="p-link" id="pSkip">Skip ${esc(sp.name)}’s turn</button>`:''}${lost}`;
}
function render(){
  const body=$('partyBody');if(!body)return;
  if(!P&&!form.name)form.name=defaultName();
  const st=P&&P.st,html=view();
  $('party').dataset.phase=!P?'intro':!st?'intro':st.phase==='pick'||st.phase==='sing'?(singerId()===me.id?'me':'sing'):st.phase; // the lights follow the party
  if(st&&st.phase!=='final'&&P.won)P.won=false;
  $('partyRound').textContent='';
  $('partyBackLabel').textContent=P?'Leave':'Home';$('partyBack').closest('.prof-top').style.display=P?'':'none'; // the Party tab already has its own title and the tab bar; the back link is only for leaving a party
  if(html===sig)return;sig=html;
  const act=document.activeElement,fid=act&&body.contains(act)?act.id:'',pos=fid&&act.selectionStart;
  body.innerHTML=html;body.querySelectorAll('svg.belter').forEach(buildBelter);
  if(fid&&$(fid)){$(fid).focus();try{$(fid).setSelectionRange(pos,pos);}catch(e){}}
  if(st&&st.phase==='sing')paintLive();
  // something to talk about while you wait: facts about the song being sung, or singing tips in the lobby
  if(triviaStop)triviaStop();triviaStop=null;
  if($('pTrivia'))triviaStop=rotateFacts($('pTrivia'),st.phase==='sing'&&st.now?st.now.song:'',st.phase==='sing'&&st.now?st.now.artist:'',{every:8000,keep:()=>$('party').classList.contains('on')});
}
let triviaStop=null;
const cheerCount=st=>Object.values(st.cheers||{}).reduce((a,n)=>a+n,0);
function paintLive(){const l=$('pLine'),s=$('pScore');if(l)l.textContent=live.line||'';if(s&&!(P&&P.st&&P.st.now&&P.st.now.yt))s.textContent=(live.score||0)+'%';}
function showCheer(m){const p=P&&P.st&&P.st.players[m.from];if(p)toast(`${p.name}: ${CHEERS[m.i]||CHEERS[0]}`);}
(function sway(){requestAnimationFrame(sway);const s=$('pSinger');if(!s||!s._b||!$('party').classList.contains('on'))return;
  const st=P&&P.st,singing=st&&st.phase==='sing'&&singerId()!==me.id;live.loud*=.97;poseBelter(s._b,singing?live.loud:st&&st.phase==='final'?Math.max(0,Math.sin(performance.now()/300))*.6:0,0,performance.now());})();

$('partyBody').addEventListener('input',e=>{const t=e.target;if(t.id==='pName')form.name=t.value;if(t.id==='pCode')form.code=t.value;if(t.id==='pPw')form.pw=t.value;});
$('partyBody').addEventListener('keydown',e=>{if(e.key==='Enter'&&!P&&e.target.tagName==='INPUT'){e.preventDefault();form.tab==='host'?host():join();}});
$('partyBody').addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;const st=P&&P.st,d=b.dataset;
  if(d.tab){form.tab=d.tab;form.err='';return render();}
  if(b.id==='pGo')return form.tab==='host'?host():join();
  if(b.id==='pLeave'){leave();return show('home');}
  if(b.id==='pTV')return openTVSheet();
  if(b.id==='pSing'){S.mode='party';return S.run&&S.run.yt?show('yt'):$('sing').classList.contains('on')||S.run?show('sing'):openPicker();}
  if(d.cheer){emit({t:'cheer',i:+d.cheer});return toast('Sent: '+CHEERS[+d.cheer]);}
  if(b.id==='pShare'||b.id==='pCopy'){const url=`${location.origin}/?party=${P.code}`,text=`Join my Belt party with code ${P.code}`+(P.hasPw?' (I’ll send you the password)':'');
    if(b.id==='pShare'&&navigator.share){try{await navigator.share({title:'Belt party',text,url});}catch(err){}return;}
    try{await navigator.clipboard.writeText(url);b.textContent='Copied';b.classList.add('done');setTimeout(()=>{if(b.isConnected){b.textContent='Copy';b.classList.remove('done');}},1800);}
    catch(err){toast('Couldn’t copy. Press and hold the link to copy it.');}return;}
  if(!st||P.role!=='host')return;
  if(d.rounds){st.rounds=+d.rounds;return push();}
  if(d.lock){st.locked=d.lock==='1';return push();}
  if(d.kick){banned.add(d.kick);delete st.players[d.kick];st.order=st.order.filter(x=>x!==d.kick);return push();}
  if(b.id==='pStart')return startGame();
  if(b.id==='pSkip')return advance();
  if(b.id==='pAgain'){P.won=false;for(const id of st.order)st.players[id].pts=0;st.phase='lobby';st.round=1;st.turn=0;st.last=null;st.locked=false;return push();}
});
$('partyBack').onclick=partyBack;
window.addEventListener('pagehide',()=>{if(P&&ch)emit({t:'bye'});});

export function openParty(code){if(code&&!P){form.tab='join';form.code=code;}S.mode=P?'party':S.mode;show('party');sig='';render();}
export const inParty=()=>!!P;
// for the YouTube stage: is it your turn, say something to the room, and come back to the room after
export const partyTurn=()=>!!mine();
export const partyEmit=m=>emit(m);
export function backToParty(){S.mode='party';show('party');sig='';render();}
MODES.push({id:'party',name:'Party',blurb:'Sing with friends, each on your own phone',start:()=>openParty(),onResult});
renderModes();
// Opened from an invite link?
{const c=new URLSearchParams(location.search).get('party');if(c&&/^[A-Za-z]{6}$/.test(c)){history.replaceState(null,'',location.pathname);openParty(c.toUpperCase());}}
// debug handle for the tests
setTimeout(()=>{if(window.belt)window.belt.party={get state(){return P&&P.st;},get code(){return P&&P.code;}};},0);
