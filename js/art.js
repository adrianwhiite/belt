// Song art, drawn by Belt: no album covers to license or go missing. Every song gets a tile in two of Belt's
// colours (its own colour, and a partner picked from its title), its initials, and a little equalizer whose
// bars are its own shape. The same colours and bars go on the record's label.
const BRAND=['#ff5d8f','#3ddc97','#ffb020','#9b8aff','#4cc9f0'];
const SMALL=new Set(['a','an','the','of','on','in','to','and','&','at','for','my','me','you','de','la','le','el']);
const hash=s=>{let h=2166136261;for(const ch of String(s||''))h=Math.imul(h^ch.codePointAt(0),16777619);return h>>>0;};

export function initials(title){
  const words=String(title||'').replace(/[’'"`.!?,()]/g,'').split(/[\s\-–—/:]+/).filter(w=>/[\p{L}\p{N}]/u.test(w));
  const big=words.filter(w=>!SMALL.has(w.toLowerCase())),pick=(big.length?big:words).slice(0,2);
  return pick.map(w=>(w.match(/[\p{L}\p{N}]/u)||[''])[0].toUpperCase()).join('')||'B';
}
export function artOf(c){
  const title=c&&(c.title||c.name)||'',h=hash(title+'|'+(c&&c.artist||''));
  const a=(c&&c.color)||BRAND[h%5],i=BRAND.indexOf(a),b=BRAND[((i<0?h%5:i)+1+((h>>>3)%3))%5];
  const eq=[0,1,2,3,4].map(k=>.35+((h>>>(k*3+5))&7)/7*.65); // five bar heights, 0.35 to 1, the song's own shape
  return {a,b,ini:initials(title),eq};
}
// a square tile: two-colour gradient, a soft shine, big initials, and the song's equalizer in the corner
export function tileSVG(c){
  const {a,b,ini,eq}=artOf(c),id=`art${a.slice(1)}${b.slice(1)}`,fs=ini.length>1?40:50;
  const bars=eq.map((v,k)=>`<rect x="${58+k*7.2}" y="${86-v*26}" width="4.6" height="${v*26}" rx="2.3"/>`).join('');
  return `<svg class="art" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
    <radialGradient id="${id}s" cx=".25" cy=".15" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
    <rect width="100" height="100" rx="22" fill="url(#${id})"/><rect width="100" height="100" rx="22" fill="url(#${id}s)"/>
    <text x="13" y="${ini.length>1?52:60}" font-size="${fs}" font-weight="800" letter-spacing="-2" fill="#1d1631" fill-opacity=".88" font-family="var(--display, sans-serif)">${ini.replace(/[<&>]/g,'')}</text>
    <g fill="#fbf9ff" fill-opacity=".92">${bars}</g></svg>`;
}
