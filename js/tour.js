// The Tour: every venue, stop, lesson, sprite and Setlist section for the Coach tab, as plain data.
// To add a lesson: add it to LESSONS, then put its id in a venue's `stops` and a SETLIST section.
// To add a venue: add an entry to VENUES with 7 plates. To add a Belter: add an entry to SPRITES and the three art files.
import {pref} from './util.js';

const A='assets/coach/';

// Lessons. `live` means it can really be played today. Everything else says Coming soon.
export const LESSONS={
  'pitch-lock':{title:'Pitch Lock',min:1,cat:'Pitch & Ear',live:true},
  'center-hold':{title:'Center Hold',min:1,cat:'Pitch & Ear'},
  'step-jump':{title:'Step & Jump',min:1,cat:'Pitch & Ear'},
  'interval-sweep':{title:'Interval Sweep',min:2,cat:'Pitch & Ear'},
  'easy-top':{title:'Easy Top',min:1,cat:'High Notes & Range'},
  'mix-bridge':{title:'Mix Bridge',min:2,cat:'High Notes & Range'},
  'belt-control':{title:'Belt Control',min:2,cat:'High Notes & Range'},
  'low-anchor':{title:'Low Anchor',min:1,cat:'Breath & Support'},
  'phrase-stamina':{title:'Phrase Stamina',min:2,cat:'Breath & Support'},
  'soft-onset':{title:'Soft Onset',min:1,cat:'Breath & Support'},
  'riff':{title:'3-Note Riff',min:2,cat:'Agility & Style'},
  'slides':{title:'Clean Slides',min:2,cat:'Agility & Style'},
  'espresso':{title:'Espresso · High Chorus',min:2,cat:'Song Prep'},
  'birds':{title:'Birds of a Feather · Bridge',min:2,cat:'Song Prep'},
  'any-song':{title:'Pick any song',custom:true,cat:'Song Prep'},
  'show-1':{title:'Mic Control',min:3,cat:'Song Prep'},
  'show-2':{title:'Crowd Dynamics',min:3,cat:'Song Prep'},
  'show-3':{title:'Full Run-Through',min:3,cat:'Song Prep'},
};

// Short names for the labels under the path stops.
const SHORT={'pitch-lock':'Pitch','center-hold':'Hold','step-jump':'Jump','interval-sweep':'Sweep','easy-top':'Top','mix-bridge':'Bridge','belt-control':'Belt','low-anchor':'Low','phrase-stamina':'Stamina','soft-onset':'Onset','riff':'Riff','slides':'Slides','espresso':'Espresso','birds':'Birds','any-song':'Any song','show-1':'Mic','show-2':'Crowd','show-3':'Run'};
for(const k in SHORT)LESSONS[k].short=SHORT[k];

// Venues. Stop N shows plate N (plates[min(N,plates.length)-1]). Each stop is a lesson id, and the last stop is the Boss Gig.
const boss=name=>({boss:true,title:'Boss Gig',meta:name+' finale'});
export const VENUES=[
  {id:'bed',name:'Bedroom',plate:i=>`${A}bed-${i}.webp`,plates:7,anchor:{bottom:25,height:41},
   unlocks:['Starter bedroom','+ Desk condenser mic','+ Headphones & interface','+ Acoustic foam panels','+ Studio monitors & DAW','+ Warm fairy lights','+ Guitar, gold plaque & rug'],
   stops:['pitch-lock','center-hold','step-jump','easy-top','low-anchor','soft-onset',boss('Bedroom')]},
  {id:'reh',name:'Rehearsal Room',plate:i=>`${A}reh-${i}.webp`,plates:7,anchor:{bottom:26,height:40},
   unlocks:['Empty rehearsal room','+ Floor wedge monitor','+ Vintage amp stack','+ Synth keyboard rig','+ Indie drum kit','+ Mint studio light bar','+ Mixing rack & bass'],
   stops:['interval-sweep','mix-bridge','belt-control','phrase-stamina','riff','slides',boss('Rehearsal Room')]},
  {id:'om',name:'Open Mic',plate:i=>`${A}om-${i}.webp`,plates:7,anchor:{bottom:41,height:33},
   unlocks:['Soundcheck stage','+ Vocal pedalboard','+ LIVE neon sign','+ Tube amp & guitar','+ Edison string lights','+ First front tables','+ Packed house & teal beams'],
   stops:['espresso','birds','any-song','show-1','show-2','show-3',boss('Open Mic')]},
];

// Belter sprites by avatar id. Each pose is a 128x128 image. Add a Belter with three files and one line here.
export const SPRITES={rio:{idle:A+'rio-idle.webp',sing:A+'rio-sing.webp',belt:A+'rio-belt.webp'}};
export const poseFor=(stop,last)=>last?'belt':stop<=3?'idle':'sing';

export const SETLIST=[
  {n:'01',name:'Pitch & Ear',ids:['pitch-lock','center-hold','step-jump','interval-sweep']},
  {n:'02',name:'High Notes & Range',ids:['easy-top','mix-bridge','belt-control']},
  {n:'03',name:'Breath & Support',ids:['low-anchor','phrase-stamina','soft-onset']},
  {n:'04',name:'Agility & Style',ids:['riff','slides']},
  {n:'05',name:'Song Prep',ids:['espresso','birds','any-song'],custom:true},
];

/* ---------- progress ---------- */
// Done lessons live in belt.tour as {id:1}. Pitch Lock also counts when the warm-up was finished before the Tour existed.
const read=()=>{try{return JSON.parse(pref('tour','{}'))||{};}catch(e){return {};}};
export const isDone=id=>id==='pitch-lock'?pref('drillDone','0')==='1'||!!read()[id]:!!read()[id];
export const stopLesson=s=>typeof s==='string'?{id:s,...LESSONS[s]}:{id:'boss',...s};
export const venueDone=v=>v.stops.filter(s=>typeof s==='string'&&isDone(s)).length;
// The stop a singer has reached: one past the lessons they've finished, capped at the Boss Gig.
export const reached=v=>Math.min(venueDone(v)+1,v.stops.length);
// A venue opens once the one before it is finished (its lessons all done).
export const unlocked=i=>i===0||VENUES[i-1].stops.slice(0,-1).every(isDone);
