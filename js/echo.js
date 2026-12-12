// Taking the music back out of your recording.
//
// On a speaker (a car, a Bluetooth speaker, the phone's own) the mic hears the song as well as you. The phone's
// own echo cancelling copes with its speaker, but not with Bluetooth: the sound comes back a quarter of a second
// late, louder, and bounced around the room. Belt knows exactly what it played, though, so after the song it:
//   1. finds how late the music reached the mic (a rough match on the beat, then a fine match on the waveform),
//   2. learns, a few seconds at a time and for every pitch band, how the speaker and the room changed the music,
//   3. subtracts that copy of the music from the recording, and turns down whatever's left of it.
// What remains is your voice, for the score and for the replay. (YouTube songs can't do this: Belt never hears
// the video's sound, only the mic.)

/* ---------- a small FFT (radix 2, in place) ---------- */
function plan(n){
  const bits=Math.log2(n),rev=new Uint32Array(n),cos=new Float64Array(n/2),sin=new Float64Array(n/2);
  for(let i=0;i<n;i++){let r=0;for(let b=0;b<bits;b++)r|=((i>>b)&1)<<(bits-1-b);rev[i]=r;}
  for(let i=0;i<n/2;i++){cos[i]=Math.cos(2*Math.PI*i/n);sin[i]=-Math.sin(2*Math.PI*i/n);}
  return {n,rev,cos,sin};
}
function fft(P,re,im,inv){
  const {n,rev,cos,sin}=P;
  for(let i=0;i<n;i++){const j=rev[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t;}}
  for(let size=2;size<=n;size<<=1){
    const half=size>>1,step=n/size;
    for(let i=0;i<n;i+=size)for(let j=0,k=0;j<half;j++,k+=step){
      const wr=cos[k],wi=inv?-sin[k]:sin[k],a=i+j,b=a+half;
      const xr=re[b]*wr-im[b]*wi,xi=re[b]*wi+im[b]*wr;
      re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi;
    }
  }
  if(inv)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n;}
}

/* ---------- how late the music reached the mic ---------- */
// a loudness curve every 10ms, as changes (beats and notes starting), so the singing barely matters
function onsets(x,hop,n){
  const out=new Float32Array(n);let prev=0;
  for(let f=0;f<n;f++){let e=0;const o=f*hop;for(let i=0;i<hop;i++){const v=x[o+i]||0;e+=v*v;}const l=Math.log(e+1e-9);out[f]=Math.max(0,l-prev);prev=l;}
  let m=0;for(const v of out)m+=v;m/=n||1;for(let i=0;i<n;i++)out[i]-=m;return out;
}
export function findDelay(mic,ref,sr,maxMs=600){
  const hop=Math.round(sr/100),n=Math.min(Math.floor(mic.length/hop),Math.floor(ref.length/hop));if(n<400)return null;
  const a=onsets(mic,hop,n),b=onsets(ref,hop,n),maxL=Math.round(maxMs/10);
  let best=-1e9,L=0;const sc=[];
  for(let l=0;l<=maxL;l++){let s=0;for(let i=0;i+l<n;i++)s+=a[i+l]*b[i];sc.push(s);if(s>best){best=s;L=l;}}
  const mean=sc.reduce((x,y)=>x+y,0)/sc.length,sd=Math.sqrt(sc.reduce((x,y)=>x+(y-mean)**2,0)/sc.length)||1,z=(best-mean)/sd;
  if(z<3)return null; // the mic didn't really hear the song (headphones, or too quiet to matter)
  // fine: match the waveforms (at a quarter of the sample rate) within ±15ms of the rough answer, on the loudest 12 seconds
  const ds=4,win=Math.round(12*sr/ds),coarse=L*hop;
  let best0=0,bestE=0;for(let s=0;s+12*sr<ref.length;s+=sr){let e=0;for(let i=s;i<s+12*sr;i+=64)e+=ref[i]*ref[i];if(e>bestE){bestE=e;best0=s;}}
  const rd=new Float32Array(win),md=new Float32Array(win+Math.round(.6*sr/ds)+64);
  for(let i=0;i<win;i++){const j=best0+i*ds;rd[i]=ref[j]||0;}
  const span=Math.round(.015*sr/ds),lo=Math.max(0,Math.round(coarse/ds)-span),hi=Math.round(coarse/ds)+span;
  for(let i=0;i<md.length;i++){const j=best0+i*ds;md[i]=mic[j]||0;}
  let bf=-1e18,F=Math.round(coarse/ds);
  for(let l=lo;l<=hi;l++){let s=0;for(let i=0;i<win;i++)s+=md[i+l]*rd[i];if(s>bf){bf=s;F=l;}}
  return {samples:F*ds,z};
}

/* ---------- take the music out ---------- */
// mic: your recording on the song's timeline. ref: exactly what Belt played, same timeline. Returns a cleaned copy,
// or null if there was nothing to take out.
export function cancelMusic(mic,ref,sr,opts={}){
  const d=opts.delay??(findDelay(mic,ref,sr)||{}).samples;if(d==null)return null;
  const N=1024,H=N/2,K=N/2+1,P=plan(N),frames=Math.floor((mic.length-N)/H)+1;if(frames<50)return null;
  const win=new Float64Array(N);for(let i=0;i<N;i++)win[i]=Math.sin(Math.PI*(i+.5)/N); // sqrt-Hann: in and out, the halves add back to one
  const re=new Float64Array(N),im=new Float64Array(N);
  // one FFT gives both spectra: the mic in the real part, the music (delayed to match) in the imaginary part
  const spectra=f=>{const o=f*H;for(let i=0;i<N;i++){re[i]=(mic[o+i]||0)*win[i];const j=o+i-d;im[i]=(j>=0&&j<ref.length?ref[j]:0)*win[i];}fft(P,re,im,false);};
  const split=(k,M,R)=>{const k2=(N-k)%N;M[0]=(re[k]+re[k2])/2;M[1]=(im[k]-im[k2])/2;R[0]=(im[k]+im[k2])/2;R[1]=(re[k2]-re[k])/2;};
  // pass 1: in blocks of ~4 seconds, how each band of the music comes out of the speaker into the mic
  const B=Math.max(1,Math.round(4*sr/H)),nb=Math.ceil(frames/B);
  const Sxr=new Float64Array(nb*K),Sxi=new Float64Array(nb*K),Srr=new Float64Array(nb*K);
  const M=[0,0],R=[0,0];
  for(let f=0;f<frames;f++){spectra(f);const b=(f/B|0)*K;for(let k=0;k<K;k++){split(k,M,R);Sxr[b+k]+=M[0]*R[0]+M[1]*R[1];Sxi[b+k]+=M[1]*R[0]-M[0]*R[1];Srr[b+k]+=R[0]*R[0]+R[1]*R[1];}}
  // each block's estimate leans on its neighbours (the speaker and the room barely change from moment to moment)
  const Hr=new Float64Array(nb*K),Hi=new Float64Array(nb*K);
  for(let b=0;b<nb;b++)for(let k=0;k<K;k++){let xr=0,xi=0,rr=0;for(let c=Math.max(0,b-1);c<=Math.min(nb-1,b+1);c++){const w=c===b?2:1;xr+=w*Sxr[c*K+k];xi+=w*Sxi[c*K+k];rr+=w*Srr[c*K+k];}
    const den=rr+1e-9;Hr[b*K+k]=xr/den;Hi[b*K+k]=xi/den;}
  // pass 2: subtract the music as the mic heard it, then turn down what's left of it, and put the sound back together
  const out=new Float32Array(mic.length),Er=new Float64Array(K),Ei=new Float64Array(K),G=new Float64Array(K).fill(1),gr=new Float64Array(K),over=opts.over??1.1,floor=opts.floor??.3;
  let before=0,after=0;
  for(let f=0;f<frames;f++){
    spectra(f);const b=(f/B|0)*K;
    // Turning bands down on their own, moment to moment, leaves a sparkly "static" (musical noise). So the turn-down is
    // smoothed: across neighbouring bands, quick to recover when you sing, slow to clamp down, and never below a floor.
    for(let k=0;k<K;k++){
      split(k,M,R);const yr=Hr[b+k]*R[0]-Hi[b+k]*R[1],yi=Hr[b+k]*R[1]+Hi[b+k]*R[0];
      const er=M[0]-yr,ei=M[1]-yi,ye=yr*yr+yi*yi,ee=er*er+ei*ei;
      Er[k]=er;Ei[k]=ei;gr[k]=Math.max(floor,Math.min(1,1-over*ye/(ee+ye+1e-12)));before+=M[0]*M[0]+M[1]*M[1];
    }
    for(let k=0;k<K;k++){const g=(gr[Math.max(0,k-2)]+gr[Math.max(0,k-1)]+2*gr[k]+gr[Math.min(K-1,k+1)]+gr[Math.min(K-1,k+2)])/6;
      G[k]=g>G[k]?G[k]+.6*(g-G[k]):G[k]+.15*(g-G[k]);Er[k]*=G[k];Ei[k]*=G[k];after+=Er[k]*Er[k]+Ei[k]*Ei[k];}
    for(let k=0;k<K;k++){re[k]=Er[k];im[k]=Ei[k];}for(let k=1;k<N/2;k++){re[N-k]=Er[k];im[N-k]=-Ei[k];}
    im[0]=0;im[N/2]=0;fft(P,re,im,true);const o=f*H;for(let i=0;i<N;i++){const j=o+i;if(j<out.length)out[j]+=re[i]*win[i];}
  }
  out.delay=d;out.removedDb=10*Math.log10((before+1e-12)/(after+1e-12));
  return out;
}

// What Belt played, as one track on the recording's timeline at the recording's sample rate.
export function playedTrack(tracks,guideGain,sr,len){
  const ref=new Float32Array(len);
  const add=(buf,gain)=>{if(!buf||!gain)return;const ch=buf.numberOfChannels,step=buf.sampleRate/sr,data=[];for(let c=0;c<ch;c++)data.push(buf.getChannelData(c));
    for(let i=0;i<len;i++){const x=i*step,j=x|0,t=x-j;if(j+1>=buf.length)break;let v=0;for(let c=0;c<ch;c++)v+=data[c][j]*(1-t)+data[c][j+1]*t;ref[i]+=gain*v/ch;}};
  add(tracks.back,1);add(tracks.guide,guideGain);
  return ref;
}

// A take, tidied for listening back: no clicks where the phone dropped a moment of audio, no low rumble, and
// the hiss between your lines faded down (gently, so breaths and soft starts stay). Your singing itself isn't touched.
export function polish(v,sr,gaps=[]){
  // 1. clicks: fade 3ms out and in around every join where audio went missing
  const f=Math.round(.003*sr);
  for(const g of gaps){for(let i=0;i<f;i++){const w=i/f,a=g-f+i,b=g+i;if(a>=0&&a<v.length)v[a]*=1-w;if(b>=0&&b<v.length)v[b]*=w;}}
  // 2. rumble: a gentle high-pass at 70Hz (car and handling noise lives down there; voices don't)
  {const rc=1/(2*Math.PI*70),dt=1/sr,al=rc/(rc+dt);let y=0,x0=0;for(let i=0;i<v.length;i++){const x=v[i];y=al*(y+x-x0);x0=x;v[i]=y;}}
  // 3. between lines: a soft gate. The quietest stretches tell us how loud the background is; anything near that level fades down
  const hop=Math.round(sr/100),n=Math.floor(v.length/hop);if(n<50)return v;
  const lv=new Float32Array(n);for(let j=0;j<n;j++){let e=0;for(let i=j*hop;i<(j+1)*hop;i++)e+=v[i]*v[i];lv[j]=Math.sqrt(e/hop);}
  const s=[...lv].filter(x=>x>1e-5).sort((a,b)=>a-b);if(s.length<50)return v;
  const noise=s[Math.floor(s.length*.15)],open=noise*4,shut=noise*1.6;
  let g=1;const gain=new Float32Array(n);
  for(let j=0;j<n;j++){const want=lv[j]>=open?1:lv[j]<=shut?.12:.12+.88*(lv[j]-shut)/(open-shut);g=want>g?g+(want-g)*.7:g+(want-g)*.08;gain[j]=g;}
  for(let j=0;j<n;j++){const a=gain[j],b=gain[Math.min(n-1,j+1)];for(let i=0;i<hop;i++){const k=j*hop+i;v[k]*=a+(b-a)*i/hop;}}
  return v;
}

/* ---------- On a speaker, with a YouTube song: keep just your voice ----------
   Belt never hears a YouTube video's sound, so it can't subtract the song the way it does for your own files.
   What it does know is when the lines are. Between lines you're not singing, so whatever the mic hears there is
   the speaker: that tells Belt how loud the song comes back through the mic. Then:
     - between lines, the recording is turned right down (no second copy of the song on the replay),
     - during lines, only what's clearly louder than the song gets through (your voice on top of it),
     - the lowest and highest frequencies go (the song's bass and cymbals; a voice doesn't need them).
   It also says whether the mic was hearing the song: lots of pitched sound between lines, nearly as loud as the
   lines themselves, is a speaker, whatever the settings say (a quiet room between lines is a tenth of a voice or less). windows: [[start,end],…] in seconds, when lines are sung.
   frames: pitch frames ({at,m}) of the raw recording. */
export function speakerClean(v,sr,windows,frames,first,last){
  const hop=Math.round(sr*.02),n=Math.floor(v.length/hop),lv=new Float32Array(n);
  for(let j=0;j<n;j++){let e=0;for(let i=j*hop;i<(j+1)*hop;i++)e+=v[i]*v[i];lv[j]=Math.sqrt(e/hop);}
  const inWin=new Uint8Array(n),j0=Math.max(0,Math.floor(first/.02)),j1=Math.min(n,Math.ceil(last/.02));
  for(const [a,b] of windows||[])for(let j=Math.max(0,Math.floor(a/.02));j<Math.min(n,Math.ceil(b/.02));j++)inWin[j]=1;
  const ins=[],outs=[];for(let j=j0;j<j1;j++)if(lv[j]>1e-6)(inWin[j]?ins:outs).push(lv[j]);
  const med=a=>a.length?[...a].sort((x,y)=>x-y)[a.length>>1]:0;
  const all=[];for(let j=j0;j<j1;j++)if(lv[j]>1e-6)all.push(lv[j]);all.sort((x,y)=>x-y);
  const bleed=outs.length>=40?med(outs):all.length?all[Math.floor(all.length*.3)]:0,inL=med(ins),ratio=inL>0?bleed/inL:0;
  // how much of the time between lines had a pitch in it (a voice or an instrument coming back through the mic)
  let ov=0,ot=0;for(const f of frames||[]){const j=Math.floor(f.at/.02);if(j<j0||j>=j1||inWin[j]||!windows||!windows.length)continue;ot++;if(f.m!=null&&f.m>36&&f.m<90)ov++;}
  const outVoiced=ot?ov/ot:0,heard=outs.length>=40&&(ratio>.25||ot>=20&&outVoiced>.3&&ratio>.2);
  // the gate: only what stands clearly above the song, and only during lines
  const open=bleed*2.2,g=new Float32Array(n);let x=0;
  for(let j=0;j<n;j++){const lineTime=!windows||!windows.length||inWin[j],want=lineTime&&lv[j]>=open?1:lineTime&&lv[j]>=bleed*1.4?.35:lineTime?.1:.03;
    x=want>x?x+(want-x)*.6:x+(want-x)*.12;g[j]=x;}
  const out=new Float32Array(v.length);
  for(let j=0;j<n;j++){const a=g[j],b=g[Math.min(n-1,j+1)];for(let i=0;i<hop;i++){const k=j*hop+i;out[k]=v[k]*(a+(b-a)*i/hop);}}
  // a voice band: high-pass at 150Hz, low-pass at 6kHz (one pole each, gentle)
  {const rc=1/(2*Math.PI*150),dt=1/sr,al=rc/(rc+dt);let y=0,x0=0;for(let i=0;i<out.length;i++){const s=out[i];y=al*(y+s-x0);x0=s;out[i]=y;}}
  {const rc=1/(2*Math.PI*6000),dt=1/sr,al=dt/(rc+dt);let y=0;for(let i=0;i<out.length;i++){y+=al*(out[i]-y);out[i]=y;}}
  return {voice:out,heard,ratio:+ratio.toFixed(2),outVoiced:+outVoiced.toFixed(2),gate:g}; // gate: per 20 ms, for masking pitch frames
}
