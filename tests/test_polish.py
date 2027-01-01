"""Small things a first visit notices: starter songs show their length before you've played them, the score on the
results card never runs into the bars (36/100, 100/100 and 100%), the filter row fades where it scrolls, a blocked mic
says how to turn it back on without covering the Sing button, the back arrows are drawn, and the site files are there.
Runs on the real starter shelf. YouTube's player is a stand-in."""
import asyncio, sys, os, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT, singer_wav

YT = os.path.join(ROOT, 'js', 'youtube.js')
def real_shelf():
    """The 12 real starter songs, as Supabase sends them (no lengths: the app has to fill them in)."""
    src = open(YT, encoding='utf-8').read(); rows = json.loads(src[src.index('/*shelf*/') + 9:src.index('/*end shelf*/')])
    return [{k: v for k, v in r.items() if k != 'duration_s'} for r in rows]

# the score's drawn right edge against the first bar, once the reveal has settled
GAP = """async([score,unit])=>{const r=await import('/js/reveal.js'),box=document.getElementById(unit==='%'?'resReveal':'ytReveal');
  r.reveal(box,{score,unit,label:unit==='%'?'On pitch':'Sing-along score'});await new Promise(x=>setTimeout(x,2400));
  const rg=document.createRange();rg.selectNodeContents(box.querySelector('.rv-score small'));
  return Math.round(box.querySelector('.rv-bars i').getBoundingClientRect().left-rg.getBoundingClientRect().right);}"""


async def stage_page(b, w, h, prefs=None):
    pg = await page(b, w, h); await pg.add_init_script(FAKE_YT)
    for u in ('https://www.youtube.com/**', 'https://i.ytimg.com/**', 'https://lrclib.net/**'): await pg.route(u, lambda r: r.abort())
    await fresh(pg, '/', {'welcomed': '1', 'testSongs': '0', 'testNoVideo': '1', 'testShelf': json.dumps(real_shelf()), **(prefs or {})})
    return pg


async def main():
    srv = serve(); c = Check('polish'); os.makedirs(FIX, exist_ok=True)
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + singer_wav()])

        # the picker on a first visit: every starter song has a length, and the filter row fades where it scrolls
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await stage_page(b, w, h)
            await pg.click('.tab[data-tab=songs]'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(1200)
            lens = await pg.evaluate("import('/js/state.js').then(m=>m.S.yt.starters().map(e=>[e.title,e.meta]))")
            missing = [t for t, m in lens if not re.search(r'\d:\d\d', m)]
            c.ok(len(lens) == 12 and not missing, f'{tag}: all 12 starter songs show a length on a first visit {missing or [m for _, m in lens[:3]]}')
            c.ok(re.match(r'\d:\d\d$', await pg.inner_text('#fLen')) is not None, f"{tag}: and the song in focus shows it under Length ({await pg.inner_text('#fLen')})")
            c.ok(await pg.evaluate("!!document.querySelector('#pickBack svg.arr')"), f'{tag}: the back arrow is drawn, not a font character')
            if tag == 'phone':
                e = await pg.evaluate("(()=>{const c=document.getElementById('chips');return [c.scrollWidth>c.clientWidth,c.classList.contains('fade-r'),c.classList.contains('fade-l')]})()")
                c.ok(e == [True, True, False], f'phone: the filter row fades on the right, where more chips are {e}')
                await pg.evaluate("(()=>{const c=document.getElementById('chips');c.scrollLeft=c.scrollWidth})()"); await pg.wait_for_timeout(300)
                e2 = await pg.evaluate("(()=>{const c=document.getElementById('chips');return [c.classList.contains('fade-r'),c.classList.contains('fade-l')]})()")
                c.ok(e2 == [False, True], f'phone: scrolled to the end, the fade moves to the left {e2}')
                await pg.evaluate("(()=>{const c=document.getElementById('chips');c.scrollLeft=0})()"); await pg.wait_for_timeout(300)
            else:
                m = await pg.evaluate("getComputedStyle(document.getElementById('chips')).maskImage||getComputedStyle(document.getElementById('chips')).webkitMaskImage")
                c.ok(m == 'none', f'desktop: the filter row wraps, with no fade ({m})')
            await shot(pg, f'polish_{tag}_picker')
            await pg.close()

        # results: the score never runs into the bars, 2 and 3 digits, on small and large phones and desktop
        for w, h, tag in ((375, 812, '375'), (390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await stage_page(b, w, h)
            if tag != '375':  # a real take on a real starter song, then the card at 100/100
                await pg.click('.tab[data-tab=songs]'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(800)
                await pg.evaluate("import('/js/state.js').then(m=>{const e=m.S.yt.starters().find(x=>x.title==='Sweet Caroline');m.S.yt.choose(e);})")
                await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing", timeout=8000); await pg.wait_for_timeout(7000)
                await pg.click('#ytDone'); await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'", timeout=30000); await pg.wait_for_timeout(1500)
                while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
            else:
                await pg.evaluate("import('/js/audio.js').then(a=>{a.show('yt');document.getElementById('yt').dataset.mode='done';})")
            gaps = {}
            for sc in (36, 100): gaps[f'{sc}/100'] = await pg.evaluate(GAP, [sc, '/100'])
            while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
            if tag != '375': await pg.evaluate("document.getElementById('ytReveal').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(400); await shot(pg, f'polish_{tag}_results')
            await pg.evaluate("import('/js/audio.js').then(a=>a.show('result'))")
            gaps['100%'] = await pg.evaluate(GAP, [100, '%'])
            c.ok(all(g >= 12 for g in gaps.values()), f'{tag}: the score clears the bars, 2 and 3 digits (gaps in px: {gaps})')
            await pg.close()

        # a blocked mic: the toast says how to turn it back on, above the Sing button, not over it
        bn = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required'])
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await stage_page(bn, w, h)
            await pg.evaluate("(()=>{navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Permission denied','NotAllowedError'));})()")
            await pg.click('.tab[data-tab=songs]'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(1000)
            await pg.click('#dlist .dr[aria-selected=true] .dr-sing'); await pg.wait_for_selector('#toast.on', timeout=8000); await pg.wait_for_timeout(400)
            t, go, msg = await pg.evaluate("[document.getElementById('toast').getBoundingClientRect().toJSON(),document.querySelector('#dlist .dr[aria-selected=true] .dr-sing').getBoundingClientRect().toJSON(),document.getElementById('toast').textContent]")
            clear = t['bottom'] <= go['top'] or t['top'] >= go['bottom'] or t['right'] <= go['left'] or t['left'] >= go['right']
            c.ok(clear and t['left'] >= 0 and t['right'] <= w, f'{tag}: the blocked-mic toast sits clear of the Sing button (toast bottom {t["bottom"]:.0f}, button top {go["top"]:.0f})')
            c.ok('web address' in msg and 'try again' in msg, f'{tag}: and says how to turn the mic back on ({msg})')
            await shot(pg, f'polish_{tag}_mic_blocked')
            await pg.close()
        await bn.close()

        # the profile's back arrow, the 404 page, robots.txt and the sitemap
        pg = await page(b, 1440, 900); await fresh(pg, '/', {'welcomed': '1'})
        await pg.evaluate("belt.openMine()"); await pg.wait_for_timeout(800)
        c.ok(await pg.evaluate("!!document.querySelector('#mineBack svg.arr')"), 'the profile’s back arrow is drawn the same way')
        await pg.close()
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await page(b, w, h); r = await pg.goto(BASE + '/404.html'); await pg.wait_for_timeout(400)
            btn = await pg.query_selector_all('a.btn')
            c.ok(r.status == 200 and len(btn) == 1 and await btn[0].get_attribute('href') == 'https://letsbelt.com/' and not pg.errs, f'{tag}: the 404 page has one button, back to letsbelt.com')
            await shot(pg, f'polish_{tag}_404'); await pg.close()
        robots = open(os.path.join(ROOT, 'robots.txt')).read(); sm = open(os.path.join(ROOT, 'sitemap.xml')).read()
        locs = re.findall(r'<loc>([^<]+)</loc>', sm)
        songs = [l for l in locs if '/s/' in l]
        c.ok('Sitemap: https://letsbelt.com/sitemap.xml' in robots and 'Disallow: /tests/' in robots, 'robots.txt points at the sitemap and keeps the tooling out')
        c.ok(locs[:3] == ['https://letsbelt.com/', 'https://letsbelt.com/privacy/', 'https://letsbelt.com/terms/'] and len(songs) == 12
             and all(os.path.exists(os.path.join(ROOT, l.replace('https://letsbelt.com/', ''), 'index.html')) for l in songs), f'the sitemap lists the site, privacy, terms and each song’s page ({len(songs)} songs)')
        await b.close()
    if srv: srv.terminate()
    c.done()


if __name__ == '__main__': asyncio.run(main())
