// "Save your score and level up": after a song, for someone without an account.
// After a proud moment (a level-up, a new personal best, or catching fire) it's a card inside the results; after a
// weaker song it's only a quiet line. Either way it's skippable, never in the way of Sing again, and shown at most once
// a visit. It says plainly what's at stake: until they save, their scores, level and pins live only in this browser.
// Sign-in is one tap with Google (or Apple, once that's set up), with email as the other way.
// After signing in, the moment carries on: their score flies into their new profile and the level badge lights up.
import {S} from './state.js';
import {$,esc,pref} from './util.js';
import {track} from './track.js';
import {googleInto,toast} from './account.js';

const APPLE=false; // turn on once Sign in with Apple is set up (Apple Developer account + Supabase Apple provider)
const shown=k=>{try{return sessionStorage.getItem('belt.save.'+k)==='1';}catch(e){return false;}};
const mark=k=>{try{sessionStorage.setItem('belt.save.'+k,'1');}catch(e){}};
const signedUp=()=>!!(S.user&&!S.user.is_anonymous);
// what the moment was, so it can carry on after sign-in (also across a redirect or an email link)
function remember(m){try{localStorage.setItem('belt.saveMoment',JSON.stringify({...m,at:Date.now()}));}catch(e){}}
export function takeMoment(){try{const m=JSON.parse(localStorage.getItem('belt.saveMoment')||'null');localStorage.removeItem('belt.saveMoment');return m&&Date.now()-m.at<60*60*1000?m:null;}catch(e){return null;}}
export function pendingMoment(){try{const m=JSON.parse(localStorage.getItem('belt.saveMoment')||'null');return !!(m&&Date.now()-m.at<60*60*1000);}catch(e){return false;}}

const G_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>';
const A_ICON='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.4 12.6c0-2.5 2-3.6 2.1-3.7-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.8a4.9 4.9 0 0 0-4.1 2.5c-1.8 3-.5 7.5 1.2 10 .8 1.2 1.8 2.6 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.3-2.8-.1 0-2.6-1-2.3-4.2zM14 5.2c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1 .1 2.1-.6 2.8-1.4z"/></svg>';

// box: an empty .save element on a results screen. ctx: what just happened.
export function offerSave(box,ctx){
  if(!box)return;box.innerHTML='';box.hidden=true;box.className='save';
  if(!S.sb||signedUp()||ctx.quiet)return;
  const xp=ctx.xp,up=xp&&xp.after.n>xp.before.n,pb=xp&&xp.lines.some(l=>l[0]==='New personal best'),why=up?'level':pb?'best':ctx.fire?'fire':'';
  const L=xp?xp.after:null,unit=ctx.unit||'';
  if(why&&!shown('card')){mark('card');card(box,{...ctx,why,L,unit});track('signup_card_shown',{style:'card',why});}
  else if(!shown('link')&&!shown('card')){mark('link');link(box,{...ctx,L,unit});track('signup_card_shown',{style:'link'});}
}
function lossLine(ctx){
  const bits=['your scores',ctx.L?`your Level\u00a0${ctx.L.n}`:'your level','your pins'];if(ctx.streak>=2)bits.splice(2,0,`your ${ctx.streak}-night streak`);
  const list=bits.slice(0,-1).join(', ')+' and '+bits[bits.length-1];
  return `Right now ${list} live only in this browser. Clear it or switch phones and they’re gone.`;
}
function card(box,ctx){
  const t=ctx.why==='level'?`Keep your Level\u00a0${ctx.L.n}: ${ctx.L.name}`:ctx.why==='best'?`Keep your new best: ${ctx.score}${ctx.unit==='%'?'%':''} on ${ctx.song}`:'Keep this one. You were on fire.';
  box.classList.add('card');box.hidden=false;
  box.innerHTML=`<div class="save-glow" aria-hidden="true"></div>
    <div class="save-top"><span class="save-badge" aria-hidden="true">${ctx.L?`<b>${ctx.L.n}</b>`:'★'}</span><div><h4>${esc(t)}</h4><p>${esc(lossLine(ctx))}</p></div></div>
    ${buttons()}`;
  wire(box,ctx);
}
function link(box,ctx){
  box.classList.add('quiet');box.hidden=false;
  box.innerHTML=`<button class="save-link">Save your progress so it’s here next time</button>`;
  box.querySelector('.save-link').onclick=()=>{box.classList.remove('quiet');card(box,{...ctx,why:'link'});box.querySelector('h4').textContent='Save your progress';box.querySelector('.save-badge').innerHTML=ctx.L?`<b>${ctx.L.n}</b>`:'★';
    const f=box.querySelector('.save-google .gbtn:not([hidden]) iframe, .save-google button:not([hidden])');if(f)f.focus();};
}
function buttons(){
  return `<div class="save-go"><div class="save-google"><div class="gbtn" hidden></div><button class="btn paper google">${G_ICON}Continue with Google</button></div>
      ${APPLE?`<button class="btn ink apple">${A_ICON}Continue with Apple</button>`:''}</div>
    <div class="save-more"><button class="save-email-btn">Use email instead</button><button class="save-skip">Not now</button></div>
    <form class="save-email" hidden><label class="sr" for="saveEmail">Your email</label><input id="saveEmail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" required>
      <button class="btn paper" type="submit">Send my link</button></form>
    <p class="save-note" aria-live="polite"></p>`;
}
function wire(box,ctx){
  const m={score:ctx.score,unit:ctx.unit,song:ctx.song,level:ctx.L?{n:ctx.L.n,name:ctx.L.name}:null,why:ctx.why};
  const started=method=>{remember(m);track('signup_started',{method,why:ctx.why});};
  // Google: its own one-tap button where it loads (a pop-up, so the results stay put); a redirect button otherwise
  googleInto(box.querySelector('.save-google .gbtn'),box.querySelector('.save-google .google'),()=>started('google'));
  box.querySelector('.save-google .google').addEventListener('click',()=>started('google'),{capture:true});
  const ap=box.querySelector('.apple');if(ap)ap.onclick=async()=>{started('apple');const {error}=await S.sb.auth.signInWithOAuth({provider:'apple',options:{redirectTo:location.origin+location.pathname}});if(error)toast('Apple sign-in didn’t start. Try again.');};
  const form=box.querySelector('.save-email'),note=box.querySelector('.save-note');
  box.querySelector('.save-email-btn').onclick=()=>{form.hidden=false;form.querySelector('input').focus({preventScroll:true});box.scrollLeft=0;};
  box.addEventListener('scroll',()=>{if(box.scrollLeft)box.scrollLeft=0;});
  form.onsubmit=async e=>{e.preventDefault();const email=form.querySelector('input').value.trim();if(!email)return;
    const b=form.querySelector('button');b.disabled=true;b.textContent='Sending…';started('email');
    const {error}=await S.sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+location.pathname}});
    b.disabled=false;b.textContent='Send my link';
    if(error){note.textContent=/rate|limit/i.test(error.message)?'Too many emails just now. Try again in a little while, or use Google.':'That didn’t send. Check the address and try again.';return;}
    form.hidden=true;note.textContent=`Check ${email}. Tap the link in that email to finish saving.`;};
  box.querySelector('.save-skip').onclick=()=>{box.classList.add('gone');setTimeout(()=>{box.hidden=true;box.innerHTML='';},reduce()?0:300);};
}
const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

// After sign-in: a greeting at the top (welcome, or welcome back), then the score flies into the level badge, and a
// "Saved" tag appears right there, where the thing that was saved lives.
export function welcomeMoment(m,openMine,isNew=true){
  openMine();
  const hero=document.querySelector('#mine .hero');if(!hero)return;document.querySelectorAll('.welcome-k').forEach(x=>x.remove());
  const k=document.createElement('p');k.className='welcome-k';k.setAttribute('role','status');const first=String($('meName').textContent||'').trim(),named=first&&first!=='You'?`, ${first}`:'';k.textContent=isNew?`Welcome to Belt${named}!`:`Welcome back${named}!`;hero.before(k);setTimeout(()=>k.classList.add('out'),5000);setTimeout(()=>k.remove(),5600);
  $('lvl').classList.add('lvl-lit');setTimeout(()=>$('lvl').classList.remove('lvl-lit'),3200);
  if(!m||m.score==null||reduce()){setTimeout(saved,300);return;}
  const chip=document.createElement('div');chip.className='fly';chip.setAttribute('aria-hidden','true');
  chip.innerHTML=`<b>${m.score}${m.unit==='%'?'%':''}</b><span>${esc(m.song||'')}</span>`;document.body.appendChild(chip);
  requestAnimationFrame(()=>{chip.classList.add('in');setTimeout(()=>{const t=document.querySelector('#lvl .lvl-badge').getBoundingClientRect(),c=chip.getBoundingClientRect();
    chip.style.transform=`translate(calc(-50% + ${(t.left+t.width/2-(c.left+c.width/2)).toFixed(0)}px),calc(-50% + ${(t.top+t.height/2-(c.top+c.height/2)).toFixed(0)}px)) scale(.3)`;chip.classList.add('go');
    setTimeout(()=>{chip.remove();const l=$('lvl');l.classList.remove('lvl-hit');void l.offsetWidth;l.classList.add('lvl-hit');saved();},700);},900);});
}

// the confirmation, on the level itself: a "Saved" tag by the name, and a line under the bar for a few seconds
function saved(){
  const t=$('lvl').querySelector('.lvl-t');if(!t||t.querySelector('.lvl-saved'))return;
  const tag=document.createElement('span');tag.className='lvl-saved';tag.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Saved';
  t.querySelector('b').after(tag);
  const x=$('lvlXp'),was=x.textContent;x.textContent='Your scores, level and pins are saved.';x.setAttribute('role','status');
  setTimeout(()=>{x.textContent=was||x.textContent;x.removeAttribute('role');tag.classList.add('out');setTimeout(()=>tag.remove(),500);},5000);
}
