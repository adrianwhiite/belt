// Add Belt to your home screen. One small card on the results, after your second song, shown once, with Not now.
// Chrome and Edge (Android and computers) hand us an install prompt, so the card has a button that opens it.
// iPhones and iPads have no prompt, so the card says the two taps instead. Anywhere else (or already installed)
// there's no card at all.
import {esc,isDesk,pref,setPref} from './util.js';
import {toast} from './account.js';
import {track} from './track.js';

let prompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;});
window.addEventListener('appinstalled',()=>{prompt=null;setPref('installSeen','1');document.querySelectorAll('.inst').forEach(x=>x.remove());track('app_installed',{});});

const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ios=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1);
const SHARE='<svg class="inst-share" viewBox="0 0 24 24" aria-label="Share"><path d="M12 3.5v11M8 7l4-4 4 4"/><path d="M8.5 10H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20h10a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 17 10h-1.5"/></svg>';

// tiny, and caches nothing: it's only there so browsers treat Belt as an app you can add
export function registerSW(){
  if(!('serviceWorker' in navigator)||location.protocol!=='https:'&&location.hostname!=='localhost')return;
  addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
}

// after: the element the card goes right after (the save box). Shows at most once, ever.
export function offerInstall(after,{quiet}={}){
  document.querySelectorAll('.inst').forEach(x=>x.remove());
  if(!after||quiet||standalone()||pref('installSeen','0')==='1'||+pref('sung','0')<2)return;
  if(after.classList.contains('card')&&!after.hidden)return; // one card at a time: the save card wins, this waits for next song
  const kind=pref('testInstall','')||(ios()?'ios':prompt?'prompt':'');
  if(!kind)return;
  setPref('installSeen','1');track('install_card_shown',{kind});
  const desk=isDesk()&&kind!=='ios';
  const el=document.createElement('div');el.className='inst';el.setAttribute('role','group');el.setAttribute('aria-label','Add Belt to your home screen');
  el.innerHTML=`<span class="inst-icon" aria-hidden="true"><img src="/icon-192.png" alt="" width="52" height="52"></span>
    <div class="inst-t"><h4>${desk?'Install Belt on this computer':'Add Belt to your home screen'}</h4>
      <p>${kind==='ios'?`Tap ${SHARE} <b>Share</b>, then <b>Add to Home Screen</b>.`:esc(desk?'It opens in its own window, one click from your next song.':'It opens full screen, one tap from your next song.')}</p></div>
    <div class="inst-go">${kind==='ios'?'':`<button class="btn inst-add">${desk?'Install Belt':'Add to home screen'}</button>`}<button class="inst-no">${kind==='ios'?'Got it':'Not now'}</button></div>`;
  // on a laptop the results have room for everything, so sharing stays the main action and this comes last
  const last=desk&&after.closest('section')?.querySelector('.actions');
  (last||after).after(el);
  const add=el.querySelector('.inst-add');
  if(add)add.onclick=async()=>{const p=prompt;if(!p){el.remove();return;}prompt=null;p.prompt();
    try{const r=await p.userChoice;track('install_choice',{outcome:r.outcome});if(r.outcome==='accepted'){el.remove();toast(desk?'Belt is installed.':'Belt is on your home screen.');}}catch(e){}};
  el.querySelector('.inst-no').onclick=()=>{track('install_card_dismissed',{kind});el.classList.add('out');setTimeout(()=>el.remove(),260);};
}
