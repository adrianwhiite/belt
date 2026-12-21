// The weekly challenge: one starter song each week (chosen in Supabase, see weekly_challenges), a leaderboard of
// the best sing-along scores from signed-in singers, and a pin for taking part. The board only ever shows a
// singer's Belter, first name and last initial, score and rank, and leaves out anyone who chose "Hide me".
import {S} from './state.js';
import {$,esc,pref,setPref} from './util.js';
import {buildBelter,myGenre} from './picker.js';
import {track} from './track.js';

let board=null,boardAt=0;
const testJSON=k=>{try{const v=pref(k,'');return v?JSON.parse(v):null;}catch(e){return null;}};

export async function loadChallenge(){
  const t=testJSON('testChallenge');if(t){S.weekly=t;return t;}
  if(!S.sb||!S.sb.rpc)return null;
  try{const {data,error}=await S.sb.rpc('current_challenge');const c=!error&&data&&data[0];
    S.weekly=c&&c.youtube_id?{week:c.week_start,id:c.youtube_id,title:c.title||'',artist:c.artist||''}:null;}
  catch(e){S.weekly=null;}
  return S.weekly;
}
export async function loadBoard(force){
  const t=testJSON('testBoard');if(t){board=t;return t;}
  if(!S.sb||!S.sb.rpc||!S.weekly)return [];
  if(!force&&board&&Date.now()-boardAt<60000)return board;
  try{const {data,error}=await S.sb.rpc('weekly_board',{lim:5});board=error?[]:(data||[]);boardAt=Date.now();}catch(e){board=[];}
  return board;
}
// when this week's challenge ends: the week runs Monday to Sunday in UTC, so it resets Sunday at 7pm Eastern (8pm in summer)
export function endsIn(now=Date.now()){
  const w=S.weekly&&S.weekly.week;if(!w)return '';
  const [y,m,d]=String(w).split('-').map(Number),left=Date.UTC(y,m-1,d+7)-now;
  if(!(left>0))return 'Ending now';
  const h=left/36e5;if(h<1)return 'Ends in under an hour';
  if(h<24){const n=Math.ceil(h);return `Ends in ${n} hour${n===1?'':'s'}`;}
  const n=Math.floor(h/24);return `Ends in ${n} day${n===1?'':'s'}`;
}
export const isChallenge=id=>!!(S.weekly&&id&&S.weekly.id===id);

// singing the challenge song in its week earns the pin, signed in or not
export function tookPart(){
  if(!S.weekly)return;const w=S.weekly.week;let a=[];try{a=JSON.parse(pref('challengeWeeks','[]'))||[];}catch(e){}
  if(!a.includes(w)){a.push(w);setPref('challengeWeeks',JSON.stringify(a.slice(-60)));track('challenge_sung',{week:w});}
}

// your Belter on the board, and the "Hide me" switch: one row per singer, readable and changeable only by them
export async function syncBoardProfile(extra){
  if(!S.sb||!S.user||S.user.is_anonymous)return;
  try{await S.sb.from('board_profiles').upsert({user_id:S.user.id,belter:myGenre(),updated_at:new Date().toISOString(),...(extra||{})},{onConflict:'user_id'});}catch(e){}
}
export async function boardHidden(){
  if(!S.sb||!S.user||S.user.is_anonymous)return false;
  try{const {data}=await S.sb.from('board_profiles').select('hidden').eq('user_id',S.user.id).maybeSingle();return !!(data&&data.hidden);}catch(e){return false;}
}

const TROPHY='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v3h3v2a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 14.9V17h3v3H8v-3h3v-2.1A5 5 0 0 1 8.4 12H8a4 4 0 0 1-4-4V6h3zm0 5V8H6a2 2 0 0 0 1 1.7zm10 0v1.7A2 2 0 0 0 18 8z" fill="currentColor"/></svg>';

// the rows of the board
function rows(list,{you}={}){
  const top=list.filter(r=>r.rank<=5),me=list.find(r=>r.is_me&&r.rank>5);
  const row=r=>`<li class="bd-r${r.is_me?' me':''}${r.rank===1?' first':''}"><span class="bd-n">${r.rank}</span>
    <span class="bd-av"><svg class="belter" data-genre="${esc(r.belter||'rio')}" data-bust="head" viewBox="4 -2 112 112"></svg></span>
    <b>${r.is_me?(you||'You'):esc(r.name)}</b><em>${r.score}</em></li>`;
  return `<ol class="bd-list">${top.map(row).join('')}${me?`<li class="bd-gap" aria-hidden="true">···</li>${row(me)}`:''}</ol>`;
}
// the whole board card: on results, and in the sheet from the song list
export function boardHTML(list,{after}={}){
  const c=S.weekly;if(!c)return '';
  const signedIn=S.user&&!S.user.is_anonymous,others=(list[0]&&list[0].singers)||0,mine=list.find(r=>r.is_me);
  const head=`<div class="bd-h"><span class="bd-ic">${TROPHY}</span><span><small>This week’s challenge</small><b>${esc(c.title)}</b></span><span class="bd-end">${endsIn()}</span></div>`;
  if(!list.length)return head+`<div class="bd-empty"><p><b>Nobody’s on the board yet.</b> ${after?'Sign in and your score goes straight to the top.':'Sing it this week and your score goes straight to the top.'}</p></div>`+(signedIn?'':`<button class="btn bd-in" data-board-signin>Sign in to get on the board</button>`);
  const foot=!signedIn?`<button class="btn bd-in" data-board-signin>Sign in to get on the board</button>`
    :mine?`<p class="bd-foot">${mine.rank===1?'You’re at the top this week.':`You’re number ${mine.rank} of ${Math.max(others,mine.rank)}.`}</p>`
    :`<p class="bd-foot">Sing it this week to get on the board.</p>`;
  return head+rows(list)+foot;
}
export function paintBoard(el,list,opts){el.innerHTML=boardHTML(list,opts);el.hidden=!el.innerHTML;el.querySelectorAll('svg.belter').forEach(buildBelter);}

// the card at the top of the song list
export function paintChallengeCard(){
  const el=$('chal');if(!el)return;const c=S.weekly;el.hidden=!c||!(board&&board.length);if(el.hidden)return; // nobody on the board yet: say nothing, so there's no empty card
  {const b=$('boardSing');if(b)b.textContent=`Sing ${c.title}`;}
  const top=board&&board[0]&&board.find(r=>r.rank===1);
  el.innerHTML=`<span class="ch-ic">${TROPHY}</span><span class="ch-t"><small>Weekly challenge<i>${endsIn()?', '+endsIn().replace(/^E/,'e'):''}</i></small><b>${esc(c.title)}</b></span>
    <span class="ch-s">${top?`<small>Top score</small><b>${top.score}</b>`:'<small>Be the first</small><b>–</b>'}</span>`;
  el.setAttribute('aria-label',`This week’s challenge: ${c.title}${top?`, top score ${top.score}`:', nobody yet'}. Show the board.`);
}

// the one-line rank under your score after singing the challenge song; tapping it opens the full board
export function rankLine(list){
  const c=S.weekly;if(!c)return '';const mine=list.find(r=>r.is_me),signedIn=S.user&&!S.user.is_anonymous,end=endsIn();
  const lead=mine?`<b>#${mine.rank}</b> this week on ${esc(c.title)}`:signedIn?`On this week’s board for ${esc(c.title)}`:`Sign in to get on this week’s board`;
  return `<span class="bd-ic sm">${TROPHY}</span><span class="rk-t">${lead}${end?` · <i>${end}</i>`:''}</span><span class="rk-go" aria-hidden="true">›</span>`;
}
