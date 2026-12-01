

export const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
export const $=id=>document.getElementById(id);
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

// a song's address on letsbelt.com/s/… (link previews): "Don’t Stop Believin’" → dont-stop-believin
export const songSlug=t=>String(t).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
