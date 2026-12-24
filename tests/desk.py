"""Desktop and TV renders: the main screens at a 13-inch laptop, 1080p, 1440p and a 4K TV. Not part of the suite;
run it to look: python3 tests/desk.py [size ...]  ->  tests/out/desk_<size>_<screen>.png"""
import asyncio, json, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT, thumb_jpg
from test_party import ROOM

SIZES = {'laptop': (1440, 900, 2), '1080p': (1920, 1080, 1), '1440p': (2560, 1440, 1), 'tv': (3840, 2160, 1)}
FONT = "@font-face{font-family:'Bricolage Grotesque';font-weight:200 800;font-stretch:75%% 100%%;src:url(%s/tools/fonts/BricolageGrotesque.ttf)}" % BASE
LRC = {'trackName': 'Test Song', 'artistName': 'Test Artist', 'duration': 40, 'instrumental': False,
       'syncedLyrics': '[00:01.00]First line of the song\n[00:04.00]Second line comes next\n[00:07.00]Third line is here\n[00:10.00]Fourth line to sing\n[00:13.00]Fifth line and done',
       'plainLyrics': 'First line of the song\nSecond line comes next\nThird line is here\nFourth line to sing\nFifth line and done'}

async def open_page(b, w, h, s):
    pg = await b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=s)
    await pg.add_init_script(ENTERED)
    await pg.add_init_script(NO_ASK)
    pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    await pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=FONT))
    await pg.route('https://cdn.jsdelivr.net/**', lambda r: r.abort())
    await pg.route('https://www.youtube.com/**', lambda r: r.abort())
    await pg.route('https://lrclib.net/api/search**', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps([LRC])))
    thumb = thumb_jpg(); await pg.route('https://i.ytimg.com/**', lambda r: r.fulfill(path=thumb, content_type='image/jpeg'))
    await pg.add_init_script(FAKE_YT)
    return pg

async def run(pw, tag, w, h, s):
    b = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
    n = lambda x: f'desk_{tag}_{x}'
    pg = await open_page(b, w, h, s); await fresh(pg, prefs={'testNoVideo': '1', 'welcomed': '1'}); await pg.wait_for_timeout(500)
    await shot(pg, n('home'))
    await pg.click('.tab[data-tab=songs]'); await pg.wait_for_timeout(1000); await shot(pg, n('pick'))
    await pg.click('#dlist .dr[aria-selected=true] .dr-sing'); await pg.wait_for_selector('#start:not([disabled])', timeout=30000)
    await pg.click('#start'); await pg.wait_for_timeout(500); await pg.click('#readyGo'); await pg.wait_for_timeout(6500); await shot(pg, n('sing'))
    await pg.click('#quit'); await pg.wait_for_timeout(300); await pg.evaluate("belt.run.stopT=12"); await pg.click('#qFinish')
    await pg.wait_for_selector('#result.on', timeout=60000); await pg.wait_for_timeout(800); await shot(pg, n('nomic'))
    await pg.evaluate("belt.demo=false;belt.last.until=null;belt.last.sc.cover=.9;belt.last.sc.acc=.86;belt.showResults()"); await pg.wait_for_timeout(4500); await shot(pg, n('result'))
    await pg.evaluate("belt.openMine()"); await pg.wait_for_timeout(1200); await shot(pg, n('mine'))
    # YouTube stage
    await pg.evaluate("belt.yt&&belt.yt.openLink?0:0"); await pg.goto(BASE + '/'); await pg.wait_for_timeout(800)
    await pg.click('.tab[data-tab=songs]'); await pg.wait_for_timeout(600); await pg.click('#ownBtn'); await pg.wait_for_timeout(350)
    try:
        await pg.click('#addYT', timeout=1500); await pg.wait_for_timeout(400)
    except Exception: pass
    await pg.fill('#addUrl', 'https://www.youtube.com/watch?v=karaoke0001'); await pg.wait_for_function("document.getElementById('addTag').textContent==='Karaoke version'", timeout=8000)
    await pg.click('#addGo'); await pg.wait_for_selector('#yt.on', timeout=6000); await pg.wait_for_timeout(8500); await shot(pg, n('yt'))
    await pg.close()
    # Party lobby, hosted from the laptop
    pg = await open_page(b, w, h, s); await pg.goto(BASE + '/'); await pg.wait_for_timeout(700); await pg.evaluate(ROOM)
    await pg.click('.tab[data-tab=party]'); await pg.fill('#pName', 'Hana'); await pg.click('#pGo'); await pg.wait_for_selector('.p-tk-l b'); await pg.wait_for_timeout(600)
    await shot(pg, n('party'))
    print(tag, 'errors:', pg.errs[:3]); await b.close()

async def main():
    srv = serve()
    async with async_playwright() as pw:
        for tag in (sys.argv[1:] or SIZES):
            await run(pw, tag, *SIZES[tag])
    if srv: srv.terminate()

if __name__ == '__main__': asyncio.run(main())
