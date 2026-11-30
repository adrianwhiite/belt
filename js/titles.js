// Song names, cleaned. Uploads and YouTube links arrive with names like
// "Gene Chandler - Rainbow 65 (Full Version)" or "Bohemian Rhapsody (Remastered 2011) [Official Video]".
// Belt shows just the song: "Rainbow 65", "Bohemian Rhapsody".
// What stays, because it's a different performance or part of the name: live, acoustic, unplugged, remix,
// featured artists, reprise, part numbers, duets, a cappella, Taylor's Version, and language versions.

// tags that mean a different performance (or are part of the name): never removed
const KEEP=/\b(live|unplugged|acoustic|remix|rmx|feat\.?|ft\.?|featuring|with\s+\S|reprise|interlude|intro|outro|pt\.?\s*\d|part\s+(\d+|[ivx]+|one|two|three)|duet|a\s*cappella|taylor'?s version|spanish|español|espanol|english|french|en español|demo|stripped|orchestral|piano version|\d+\s*minute version|cover)\b/i;
// release clutter: removed (unless the same tag also says something worth keeping)
const NOISE=/\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|1080p|720p|full\s+(version|song|length)|full|complete|extended(\s+(version|mix))?|original(\s+(version|mix))?|album version|single version|radio (edit|version)|clean|explicit|dirty|uncensored|remaster(ed)?|re-?master|mono|stereo|deluxe|bonus track|karaoke|instrumental|backing track|sing ?along|with lyrics|lyric video|music video|mv|m\/v|from\s+["“']|from the|soundtrack|ost|\d{4}\s*(version|mix|remaster)|version|edit|mix|audio only|out now|new song|premiere|prod\.?\s+by|produced by)\b/i;

const sq=s=>String(s||'').replace(/\s+/g,' ').trim();
const fold=s=>sq(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim();
const keep=t=>KEEP.test(t);
const letters=s=>fold(s).replace(/ /g,''); // "TenaciousD" and "Tenacious D" are the same artist
// a dash between artist and song, even when typed loosely: "A - B", "A- B", "A -B"
export const DASH=/^(.+?)(?:\s+[-–—]\s*|[-–—]\s+)(.+)$/;
// brackets that never closed ("Angel (Official Video", "Angel (") or never opened ("Angel)"): finish or remove them
function balance(t){
  const pairs={'(':')','[':']','{':'}','【':'】'},stack=[];let out='';
  for(const ch of t){
    if(pairs[ch]){stack.push({ch,at:out.length});out+=ch;}
    else if(Object.values(pairs).includes(ch)){if(stack.length&&pairs[stack[stack.length-1].ch]===ch){stack.pop();out+=ch;}}
    else out+=ch;
  }
  while(stack.length){const {ch,at}=stack.pop(),inner=out.slice(at+1);
    out=noise(inner)||!inner.trim()?out.slice(0,at):out+pairs[ch];}
  return out;
}
const noise=t=>!keep(t)&&(NOISE.test(t)||/^\s*\d{4}\s*$/.test(t)||/^\s*$/.test(t));

// the artist's name in front ("Gene Chandler - Rainbow 65") or behind ("Rainbow 65 - Gene Chandler", "Rainbow 65 by Gene Chandler")
function dropArtist(t,artist){
  const a=letters(artist);if(!a)return t;
  const m=t.match(/^(.+?)(?:\s*[-–—:|]\s+|\s+[-–—|]\s*)(.+)$/);if(m&&letters(m[1].replace(/\s+(ft\.?|feat\.?|featuring)\s.*$/i,''))===a)t=m[2];
  const n=t.match(/^(.+?)\s+(?:[-–—|]|by)\s+(.+)$/i);if(n&&letters(n[2])===a)t=n[1];
  return t;
}

export function songTitle(raw,artist=''){
  let t=sq(raw).replace(/https?:\/\/\S+/gi,' ').replace(/\.(mp3|m4a|aac|wav|flac|ogg|mp4|m4v|mov)$/i,'').replace(/_+/g,' ');
  t=t.replace(/^["“”'‘’]+|["“”'‘’]+$/g,'').replace(/(\S)([([{【])/g,'$1 $2'); // "Angel(feat. X)" → "Angel (feat. X)"
  t=balance(t);
  t=dropArtist(t,artist); // first, so a song called "Video Games" isn't mistaken for clutter after "Lana Del Rey - "
  // bracketed tags after the name: keep the meaningful ones, drop the clutter. A leading bracket is part of the name: "(I Can't Get No) Satisfaction"
  for(let i=0;i<4;i++){
    const before=t;
    t=t.replace(/(?<=\S)\s*([([{【])([^)\]}】]*)([)\]}】])/g,(m,o,inner)=>noise(inner)?'':m);
    if(t===before)break;
  }
  // " - Remastered 2011", " - Full Version", " | Official Video": dash or bar tails that are clutter
  t=t.replace(/\s+[|•·]\s+.*$/,m=>keep(m)?m:'');
  for(let i=0;i<3;i++){const m=t.match(/^(.+?)(?:\s+[-–—]\s*|[-–—]\s+)([^-–—]+)$/);if(!m)break;if(noise(m[2]))t=m[1];else break;}
  // loose clutter words left at the end: "Song Official Video", "Song Lyrics"
  t=t.replace(/\s+(official\s+(music\s+)?(video|audio)|lyrics?|lyric video|music video|hd|hq|4k|full version)\s*$/i,'');
  t=dropArtist(t,artist);
  // featured artists, written one way: "Song ft. X" → "Song (feat. X)"
  t=t.replace(/\s+(?:ft\.?|feat\.?|featuring)\s+((?:(?!\s[-–—]\s)[^()[\]])+)$/i,' (feat. $1)').replace(/[([](?:ft\.?|feat\.?|featuring)\s+([^)\]]+)[)\]]/i,'(feat. $1)');
  // tidy punctuation: nothing dangling at either end, no doubled spaces or space before a comma
  t=balance(t).replace(/\(\s*\)|\[\s*\]/g,'').replace(/\s+([,.!?)\]])/g,'$1').replace(/([(\[])\s+/g,'$1');
  t=sq(t.replace(/^[\s\-–—:|,·•/~]+/,'').replace(/[\s\-–—:|,·•/~(\[{]+$/,''));
  return t||sq(raw);
}
