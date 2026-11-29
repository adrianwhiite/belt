"""Taking the speaker's music back out of a recording: a sung melody, with the song coming back 250ms late through a speaker and a small room."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
SIM="""async ()=>{const {cancelMusic,findDelay,playedTrack}=await import('/js/echo.js');
  const sr=48000,T=24,n=sr*T;let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const music=new Float32Array(n);
  for(let b=0;b<T*2;b++){const t0=b*sr/2,f=[110,147,165,196][b%4];for(let i=0;i<sr/2&&t0+i<n;i++){const t=i/sr,e=Math.exp(-t*6);music[t0+i]+=.25*Math.sin(2*Math.PI*f*t)+.12*e*Math.sin(2*Math.PI*f*2.5*t)+.1*Math.sin(2*Math.PI*f*3*t)*Math.exp(-t*2);if(i<1500)music[t0+i]+=.35*(rnd()*2-1)*Math.exp(-i/300);}}
  const voice=new Float32Array(n);let ph=0;const notes=[57,59,60,62,64,62,60,59];
  for(let k=0;k<T/1.5;k++){const f=440*2**((notes[k%8]-69)/12),s=Math.round((k*1.5+.2)*sr),e=s+sr;for(let i=s;i<e&&i<n;i++){ph+=2*Math.PI*f*(1+.004*Math.sin(2*Math.PI*5.5*i/sr))/sr;const env=Math.min(1,(i-s)/2000,(e-i)/2000);voice[i]=env*.2*(Math.sin(ph)+.5*Math.sin(2*ph)+.25*Math.sin(3*ph));}}
  const d=12000,mic=new Float32Array(n);let lp=0;
  for(let i=0;i<n;i++){const j=i-d;let m=j>=0?music[j]:0;lp+=.35*(m-lp);m=.6*m+.6*lp;const e1=i-d-700>=0?music[i-d-700]:0,e2=i-d-2300>=0?music[i-d-2300]:0;mic[i]=voice[i]+1.3*m+.35*e1+.15*e2+.002*(rnd()*2-1);}
  const err=a=>{let e=0,v=0;for(let i=sr;i<n-sr;i++){e+=(a[i]-voice[i])**2;v+=voice[i]**2;}return 10*Math.log10(v/e);};
  const t0=performance.now(),fd=findDelay(mic,music,sr),out=cancelMusic(mic,music,sr),ms=performance.now()-t0;
  // with headphones the mic never hears the song: nothing is taken out
  const quiet=cancelMusic(voice.map(v=>v+.002*(rnd()*2-1)),music,sr);
  const buf=new AudioBuffer({length:sr,numberOfChannels:2,sampleRate:44100});buf.getChannelData(0).fill(.5);buf.getChannelData(1).fill(.1);
  const pt=playedTrack({back:buf,guide:null},.6,sr,sr);
  return {found:fd&&fd.samples,before:err(mic),after:err(out),ms,quiet:quiet?err(quiet):null,pt:[pt[100],pt.length]};}"""
async def main():
    srv=serve();c=Check('echo')
    async with async_playwright() as pw:
        b=await browser(pw);pg=await page(b);await fresh(pg)
        r=await pg.evaluate(SIM)
        c.ok(r['found']==12000,f"finds how late the music reached the mic ({r['found']} samples, 12000 true)")
        c.ok(r['after']-r['before']>=12,f"takes the music out: voice over music {r['before']:.1f} dB before, {r['after']:.1f} dB after")
        c.ok(r['ms']<4000,f"quick enough: {r['ms']:.0f} ms for 24 seconds")
        c.ok(r['quiet'] is None or r['quiet']>20,f"leaves a clean recording alone ({r['quiet']})")
        c.ok(abs(r['pt'][0]-.3)<1e-3 and r['pt'][1]==48000,f"what Belt played, as one track at the recording's rate {r['pt']}")
        p=await pg.evaluate("""async()=>{const {polish}=await import('/js/echo.js');const sr=48000,n=sr*6,v=new Float32Array(n);let s=3;const r=()=>(s=(s*16807)%2147483647)/2147483647*2-1;
          for(let i=0;i<n;i++)v[i]=.01*r(); // hiss
          for(let i=sr;i<3*sr;i++)v[i]+=.3*Math.sin(2*Math.PI*220*i/sr); // a sung line
          for(let i=4*sr;i<4*sr+200;i++)v[i]=.5; // a jump where audio went missing
          const rms=(a,b)=>{let e=0;for(let i=a;i<b;i++)e+=v[i]*v[i];return Math.sqrt(e/(b-a));};
          const hiss0=rms(3.4*sr,3.9*sr),line0=rms(1.5*sr,2.5*sr);polish(v,sr,[4*sr]);
          return {hiss:20*Math.log10(rms(3.4*sr,3.9*sr)/hiss0),line:20*Math.log10(rms(1.5*sr,2.5*sr)/line0),click:Math.abs(v[4*sr])};}""")
        c.ok(p['hiss']<-12 and abs(p['line'])<1 and p['click']<.01,f"listening back: hiss between lines down {p['hiss']:.0f} dB, the singing untouched ({p['line']:.1f} dB), no click where audio went missing")
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:2]));await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
