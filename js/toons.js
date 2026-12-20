// The cast: six singers drawn in code so every part can move smoothly with your voice.
//
// One style, six different people (Playful Studio):
//   - clean flat shapes, no outlines, one shade tone per colour, Belt's five colours plus warm skin
//   - each singer is built on a different shape (narrow, wide, round, tall...) so the
//     silhouette alone tells you who it is
//   - each has their own eyes and their own mouth, so they don't sing the same way
//   - every singer is the same stack of named layers, in paint order:
//       layer-bg, layer-body, then inside the head: hair (back), layer-head, hair (low: a beard),
//       layer-face, hair (front: fringe, moustache), layer-accessory; and the mic hand on top.
//     Hair gets its own layers so a fringe can sit over the face.
// Coordinates fit the Belter frame (120 x 140). Round badges (data-bust="head") use viewBox "4 -2 112 112":
// head and shoulders without the mic, with the face in the middle of the circle.

const INK='#131124',PAPER='#fbf9ff',PINK='#ff6b8b',MINT='#2ee59d',GOLD='#ffb84d',SKY='#4cc9f0',VIOLET='#9b8aff';
const f=n=>(+n).toFixed(1);

// mouth shapes
const dee=(cx,y,W,H)=>`M${f(cx-W/2)} ${f(y)} C${f(cx-W/2)} ${f(y-H*.12)} ${f(cx+W/2)} ${f(y-H*.12)} ${f(cx+W/2)} ${f(y)} C${f(cx+W/2)} ${f(y+H*.75)} ${f(cx+W*.26)} ${f(y+H)} ${f(cx)} ${f(y+H)} C${f(cx-W*.26)} ${f(y+H)} ${f(cx-W/2)} ${f(y+H*.75)} ${f(cx-W/2)} ${f(y)} Z`;
const oh=(cx,y,W,H)=>`M${f(cx)} ${f(y)} C${f(cx+W*.55)} ${f(y)} ${f(cx+W*.55)} ${f(y+H)} ${f(cx)} ${f(y+H)} C${f(cx-W*.55)} ${f(y+H)} ${f(cx-W*.55)} ${f(y)} ${f(cx)} ${f(y)} Z`;
const smile=(cx,y,W)=>`M${f(cx-W/2)} ${f(y)} Q${f(cx)} ${f(y+W*.42)} ${f(cx+W/2)} ${f(y)} Q${f(cx)} ${f(y+W*.2)} ${f(cx-W/2)} ${f(y)} Z`;
const band=(cx,y,W,h)=>`M${f(cx-W/2)} ${f(y-2)} H${f(cx+W/2)} V${f(y+h)} H${f(cx-W/2)} Z`;

const mouthParts=(id,lip)=>`<path class="mouth" fill="#4a1830" stroke="none"/><clipPath id="${id}"><path class="mclip"/></clipPath><g clip-path="url(#${id})"><ellipse class="tongue" fill="#ff7f97"/><path class="teeth" fill="#fff"/></g>`;
const mic=skin=>`<g class="arm layer-accessory"><rect x="47" y="110" width="6.5" height="30" rx="3.2" fill="#2b2440" transform="rotate(12 50 112)"/><circle cx="52" cy="105" r="8" fill="#d8d3e6"/><path d="M46 102.5h12M45 105.5h14M46 108.5h12" stroke="#a8a1bd" stroke-width="1"/><rect x="43" y="116" width="15" height="11" rx="5.5" fill="${skin}"/></g>`;
const eyes=(id,x1,x2,y,rx,ry,lid,lashC=INK)=>`<g class="eyeOpen">${[x1,x2].map((x,i)=>`<g class="eye" data-x="${x}" data-y="${y}" data-rx="${rx}" data-ry="${ry}">
  <clipPath id="${id}e${i}"><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/></clipPath><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff"/>
  <g clip-path="url(#${id}e${i})"><ellipse class="pup" cx="${f(x+rx*.1)}" cy="${f(y+ry*.1)}" rx="${f(rx*.52)}" ry="${f(ry*.58)}" fill="${INK}"/>
  <rect class="lt" x="${x-rx-4}" y="${y-ry-30}" width="${rx*2+8}" height="30" fill="${lid}"/><rect class="lb" x="${x-rx-4}" y="${y+ry}" width="${rx*2+8}" height="30" fill="${lid}"/></g>
  <path class="sh" d="M${x-rx+1} ${y+1} Q${x} ${y+rx*.8} ${x+rx-1} ${y+1}" fill="none" stroke="${lashC}" stroke-width="2.6" stroke-linecap="round" opacity="0"/></g>`).join('')}</g>`;
const dots=(pts,r=2.9)=>pts.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x+1}" cy="${y-1}" r="${r*.32}" fill="#fff"/>`).join('');
const arcs=(pts,c=INK)=>`<path d="${pts.map(([x,y])=>`M${x-4.6} ${y+1.5} Q${x} ${y-3.6} ${x+4.6} ${y+1.5}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`;
const STAR='M0 -10 L2.9 -3.4 L10 -2.9 L4.6 1.8 L6.3 9 L0 5.2 L-6.3 9 L-4.6 1.8 L-10 -2.9 L-2.9 -3.4 Z';


// the shared pieces of a face
const cheeks=(a,b,y,c=PINK,o=.3)=>[a,b].map(x=>`<ellipse cx="${x}" cy="${y}" rx="5.2" ry="3.2" fill="${c}" opacity="${o}"/>`).join('');
const ear=(x,y,r,sk,sh)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${sk}"/><circle cx="${x}" cy="${y+.6}" r="${r*.52}" fill="${sh}"/>`;
const nose=(c,y=73)=>`<path d="M58.4 ${y} Q60 ${y+2.4} 61.6 ${y}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`;
// put the named layers together in paint order
const L=(c,x)=>x?`<g class="${c}">${x}</g>`:'';
const assemble=(head,mic,o)=>`${L('body layer-body',o.body)}<g class="hd">${L('layer-hair hair-back',o.back)}${L('layer-head',o.head)}${L('layer-hair hair-low',o.low)}${L('layer-face',o.face)}${L('layer-hair hair-front',o.front)}${L('layer-accessory',o.acc)}</g>${head?'':mic}`;

export const CHARS={
  // Vex: narrow and sharp. Half-shut eyes, a long dark fringe with a mint streak, and a flat little mouth; sings like she's above it all.
  vex:{glow:['#2ee59d','#9b8aff','#ff6b8b'],mood:(L,t,s)=>{const roll=((t/1000+s)%7.5)<1.1;return {top:L>.55?[.5+(L-.55)*1.4,.5+(L-.55)*1.4]:roll?[.3,.3]:[.52,.52],bot:[0,0],look:roll?[0,-3.4]:[Math.sin(t/3000+s)*1.2,.6],brow:roll?[-2,-2]:[0,0],blink:!roll};},
    tilt:-4,bob:.5,
    draw:(id,head)=>{const sk='#f6e0d4',sh='#e3c2b5',hr='#1f1838',hs='#33295c',lid='#8a6cc4';return assemble(head,mic(sk),{
    body:`<path d="M26 141 C27 123 37 112 50 109 L70 109 C83 112 93 123 94 141 Z" fill="#2a2150"/><path d="M70 109 C83 112 93 123 94 141 H77 C79 128 77 118 70 109 Z" fill="#1c1638"/>
      <path d="M50 109 L60 130 L70 109 Z" fill="${INK}"/><path d="M60 124 V141" stroke="${MINT}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="2 4"/><circle cx="40" cy="127" r="2.8" fill="${PINK}"/>`,
    back:`<path d="M33 56 C30 30 44 14 61 14 C80 14 92 30 88 56 L91 94 L81 85 L77 99 L68 88 H52 L43 99 L39 85 L29 94 Z" fill="${hr}"/>`,
    head:`<rect x="53" y="86" width="14" height="26" rx="5" fill="${sh}"/>
      <path d="M39 52 C39 34 48 26 60 26 C72 26 81 34 81 52 L81 66 C81 84 71 97 60 97 C49 97 39 84 39 66 Z" fill="${sk}"/>
      <path d="M72 30 C78 36 81 44 81 52 L81 66 C81 84 71 97 60 97 C69 90 74 79 74 64 C74 48 74 38 72 30 Z" fill="${sh}"/>`,
    face:`${cheeks(46,74,78)}${eyes(id,53.4,66.6,64,6.6,7.6,lid)}
      <path d="M46 62.5 L41 59.5 M74 62.5 L79 59.5" stroke="${hr}" stroke-width="2.4" stroke-linecap="round"/>
      <path class="brow" d="M47 53.5 L58 55.5" stroke="${hr}" stroke-width="3" stroke-linecap="round"/><path class="brow" d="M62 55.5 L73 53.5" stroke="${hr}" stroke-width="3" stroke-linecap="round"/>
      ${nose('#cba294',73)}${mouthParts(id)}`,
    front:`<path d="M36 54 C33 31 46 17 62 17 C79 17 89 31 86 50 C80 40 72 38 66 42 C62 46 59 51 54 57 C50 62 46 68 42 78 C38 70 36 62 36 54 Z" fill="${hr}"/>
      <path d="M72 19.5 C62 23 54 31 48 46 L52 44 C57 33 64 26 74 22 Z" fill="${MINT}"/><path d="M80 24 C86 30 88 40 86 50 L82 38 Z" fill="${hs}"/>
      <path d="M39 50 C37 62 38 76 42 88 L45.5 76 C43.5 68 42.5 58 43.5 50 Z M81 50 C83 62 82 76 78 86 L74.5 76 C76.5 68 77.5 58 76.5 50 Z" fill="${hr}"/>`,
    acc:`<rect x="52" y="99" width="16" height="5" rx="2.5" fill="${INK}"/><circle cx="60" cy="101.5" r="1.7" fill="${MINT}"/>`});},
    mouth:o=>{if(o<.1)return {d:'M56 82.5 Q60 81.2 64 82.5 Q60 82.2 56 82.5 Z'};const W=6+o*5,H=2+o*12;return {d:oh(60,81,W,H),t:[60,81+H,W*.36,H*.3]};}},

  // Big Lou: wide and square. Tiny eyes, a giant handlebar moustache, and a mouth that opens like a garage door.
  lou:{glow:['#ffb84d','#ff6b8b','#f2b38a'],mood:(L,t,s)=>{const wink=((t/1000+s)%6)<.35;return L>.35?{top:[.3,.3],bot:[.42,.42],look:[0,0],brow:[-4,-4]}:{top:[.1,wink?1:.42],bot:[0,wink?0:.12],look:[1.6,.4],brow:[-4.5,1],blink:false};},
    tilt:2,bob:1.6,
    draw:(id,head)=>{const sk='#eaa77a',sh='#cf8a5f',hr='#2a2026';return assemble(head,mic(sk),{
    body:`<path d="M-2 141 C0 118 16 104 42 101 L78 101 C104 104 120 118 122 141 Z" fill="#c93a62"/><path d="M78 101 C104 104 120 118 122 141 H100 C102 124 94 108 78 101 Z" fill="#a52a4c"/>
      <path d="M47 101 L60 128 L73 101 Z" fill="${PAPER}"/><path d="M42 101 L49 101 L60 128 L50 141 H30 C38 128 41 114 42 101 Z M78 101 L71 101 L60 128 L70 141 H90 C82 128 79 114 78 101 Z" fill="#a52a4c"/>
      <path d="M60 108 L47 101 V115 Z M60 108 L73 101 V115 Z" fill="${GOLD}"/><rect x="55.5" y="103.5" width="9" height="9" rx="2.4" fill="#e69a1c"/><path d="M82 122 L86.5 114 L91 122 Z" fill="${MINT}"/>`,
    head:`<path d="M47 86 H73 V103 C67 107 53 107 47 103 Z" fill="${sh}"/>${ear(28,66,6.5,sk,sh)}${ear(92,66,6.5,sk,sh)}
      <path d="M30 50 C30 32 44 24 60 24 C76 24 90 32 90 50 L91 72 C91 90 78 100 60 100 C42 100 29 90 29 72 Z" fill="${sk}"/>
      <path d="M82 30 C88 36 90 42 90 50 L91 72 C91 90 78 100 60 100 C80 92 84 76 84 56 C84 44 84 36 82 30 Z" fill="${sh}"/>`,
    face:`${cheeks(41,79,75,PINK,.38)}
      <path class="brow" d="M44 50 Q50 45 58 49" fill="none" stroke="${hr}" stroke-width="4.4" stroke-linecap="round"/><path class="brow" d="M62 49 Q70 45 76 50" fill="none" stroke="${hr}" stroke-width="4.4" stroke-linecap="round"/>
      ${eyes(id,53,67,61,6.6,7.6,sk)}<ellipse cx="60" cy="71.5" rx="6.8" ry="5.6" fill="${sh}"/><ellipse cx="58" cy="69.8" rx="2" ry="1.3" fill="#fff" opacity=".35"/>${mouthParts(id)}`,
    front:`<path d="M29 52 C23 24 44 8 66 10 C82 11 95 24 91 50 C88 39 78 31 63 31 C50 31 37 38 29 52 Z" fill="${hr}"/><path d="M44 21 C52 15 64 14 74 17" fill="none" stroke="#6a5668" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M29 52 L30 66 L35 61 L36 46 Z M91 50 L90 66 L85 61 L84 45 Z" fill="${hr}"/>
      <path d="M60 75 C54 72 46 73 42 77 C39 79 36 78 35 75 C34 83 41 87 48 84 C53 82 57 81 60 82.5 C63 81 67 82 72 84 C79 87 86 83 85 75 C84 78 81 79 78 77 C74 73 66 72 60 75 Z" fill="${hr}"/>
      <path d="M48 77 C53 75.5 57 76 60 77.5" fill="none" stroke="#6a5668" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>`});},
    mouth:o=>{if(o<.1)return {d:'M52 87.6 Q59 91.2 68.4 85 Q60.5 89.6 52 87.6 Z'};const W=14+o*10,H=2+o*14;return {d:dee(60,81,W,H),t:[60,81+H,W*.3,H*.32]};}},

  // Moxie: a raccoon DJ. Wide head with cheek tufts, a bandit mask, big headphones, and little fangs when he lets rip.
  moxie:{glow:['#4cc9f0','#ffb84d','#9b8aff'],mood:(L,t,s)=>L>.4?{top:[0,0],bot:[0,0],look:[0,0],brow:[0,0],tilt:[0,0]}:{top:[.34,.34],bot:[.08,.08],tilt:[16,-16],look:[Math.sin(t/650+s)>0?2:-2,.4],brow:[0,0]},
    tilt:0,bob:1.2,
    draw:(id,head)=>{const fur='#9a95aa',fs='#7f7a90',dk='#2b2733';return assemble(head,mic(fur),{
    body:`<path d="M16 141 C18 124 28 113 43 109 L77 109 C92 113 102 124 104 141 Z" fill="${GOLD}"/><path d="M77 109 C92 113 102 124 104 141 H86 C88 128 84 117 77 109 Z" fill="#e8982a"/>
      <path d="M52 110 V124 M68 110 V124" stroke="${PAPER}" stroke-width="2.2" stroke-linecap="round"/><path d="M44 130 H76 L74 141 H46 Z" fill="#e8982a"/>`,
    head:`<path d="M36 38 L27 11 L52 26 Z M84 38 L93 11 L68 26 Z" fill="${fur}"/><path d="M37 31 L33 18 L45 26 Z M83 31 L87 18 L75 26 Z" fill="#ff9fb8"/>
      <path d="M24 60 C24 36 42 23 60 23 C78 23 96 36 96 60 C96 66 94 70 98 76 L88 78 C84 90 72 99 60 99 C48 99 36 90 32 78 L22 76 C26 70 24 66 24 60 Z" fill="${fur}"/>
      <path d="M96 60 C96 66 94 70 98 76 L88 78 C84 90 72 99 60 99 C78 92 88 78 88 58 C88 44 82 32 74 26 C88 30 96 44 96 60 Z" fill="${fs}"/>`,
    low:`<path d="M52 30 L55 41 M60 28 V41 M68 30 L65 41" stroke="${fs}" stroke-width="2.6" stroke-linecap="round" fill="none"/>`,
    face:`<path d="M28 58 C34 48 48 49 55 56 C58 58.5 62 58.5 65 56 C72 49 86 48 92 58 C90 69 81 72 72 70 C66 68.5 64 65 60 65 C56 65 54 68.5 48 70 C39 72 30 69 28 58 Z" fill="${dk}"/>
      <path d="M42 76 C42 68 50 65 60 65 C70 65 78 68 78 76 C78 89 69 97 60 97 C51 97 42 89 42 76 Z" fill="#f4f0fa"/>
      ${eyes(id,47,73,60,6.4,7.2,dk,'#fff')}${mouthParts(id)}
      <path d="M60 77 V81.5" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/><path d="M54.5 72.5 C54.5 70 65.5 70 65.5 72.5 C65.5 75.5 61.5 78 60 78 C58.5 78 54.5 75.5 54.5 72.5 Z" fill="${INK}"/><ellipse cx="58" cy="71.6" rx="1.7" ry=".9" fill="#fff" opacity=".5"/>`,
    acc:`<path d="M29 46 C29 17 91 17 91 46" fill="none" stroke="${dk}" stroke-width="5" stroke-linecap="round"/>
      <rect x="16.5" y="43" width="14" height="23" rx="7" fill="${SKY}"/><rect x="19" y="46" width="6" height="17" rx="3" fill="#2fa9d4"/>
      <rect x="89.5" y="43" width="14" height="23" rx="7" fill="${SKY}"/><rect x="95" y="46" width="6" height="17" rx="3" fill="#2fa9d4"/>`});},
    mouth:o=>{const y=81.5;if(o<.1)return {d:`M53 ${y} Q56.5 ${y+4.5} 60 ${y} Q63.5 ${y+4.5} 67 ${y} Q63.5 ${y+3} 60 ${y+.6} Q56.5 ${y+3} 53 ${y} Z`};
      const W=10+o*8,H=2+o*11,l=60-W/2,r=60+W/2;return {d:dee(60,y,W,H),t:[60,y+H,W*.3,H*.3],teeth:`M${f(l+1)} ${y-2} h3.6 l-1.8 5.6 Z M${f(r-4.6)} ${y-2} h3.6 l-1.8 5.6 Z`};}},

  // Dot: small and round. Giant glasses, a giant bun, and the biggest voice in the room.
  dot:{glow:['#2ee59d','#ff6b8b','#fff1a8'],mood:(L,t,s)=>({top:L>.35?[.5,.5]:[.12,.12],bot:L>.35?[.5,.5]:[.36,.36],look:[0,.5],brow:[-1-L*3,-1-L*3],blink:L<.35}),
    tilt:0,bob:2.2,
    draw:(id,head)=>{const sk='#8a5535',sh='#6f4128',hr='#d9d0f2',hs='#b9acea';return assemble(head,mic(sk),{
    body:`<path d="M30 141 C31 126 39 116 50 113 L70 113 C81 116 89 126 90 141 Z" fill="${MINT}"/><path d="M70 113 C81 116 89 126 90 141 H77 C78 130 75 120 70 113 Z" fill="#1fbd85"/>
      <path d="M50 113 C54 121 66 121 70 113 Z" fill="${sh}"/><path d="M42 134 H78" stroke="${PAPER}" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>`,
    back:`<circle cx="60" cy="22" r="14" fill="${hr}"/><path d="M60 8 A14 14 0 0 1 74 22 A14 14 0 0 1 60 36 C68 30 70 16 60 8 Z" fill="${hs}"/><path d="M52 18 Q60 12 68 18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>`,
    head:`<rect x="55" y="88" width="10" height="26" fill="${sh}"/>${ear(33,70,4.8,sk,sh)}${ear(87,70,4.8,sk,sh)}
      <circle cx="60" cy="66" r="27" fill="${sk}"/><path d="M78 46 C90 56 90 76 78 88 C70 94 62 93 60 93 C78 90 84 70 78 46 Z" fill="${sh}"/>`,
    face:`${cheeks(43,77,79,PINK,.32)}
      <path class="brow" d="M44 51 Q50 48 56 50.5" fill="none" stroke="${hs}" stroke-width="2.8" stroke-linecap="round"/><path class="brow" d="M64 50.5 Q70 48 76 51" fill="none" stroke="${hs}" stroke-width="2.8" stroke-linecap="round"/>
      ${eyes(id,51,69,66,6,7,sk)}${mouthParts(id)}`,
    front:`<path d="M33 64 C31 42 44 30 60 30 C76 30 89 42 87 64 C82 49 72 41 60 41 C48 41 38 49 33 64 Z" fill="${hr}"/><path d="M60 41 C52 41 44 46 38 54" fill="none" stroke="${hs}" stroke-width="2" stroke-linecap="round"/><ellipse cx="60" cy="33.5" rx="10" ry="3.6" fill="${PINK}"/>`,
    acc:`<circle cx="33" cy="77" r="3.2" fill="${GOLD}"/><circle cx="87" cy="77" r="3.2" fill="${GOLD}"/>
      <circle cx="50" cy="66" r="10.4" fill="${SKY}" opacity=".16"/><circle cx="70" cy="66" r="10.4" fill="${SKY}" opacity=".16"/>
      <circle cx="50" cy="66" r="10.4" fill="none" stroke="${PINK}" stroke-width="3.6"/><circle cx="70" cy="66" r="10.4" fill="none" stroke="${PINK}" stroke-width="3.6"/><path d="M60.4 65 H59.6" stroke="${PINK}" stroke-width="3.4"/>
      <path d="M42 60 Q45 57.5 48.5 57.8" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>`});},
    mouth:o=>{if(o<.1)return {d:smile(60,82.5,9)};const W=8+o*12,H=2+o*10.5;return {d:oh(60,80.5,W,H),t:[60,80.5+H,W*.34,H*.3]};}},

  // Rio: the pop star. Two big purple puffs, star shades that never come off, and a full-teeth grin.
  rio:{glow:['#ff6b8b','#ffb84d','#9b8aff'],mood:(L,t,s)=>{const p=((t/1000+s)%3.2)/3.2;return {top:[],bot:[],look:[0,0],brow:[-L*3,-L*3],shades:-L*1.5,glint:-30+p*120,spark:L>.7,blink:false};},
    tilt:3,bob:1.4,
    draw:(id,head)=>{const sk='#c68a5e',sh='#a87048',hr='#6b3fb5',hs='#4a2378';const sp=(x,y,s)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1 Z" fill="#fff"/>`;return assemble(head,mic(sk),{
    body:`<path d="M20 141 C22 124 32 113 46 110 L74 110 C88 113 98 124 100 141 Z" fill="${PINK}"/><path d="M74 110 C88 113 98 124 100 141 H84 C86 128 82 118 74 110 Z" fill="#e8506f"/>
      <path d="M54 109 L60 122 L66 109 Z" fill="${INK}"/><path d="M46 110 L54 109 L60 122 L50 134 Z M74 110 L66 109 L60 122 L70 134 Z" fill="${GOLD}"/><circle cx="32" cy="130" r="2.4" fill="${GOLD}"/><circle cx="88" cy="130" r="2.4" fill="${GOLD}"/>`,
    back:`<circle cx="33" cy="30" r="18" fill="${hr}"/><circle cx="87" cy="30" r="18" fill="${hr}"/><path d="M33 12 A18 18 0 0 1 33 48 C42 40 44 22 33 12 Z M87 12 A18 18 0 0 1 87 48 C96 40 98 22 87 12 Z" fill="${hs}" opacity=".65"/>
      <path d="M24 24 Q28 18 34 17 M78 24 Q82 18 88 17" fill="none" stroke="#a98bff" stroke-width="2.2" stroke-linecap="round"/>`,
    head:`<rect x="54" y="88" width="12" height="24" rx="4" fill="${sh}"/>${ear(36,68,5.5,sk,sh)}${ear(84,68,5.5,sk,sh)}
      <path d="M37 58 C37 38 47 28 60 28 C73 28 83 38 83 58 L83 68 C83 86 72 97 60 97 C48 97 37 86 37 68 Z" fill="${sk}"/>
      <path d="M74 33 C80 40 83 48 83 58 L83 68 C83 86 72 97 60 97 C71 90 76 80 76 66 C76 50 76 40 74 33 Z" fill="${sh}"/>`,
    face:`${cheeks(43,77,79,PINK,.32)}
      <path class="brow" d="M41 50 Q47 46.5 54 49.5" fill="none" stroke="${hs}" stroke-width="2.8" stroke-linecap="round"/><path class="brow" d="M66 49.5 Q73 46.5 79 50" fill="none" stroke="${hs}" stroke-width="2.8" stroke-linecap="round"/>
      ${mouthParts(id,'#d6336c')}`,
    front:`<path d="M36 60 C34 36 46 24 60 24 C74 24 86 36 84 60 C80 46 72 38 60 36 C48 38 40 46 36 60 Z" fill="${hr}"/>
      <ellipse cx="42" cy="42" rx="6.4" ry="3.8" fill="${GOLD}" transform="rotate(-40 42 42)"/><ellipse cx="78" cy="42" rx="6.4" ry="3.8" fill="${GOLD}" transform="rotate(40 78 42)"/>`,
    acc:`<circle cx="36" cy="80" r="6" fill="none" stroke="${GOLD}" stroke-width="2.2"/><circle cx="84" cy="80" r="6" fill="none" stroke="${GOLD}" stroke-width="2.2"/>
      <g class="shades"><clipPath id="${id}st">${[48,72].map(x=>`<path transform="translate(${x} 63)" d="${STAR}"/>`).join('')}</clipPath>
      <path d="M56 62 Q60 60 64 62" fill="none" stroke="${GOLD}" stroke-width="2.4"/>
      ${[48,72].map(x=>`<path transform="translate(${x} 63)" d="${STAR}" fill="${INK}" stroke="${GOLD}" stroke-width="2.4" stroke-linejoin="round"/>`).join('')}
      <g clip-path="url(#${id}st)"><path class="glint" d="M30 80 L40 80 L52 46 L42 46 Z M44 80 L48 80 L60 46 L56 46 Z" fill="#fff" opacity=".85"/></g>
      <g class="spark" opacity="0">${sp(37,51,1.3)}${sp(83,51,1.1)}${sp(60,74,.8)}</g></g>`});},
    mouth:o=>{const W=15+o*4,H=4.6+o*12,y=81;return {d:dee(60,y,W,H),t:[60,y+H+1,W*.3,H*.26],teeth:band(60,y,W,Math.min(3.4,H*.7))};}},

  // Buck: tall and long. Tan hat down low, orange beard up high, and a warm round mouth somewhere in the middle.
  buck:{glow:['#4cc9f0','#ff9a4d','#ffe08a'],mood:(L,t,s)=>({top:L>.4?[.3,.3]:[.46,.46],bot:[.06,.06],look:[-1.2,.6],brow:[0,0],wheat:L>.15?-4:Math.sin(t/480+s)*9}),
    tilt:-2,bob:1,
    draw:(id,head)=>{const sk='#f2c4a0',sh='#dfa67e',bd='#e5702b',bd2='#bf5520',hat='#e3c48a',hs='#c9a566';return assemble(head,mic(sk),{
    body:`<path d="M16 141 C18 123 30 112 46 109 L74 109 C90 112 102 123 104 141 Z" fill="#4c8fd6"/><path d="M74 109 C90 112 102 123 104 141 H88 C90 128 86 117 74 109 Z" fill="#3a74b8"/>
      <path d="M60 124 V141" stroke="#3a74b8" stroke-width="2"/><rect x="74" y="123" width="13" height="10" rx="2.4" fill="#3a74b8"/>
      <path d="M43 108 C50 114 70 114 77 108 L73 118 L60 128 L47 118 Z" fill="${PINK}"/><path d="M60 128 L56 120 M60 128 L64 120" stroke="#e8506f" stroke-width="2" stroke-linecap="round"/>`,
    head:`<rect x="53" y="88" width="14" height="22" fill="${sh}"/>${ear(38,62,5,sk,sh)}${ear(82,62,5,sk,sh)}
      <path d="M40 40 C40 30 48 26 60 26 C72 26 80 30 80 40 L80 72 C80 88 70 98 60 98 C50 98 40 88 40 72 Z" fill="${sk}"/>
      <path d="M72 29 C78 31 80 34 80 40 L80 72 C80 88 70 98 60 98 C70 90 73 80 73 66 C73 50 73 36 72 29 Z" fill="${sh}"/>`,
    low:`<path d="M38 62 C40 68 46 73 60 73 C74 73 80 68 82 62 L83 79 C83 95 72 106 60 106 C48 106 37 95 37 79 Z" fill="${bd}"/><path d="M82 62 L83 79 C83 95 72 106 60 106 C74 98 77 86 77 72 C79 70 81 67 82 62 Z" fill="${bd2}"/>`,
    face:`${cheeks(46,74,63,PINK,.3)}
      <path class="brow" d="M46 46.5 Q52 43.5 58 46" fill="none" stroke="${bd2}" stroke-width="3.6" stroke-linecap="round"/><path class="brow" d="M62 46 Q68 43.5 74 46.5" fill="none" stroke="${bd2}" stroke-width="3.6" stroke-linecap="round"/>
      ${eyes(id,53.4,66.6,55.5,6.2,7.2,sk)}<ellipse cx="60" cy="64" rx="5" ry="5.4" fill="#f0907a"/><ellipse cx="58.4" cy="62.2" rx="1.6" ry="1" fill="#fff" opacity=".45"/>${mouthParts(id)}`,
    front:`<path d="M60 71 C54 68.5 47 70.5 44 75 C49 77.5 55 77 60 75 C65 77 71 77.5 76 75 C73 70.5 66 68.5 60 71 Z" fill="${bd2}"/>`,
    acc:`<g class="wheat"><path d="M65 81 L90 72" stroke="#e8c15a" stroke-width="1.8" stroke-linecap="round"/>${[[84,73.2,-20],[87,72,-20],[90,71,-20],[85.5,71,40],[88.5,70,40]].map(([x,y,a])=>`<ellipse cx="${x}" cy="${y}" rx="2.4" ry="1.2" fill="${GOLD}" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g>
      <path d="M8 32 C26 42 94 42 112 32 C108 41 92 46 60 46 C28 46 12 41 8 32 Z" fill="${hs}"/><path d="M8 32 C26 42 94 42 112 32 C100 38 76 40 60 40 C44 40 20 38 8 32 Z" fill="${hat}"/>
      <path d="M36 35 C34 15 43 5 51 10 C55 5 65 5 69 10 C77 5 86 15 84 35 C70 40 50 40 36 35 Z" fill="${hat}"/><path d="M76 8 C84 12 87 22 84 35 C80 37 76 38.5 72 39 C77 28 77 16 76 8 Z" fill="${hs}"/>
      <path d="M36 30 C50 34 70 34 84 30 L84 35 C70 40 50 40 36 35 Z" fill="#8a5a2b"/><path transform="translate(60 34.2) scale(.42)" d="${STAR}" fill="${GOLD}"/>`});},
    mouth:o=>{if(o<.1)return {d:smile(60,80.5,8)};const W=10+o*8,H=2+o*12,y=79.5;return {d:dee(60,y,W,H),t:[60,y+H,W*.32,H*.3],teeth:band(60,y,W*.7,Math.min(2.6,H*.3))};}},
};

// Every singer sits on a soft stage disc of their own colour (the first of their glow colours, lit from one side by the second).
function stage(svg,C){
  const NS='http://www.w3.org/2000/svg',g=document.createElementNS(NS,'g');g.setAttribute('class','layer-bg');
  g.innerHTML=`<circle cx="60" cy="72" r="54" fill="${C.glow[0]}" opacity=".2"/><circle cx="72" cy="58" r="32" fill="${C.glow[1]}" opacity=".16"/><circle cx="60" cy="72" r="54" fill="none" stroke="${C.glow[0]}" stroke-width="1.4" opacity=".35"/>`;
  svg.prepend(g);
}
export function buildChar(svg,key){
  const C=CHARS[key]||CHARS.vex,head=svg.dataset.bust==='head',id='c'+Math.random().toString(36).slice(2,8);svg.innerHTML=C.draw(id,head);stage(svg,C);
  const q=k=>svg.querySelector(k),qa=k=>[...svg.querySelectorAll(k)];
  const eyesEl=qa('.eye').map(e=>({x:+e.dataset.x,y:+e.dataset.y,rx:+e.dataset.rx,ry:+e.dataset.ry,pup:e.querySelector('.pup'),lt:e.querySelector('.lt'),lb:e.querySelector('.lb'),sh:e.querySelector('.sh')}));
  const b={svg,char:C,hd:q('.hd'),eyes:eyesEl,brows:qa('.brow'),mouth:q('.mouth'),mclip:q('.mclip'),tongue:q('.tongue'),teeth:q('.teeth'),arm:q('.arm'),shades:q('.shades'),glint:q('.glint'),spark:q('.spark'),wheat:q('.wheat'),seed:Math.random()*10,sm:0};
  poseChar(b,0,0,0);svg._b=b;return b;
}
export function poseChar(b,loud,lift,t){
  const C=b.char;b.sm+=(loud-b.sm)*.22;const L=Math.max(0,Math.min(1,b.sm)),o=Math.max(0,(L-.06)/.94),m=C.mouth(o,t,b.seed);
  b.mouth.setAttribute('d',m.d);b.mclip.setAttribute('d',m.d);b.teeth.setAttribute('d',m.teeth||'');
  const tg=m.t||[0,0,0,0];b.tongue.setAttribute('cx',f(tg[0]));b.tongue.setAttribute('cy',f(tg[1]));b.tongue.setAttribute('rx',f(tg[2]));b.tongue.setAttribute('ry',f(tg[3]));
  // each singer's own eyes: how far the lids come down, slant, and where they look; plus a blink every few seconds
  const md=C.mood(L,t,b.seed),blink=md.blink!==false&&((t/1000+b.seed)%4.4)<.12;
  b.eyes.forEach((e,i)=>{const top=blink?1:Math.min(1,md.top[i]),bot=Math.min(1,md.bot[i]),tilt=(md.tilt||[0,0])[i],shut=top+bot>=.97;
    e.lt.setAttribute('transform',`translate(0 ${f(top*2*e.ry)}) rotate(${tilt} ${e.x} ${f(e.y-e.ry)})`);e.lb.setAttribute('transform',`translate(0 ${f(-bot*2*e.ry)})`);
    e.pup.setAttribute('transform',`translate(${f(md.look[0])} ${f(md.look[1])})`);e.sh.setAttribute('opacity',shut?1:0);
    e.pup.parentNode.parentNode.querySelector('ellipse').setAttribute('opacity',shut?0:1);e.pup.parentNode.setAttribute('opacity',shut?0:1);});
  b.brows.forEach((br,i)=>br.setAttribute('transform',`translate(0 ${f(-L*2-lift*2+(md.brow||[0,0])[i%2])})`));
  if(b.shades)b.shades.setAttribute('transform',`translate(0 ${f(md.shades||0)})`);
  if(b.glint)b.glint.setAttribute('transform',`translate(${f(md.glint||0)} 0)`);
  if(b.spark)b.spark.setAttribute('opacity',md.spark?1:0);
  if(b.wheat)b.wheat.setAttribute('transform',`rotate(${f(md.wheat||0)} 65 81)`);
  const bob=Math.sin(t/420+b.seed)*(.4+L*C.bob),tilt=C.tilt+Math.sin(t/1100+b.seed)*1.4-L*3;
  b.hd.setAttribute('transform',`translate(0 ${f(bob-lift*2)}) rotate(${f(tilt)} 60 100)`);
  if(b.arm)b.arm.setAttribute('transform',`translate(0 ${f(-L*3)})`);
}
