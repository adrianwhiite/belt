"""Songs rows: the picked row shows what is happening. A built-in song that previews gets a pulsing coral border, a 3-bar equalizer,
a slim progress bar and a Sing pill. Muted or ended, it keeps the Sing pill and a calm selected look. A YouTube row shows Sing and
nothing pretending to play. Enter still sings. Phone and desktop."""
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_polish import stage_page
SEL = "#dlist .dr[aria-selected=true]"
STATE = """()=>{const r=document.querySelector('#dlist .dr[aria-selected=true]'),cs=getComputedStyle(r);return {live:r.classList.contains('pv-live'),eq:getComputedStyle(r.querySelector('.dr-eq')).display,
 bars:r.querySelectorAll('.dr-eq i').length,prog:getComputedStyle(r.querySelector('.dr-prog')).display,pv:parseFloat(r.style.getPropertyValue('--pv')||'0'),pw:r.querySelector('.dr-prog').getBoundingClientRect().width,
 pill:r.querySelector('.dr-sing').getBoundingClientRect().width>0,label:r.querySelector('.dr-sing').textContent,anim:cs.animationName,shadow:cs.boxShadow,n:document.querySelectorAll('#dlist .pv-live').length}}"""

async def main():
    srv = serve(); c = Check('rows')
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await stage_page(b, w, h, {'testSongs': '1'}); await pg.wait_for_timeout(600)
            await pg.click('.tab[data-tab=songs]'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(800)
            # a built-in song: tap its row
            i = await pg.evaluate("[...document.querySelectorAll('#dlist .dr')].findIndex(r=>r.querySelector('.dr-t b').textContent==='Happy Birthday')")
            c.ok(i >= 0, f'{tag}: the built-in song is in the list')
            await pg.click(f'#dopt{i}'); await pg.wait_for_selector(SEL + '.pv-live', timeout=25000); await pg.wait_for_timeout(1500)
            st = await pg.evaluate(STATE)
            c.ok(st['n'] == 1 and st['bars'] == 3 and st['eq'] != 'none' and st['prog'] == 'block' and st['pv'] > 0 and st['pw'] > 0 and st['pill'] and st['label'] == 'Sing', f'{tag}: the playing row has an equalizer, a progress bar and a Sing pill {st}')
            c.ok(st['anim'] == 'pvBorder' and '255, 107, 139' in st['shadow'], f'{tag}: and a slow coral border ({st["anim"]})')
            await shot(pg, f'rows_{tag}_preview')
            # reduced motion: no pulsing, a static coral border
            await pg.emulate_media(reduced_motion='reduce'); await pg.wait_for_timeout(200)
            st = await pg.evaluate(STATE)
            c.ok(st['anim'] == 'none' and '255, 107, 139' in st['shadow'] and await pg.evaluate("getComputedStyle(document.querySelector('#dlist .pv-live .dr-eq i')).animationName") == 'none', f'{tag}: reduced motion keeps a still coral border and still bars {st["anim"]}')
            await pg.emulate_media(reduced_motion='no-preference')
            # muted from Settings: the row stays picked, with Sing and nothing pretending to play
            await pg.click('#abGear'); await pg.wait_for_timeout(300); await pg.click('#setPv'); await pg.wait_for_timeout(300); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(500)
            st = await pg.evaluate(STATE)
            c.ok(not st['live'] and st['eq'] == 'none' and st['prog'] == 'none' and st['pill'], f'{tag}: with previews off the picked row keeps Sing and shows no equalizer or bar {st}')
            await pg.click('#abGear'); await pg.wait_for_timeout(300); await pg.click('#setPv'); await pg.wait_for_timeout(300); await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            # Sing starts the song right away
            await pg.click(f'#dopt{i} .dr-sing'); await pg.wait_for_selector('#start:not([disabled])', timeout=30000)
            c.ok(await pg.evaluate("document.getElementById('sheet').classList.contains('on')"), f'{tag}: the Sing pill opens the song')
            await pg.close()
            # a YouTube row: Sing, no preview indicators
            pg = await stage_page(b, w, h); await pg.wait_for_timeout(600)
            await pg.click('.tab[data-tab=songs]'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(1000)
            await pg.click('#dlist .dr:nth-child(3)'); await pg.wait_for_timeout(1500)
            st = await pg.evaluate(STATE)
            c.ok(st['pill'] and st['label'] == 'Sing' and not st['live'] and st['eq'] == 'none' and st['prog'] == 'none', f'{tag}: a picked YouTube row shows Sing and no preview indicators {st}')
            await shot(pg, f'rows_{tag}_songs')
            # Enter on the list still sings the picked row
            await pg.focus('#dlist'); await pg.keyboard.press('Enter'); await pg.wait_for_selector('#yt.on', timeout=10000)
            c.ok(True, f'{tag}: Enter sings the picked song')
            await pg.close()
        pg = await stage_page(b, 390, 844); await pg.wait_for_timeout(600)
        await pg.click('.tab[data-tab=songs]'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(800)
        await pg.fill('#q', 'not a link at all but https://www.youtube.com/watch?v=x'); await pg.wait_for_timeout(700)
        c.ok(not pg.errs, 'no page errors ' + str(pg.errs[:3])); await pg.close()
        await b.close()
    if srv: srv.terminate()
    c.done()
asyncio.run(main())
