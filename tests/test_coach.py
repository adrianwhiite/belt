"""The pitch worker in a real browser: the capture tap hands the mic to the worker (by message, as on letsbelt.com,
and by shared memory on a cross-origin isolated page), the frames land within 5 cents, a whole take can be run at
once, the findings come out schema-valid; and the speaker test's switch and export (phone and desktop)."""
import asyncio, sys, os, json, threading, http.server, functools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

# a held E4 from an oscillator through the tap for a few seconds, then the frames' median pitch
LIVE = """async (secs)=>{
  const cap=await import('/js/capture.js'),C=await import('/js/coach/index.js');
  const ctx=new AudioContext({sampleRate:48000});await ctx.resume();
  const o=ctx.createOscillator();o.frequency.value=329.6276;const g=ctx.createGain();g.gain.value=.3;o.connect(g);o.start();
  const ok=await cap.attachCapture(ctx,g),tracker=await cap.captureReady();cap.captureStart(ctx.sampleRate);
  const t0=ctx.currentTime;await new Promise(r=>setTimeout(r,secs*1000));
  const log=await cap.captureFinish(6000);cap.detachCapture();o.stop();
  const mid=[];for(let i=0;i<log.t.length;i++)if(log.t[i]>t0+.5&&log.t[i]<t0+secs-.5&&log.c[i]>=.5)mid.push(1200*Math.log2(log.f0[i]/329.6276));
  mid.sort((a,b)=>a-b);
  const fr=C.findingsFor({frames:log,takeId:'tk_live',song:{id:'test'},headphones:true});
  const steps=log.t.slice(1).map((t,i)=>t-log.t[i]);
  return {ok,tracker,iso:self.crossOriginIsolated,frames:log.t.length,cents:mid.length?mid[mid.length>>1]:null,voiced:mid.length,
    t0ok:Math.abs(log.t[0]-t0)<.25,step:Math.max(...steps),errors:fr.errors,win:fr.findings&&fr.findings.findings.map(f=>f.type)};}"""
BATCH = """async ()=>{
  const cap=await import('/js/capture.js'),sr=44100,x=new Float32Array(sr*4);
  for(let i=0;i<x.length;i++)x[i]=.3*Math.sin(2*Math.PI*220*i/sr);
  const log=await cap.captureBatch(x,sr,10);
  const mid=[];for(let i=0;i<log.t.length;i++)if(log.t[i]>11&&log.t[i]<13&&log.c[i]>=.5)mid.push(1200*Math.log2(log.f0[i]/220));
  mid.sort((a,b)=>a-b);
  return {frames:log.t.length,first:log.t[0],cents:mid[mid.length>>1],tracker:log.tracker};}"""


class Iso(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin'); self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        super().end_headers()
    def log_message(self, *a): pass


async def main():
    srv = serve(); c = Check('coach')
    iso = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(Iso, directory=ROOT)); threading.Thread(target=iso.serve_forever, daemon=True).start()
    ISO = f'http://localhost:{iso.server_address[1]}'
    async with async_playwright() as pw:
        b = await browser(pw); pg = await page(b); await fresh(pg)
        r = await pg.evaluate(LIVE, 4)
        c.ok(r['ok'] and not r['iso'], f"the tap goes on the mic by message, as on letsbelt.com (isolated: {r['iso']})")
        c.ok(r['frames'] > 200 and r['t0ok'] and r['step'] < .02, f"frames every 16 ms on the audio clock ({r['frames']} frames, biggest step {r['step']:.3f}s)")
        c.ok(r['cents'] is not None and abs(r['cents']) <= 5, f"a held E4 lands within 5 cents ({r['cents']}, tracker {r['tracker']})")
        c.ok(not r['errors'] and r['win'] is not None, f"the findings match the schema ({r['win']})")
        r = await pg.evaluate(BATCH)
        c.ok(abs(r['cents']) <= 5 and abs(r['first'] - 10) < .05, f"a whole take at once (44.1 kHz): {r['frames']} frames from {r['first']:.3f}s, {r['cents']:.2f} cents")
        c.ok(r['tracker'] in ('swiftf0', 'yin'), f"each log says which tracker made it ({r['tracker']})")
        await pg.close()

        # shared memory, on a cross-origin isolated page
        pg = await page(b); await pg.goto(ISO + '/eval/fixtures/manifest.json')
        r = await pg.evaluate(LIVE, 3)
        c.ok(r['iso'] and r['ok'], 'on an isolated page the tap and the worker share memory')
        c.ok(r['frames'] > 140 and r['cents'] is not None and abs(r['cents']) <= 5 and r['step'] < .02, f"and the frames are the same ({r['frames']} frames, {r['cents']} cents)")
        await pg.close()

        # the speaker test: a switch in the mic check, and an export button on the results (phone and desktop)
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await page(b, w, h); await fresh(pg, '/?mic', {'testNoVideo': '1'}); await pg.wait_for_selector('#micSheet.on', timeout=6000); await pg.wait_for_timeout(500)
            c.ok(await pg.is_visible('#micAB') or await pg.is_visible('.mic-ab'), f'{tag}: the mic check has the speaker test switch')
            await shot(pg, f'coach_{tag}_mic')
            await pg.click('.mic-ab'); await pg.wait_for_timeout(200)
            c.ok(await pg.evaluate("localStorage.getItem('belt.ab')") == '1', f'{tag}: turning it on is remembered')
            await pg.click('#micClose'); await pg.wait_for_timeout(300)
            r = await pg.evaluate("(async()=>{const l=await import('/js/lab.js');return [l.nextSetting(),l.nextSetting(),l.nextSetting()]})()")
            c.ok(r == ['A', 'B', 'A'], f'{tag}: speaker takes alternate A and B {r}')
            await pg.evaluate("localStorage.setItem('belt.abN','0')")
            await pg.evaluate("localStorage.setItem('belt.testNoVideo','1')")
            await pg.click('#go'); await pg.wait_for_timeout(1000); await pg.click('#pickGo'); await pg.wait_for_selector('#start:not([disabled])', timeout=30000)
            await pg.click('#start'); await pg.wait_for_timeout(500); await pg.click('#readyGo'); await pg.wait_for_timeout(2500)
            await pg.click('#quit'); await pg.wait_for_timeout(300); await pg.evaluate("belt.run.stopT=12"); await pg.click('#qFinish')
            await pg.wait_for_selector('#result.on', timeout=60000); await pg.wait_for_timeout(600)
            await pg.evaluate("belt.demo=false;belt.last.until=null;belt.last.sc.cover=.9;belt.last.sc.acc=.86;belt.showResults()"); await pg.wait_for_timeout(1500)
            while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
            await pg.evaluate("document.getElementById('resStatsSec').open=true"); await pg.wait_for_timeout(300)
            c.ok(await pg.is_visible('#resLab'), f'{tag}: Your stats has Export take data while the test is on')
            await pg.evaluate("document.getElementById('resLab').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(300)
            await shot(pg, f'coach_{tag}_export')
            async with pg.expect_download() as dl: await pg.click('#resLab')
            d = await dl.value; data = json.load(open(await d.path()))
            c.ok(data['belt_take_data'] == 1 and data['kind'] in ('built-in', 'file') and 'scores' in data and 'old' in data['scores'] and 'frames' in data, f"{tag}: the file has the take's data ({sorted(data)})")
            c.ok(os.path.getsize(await d.path()) < 50000 and 'voice' not in json.dumps(data), f'{tag}: and no audio ({os.path.getsize(await d.path())} bytes)')
            await pg.evaluate("localStorage.setItem('belt.ab','0')"); await pg.evaluate("belt.showResults()"); await pg.wait_for_timeout(400)
            c.ok(not await pg.is_visible('#resLab'), f'{tag}: with the test off, the button is gone')
            await pg.close()
        await b.close()
    iso.shutdown()
    if srv: srv.terminate()
    c.done()

asyncio.run(main())
