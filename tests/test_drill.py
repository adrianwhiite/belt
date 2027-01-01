"""Fix this: the coach card's button, the 30-second Pitch Lock drill (a reference tone, a live low / locked / high
indicator, three holds), the early ways out, and the same part of the song again with its delta celebration. On a
phone and on a desktop, on the Belt-song results and the YouTube results. The mic is a synthetic voice holding one steady note, so
"singing on the note", "a little flat" and "the wrong note" are each a different setting."""
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT
from test_coach import sing_belt_song

# The fake mic is a synthetic voice made in the page: a steady note with harmonics (as SwiftF0 expects), `cents` away from
# `hz`, that is silent except while the drill wants singing (its drill and retry phases), so there is a quiet count-in.
VOICE = """(()=>{const V={hz:220,cents:%s};window.__voice=V;
  navigator.mediaDevices.getUserMedia=async()=>{const c=new AudioContext();await c.resume();const d=c.createMediaStreamDestination(),g=c.createGain();g.gain.value=0;g.connect(d);
    for(const h of [1,2,3]){const o=c.createOscillator();o.frequency.value=V.hz*h*2**(V.cents/1200);const a=c.createGain();a.gain.value=.3/h;o.connect(a);a.connect(g);o.start();}
    setInterval(()=>{const e=document.getElementById('drill'),p=e&&!e.hidden&&e.dataset.phase;g.gain.value=(p==='sing'||p==='retry')?1:0;},40);
    return d.stream;};})()"""

def F(note='A3', center=-34, conf=.94, scoop=False):
    fx = {'id': 'f1', 'type': 'flat_sustain', 't_start': 6.0, 't_end': 8.6, 'note': note, 'center_cents': center, 'confidence': conf}
    win = {'id': 'w1', 'type': 'win_stable_sustain', 't_start': 2.0, 't_end': 4.6, 'note': 'C4', 'stdev_cents': 8, 'confidence': .96}
    fs = [fx, win] + ([{'id': 'f2', 'type': 'scoop_onset', 'count': 5, 'median_start_cents': -180, 'median_glide_ms': 160, 'confidence': .99}] if scoop else [])
    return {'take_id': 'tk_drill', 'song': {'id': 'espresso', 'key': None, 'reference': 'none'},
            'capture': {'headphones': True, 'bleed_snr_db': 24, 'usable_voiced_pct': .8, 'quality': 'good'},
            'summary': {'median_abs_cents': 19, 'bias_cents': -12, 'in_tune_pct_25c': .7, 'range': None, 'longest_phrase_s': 6},
            'findings': fs, 'abstained': [],
            'drill': {'type': 'pitch_lock', 'finding_id': 'f1', 'target_note': note, 'tolerance_cents': 25, 'hold_s': 1.5, 'reps': 3, 'retry_seek_s': 3.8}}

# remember every tone the drill makes, and whether it was let go
TRACK = """(()=>{window.__osc=[];const oc=AudioContext.prototype.createOscillator;AudioContext.prototype.createOscillator=function(){const o=oc.call(this);window.__osc.push(o);return o};
  const st=OscillatorNode.prototype.stop;OscillatorNode.prototype.stop=function(...a){this.__stopped=true;return st.apply(this,a)}})()"""
DRILL = "(()=>{const d=document.getElementById('drill');return {hidden:d.hidden,phase:d.dataset.phase,zone:d.dataset.zone,verdict:d.dataset.verdict,head:document.getElementById('drHead').innerText,sub:document.getElementById('drSub').innerText,zone_text:document.getElementById('drZone').innerText,text:d.innerText,dots:d.querySelectorAll('.dr-dots i.on').length,all:d.querySelectorAll('.dr-dots i').length,prim:document.getElementById('drPrimary').hidden?'':document.getElementById('drPrimary').innerText,ghost:document.getElementById('drGhost').hidden?'':document.getElementById('drGhost').innerText,box:d.getBoundingClientRect().toJSON()}})()"
CARD = "(()=>{const e=document.getElementById(%r);return {hidden:e.hidden,text:e.innerText,fix:!!e.querySelector('.cc-fix'),rows:e.querySelectorAll('.cc-row').length}})()"
JARGON = ('cents', 'hz', 'octave', 'semitone', 'breath', 'diaphragm', '—', ';')
import re
NOTE = re.compile(r'\b[A-G][#b]?\d\b')
PHASE = "(p)=>document.getElementById('drill').dataset.phase===p"
async def phase(pg, p, t=60000): await pg.wait_for_function(PHASE, arg=p, timeout=t)

async def to_results(pg):
    await sing_belt_song(pg)
    while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)

async def fix(pg, sel='#resCoach .cc-fix'):
    # a level-up or pin can pop up over the results: dismiss it, then tap Fix this
    for _ in range(6):
        if not await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): break
        await pg.click('#uOk'); await pg.wait_for_timeout(300)
    await pg.click(sel)

async def idle(pg):
    """Everything the drill started has been let go: the tone, the mic, the song."""
    return await pg.evaluate("""async()=>{const a=await import('/js/audio.js');return {mic:!!a.micStream,tones:window.__osc.filter(o=>o.context===belt.ctx).length,unstopped:window.__osc.filter(o=>o.context===belt.ctx&&!o.__stopped).length}}""")

async def main():
    srv = serve(); c = Check('drill')
    async with async_playwright() as pw:
        bm = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        good = flat = bm
        async def voice(pg, cents): await pg.add_init_script(VOICE % cents)

        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await page(good, w, h); await pg.add_init_script(TRACK); await voice(pg, 0); await fresh(pg, '/', {'testNoVideo': '1'}); await to_results(pg)
            sung0 = await pg.evaluate("[localStorage.getItem('belt.sung'),belt.last.sc.acc]")
            # the card: Fix this, with a warm line, only when the drill is about the thing the card says to fix
            await pg.evaluate("(f)=>{belt.last.findings=f;belt.last.sc.cover=.9;belt.showResults()}", F(scoop=True)); await pg.wait_for_timeout(900)
            r = await pg.evaluate(CARD % 'resCoach'); c.ok(not r['fix'], f'{tag}: no Fix this when the card is about something else')
            await pg.evaluate("(f)=>{belt.last.findings=f;belt.last.sc.cover=.9;belt.showResults()}", F()); await pg.wait_for_timeout(900)
            while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
            r = await pg.evaluate(CARD % 'resCoach')
            c.ok(not r['hidden'] and r['fix'] and r['rows'] == 3 and 'Fix this' in r['text'] and 'thirty seconds' in r['text'], f"{tag}: the coach card offers Fix this with a line about it ({r['text'][-120:]!r})")
            c.ok(not any(j in r['text'].lower() for j in JARGON) and not NOTE.search(r['text']), f'{tag}: the card has no jargon, note names or dashes')
            await pg.evaluate("document.getElementById('resCoach').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(700); await shot(pg, f'drill_{tag}_card')

            # open it: the tone plays, then Belt listens
            await fix(pg); await pg.wait_for_timeout(800)
            d = await pg.evaluate(DRILL)
            c.ok(not d['hidden'] and d['phase'] == 'sing' and d['all'] == 3 and d['dots'] == 0 and d['box']['width'] >= w - 1, f"{tag}: Fix this opens the drill full screen ({d['phase']})")
            osc = await pg.evaluate("window.__osc.map(o=>Math.round(o.frequency.value*100)/100)")
            c.ok(any(abs(f - 220) < .5 for f in osc), f'{tag}: a reference tone for the flagged note plays {osc[:2]}')
            await shot(pg, f'drill_{tag}_tone')
            # "Hear the note": a small button that plays the tone again while singing the drill
            vis = "getComputedStyle(document.getElementById('drHear')).display!=='none'"
            n0 = await pg.evaluate("window.__osc.length")
            c.ok(await pg.evaluate(vis) and (await pg.inner_text('#drHear')) == 'Hear the note', f'{tag}: a "Hear the note" button is there while singing')
            await pg.click('#drHear'); await pg.wait_for_timeout(300)
            n1 = await pg.evaluate("window.__osc.length"); osc = await pg.evaluate("window.__osc.slice(-1)[0].frequency.value")
            c.ok(n1 > n0 and abs(osc - 220) < .5, f'{tag}: tapping it plays the reference tone again ({n0} to {n1})')
            # singing on the note: it locks, the ring fills, the reps tick up
            await pg.wait_for_function("document.getElementById('drill').dataset.zone==='locked'", timeout=20000)
            c.ok(True, f'{tag}: singing on the note reads as locked')
            await pg.wait_for_function("document.querySelectorAll('#drill .dr-dots i.on').length>=1", timeout=25000)
            d = await pg.evaluate(DRILL); c.ok(d['dots'] >= 1, f"{tag}: a held note counts as a rep ({d['dots']} of {d['all']})")
            await pg.wait_for_function("document.getElementById('drill').dataset.zone==='locked'&&document.getElementById('drZone').innerText!==''", timeout=20000)
            await shot(pg, f'drill_{tag}_locked')
            await phase(pg, 'done', 60000)
            d = await pg.evaluate(DRILL)
            c.ok(d['dots'] == 3 and d['prim'] == 'Retry that part' and 'got it' in d['head'], f"{tag}: three reps and it's done, with a way on ({d['head']!r}, {d['prim']!r})")
            c.ok(not any(j in d['text'].lower() for j in JARGON) and not NOTE.search(d['text']), f'{tag}: the drill shows no note names, cents or jargon')
            await shot(pg, f'drill_{tag}_done')
            c.ok(not await pg.evaluate(vis), f'{tag}: no "Hear the note" on the done screen')
            # the same part of the song again, and how it went
            await pg.click('#drPrimary'); await phase(pg, 'count', 8000); await shot(pg, f'drill_{tag}_countin')
            await phase(pg, 'retry', 12000); await pg.wait_for_timeout(1500); await shot(pg, f'drill_{tag}_retry')
            c.ok(not await pg.evaluate(vis), f'{tag}: no "Hear the note" during the retry')
            await phase(pg, 'result', 40000); await pg.wait_for_timeout(1400)
            c.ok(not await pg.evaluate(vis), f'{tag}: no "Hear the note" on the result screen')
            d = await pg.evaluate(DRILL)
            c.ok(d['verdict'] == 'locked' and 'nailed' in d['head'].lower() and d['prim'] == 'Done', f"{tag}: singing it on the note earns the celebration ({d['verdict']}, {d['head']!r})")
            c.ok(not any(j in d['text'].lower() for j in JARGON) and not NOTE.search(d['text']), f'{tag}: and the celebration is plain words')
            await shot(pg, f'drill_{tag}_celebrate')
            # leaving: back on the results, nothing saved or scored, nothing left running
            await pg.click('#drPrimary'); await pg.wait_for_timeout(500)
            d = await pg.evaluate(DRILL); st = await idle(pg)
            c.ok(d['hidden'] and await pg.evaluate("document.getElementById('result').classList.contains('on')"), f'{tag}: Done is back on the results')
            c.ok(not st['mic'] and st['unstopped'] == 0, f'{tag}: the mic and every tone are let go {st}')
            c.ok(await pg.evaluate("[localStorage.getItem('belt.sung'),belt.last.sc.acc]") == sung0, f'{tag}: the take, its score and your count are unchanged')
            # leaving early: the close button, Escape, in the middle of the drill and of the retry
            await fix(pg); await pg.wait_for_timeout(2500); await pg.click('#drClose'); await pg.wait_for_timeout(400)
            d = await pg.evaluate(DRILL); st = await idle(pg)
            c.ok(d['hidden'] and not st['mic'] and st['unstopped'] == 0, f'{tag}: closing mid-drill lets go of the mic and the tone {st}')
            await fix(pg); await pg.wait_for_timeout(1500); await pg.click('#drGhost'); await phase(pg, 'retry', 15000); await pg.wait_for_timeout(800)
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(400)
            st = await idle(pg); c.ok(await pg.evaluate("document.getElementById('drill').hidden") and not st['mic'], f'{tag}: Escape mid-retry stops the song and the mic {st}')
            await pg.wait_for_timeout(1500); c.ok(await pg.evaluate("belt.ctx.state") == 'running' and not pg.errs, f'{tag}: no page errors {pg.errs[:2]}')
            # the tone is the wrong note for this voice: the drill lets go at its cap, and still offers the song
            await pg.evaluate("localStorage.setItem('belt.drillMax','5')")
            await pg.evaluate("(f)=>{belt.last.findings=f;belt.last.sc.cover=.9;belt.showResults()}", F(note='D4')); await pg.wait_for_timeout(900)
            while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
            await fix(pg); await phase(pg, 'timeout', 20000); d = await pg.evaluate(DRILL)
            c.ok(d['dots'] == 0 and 'practice' in d['head'].lower() and d['prim'] == 'Retry that part', f"{tag}: the wrong note never leaves you stuck ({d['head']!r}, {d['prim']!r})")
            await shot(pg, f'drill_{tag}_timeout'); await pg.click('#drClose'); await pg.wait_for_timeout(300)
            await pg.close()

        # closing while the mic permission prompt is still open: the mic that arrives afterwards is let go
        pg = await page(good, 390, 844); await pg.add_init_script(TRACK); await voice(pg, 0)
        await pg.add_init_script("""(()=>{const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);window.__gate=null;
          navigator.mediaDevices.getUserMedia=(...a)=>window.__gate?window.__gate.then(()=>g(...a)):g(...a);})()""")
        await fresh(pg, '/', {'testNoVideo': '1'}); await to_results(pg)
        await pg.evaluate("(f)=>{belt.last.findings=f;belt.last.sc.cover=.9;belt.showResults()}", F()); await pg.wait_for_timeout(900)
        await pg.evaluate("""()=>{window.__gate=new Promise(r=>{window.__open=r});window.__gets=0;const g=navigator.mediaDevices.getUserMedia;
          navigator.mediaDevices.getUserMedia=(...a)=>{window.__gets++;return g.apply(navigator.mediaDevices,a)};}""")
        await pg.evaluate("(async()=>{const a=await import('/js/audio.js');a.releaseMic()})()")
        await fix(pg); await pg.wait_for_timeout(500)
        d = await pg.evaluate(DRILL); c.ok(not d['hidden'] and d['phase'] == 'prep', f"the drill is waiting on the mic prompt ({d['phase']})")
        await pg.click('#drClose'); await pg.wait_for_timeout(300)
        await pg.evaluate("window.__open()"); await pg.wait_for_timeout(1500)
        st = await idle(pg); c.ok(not st['mic'] and st['unstopped'] == 0, f'closing during a delayed mic request lets go of the mic when it arrives {st}')
        live = await pg.evaluate("(async()=>{const a=await import('/js/audio.js');return !!a.micStream&&a.micStream.getTracks().some(t=>t.readyState==='live')})()")
        c.ok(not live and await pg.evaluate("document.getElementById('drill').hidden"), 'no live mic track is left after the drill was closed')
        c.ok(not pg.errs, f'no page errors {pg.errs[:2]}'); await pg.close()

        # a voice a little flat: not locked, but the retry says so in plain words, and closer counts
        pg = await page(flat, 390, 844); await pg.add_init_script(TRACK); await voice(pg, -28); await fresh(pg, '/', {'testNoVideo': '1', 'drillMax': '4'}); await to_results(pg)
        for center, want, head in ((-34, 'again', 'run it back'), (-44, 'closer', 'closer')):
            await pg.evaluate("(f)=>{belt.last.findings=f;belt.last.sc.cover=.9;belt.showResults()}", F(center=center)); await pg.wait_for_timeout(900)
            while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
            await fix(pg); await phase(pg, 'timeout', 20000); await pg.click('#drPrimary')
            await phase(pg, 'result', 60000); await pg.wait_for_timeout(1200); d = await pg.evaluate(DRILL)
            c.ok(d['verdict'] == want and head in d['head'].lower(), f"a note 28 flat, before at {center}: {want} ({d['verdict']}, {d['head']!r}, {d['sub']!r})")
            if want == 'again':
                c.ok('low' in d['sub'] and d['prim'] == 'Run it back' and d['ghost'] == 'Done', f"an encouraging nudge and a way to go again ({d['sub']!r}, {d['prim']!r})"); await shot(pg, 'drill_phone_runitback')
            await pg.click('#drGhost' if want == 'again' else '#drPrimary'); await pg.wait_for_timeout(400)
        c.ok(not pg.errs, f'no page errors {pg.errs[:2]}'); await pg.close()

        # YouTube results: the same button, the same drill, the video is the song for the retry
        pg = await page(good, 390, 844); await pg.add_init_script(TRACK); await voice(pg, 0); await pg.add_init_script(FAKE_YT)
        for u in ('https://www.youtube.com/**', 'https://i.ytimg.com/**', 'https://lrclib.net/**'): await pg.route(u, lambda r: r.abort())
        await fresh(pg, '/', {'testNoVideo': '1'})
        await pg.click('.tab[data-tab=songs]'); await pg.wait_for_timeout(600); await pg.click('#ownBtn'); await pg.wait_for_timeout(350); await pg.click('#addYT'); await pg.wait_for_timeout(300)
        await pg.fill('#addUrl', 'https://www.youtube.com/watch?v=karaoke0001'); await pg.wait_for_selector('#addGo:not([disabled])', timeout=8000)
        await pg.click('#addGo'); await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing", timeout=8000); await pg.wait_for_timeout(6000)
        await pg.click('#ytDone'); await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'", timeout=30000); await pg.wait_for_timeout(800)
        await pg.evaluate("(f)=>{const y=belt.yt.session;y.take.findings=f;y.take.h.quiet=false;document.getElementById('yt').classList.remove('quiet');belt.yt.paintCoach()}", F()); await pg.wait_for_timeout(700)
        r = await pg.evaluate(CARD % 'ytCoach'); c.ok(r['fix'] and 'Fix this' in r['text'], 'YouTube results: the card offers Fix this')
        await pg.evaluate("document.getElementById('ytCoach').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(500); await shot(pg, 'drill_yt_card')
        await fix(pg, '#ytCoach .cc-fix'); await pg.wait_for_timeout(1000); d = await pg.evaluate(DRILL)
        c.ok(not d['hidden'] and d['phase'] == 'sing', 'YouTube results: the drill opens'); await pg.click('#drGhost')
        await phase(pg, 'retry', 15000); await pg.wait_for_timeout(1500)
        t = await pg.evaluate("belt.yt.session.p.getCurrentTime()"); c.ok(t >= 3.7, f'the video was sought to just before the note and is playing ({t}s)'); await shot(pg, 'drill_yt_retry')
        await phase(pg, 'result', 40000); await pg.wait_for_timeout(1200); d = await pg.evaluate(DRILL)
        c.ok(d['verdict'] in ('locked', 'closer') and not NOTE.search(d['text']), f"YouTube retry: the singer on the note is celebrated ({d['verdict']}, {d['head']!r})"); await shot(pg, 'drill_yt_celebrate')
        await pg.click('#drPrimary'); await pg.wait_for_timeout(600)
        st = await idle(pg); paused = await pg.evaluate("belt.yt.session.p.state!==1&&!belt.yt.session.drilling")
        c.ok(await pg.evaluate("document.getElementById('drill').hidden") and paused and not st['mic'] and st['unstopped'] == 0, f'YouTube results: Done pauses the video, lets go of the mic and the tone {st}')
        c.ok(not pg.errs, f'no page errors {pg.errs[:2]}'); await pg.close()
        await bm.close()
    if srv: srv.terminate()
    c.done()
if __name__ == "__main__": asyncio.run(main())
