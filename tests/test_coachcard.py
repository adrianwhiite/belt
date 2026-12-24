"""The coach card after a song: a headline, one win and one fix; a clean-take note; a couldn't-hear note. On a phone and on a
desktop, on the Belt-song results and the YouTube results. Signed out it uses plain template words; signed in the server's
words show only if they pass the check, and any failure falls back to the template."""
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT, singer_wav
from test_coach import sing_belt_song

def F(kind):
    fx = {'id': 'f1', 'type': 'flat_sustain', 't_start': 78.2, 't_end': 80.9, 'note': 'E4', 'center_cents': -34, 'confidence': 0.94}
    win = {'id': 'w1', 'type': 'win_stable_sustain', 't_start': 41.0, 't_end': 43.6, 'note': 'C4', 'stdev_cents': 8, 'confidence': 0.96}
    return {'take_id': 'tk_' + kind, 'song': {'id': 'espresso', 'key': None, 'reference': 'none'},
            'capture': {'headphones': True, 'bleed_snr_db': 24, 'usable_voiced_pct': .8, 'quality': 'poor' if kind == 'abstain' else 'good'},
            'summary': {'median_abs_cents': 19, 'bias_cents': -12, 'in_tune_pct_25c': .7, 'range': None, 'longest_phrase_s': 6},
            'findings': {'coach': [fx, win], 'clean': [win], 'abstain': []}[kind], 'abstained': [], 'drill': None}

SHOW = "(f)=>import('/js/coachcard.js').then(m=>m.paintCoach(document.getElementById(%r),f,()=>{window.__new=1}))"
BANNED = ('breath', 'diaphragm', 'tension', 'strain', 'resonance', 'placement', 'nasal', 'vowel', ';', '—')
READ = "(id)=>{const e=document.getElementById(id);return {hidden:e.hidden,state:e.dataset.state,source:e.dataset.source,text:e.innerText,head:(e.querySelector('.cc-head')||{}).innerText,rows:e.querySelectorAll('.cc-row').length,btn:!!e.querySelector('.cc-btn'),box:e.getBoundingClientRect().toJSON()}}"

async def to_results(pg):
    await sing_belt_song(pg)
    while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)

async def main():
    srv = serve(); c = Check('coachcard'); os.makedirs(FIX, exist_ok=True)
    async with async_playwright() as pw:
        bm = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + singer_wav()])
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await page(bm, w, h); await fresh(pg, '/', {'testNoVideo': '1'})
            await to_results(pg)
            # a take with findings: the card is on the results with a headline, a win and a fix
            for kind in ('coach', 'clean', 'abstain'):
                await pg.evaluate("(f)=>{belt.last.findings=f;belt.showResults()}", F(kind)); await pg.wait_for_timeout(900)
                while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
                r = await pg.evaluate(READ, 'resCoach')
                low = r['text'].lower()
                c.ok(not r['hidden'] and r['state'] == kind and r['source'] == 'template', f"{tag}: a {kind} take shows the coach card in plain words ({r['head']!r})")
                c.ok(not any(b in low for b in BANNED) and not any(x in r['text'] for x in ('E4', 'C4', 'cents')), f'{tag}: {kind}: no jargon, banned words or dashes')
                if kind == 'coach':
                    c.ok(r['rows'] == 2 and 'around 0:41' in r['text'] and 'around 1:18' in r['text'], f"{tag}: one win and one fix, each about its own moment ({r['text'][:90]!r})")
                if kind == 'clean':
                    c.ok(r['rows'] == 2 and r['btn'] and 'harder song' in low, f'{tag}: a clean take offers a harder song')
                if kind == 'abstain':
                    c.ok(r['rows'] == 1 and not r['btn'] and 'headphones' in low, f'{tag}: a noisy take says what to try next')
                await pg.evaluate("document.getElementById('resCoach').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(700)
                c.ok(await pg.evaluate("(()=>{const r=document.getElementById('resCoach').getBoundingClientRect();return r.width>0&&r.right<=innerWidth+1&&r.left>=-1})()"), f'{tag}: {kind}: the card fits the screen')
                await shot(pg, f'coachcard_{tag}_{kind}')
            # the harder-song button goes where New song goes
            await pg.evaluate("(f)=>{belt.last.findings=f;belt.showResults()}", F('clean')); await pg.wait_for_timeout(600)
            await pg.evaluate("document.getElementById('another').addEventListener('click',()=>{window.__new=1},{once:true})")
            await pg.click('#resCoach .cc-btn'); await pg.wait_for_timeout(200)
            c.ok(await pg.evaluate("window.__new===1"), f'{tag}: Pick a harder song opens New song')
            # a take with nothing measured shows no card
            await pg.evaluate("(()=>{belt.last.findings=null;belt.showResults()})()"); await pg.wait_for_timeout(600)
            c.ok(await pg.evaluate("document.getElementById('resCoach').hidden"), f'{tag}: no findings, no card')
            await pg.evaluate("(f)=>{belt.last.findings=f;belt.last.sc.cover=.05;belt.showResults()}", F('coach')); await pg.wait_for_timeout(600)
            c.ok(await pg.evaluate("document.getElementById('resCoach').hidden"), f'{tag}: a quiet take shows no card')

            # signed in: the server's words are used when they pass the check, and the template stands in when they don't
            await pg.evaluate("(f)=>{belt.last.sc.cover=.9;belt.last.findings=f}", F('coach'))
            async def signed(reply, delay=0):
                await pg.evaluate("""([reply,delay])=>import('/js/state.js').then(m=>{window.__calls=0;m.S.user={id:'u'};m.S.sb={auth:{refreshSession(){}},functions:{invoke:async()=>{window.__calls++;await new Promise(r=>setTimeout(r,delay));
                  if(reply==='error')return {data:null,error:{message:'down'}};return {data:reply,error:null}}}}})""", [reply, delay])
                await pg.evaluate("belt.showResults()"); await pg.wait_for_timeout(300)
            good = {'coach': {'state': 'coach', 'source': 'llm', 'headline': 'Steady as a rock up there', 'win': {'finding_id': 'w1', 'text': 'Your long note around 0:41 did not budge.'},
                              'fix': {'finding_id': 'f1', 'text': 'Your long note around 1:18 drifted a touch low. Lift it a hair.'}, 'drill_intro': ''}}
            await signed(good, 1500)
            r = await pg.evaluate(READ, 'resCoach')
            c.ok(not r['hidden'] and 'cc-sk' in await pg.evaluate("document.getElementById('resCoach').innerHTML"), f'{tag}: signed in, the card shows a soft placeholder while the coach thinks')
            await shot(pg, f'coachcard_{tag}_thinking')
            await pg.wait_for_timeout(1800); r = await pg.evaluate(READ, 'resCoach')
            c.ok(r['source'] == 'llm' and 'Steady as a rock' in r['text'], f"{tag}: then the coach's own words ({r['head']!r})")
            bad = json.loads(json.dumps(good)); bad['coach']['fix']['text'] = 'You were 99 flat, and your breath support slipped.'
            for what, reply in (('words that fail the check', bad), ('a server error', 'error'), ('an empty answer', {})):
                await signed(reply); await pg.wait_for_timeout(500); r = await pg.evaluate(READ, 'resCoach')
                c.ok(r['source'] == 'template' and r['rows'] == 2 and 'breath' not in r['text'].lower() and '99' not in r['text'], f'{tag}: {what}: the plain words show instead')
            await pg.close()

        # the YouTube results have the card too, and it's wired into a real take
        pg = await page(bm); msgs = []
        await pg.add_init_script(FAKE_YT)
        for u in ('https://www.youtube.com/**', 'https://i.ytimg.com/**', 'https://lrclib.net/**'): await pg.route(u, lambda r: r.abort())
        await fresh(pg, '/', {'testNoVideo': '1'})
        await pg.click('.tab[data-tab=songs]'); await pg.wait_for_timeout(600); await pg.click('#ownBtn'); await pg.wait_for_timeout(350); await pg.click('#addYT'); await pg.wait_for_timeout(300)
        await pg.fill('#addUrl', 'https://www.youtube.com/watch?v=karaoke0001'); await pg.wait_for_selector('#addGo:not([disabled])', timeout=8000)
        await pg.click('#addGo'); await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing", timeout=8000); await pg.wait_for_timeout(6000)
        await pg.click('#ytDone'); await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'", timeout=30000); await pg.wait_for_timeout(800)
        r = await pg.evaluate(READ, 'ytCoach')
        quiet = await pg.evaluate("document.getElementById('yt').classList.contains('quiet')")
        c.ok(quiet or not r['hidden'] or await pg.evaluate("!belt.yt.session.take.findings"), f"a real YouTube take: the card shows when the take has findings ({r['state']})")
        await pg.evaluate("document.getElementById('yt').classList.remove('quiet')")
        for kind in ('coach', 'clean', 'abstain'):
            await pg.evaluate(SHOW % 'ytCoach', F(kind)); await pg.wait_for_timeout(800)
            r = await pg.evaluate(READ, 'ytCoach')
            c.ok(not r['hidden'] and r['state'] == kind and r['box']['width'] > 200, f'YouTube results: a {kind} take shows the card ({r["head"]!r})')
            await pg.evaluate("document.getElementById('ytCoach').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(500)
            await shot(pg, f'coachcard_yt_{kind}')
        c.ok(not pg.errs, f'no page errors {pg.errs[:2]}')
        await pg.close(); await bm.close()
    if srv: srv.terminate()
    c.done()
asyncio.run(main())
