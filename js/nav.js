import {S} from './state.js';
import './track.js';
import {inParty,openParty,partyBack} from './party.js';
import {$} from './util.js';
import {show} from './audio.js';
import {closeWelcome,openPicker,paintAuth,paintTonight,renderChips} from './picker.js';
import {closeQuit,closeSheet} from './stage.js';
import {stopMix} from './results.js';
import {SONG_BY_ID,closeAuth,closeCast} from './account.js';
import {closeOwn,loadOwnLibrary} from './own-setup.js';
import {closeAdd,openShared} from './youtube.js';
import {closeSettings} from './shell.js';

// Opened from a challenge link? Remember who to beat, then tidy the address bar. Belt's own songs come as
// ?c=song.score.name; YouTube songs as ?v=VIDEO, with &c=score.name when there's a score to beat (a song's
// /s/<song>/beat/ page passes its own ?c= along). youtube.js finds the YouTube song's clean name.
try{
  const q=new URLSearchParams(location.search),c=q.get('c'),v=q.get('v'),who=by=>(by||'').replace(/[^\p{L}\- ]/gu,'').slice(0,16)||'A friend';
  if(v&&/^[A-Za-z0-9_-]{11}$/.test(v)){const [sc,by]=(c||'').split('.'),n=Math.round(+sc);
    S.challenge={yt:{id:v},score:c&&sc!==''&&n>=0&&n<=100?n:null,by:who(by),beat:q.get('from')==='beat'};}
  else if(c){const [id,sc,by]=c.split('.'),song=SONG_BY_ID[id],n=Math.round(+sc);
    if(song&&n>=0&&n<=100)S.challenge={song,score:n,by:who(by)};}
  if(c||v)history.replaceState(null,'',location.pathname);
}catch(e){}
paintTonight();renderChips();paintAuth();
loadOwnLibrary();S.yt.loadShelf();openShared();

/* ---------- The phone's back button or back swipe goes back one step in Belt instead of leaving the site ---------- */
let guard=false,skipPop=false;
const atRoot=()=>$('home').classList.contains('on')&&!document.querySelector('.sheet.on');
function syncGuard(){
  if(atRoot()){if(guard){guard=false;skipPop=true;history.back();}}
  else if(!guard){guard=true;history.pushState({belt:1},'');}
}
function goBack(){
  const open=id=>$(id).classList.contains('on');
  if(!$('welcome').hidden)return closeWelcome();
  if(open('quitSheet'))return closeQuit();
  if(open('ownSheet'))return closeOwn();
  if(open('addSheet'))return closeAdd();
  if(open('authSheet'))return closeAuth();
  if(open('castSheet'))return closeCast();
  if(open('setSheet'))return closeSettings();
  if(open('sheet'))return closeSheet();
  const on=document.querySelector('.screen.on').id;
  if(on==='sing')$('quit').click();
  else if(on==='yt'){if($('ytLeave').classList.contains('on'))$('ytStay').click();else if($('yt').classList.contains('big'))$('ytSmall').click();else $('ytQuit').click();}
  else if(on==='result'){stopMix();openPicker();}
  else if(on==='mine')openPicker();
  else if(on==='coach'){show('home');paintTonight();}
  else if(on==='party')partyBack();
  else if(on==='pick'){if(inParty())openParty();else{show('home');paintTonight();}}
}
window.addEventListener('popstate',()=>{if(skipPop){skipPop=false;return;}guard=false;goBack();syncGuard();});
{const mo=new MutationObserver(()=>queueMicrotask(syncGuard));document.querySelectorAll('.screen,.sheet').forEach(el=>mo.observe(el,{attributes:true,attributeFilter:['class']}));}

