

export const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export const $=id=>document.getElementById(id);
// Open a sheet with focus on the sheet itself, not on a button: touch and mouse see no ring, and Tab still lands on the first control.
// Keep Tab inside the open sheet: wrap last to first and Shift+Tab the other way. One listener for every id given.
export function trapTab(ids){document.addEventListener('keydown',e=>{
  if(e.key!=='Tab')return;const root=ids.map(i=>document.getElementById(i)).find(r=>r&&r.classList.contains('on'));if(!root)return;
  const f=[...root.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled&&!x.closest('[hidden],[inert]')&&x.getClientRects().length);
  if(!f.length)return;const a=document.activeElement,first=f[0],last=f[f.length-1];
  if(e.shiftKey&&(a===first||a===root||!root.contains(a))){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&(a===last||!root.contains(a))){e.preventDefault();first.focus();}
  else if(a===root){e.preventDefault();(e.shiftKey?last:first).focus();}
});}
// The last input type, seen in the capture phase. A sheet that closes gives focus back to its opener only after a keyboard close;
// after a tap, click or the scrim it just lets go (iPhone doesn't move focus on tap, so a returned focus would paint a ring).
let lastInput='pointer';
document.addEventListener('pointerdown',()=>{lastInput='pointer';},true);
document.addEventListener('keydown',()=>{lastInput='keyboard';},true);
export function returnFocus(el){
  if(lastInput==='keyboard'&&el&&el.focus){el.focus();return;}
  const a=document.activeElement;if(a&&a!==document.body&&a.blur)a.blur();
}
export function focusSheet(el){if(!el)return;el.classList.add('own-focus');if(!el.hasAttribute('tabindex'))el.tabIndex=-1;try{el.focus({preventScroll:true});}catch(e){}}
export const pref=(k,d)=>{try{const v=localStorage.getItem('belt.'+k);return v==null?d:v;}catch(e){return d;}};
export const setPref=(k,v)=>{try{localStorage.setItem('belt.'+k,v);}catch(e){}};
export const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;

// The mic level meter: plain traffic-light colours everyone knows. Green while you're coming through fine,
// red when it's too loud. Sits on a small dark pill so it reads on any song colour.
const MIC_OK='#2fd47f',MIC_LOUD='#ff4d4d';
export function paintMeter(el,lv){
  const bars=el.children,loud=lv>.88;
  for(let k=0;k<bars.length;k++){const on=lv>k*.2+.04,h=on?Math.min(1,.35+(lv-k*.2)*3.2):.25;
    bars[k].style.transform=`scaleY(${h.toFixed(2)})`;bars[k].style.opacity=on?1:.3;bars[k].style.background=on?(loud?MIC_LOUD:MIC_OK):'';}
  if(el._loud!==loud){el._loud=loud;el.classList.toggle('loud',loud);el.setAttribute('aria-label',loud?'Your microphone is too loud':'Your microphone level');}
}

// The segmented mic meter on the singing screen (about ten segments, gold; the last two go coral when it is too loud)
export function paintVU(el,lv){
  const seg=el.children,n=seg.length,loud=lv>.88;
  for(let k=0;k<n;k++){const on=lv>k/n*.92+.02;seg[k].classList.toggle('on',on);seg[k].classList.toggle('hot',on&&k>=n-2);}
  if(el._loud!==loud){el._loud=loud;el.classList.toggle('loud',loud);el.setAttribute('aria-label',loud?'Your microphone is too loud':'Your microphone level');}
}

// a song's address on letsbelt.com/s/… (link previews): "Don’t Stop Believin’" → dont-stop-believin
export const songSlug=t=>String(t).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');

// Desktop and TV: the app is laid out for a 1440x900 laptop, and bigger screens (a 1080p monitor, a 4K TV) scale it up so it fills
// the room instead of shrinking to the middle. --lw/--lh are the screen size in the app's own pixels (vh/vw grow with the zoom).
export const zoomOf=()=>+document.documentElement.style.zoom||1;
export const isDesk=()=>innerWidth>=1100&&innerHeight>=620&&innerWidth>innerHeight;
function fit(){const r=document.documentElement,w=innerWidth,h=innerHeight,z=isDesk()?Math.round(Math.max(1,Math.min(3,w/1440,h/900))*100)/100:1;
  r.style.zoom=z===1?'':String(z);r.style.setProperty('--z',z);r.style.setProperty('--lw',w/z+'px');r.style.setProperty('--lh',h/z+'px');}
fit();addEventListener('resize',fit);
// the tip for when Belt heard nothing, in words that fit the device you're holding (or sitting at)
export const quietTip=()=>matchMedia('(pointer:coarse)').matches?'Hold your phone a little closer and sing out loud. Earphones help Belt hear just you.':'Move a little closer to your mic and sing out loud. Earphones help Belt hear just you.';
