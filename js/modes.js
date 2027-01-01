// Ways to play. Each mode is one tile on the home screen; with a single mode, home shows
// one big button exactly like before, so the hub only appears once there is a choice.
// A mode can react to a finished take (onResult) — Party mode will use that to keep score.
import {S} from './state.js';
import {$,esc} from './util.js';
import {openPicker,wash} from './picker.js';

export const MODES=[
  {id:'karaoke',name:'Start singing',blurb:'Score yourself on any song',start:el=>wash(el,()=>openPicker())} // the home screen may suggest a first song,
];
S.mode='karaoke';
export const currentMode=()=>MODES.find(m=>m.id===S.mode)||MODES[0];
export function startMode(id,el){const m=MODES.find(x=>x.id===id);if(!m)return;S.mode=m.id;m.start(el);}

// A brand-new singer's Home has one button, Sing your first song. Party lives on its own tab.
export function renderModes(){
  const m=MODES[0];$('modes').className='modes one';$('modes').innerHTML=`<button class="btn-primary" id="go" data-mode="${m.id}">Sing your first song</button>`;
}
$('modes').onclick=e=>{const b=e.target.closest('[data-mode]');if(b)startMode(b.dataset.mode,b);};
renderModes();
