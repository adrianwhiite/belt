// Mini posters: every starter song gets its own little graphic, drawn here in code (no album covers to license).
// A song Belt doesn't know by name gets one of a few stage-lit motifs, picked from its title so it always looks the same.
// poster(item) returns an <svg> string; the same song can appear twice on screen (list and banner), so ids are numbered.
import {artOf} from './art.js';

let N=0;
const hash=s=>{let h=2166136261;for(const ch of String(s||''))h=Math.imul(h^ch.codePointAt(0),16777619);return h>>>0;};
const rays=(cx,cy,n,len,w,fill,op,from=0,to=360)=>Array.from({length:n},(_,i)=>{const a=(from+(to-from)*(n>1?i/(n-1):.5))*Math.PI/180,x=cx+Math.cos(a)*len,y=cy+Math.sin(a)*len,nx=-Math.sin(a)*w,ny=Math.cos(a)*w;
  return `<path d="M${cx} ${cy}L${(x+nx).toFixed(1)} ${(y+ny).toFixed(1)}L${(x-nx).toFixed(1)} ${(y-ny).toFixed(1)}Z" fill="${fill}" fill-opacity="${op}"/>`;}).join('');
const grad=(id,a,b,x2=1,y2=1)=>`<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

// each design: [background colours, artwork]; g is this poster's unique id prefix
const DESIGNS={
  espresso:['#ff6b8b','#ffb84d',g=>`${rays(50,92,15,120,5,'#fff',.2,200,340)}<circle cx="50" cy="92" r="30" fill="#131124" fill-opacity=".18"/>
    ${[26,40,54].map((r,i)=>`<path d="M${50-r} 92a${r} ${r} 0 0 1 ${r*2} 0" fill="none" stroke="#fff" stroke-opacity="${.75-i*.2}" stroke-width="${3.4-i*.6}" stroke-linecap="round"/>`).join('')}
    <path d="M18 62q8-9 16 0t16 0 16 0 16 0" fill="none" stroke="#131124" stroke-opacity=".5" stroke-width="3.4" stroke-linecap="round"/><circle cx="50" cy="30" r="9" fill="#fff" fill-opacity=".9"/>`],
  pony:['#ff3d9a','#7a3dff',g=>`${rays(50,-4,9,150,7,'#fff',.2,40,140)}<circle cx="50" cy="24" r="15" fill="#fff" fill-opacity=".9"/>
    ${[[44,19],[56,20],[48,29],[58,30],[40,27]].map(([x,y])=>`<rect x="${x-3}" y="${y-3}" width="6" height="6" rx="1.5" fill="#ff3d9a" fill-opacity=".45"/>`).join('')}
    <path d="M16 90q10-24 34-24t34 24z" fill="#131124" fill-opacity=".35"/><path d="M12 60h76" stroke="#fff" stroke-opacity=".3" stroke-width="1.6"/>`],
  drivers:['#1b2a6b','#0b0e2e',g=>`<path d="M30 100L46 50h8l16 50z" fill="#3b4a9a" fill-opacity=".5"/><path d="M50 52v48" stroke="#ffb84d" stroke-opacity=".8" stroke-width="2" stroke-dasharray="5 6"/>
    <circle cx="27" cy="38" r="17" fill="#ffe9a8" fill-opacity=".16"/><circle cx="73" cy="38" r="17" fill="#ffe9a8" fill-opacity=".16"/>
    <circle cx="27" cy="38" r="8.5" fill="#fff4cf"/><circle cx="73" cy="38" r="8.5" fill="#fff4cf"/>
    <path d="M27 38L-6 82M27 38L-6 60M73 38L106 82M73 38L106 60" stroke="#fff4cf" stroke-opacity=".22" stroke-width="10" stroke-linecap="round"/>`],
  believin:['#ffb84d','#c23b22',g=>`${rays(50,100,7,150,6,'#fff',.4,215,325)}<path d="M0 78q25-14 50 0t50 0V100H0z" fill="#131124" fill-opacity=".35"/><circle cx="50" cy="58" r="12" fill="#fff" fill-opacity=".92"/>
    <path d="M0 78q25-14 50 0t50 0" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"/>`],
  someone:['#7b6cff','#2a1d63',g=>`${[16,30,44,58,72,86].map((x,i)=>`<path d="M${x} ${10+i*7}v13" stroke="#fff" stroke-opacity=".5" stroke-width="2.4" stroke-linecap="round"/>`).join('')}
    ${[18,32,46].map((r,i)=>`<ellipse cx="50" cy="76" rx="${r}" ry="${r*.28}" fill="none" stroke="#fff" stroke-opacity="${.7-i*.2}" stroke-width="2"/>`).join('')}<circle cx="50" cy="76" r="3.4" fill="#fff"/>`],
  shallow:['#4cc9f0','#1a2f7a',g=>`${[0,1,2,3].map(i=>`<path d="M-4 ${40+i*16}q13.5-12 27 0t27 0 27 0 27 0" fill="none" stroke="#fff" stroke-opacity="${.75-i*.17}" stroke-width="${3.4-i*.5}" stroke-linecap="round"/>`).join('')}<circle cx="72" cy="20" r="9" fill="#ffe9a8" fill-opacity=".9"/>`],
  queen:['#ffb84d','#ff6b8b',g=>`${Array.from({length:5},(_,r)=>Array.from({length:5},(_,c)=>`<rect x="${6+c*18}" y="${56+r*10}" width="16" height="8" rx="2" fill="#fff" fill-opacity="${(r+c)%2?.32:.1}"/>`).join('')).join('')}
    <path d="M30 40l8-18 12 12 12-12 8 18z" fill="#fff" fill-opacity=".92"/><circle cx="50" cy="14" r="3.4" fill="#fff"/>`],
  caroline:['#ff6b8b','#ffb84d',g=>`${rays(50,50,14,70,3.4,'#fff',.22)}<circle cx="50" cy="50" r="20" fill="#fff" fill-opacity=".92"/><circle cx="50" cy="50" r="20" fill="none" stroke="#131124" stroke-opacity=".12" stroke-width="2"/>
    <path d="M43 52q7 9 14 0" fill="none" stroke="#ff6b8b" stroke-width="3.4" stroke-linecap="round"/><circle cx="44" cy="44" r="2.6" fill="#ff6b8b"/><circle cx="56" cy="44" r="2.6" fill="#ff6b8b"/>`],
  nowstop:['#9b8aff','#ff3d9a',g=>`<path d="M-10 90L72 22" stroke="#fff" stroke-opacity=".25" stroke-width="22" stroke-linecap="round"/><path d="M-10 90L72 22" stroke="#fff" stroke-opacity=".5" stroke-width="9" stroke-linecap="round"/>
    <circle cx="74" cy="20" r="11" fill="#fff"/>${[[24,24],[84,66],[60,80],[16,52]].map(([x,y])=>`<path d="M${x} ${y-4}l1.4 2.6 2.6 1.4-2.6 1.4L${x} ${y+4}l-1.4-2.6-2.6-1.4 2.6-1.4z" fill="#fff"/>`).join('')}`],
  flowers:['#ff6b8b','#ffb84d',g=>`${Array.from({length:6},(_,i)=>{const a=i*60*Math.PI/180;return `<circle cx="${(50+Math.cos(a)*18).toFixed(1)}" cy="${(46+Math.sin(a)*18).toFixed(1)}" r="14" fill="#fff" fill-opacity=".8"/>`;}).join('')}
    <circle cx="50" cy="46" r="10" fill="#ffb84d"/><path d="M50 62v30" stroke="#fff" stroke-opacity=".7" stroke-width="3.4" stroke-linecap="round"/>`],
  birds:['#4cc9f0','#2ee59d',g=>`<circle cx="76" cy="22" r="11" fill="#fff" fill-opacity=".85"/>${[[30,40,1],[56,58,.8]].map(([x,y,s])=>`<path d="M${x-16*s} ${y}q${8*s}-${12*s} ${16*s} 0q${8*s}-${12*s} ${16*s} 0" fill="none" stroke="#131124" stroke-opacity=".6" stroke-width="3.6" stroke-linecap="round"/>`).join('')}
    <path d="M-4 88q27-14 54 0t54 0V104H-4z" fill="#fff" fill-opacity=".22"/>`],
  prayer:['#ffd27a','#6b1fa8',g=>`${rays(50,106,9,160,2.4,'#fff',.7,215,325)}${rays(50,106,5,160,7,'#ffe9a8',.18,225,315)}<path d="M0 84h100V100H0z" fill="#131124" fill-opacity=".4"/>${[10,30,50,70,90].map(x=>`<rect x="${x-3}" y="76" width="6" height="10" rx="3" fill="#fff" fill-opacity=".7"/>`).join('')}`]
};
const KEYS=[[/espresso/,'espresso'],[/pink pony/,'pony'],[/drivers? license/,'drivers'],[/stop believ/,'believin'],[/someone like you/,'someone'],[/shallow/,'shallow'],[/dancing queen/,'queen'],
  [/sweet caroline/,'caroline'],[/stop me now/,'nowstop'],[/flowers/,'flowers'],[/birds of a feather/,'birds'],[/livin.? on a prayer/,'prayer']];
// songs Belt doesn't know by name: four stage motifs in the song's own two colours
const MOTIFS=[g=>`${rays(50,-6,8,150,6,'#fff',.2,45,135)}<circle cx="50" cy="70" r="20" fill="#fff" fill-opacity=".14"/>`,
  g=>`${rays(50,100,9,150,5,'#fff',.22,215,325)}<path d="M0 82q25-12 50 0t50 0V100H0z" fill="#131124" fill-opacity=".3"/>`,
  g=>`${[0,1,2].map(i=>`<circle cx="50" cy="52" r="${14+i*14}" fill="none" stroke="#fff" stroke-opacity="${.55-i*.15}" stroke-width="2.6"/>`).join('')}`,
  g=>`<path d="M-10 86L60 20" stroke="#fff" stroke-opacity=".28" stroke-width="18" stroke-linecap="round"/><path d="M20 100L100 30" stroke="#fff" stroke-opacity=".16" stroke-width="12" stroke-linecap="round"/>`];
export function posterKey(c){const t=String(c&&(c.title||c.name)||'').toLowerCase().replace(/[’']/g,"'");const k=KEYS.find(([re])=>re.test(t));return k?k[1]:null;}
// the poster for a song item ({title,artist,color}); size is a CSS thing, the SVG fills its box
export function poster(c,{label=true}={}){
  const g='pz'+(N++),key=posterKey(c);let bg,art;
  if(key){const d=DESIGNS[key];bg=[d[0],d[1]];art=d[2](g);}
  else{const A=artOf(c),h=hash((c&&c.title)||'');bg=[A.a,A.b];art=MOTIFS[h%MOTIFS.length](g);}
  return `<svg class="poster" viewBox="0 0 100 100" aria-hidden="true" preserveAspectRatio="xMidYMid slice"><defs>${grad(g+'b',bg[0],bg[1])}<radialGradient id="${g}s" cx=".2" cy=".1" r=".95"><stop offset="0" stop-color="#fff" stop-opacity=".4"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <clipPath id="${g}c"><rect width="100" height="100" rx="22"/></clipPath></defs><g clip-path="url(#${g}c)"><rect width="100" height="100" fill="url(#${g}b)"/>${art}<rect width="100" height="100" fill="url(#${g}s)"/>
    <rect width="100" height="100" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="2"/></g></svg>`;
}
