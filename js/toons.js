// The cast: six singers drawn in code so every part can move smoothly with your voice.
//
// One style, six different people:
//   - flat shapes, no outlines, one shadow tone per colour, Belt's own palette
//   - each singer is built on a different shape (narrow, wide, round, tall...) so the
//     silhouette alone tells you who it is
//   - each has their own eyes and their own mouth, so they don't sing the same way
// Coordinates fit the Belter frame (120 x 140). Round badges (data-bust="head") use viewBox "4 -2 112 112":
// head and shoulders without the mic, with the face in the middle of the circle.

const INK='#131124',PAPER='#fbf9ff',PINK='#ff6b8b',MINT='#2ee59d',GOLD='#ffb84d',SKY='#4cc9f0';
const f=n=>(+n).toFixed(1);

// mouth shapes
const dee=(cx,y,W,H)=>`M${f(cx-W/2)} ${f(y)} C${f(cx-W/2)} ${f(y-H*.12)} ${f(cx+W/2)} ${f(y-H*.12)} ${f(cx+W/2)} ${f(y)} C${f(cx+W/2)} ${f(y+H*.75)} ${f(cx+W*.26)} ${f(y+H)} ${f(cx)} ${f(y+H)} C${f(cx-W*.26)} ${f(y+H)} ${f(cx-W/2)} ${f(y+H*.75)} ${f(cx-W/2)} ${f(y)} Z`;
const oh=(cx,y,W,H)=>`M${f(cx)} ${f(y)} C${f(cx+W*.55)} ${f(y)} ${f(cx+W*.55)} ${f(y+H)} ${f(cx)} ${f(y+H)} C${f(cx-W*.55)} ${f(y+H)} ${f(cx-W*.55)} ${f(y)} ${f(cx)} ${f(y)} Z`;
const smile=(cx,y,W)=>`M${f(cx-W/2)} ${f(y)} Q${f(cx)} ${f(y+W*.42)} ${f(cx+W/2)} ${f(y)} Q${f(cx)} ${f(y+W*.2)} ${f(cx-W/2)} ${f(y)} Z`;
const band=(cx,y,W,h)=>`M${f(cx-W/2)} ${f(y-2)} H${f(cx+W/2)} V${f(y+h)} H${f(cx-W/2)} Z`;

const mouthParts=(id,lip)=>`<path class="mouth" fill="#4a1830" stroke="none"/><clipPath id="${id}"><path class="mclip"/></clipPath><g clip-path="url(#${id})"><ellipse class="tongue" fill="#ff7f97"/><path class="teeth" fill="#fff"/></g>`;
const mic=skin=>`<g class="arm"><rect x="47" y="110" width="6.5" height="30" rx="3.2" fill="#2b2440" transform="rotate(12 50 112)"/><circle cx="52" cy="105" r="8" fill="#d8d3e6"/><path d="M46 102.5h12M45 105.5h14M46 108.5h12" stroke="#a8a1bd" stroke-width="1"/><rect x="43" y="116" width="15" height="11" rx="5.5" fill="${skin}"/></g>`;
const eyes=(id,x1,x2,y,rx,ry,lid,lashC=INK)=>`<g class="eyeOpen">${[x1,x2].map((x,i)=>`<g class="eye" data-x="${x}" data-y="${y}" data-rx="${rx}" data-ry="${ry}">
  <clipPath id="${id}e${i}"><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}"/></clipPath><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff"/>
  <g clip-path="url(#${id}e${i})"><ellipse class="pup" cx="${f(x+rx*.1)}" cy="${f(y+ry*.1)}" rx="${f(rx*.52)}" ry="${f(ry*.58)}" fill="${INK}"/>
  <rect class="lt" x="${x-rx-4}" y="${y-ry-30}" width="${rx*2+8}" height="30" fill="${lid}"/><rect class="lb" x="${x-rx-4}" y="${y+ry}" width="${rx*2+8}" height="30" fill="${lid}"/></g>
  <path class="sh" d="M${x-rx+1} ${y+1} Q${x} ${y+rx*.8} ${x+rx-1} ${y+1}" fill="none" stroke="${lashC}" stroke-width="2.6" stroke-linecap="round" opacity="0"/></g>`).join('')}</g>`;
const dots=(pts,r=2.9)=>pts.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x+1}" cy="${y-1}" r="${r*.32}" fill="#fff"/>`).join('');
const arcs=(pts,c=INK)=>`<path d="${pts.map(([x,y])=>`M${x-4.6} ${y+1.5} Q${x} ${y-3.6} ${x+4.6} ${y+1.5}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`;
const STAR='M0 -10 L2.9 -3.4 L10 -2.9 L4.6 1.8 L6.3 9 L0 5.2 L-6.3 9 L-4.6 1.8 L-10 -2.9 L-2.9 -3.4 Z';


// Every singer is built from the same stack of named layers, in paint order: bg, body, then (on the head, which tilts and bobs as one)
// head (neck, ears, skull, anything that sits behind the face), face (cheeks, brows, eyes, nose, mouth), hair (what falls over the face)
// and accessory (glasses, hat, headphones); the held mic is its own accessory layer. Hair sits over the face so a fringe can cover a brow.
const scene=(c,bust,skin,P)=>`<g class="layer-bg"><path d="M60 2 L100 114 H20 Z" fill="${PAPER}" opacity=".05"/><circle cx="60" cy="72" r="54" fill="${c}" opacity=".16"/><circle cx="60" cy="72" r="38" fill="${c}" opacity=".12"/><ellipse cx="60" cy="130" rx="46" ry="7" fill="#000" opacity=".22"/></g>
<g class="layer-body">${P.body}</g><g class="hd"><g class="layer-head">${P.head}</g><g class="layer-face">${P.face}</g><g class="layer-hair">${P.hair}</g><g class="layer-accessory">${P.acc}</g></g>${bust?'':`<g class="layer-accessory layer-prop">${mic(skin)}</g>`}`;
const blush=(x1,x2,y,r=5)=>`<ellipse cx="${x1}" cy="${y}" rx="${r}" ry="${r*.6}" fill="${PINK}" opacity=".3"/><ellipse cx="${x2}" cy="${y}" rx="${r}" ry="${r*.6}" fill="${PINK}" opacity=".3"/>`;
const nose=(x,y,c)=>`<path d="M${x-1.5} ${y} Q${x} ${y+2.2} ${x+1.5} ${y}" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`;
const jaw=(c,l=45,r=75,y=84,b=96)=>`<path d="M${l} ${y} C${l+3} ${b-4} 54 ${b} 60 ${b} C66 ${b} ${r-3} ${b-4} ${r} ${y} C${r-3} ${y+6} 66 ${y+7} 60 ${y+7} C54 ${y+7} ${l+3} ${y+6} ${l} ${y} Z" fill="${c}" opacity=".7"/>`;
const brow=(d,c,w=3)=>`<path class="brow" d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;

export const CHARS={
  // Vex: narrow and sharp. Half-shut eyes, flat little mouth; sings like she's above it all.
  vex:{glow:['#2ee59d','#c9a8ff','#ff6b8b'],mood:(L,t,s)=>{const roll=((t/1000+s)%7.5)<1.1;return {top:L>.55?[.5+(L-.55)*1.4,.5+(L-.55)*1.4]:roll?[.3,.3]:[.52,.52],bot:[0,0],look:roll?[0,-3.4]:[Math.sin(t/3000+s)*1.2,.6],brow:roll?[-2,-2]:[0,0],blink:!roll};},
    tilt:-4,bob:.5,
    draw:(id,head)=>{const sk='#f6e1d6',sh='#dcc1b3',hr='#241a3d',lid='#7a5fa8';return scene('#2ee59d',head,sk,{
      body:`<path d="M26 141 C27 123 37 112 50 109 L70 109 C83 112 93 123 94 141 Z" fill="#2f2750"/><path d="M50 109 L60 128 L52 141 H40 C41 128 44 117 50 109 Z M70 109 L60 128 L68 141 H80 C79 128 76 117 70 109 Z" fill="${hr}"/><path d="M52 109 L60 126 L68 109 Z" fill="${PINK}"/><circle cx="82" cy="126" r="2.6" fill="${MINT}"/><circle cx="38" cy="130" r="2.2" fill="${GOLD}"/>`,
      head:`<path d="M31 56 C28 32 42 13 62 13 C81 13 93 29 90 54 L93 84 L84 76 L82 96 L72 84 L48 84 L38 96 L36 76 L27 84 Z" fill="${hr}"/><rect x="54" y="86" width="12" height="26" rx="4" fill="${sh}"/><rect x="54" y="98" width="12" height="5" fill="${hr}"/><circle cx="60" cy="100.5" r="1.7" fill="${MINT}"/>
        <path d="M40 56 C40 35 48 25 60 25 C72 25 80 35 80 56 L80 68 C80 85 70 96 60 96 C50 96 40 85 40 68 Z" fill="${sk}"/>${jaw(sh)}`,
      face:`${blush(46,74,76)}${eyes(id,53.4,66.6,64,6.6,7.6,lid)}${brow('M47 53.5 L58 55.5',hr)}${brow('M62 55.5 L73 53.5',hr)}${nose(60,72,sh)}${mouthParts(id)}`,
      hair:`<path d="M38 34 L32 12 L47 24 L53 6 L62 22 L72 8 L74 24 L87 14 L84 38 Z" fill="${hr}"/><path d="M33 56 C30 34 42 18 61 18 C80 18 91 33 88 55 C84 44 76 38 62 38 C50 38 38 44 33 56 Z" fill="${hr}"/>
        <path d="M88 44 C86 28 74 20 60 21 C46 22 36 34 35 52 C35 62 37 72 41 82 L45 70 L48 78 L51 62 L56 60 L61 54 C66 48 70 46 74 45 C79 43 84 43 88 44 Z" fill="${hr}"/>
        <path d="M73 21 C62 25 54 34 50 48 L54 46 C58 37 64 30 75 24 Z" fill="${MINT}"/><path d="M86 34 C88.5 40 89 47 88 55 L84.5 43 Z" fill="${hr}"/>`,
      acc:`<circle cx="39" cy="77" r="3" fill="none" stroke="${MINT}" stroke-width="1.8"/><circle cx="81" cy="77" r="3" fill="none" stroke="${MINT}" stroke-width="1.8"/>`});},
    mouth:o=>{if(o<.1)return {d:'M56 82.5 Q60 81.2 64 82.5 Q60 82.2 56 82.5 Z'};const W=6+o*5,H=2+o*12;return {d:oh(60,81,W,H),t:[60,81+H,W*.36,H*.3]};}},

  // Big Lou: wide and square. Tiny eyes, giant moustache, and a mouth that opens like a garage door.
  lou:{glow:['#ffb84d','#ff7a9c','#f2b38a'],mood:(L,t,s)=>{const wink=((t/1000+s)%6)<.35;return L>.35?{top:[.3,.3],bot:[.42,.42],look:[0,0],brow:[-4,-4]}:{top:[.1,wink?1:.42],bot:[0,wink?0:.12],look:[1.6,.4],brow:[-4.5,1],blink:false};},
    tilt:2,bob:1.6,
    draw:(id,head)=>{const sk='#eaa77a',sh='#d48c5e',hr='#2a2026';return scene('#ffb84d',head,sk,{
      body:`<path d="M-2 141 C0 118 16 104 42 101 L78 101 C104 104 120 118 122 141 Z" fill="${PINK}"/><path d="M-2 141 C0 118 16 104 42 101 L50 101 C40 114 38 128 38 141 Z" fill="#d94f6b"/><path d="M44 101 L60 126 L76 101 Z" fill="${PAPER}"/><path d="M52 101 L60 114 L68 101 Z" fill="#e8e1f5"/>
        ${[121,130].map(y=>`<circle cx="60" cy="${y+4}" r="2.8" fill="${GOLD}"/>`).join('')}<path d="M86 118 L92 111 L98 118 Z" fill="${MINT}"/>`,
      head:`<path d="M47 88 H73 V104 C67 108 53 108 47 104 Z" fill="${sh}"/><circle cx="28" cy="66" r="6.5" fill="${sk}"/><circle cx="92" cy="66" r="6.5" fill="${sk}"/>
        <path d="M28 52 C28 32 42 22 60 22 C78 22 92 32 92 52 L92 72 C92 90 78 100 60 100 C42 100 28 90 28 72 Z" fill="${sk}"/>${jaw(sh,38,82,86,98)}`,
      face:`${blush(40,80,72,6)}${brow('M44 50 Q50 45 58 49',hr,4.4)}${brow('M62 49 Q70 45 76 50',hr,4.4)}${eyes(id,53,67,61,6.6,7.6,sk)}<ellipse cx="60" cy="71.5" rx="6.6" ry="5.4" fill="${sh}"/><ellipse cx="58.4" cy="69.8" rx="2" ry="1.4" fill="#fff" opacity=".28"/>${mouthParts(id)}`,
      hair:`<path d="M28 50 C26 28 44 14 62 15 C80 16 94 28 92 50 C88 38 78 32 62 32 C46 32 36 38 28 50 Z" fill="${hr}"/><path d="M44 22 C52 16 64 15 74 18" fill="none" stroke="#5a4a58" stroke-width="2.4" stroke-linecap="round"/><path d="M28 52 L29 68 L34 62 L35 46 Z M92 50 L91 68 L86 62 L85 45 Z" fill="${hr}"/>
        <path d="M60 76 C54 72.5 46 74 41.5 79 C39.5 81.5 36.5 81 35 77.5 C35 85 43 87 49 83.5 C53 81.5 57 81.5 60 83 C63 81.5 67 81.5 71 83.5 C77 87 85 85 85 77.5 C83.5 81 80.5 81.5 78.5 79 C74 74 66 72.5 60 76 Z" fill="${hr}"/><path d="M47 79 C52 77 56 78 58 80" fill="none" stroke="#5a4a58" stroke-width="1.6" stroke-linecap="round"/>`,
      acc:`<circle cx="28" cy="75" r="4.6" fill="none" stroke="${GOLD}" stroke-width="2.2"/><circle cx="92" cy="75" r="4.6" fill="none" stroke="${GOLD}" stroke-width="2.2"/>`});},
    mouth:o=>{if(o<.1)return {d:'M52 87.6 Q59 91.2 68.4 85 Q60.5 89.6 52 87.6 Z'};const W=14+o*10,H=2+o*14;return {d:dee(60,81,W,H),t:[60,81+H,W*.3,H*.32]};}},

  // Moxie: a raccoon DJ. Wide head with cheek tufts, masked eyes, and little fangs when he lets rip.
  moxie:{glow:['#ff8a3d','#4cc9f0','#ffd23f'],mood:(L,t,s)=>L>.4?{top:[0,0],bot:[0,0],look:[0,0],brow:[0,0],tilt:[0,0]}:{top:[.34,.34],bot:[.08,.08],tilt:[16,-16],look:[Math.sin(t/650+s)>0?2:-2,.4],brow:[0,0]},
    tilt:0,bob:1.2,
    draw:(id,head)=>{const fur='#9a95ab',fd='#7d7890',dk='#2b2733';return scene('#9b8aff',head,fur,{
      body:`<path d="M32 113 C32 99 88 99 88 113 Z" fill="#7d6be0"/><path d="M16 141 C18 124 28 113 43 109 L77 109 C92 113 102 124 104 141 Z" fill="${'#9b8aff'}"/><path d="M16 141 C18 124 28 113 43 109 L50 109 C42 120 40 130 40 141 Z" fill="#8576ec"/>
        <path d="M52 110 V124 M68 110 V124" stroke="${PAPER}" stroke-width="2.4" stroke-linecap="round"/><circle cx="52" cy="125.5" r="2" fill="${MINT}"/><circle cx="68" cy="125.5" r="2" fill="${MINT}"/><path d="M44 130 H76 L74 141 H46 Z" fill="#7d6be0"/>`,
      head:`<path d="M36 36 L27 11 L50 25 Z M84 36 L93 11 L70 25 Z" fill="${fur}"/><path d="M36 30 L32 18 L43 25 Z M84 30 L88 18 L77 25 Z" fill="${PINK}"/>
        <path d="M24 60 C24 36 42 23 60 23 C78 23 96 36 96 60 C96 66 94 70 98 76 L88 78 C84 90 72 99 60 99 C48 99 36 90 32 78 L22 76 C26 70 24 66 24 60 Z" fill="${fur}"/><path d="M32 78 C36 90 48 99 60 99 C72 99 84 90 88 78 C84 88 72 94 60 94 C48 94 36 88 32 78 Z" fill="${fd}"/>`,
      face:`<path d="M28 58 C34 48 48 49 55 56 C58 58.5 62 58.5 65 56 C72 49 86 48 92 58 C90 69 81 72 72 70 C66 68.5 64 65 60 65 C56 65 54 68.5 48 70 C39 72 30 69 28 58 Z" fill="${dk}"/>
        <path d="M42 76 C42 68 50 65 60 65 C70 65 78 68 78 76 C78 89 69 97 60 97 C51 97 42 89 42 76 Z" fill="#f1edf7"/>${eyes(id,47,73,60,6.4,7.2,dk,'#fff')}${mouthParts(id)}
        <path d="M60 77 V81.5" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/><path d="M54.5 72.5 C54.5 70 65.5 70 65.5 72.5 C65.5 75.5 61.5 78 60 78 C58.5 78 54.5 75.5 54.5 72.5 Z" fill="${INK}"/><ellipse cx="58" cy="71.4" rx="1.8" ry=".9" fill="#fff" opacity=".4"/>`,
      hair:`<path d="M52 30 L55 40 M60 28 V40 M68 30 L65 40" stroke="${fd}" stroke-width="2.6" stroke-linecap="round"/><path d="M24 62 L16 68 L26 70 Z M96 62 L104 68 L94 70 Z" fill="${fur}"/>`,
      acc:`<path d="M29 42 C29 17 91 17 91 42" fill="none" stroke="${dk}" stroke-width="5" stroke-linecap="round"/><rect x="17.5" y="44" width="12" height="20" rx="6" fill="${SKY}"/><rect x="90.5" y="44" width="12" height="20" rx="6" fill="${SKY}"/><circle cx="23.5" cy="54" r="3" fill="${MINT}"/><circle cx="96.5" cy="54" r="3" fill="${MINT}"/>`});},
    mouth:o=>{const y=81.5;if(o<.1)return {d:`M53 ${y} Q56.5 ${y+4.5} 60 ${y} Q63.5 ${y+4.5} 67 ${y} Q63.5 ${y+3} 60 ${y+.6} Q56.5 ${y+3} 53 ${y} Z`};
      const W=10+o*8,H=2+o*11,l=60-W/2,r=60+W/2;return {d:dee(60,y,W,H),t:[60,y+H,W*.3,H*.3],teeth:`M${f(l+1)} ${y-2} h3.6 l-1.8 5.6 Z M${f(r-4.6)} ${y-2} h3.6 l-1.8 5.6 Z`};}},

  // Dot: small and round. Giant glasses, giant bun, and the biggest voice in the room.
  dot:{glow:['#2ee59d','#ff7ab0','#fff1a8'],mood:(L,t,s)=>({top:L>.35?[.5,.5]:[.12,.12],bot:L>.35?[.5,.5]:[.36,.36],look:[0,.5],brow:[-1-L*3,-1-L*3],blink:L<.35}),
    tilt:0,bob:2.2,
    draw:(id,head)=>{const sk='#8a5538',sh='#6e422b',hr='#ddd6ee',hd='#c3b9e0';return scene('#2ee59d',head,sk,{
      body:`<path d="M30 141 C31 126 39 116 50 113 L70 113 C81 116 89 126 90 141 Z" fill="${MINT}"/><path d="M30 141 C31 126 39 116 50 113 L54 113 C47 123 45 132 45 141 Z" fill="#1fb883"/><path d="M52 113 L60 128 L68 113 Z" fill="${PAPER}"/><path d="M60 128 V141" stroke="#1fb883" stroke-width="2"/>${[133,138].map(y=>`<circle cx="60" cy="${y}" r="1.8" fill="${GOLD}"/>`).join('')}`,
      head:`<rect x="55" y="88" width="10" height="26" rx="3" fill="${sh}"/><circle cx="60" cy="24" r="14" fill="${hr}"/><path d="M50 20 C54 14 64 14 70 20" fill="none" stroke="${hd}" stroke-width="2.4" stroke-linecap="round"/><path d="M52 29 C56 33 64 33 68 29" fill="none" stroke="${hd}" stroke-width="2.4" stroke-linecap="round"/>
        <circle cx="34" cy="68" r="4.4" fill="${sk}"/><circle cx="86" cy="68" r="4.4" fill="${sk}"/><circle cx="60" cy="66" r="27" fill="${sk}"/>${jaw(sh,42,78,84,92)}`,
      face:`${blush(42,78,77)}${brow('M44 51 Q50 48 56 50.5','#a79fc0',2.6)}${brow('M64 50.5 Q70 48 76 51','#a79fc0',2.6)}${eyes(id,51,69,66,6,7,sk)}${nose(60,73,sh)}${mouthParts(id)}`,
      hair:`<path d="M33 64 C31 42 44 30 60 30 C76 30 89 42 87 64 C82 49 72 41 60 41 C48 41 38 49 33 64 Z" fill="${hr}"/><ellipse cx="60" cy="33" rx="11" ry="3.6" fill="${GOLD}"/>`,
      acc:`<circle cx="50" cy="66" r="10.4" fill="none" stroke="${PINK}" stroke-width="3.6"/><circle cx="70" cy="66" r="10.4" fill="none" stroke="${PINK}" stroke-width="3.6"/><path d="M60.4 65 Q60 63.5 59.6 65" fill="none" stroke="${PINK}" stroke-width="3"/><path d="M40 62 L34 60 M80 62 L86 60" stroke="${PINK}" stroke-width="3" stroke-linecap="round"/><circle cx="34" cy="76" r="3.6" fill="none" stroke="${GOLD}" stroke-width="2"/><circle cx="86" cy="76" r="3.6" fill="none" stroke="${GOLD}" stroke-width="2"/>`});},
    mouth:o=>{if(o<.1)return {d:smile(60,82.5,9)};const W=8+o*12,H=2+o*10.5;return {d:oh(60,80.5,W,H),t:[60,80.5+H,W*.34,H*.3]};}},

  // Rio: the pop star. Two big puffs, star shades that never come off, and a full-teeth grin.
  rio:{glow:['#ff6b8b','#ffb84d','#c6a8ff'],mood:(L,t,s)=>{const p=((t/1000+s)%3.2)/3.2;return {top:[],bot:[],look:[0,0],brow:[-L*3,-L*3],shades:-L*1.5,glint:-30+p*120,spark:L>.7,blink:false};},
    tilt:3,bob:1.4,
    draw:(id,head)=>{const sk='#c68a5e',sh='#ad7248',hr='#8a52e0',hd='#6b3bb8';const sp=(x,y,s)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1 Z" fill="#fff"/>`;return scene('#ff6b8b',head,sk,{
      body:`<path d="M20 141 C22 124 32 113 46 110 L74 110 C88 113 98 124 100 141 Z" fill="${PINK}"/><path d="M20 141 C22 124 32 113 46 110 L52 110 C42 120 38 130 38 141 Z" fill="#e85a7b"/><path d="M54 109 L60 122 L66 109 Z" fill="${INK}"/>
        <path d="M46 110 L54 109 L60 122 L50 134 Z M74 110 L66 109 L60 122 L70 134 Z" fill="${GOLD}"/><circle cx="82" cy="126" r="2.4" fill="${MINT}"/>`,
      head:`<circle cx="33" cy="30" r="18" fill="${hr}"/><circle cx="87" cy="30" r="18" fill="${hr}"/><path d="M20 34 C22 44 34 50 44 44 C34 46 24 42 20 34 Z M100 34 C98 44 86 50 76 44 C86 46 96 42 100 34 Z" fill="${hd}"/>
        <rect x="54" y="88" width="12" height="24" rx="4" fill="${sh}"/><circle cx="36" cy="68" r="5.5" fill="${sk}"/><circle cx="84" cy="68" r="5.5" fill="${sk}"/>
        <path d="M37 58 C37 38 47 28 60 28 C73 28 83 38 83 58 L83 68 C83 86 72 97 60 97 C48 97 37 86 37 68 Z" fill="${sk}"/>${jaw(sh,43,77,84,97)}`,
      face:`${blush(44,76,76)}${brow('M41 50 Q47 46.5 54 49.5',hd,2.8)}${brow('M66 49.5 Q73 46.5 79 50',hd,2.8)}${nose(60,72,sh)}${mouthParts(id,'#d6336c')}`,
      hair:`<path d="M37 58 C36 38 46 26 60 26 C74 26 84 38 83 58 C80 46 72 38 60 36 C48 38 40 46 37 58 Z" fill="${hr}"/><path d="M44 31 C50 28 56 27 62 27" fill="none" stroke="#b58cf2" stroke-width="2.4" stroke-linecap="round"/><ellipse cx="42" cy="42" rx="6" ry="3.6" fill="${GOLD}" transform="rotate(-40 42 42)"/><ellipse cx="78" cy="42" rx="6" ry="3.6" fill="${GOLD}" transform="rotate(40 78 42)"/>`,
      acc:`<g class="shades"><clipPath id="${id}st">${[48,72].map(x=>`<path transform="translate(${x} 63)" d="${STAR}"/>`).join('')}</clipPath>
        <path d="M56 62 Q60 60 64 62" fill="none" stroke="${GOLD}" stroke-width="2.4"/>${[48,72].map(x=>`<path transform="translate(${x} 63)" d="${STAR}" fill="${INK}" stroke="${GOLD}" stroke-width="2.4" stroke-linejoin="round"/>`).join('')}
        <g clip-path="url(#${id}st)"><path class="glint" d="M30 80 L40 80 L52 46 L42 46 Z M44 80 L48 80 L60 46 L56 46 Z" fill="#fff" opacity=".85"/></g>
        <g class="spark" opacity="0">${sp(37,51,1.3)}${sp(83,51,1.1)}${sp(60,74,.8)}</g></g><circle cx="35" cy="80" r="6" fill="none" stroke="${GOLD}" stroke-width="2.2"/><circle cx="85" cy="80" r="6" fill="none" stroke="${GOLD}" stroke-width="2.2"/>`});},
    mouth:o=>{const W=15+o*4,H=4.6+o*12,y=81;return {d:dee(60,y,W,H),t:[60,y+H+1,W*.3,H*.26],teeth:band(60,y,W,Math.min(3.4,H*.7))};}},

  // Buck: tall and long. Hat down low, beard up high, and a warm round mouth somewhere in the middle.
  buck:{glow:['#5aa2ea','#ff9a4d','#ffe08a'],mood:(L,t,s)=>({top:L>.4?[.3,.3]:[.46,.46],bot:[.06,.06],look:[-1.2,.6],brow:[0,0],wheat:L>.15?-4:Math.sin(t/480+s)*9}),
    tilt:-2,bob:1,
    draw:(id,head)=>{const sk='#f2c4a0',sh='#dfa67e',bd='#e8742e',bd2='#b94f1c',hat='#e2c48f',brim='#c9a468';return scene('#4cc9f0',head,sk,{
      body:`<path d="M16 141 C18 123 30 112 46 109 L74 109 C90 112 102 123 104 141 Z" fill="#4c8fd6"/><path d="M16 141 C18 123 30 112 46 109 L52 109 C42 120 38 130 38 141 Z" fill="#3f7fc4"/><path d="M60 122 V141" stroke="#3a74b8" stroke-width="2"/><rect x="74" y="122" width="13" height="10" rx="2" fill="#3a74b8"/>
        <path d="M43 108 C50 114 70 114 77 108 L73 118 L60 127 L47 118 Z" fill="${PINK}"/><circle cx="60" cy="116" r="2.2" fill="${GOLD}"/>`,
      head:`<rect x="53" y="88" width="14" height="22" rx="4" fill="${sh}"/><circle cx="38" cy="62" r="5" fill="${sk}"/><circle cx="82" cy="62" r="5" fill="${sk}"/>
        <path d="M40 40 C40 30 48 26 60 26 C72 26 80 30 80 40 L80 72 C80 88 70 98 60 98 C50 98 40 88 40 72 Z" fill="${sk}"/>
        <path d="M38 63 C40 68 46 73 60 73 C74 73 80 68 82 63 L83 79 C83 95 72 105 60 105 C48 105 37 95 37 79 Z" fill="${bd}"/><path d="M45 96 C50 101 70 101 75 96 C72 103 66 106 60 106 C54 106 48 103 45 96 Z" fill="${bd2}" opacity=".7"/>`,
      face:`${brow('M46 46.5 Q52 43.5 58 46',bd2,3.6)}${brow('M62 46 Q68 43.5 74 46.5',bd2,3.6)}${blush(46,74,62,4.4)}${eyes(id,53.4,66.6,55.5,6.2,7.2,sk)}<ellipse cx="60" cy="64" rx="5" ry="5.4" fill="#e8967a"/><ellipse cx="58.4" cy="62.2" rx="1.6" ry="1.2" fill="#fff" opacity=".35"/>${mouthParts(id)}`,
      hair:`<path d="M60 71 C54 68.5 47 70.5 44 75 C49 77.5 55 77 60 75 C65 77 71 77.5 76 75 C73 70.5 66 68.5 60 71 Z" fill="${bd2}"/><path d="M40 40 L38 56 L42 52 Z M80 40 L82 56 L78 52 Z" fill="${bd2}"/>`,
      acc:`<g class="wheat"><path d="M65 81 L90 72" stroke="#e8c15a" stroke-width="1.8" stroke-linecap="round"/>${[[84,73.2,-20],[87,72,-20],[90,71,-20],[85.5,71,40],[88.5,70,40]].map(([x,y,a])=>`<ellipse cx="${x}" cy="${y}" rx="2.4" ry="1.2" fill="${GOLD}" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g>
        <path d="M10 31 C26 40 94 40 110 31 C106 39 92 44 60 44 C28 44 14 39 10 31 Z" fill="${brim}"/><path d="M36 35 C35 16 43 6 51 11 C55 6 65 6 69 11 C77 6 85 16 84 35 C70 39 50 39 36 35 Z" fill="${hat}"/>
        <path d="M36 30 C50 34 70 34 84 30 L84 35 C70 39 50 39 36 35 Z" fill="#8a5a2b"/><path transform="translate(60 33.6) scale(.42)" d="${STAR}" fill="${GOLD}"/>`});},
    mouth:o=>{if(o<.1)return {d:smile(60,80.5,8)};const W=10+o*8,H=2+o*12,y=79.5;return {d:dee(60,y,W,H),t:[60,y+H,W*.32,H*.3],teeth:band(60,y,W*.7,Math.min(2.6,H*.3))};}},
};

export function buildChar(svg,key){
  const C=CHARS[key]||CHARS.vex,head=svg.dataset.bust==='head',id='c'+Math.random().toString(36).slice(2,8);svg.innerHTML=C.draw(id,head);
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
