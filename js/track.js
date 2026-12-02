// Anonymous product events, for the funnel: visit → starter song picked → song started → finished → results → share → sign-up.
// Each visit gets a random id that lives only in this browser tab. No account, no IP, no cookies, no third party.
// The rows go to Belt's own Supabase project, where only the owner can read them (views: funnel, funnel_summary, time_to_first_song).
import {S} from './state.js';
import {pref} from './util.js';

const NAMES=new Set(['visit','starter_picked','song_started','song_finished','results_viewed','share_tapped','signup_card_shown','signup_started','sign_up','mic_settings','speaker_detected','install_card_shown','install_card_dismissed','install_choice','app_installed']);
const local=/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname); // tests and development: kept on the page, never sent
let visit='';
try{visit=sessionStorage.getItem('belt.visit')||'';}catch(e){}
const fresh=!/^[a-z0-9]{12,32}$/.test(visit);
if(fresh){visit=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>(b%36).toString(36)).join('');try{sessionStorage.setItem('belt.visit',visit);}catch(e){}}
window.__events=[];

// props stay small and never personal: kinds of song, starter song titles, scores
export function track(name,props={}){
  if(!NAMES.has(name))return;
  const clean={};for(const [k,v] of Object.entries(props||{}))if(v!=null&&v!=='')clean[k]=typeof v==='string'?v.slice(0,80):v;
  window.__events.push({name,props:clean});
  if(local||pref('noTrack','0')==='1'||!S.sb)return;
  try{S.sb.from('events').insert({visit,name,props:clean}).then(()=>{},()=>{});}catch(e){}
}
if(fresh)setTimeout(()=>track('visit',{from:document.referrer?(()=>{try{return new URL(document.referrer).hostname;}catch(e){return '';}})():'',shared:/[?&](v|c|party|join)=/.test(location.search)?'yes':''}),0);
