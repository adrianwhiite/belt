"""Singing on a speaker: Belt asks once (headphones or speaker), sets the mic up for it, and keeps just your voice
for the replay and the score. The mic hearing the song (or the video's singer) doesn't earn points."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
SIM="""async (kind)=>{
  const {speakerClean}=await import('/js/echo.js'),Y=await import('/js/youtube.js'),sr=16000,T=40,v=new Float32Array(sr*T);
  const lines=[4,10,16,22,28,34],inLine=t=>lines.some(a=>t>=a&&t<a+4);
  let ps=0,pv=0;for(let i=0;i<v.length;i++){const t=i/sr;let x=0;ps+=2*Math.PI*(392+6*Math.sin(2*Math.PI*5*t))/sr;pv+=2*Math.PI*(262+2*Math.sin(2*Math.PI*.5*t))/sr;
    if(kind!=='phones')x+=(kind==='singer'?.03:.07)*(Math.sin(2*Math.PI*220*t)+Math.sin(2*Math.PI*277*t)+Math.sin(2*Math.PI*330*t))*(.8+.2*Math.sin(t*3)); // the song's band, all the way through
    if(kind==='singer'&&inLine(t))x+=.4*Math.sin(ps);   // the video's singer, during lines
    if(kind!=='singer'&&inLine(t)&&(t%4)<3.3)x+=.35*Math.sin(pv); // you, during lines
    v[i]=x;}
  const words={timed:true,gap:0,lines:lines.map(t=>({t}))},h=Y.highlights(v,sr,0,T),sa=Y.singAlong(v,sr,0,T,words,h);
  const win=lines.map((t,i)=>[t+sa.shift-.3,Math.min(lines[i+1]??t+5,t+8)+sa.shift+.3]);
  const c=speakerClean(v,sr,win,h.frames,0,T),h2=Y.highlights(c.voice,sr,0,T),sa2=Y.speakerCredit(Y.singAlong(c.voice,sr,0,T,words,h2),{speaker:c.heard||kind!=='phones',kind,kara:kind!=='singer'});
  // how much of the song is left between lines, compared with before
  const gapE=a=>{let e=0,n=0;for(let i=0;i<a.length;i++){const t=i/sr;if(t>1&&!inLine(t)&&!lines.some(l=>t>l-.4&&t<l+4.4)){e+=a[i]*a[i];n++;}}return Math.sqrt(e/Math.max(1,n));};
  return {hq:h.quiet,cover:h.cover,sung:h.sung,lines:sa.lines,sungL:sa.sung,heard:c.heard,ratio:c.ratio,between:c.outVoiced,raw:sa.score,clean:sa2.score,gapBefore:gapE(v),gapAfter:gapE(c.voice)};}"""
async def main():
    srv=serve();c=Check('speaker')
    async with async_playwright() as pw:
        b=await browser(pw,mic=True);pg=await page(b);await pg.goto(BASE+'/');await pg.wait_for_timeout(500)
        ph=await pg.evaluate(SIM,'phones');c.ok(not ph['heard'] and ph['raw']>=60,f'headphones: just your voice, not flagged, full credit {ph}')
        sp=await pg.evaluate(SIM,'speaker');c.ok(sp['heard'],f'a speaker playing a karaoke track: the mic hearing the song is noticed {sp}')
        c.ok(sp['gapAfter']<sp['gapBefore']*.1,f"between lines the replay drops the song (down {20*__import__('math').log10(sp['gapBefore']/max(sp['gapAfter'],1e-9)):.0f} dB)")
        c.ok(sp['clean']>=sp['raw']-25 and sp['clean']>=40,f'your singing over the speaker still scores ({sp["raw"]} → {sp["clean"]})')
        sg=await pg.evaluate(SIM,'singer');c.ok(sg['clean']<=sg['raw']/2+1,f'on a speaker with the singer in the video, the take counts half ({sg["raw"]} → {sg["clean"]})')
        # the question, once, and the mic set up for the answer
        await pg.evaluate("localStorage.clear();localStorage.setItem('belt.welcomed','1')")
        r=await pg.evaluate("""async()=>{const L=await import('/js/listen.js'),A=await import('/js/audio.js');A.ensureCtx();
          const p=L.micFor();await new Promise(r=>setTimeout(r,600));const shown=document.getElementById('listenSheet').classList.contains('on');
          document.getElementById('listenSpeaker').click();const m=await p;const rep=A.micReport();
          const again=L.micFor();await new Promise(r=>setTimeout(r,300));const askedAgain=document.getElementById('listenSheet').classList.contains('on');const m2=await again;
          A.releaseMic();return {shown,m,rep,askedAgain,m2,saved:localStorage.getItem('belt.listen')};}""")
        c.ok(r['shown'] and r['m']=='speaker' and r['saved']=='speaker','no device names to go on: Belt asks Headphones or speaker? once')
        c.ok(r['rep']['asked']=={'ec':True,'ns':True,'agc':True},f"on a speaker the mic asks for echo cancelling, noise suppression and level control {r['rep']}")
        c.ok(not r['askedAgain'] and r['m2']=='speaker','and doesn’t ask again')
        await pg.evaluate("localStorage.setItem('belt.listen','phones')")
        r=await pg.evaluate("async()=>{const L=await import('/js/listen.js'),A=await import('/js/audio.js');const m=await L.micFor();const rep=A.micReport();A.releaseMic();return {m,rep}}")
        c.ok(r['m']=='phones' and r['rep']['asked']=={'ec':False,'ns':False,'agc':False},'on headphones the mic is left untouched')
        await pg.evaluate("import('/js/listen.js').then(L=>L.heardSpeaker())")
        c.ok(await pg.evaluate("localStorage.getItem('belt.listen')")=='','a “headphones” take full of the song: Belt asks again next time')
        await pg.goto(BASE+'/?mic');await pg.wait_for_timeout(900);await pg.click('#micRun');await pg.wait_for_selector('#micCopy:not([hidden])',timeout=8000)
        out=await pg.inner_text('#micOut');c.ok('Speaker way' in out and 'applied: echo' in out,'the mic check shows what the browser applied')
        await shot(pg,'mic_check')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
