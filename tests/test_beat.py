"""A friend's "beat my score" link: a starter song's /s/<song>/beat/ page and a YouTube song's ?v= link land on the home
screen with the clean song name, who set the score and the score, and one tap goes straight to singing it. Then the
score shows up against theirs, and sharing your own take sends the score along. YouTube's player is a stand-in."""
import asyncio, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT, singer_wav

# the stand-in player, with a real-looking title for a video that isn't on the starter shelf
FAKE = FAKE_YT.replace("getVideoData(){", "getVideoData(){if(this.id==='notstarter1')return {title:'Bruno Mars - Uptown Funk (Karaoke Version)',author:'Sing King',video_id:this.id};")
CARD = "(()=>{const t=document.getElementById('tonight');return {on:!t.hidden&&t.offsetHeight>0,label:document.getElementById('tonightLabel').textContent,title:document.getElementById('tonightTitle').textContent}})()"


async def open_link(b, path, w=390, h=844):
    pg = await page(b, w, h); await pg.add_init_script(FAKE)
    for u in ('https://www.youtube.com/**', 'https://i.ytimg.com/**', 'https://lrclib.net/**'): await pg.route(u, lambda r: r.abort())
    await fresh(pg, '/', {'welcomed': '1', 'testNoVideo': '1'})
    await pg.goto(BASE + path); await pg.wait_for_function("!document.getElementById('tonight').hidden", timeout=8000); await pg.wait_for_timeout(1200)
    return pg


async def main():
    srv = serve(); c = Check('beat'); os.makedirs(FIX, exist_ok=True)
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + singer_wav()])

        # a starter song's beat page, with Adrian's score: phone and desktop
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await open_link(b, '/s/sweet-caroline/beat/?c=80.Adrian', w, h)
            r = await pg.evaluate(CARD)
            c.ok(r['on'] and r['title'] == 'Sweet Caroline' and r['label'] == 'Adrian scored 80/100. Beat it?', f'{tag}: a starter song’s beat link shows the song, who set the score and the score ({r})')
            c.ok(urlparts(pg.url) == '/' and 'youtu' not in await pg.input_value('#q') and await pg.evaluate("document.getElementById('home').classList.contains('on')"),
                 f'{tag}: no raw YouTube link anywhere, and the address bar is tidy ({pg.url})')
            await shot(pg, f'beat_{tag}_starter')
            if tag == 'phone':
                await pg.click('#tonight'); await pg.wait_for_selector('#yt.on', timeout=8000)
                c.ok(await pg.evaluate("belt.yt.session.name") == 'Sweet Caroline' and await pg.evaluate("belt.yt.session.starter"), 'one tap on Sing it goes straight onto the stage with that song')
                await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing", timeout=8000); await pg.wait_for_timeout(6000)
                await pg.click('#ytDone'); await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'", timeout=30000); await pg.wait_for_timeout(800)
                sub, n = await pg.inner_text('#ytSub'), await pg.evaluate("belt.yt.session.take.sa&&belt.yt.session.take.sa.score")
                c.ok(n is not None and 'Adrian' in sub and '80' in sub, f'the results say how you did against Adrian’s 80 ({n}: {sub})')
                while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
                await pg.wait_for_timeout(5000)
                while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"): await pg.click('#uOk'); await pg.wait_for_timeout(250)
                await pg.wait_for_timeout(1500); await shot(pg, 'beat_phone_results')
                await pg.evaluate("window.__shared=[];navigator.canShare=()=>false;navigator.share=d=>{window.__shared.push(d);return Promise.resolve();}")
                await pg.wait_for_function("belt.yt.session.take.card", timeout=8000); await pg.click('#ytShare'); await pg.wait_for_timeout(300)
                url = (await pg.evaluate("(window.__shared.find(d=>d&&d.url)||{}).url")) or ''
                c.ok(url.startswith('https://letsbelt.com/s/sweet-caroline/beat/?c=') and url.endswith(f'?c={n}'), f'sharing your take sends the score along ({url})')
            c.ok(not pg.errs, f'{tag}: no page errors {pg.errs[:2]}')
            await pg.close()

        # a YouTube song that isn't a starter: the clean name from the video, and straight to singing
        for w, h, tag in ((390, 844, 'phone'), (1440, 900, 'desktop')):
            pg = await open_link(b, '/?v=notstarter1&c=72.Sam', w, h)
            await pg.wait_for_function("document.getElementById('tonightTitle').textContent==='Uptown Funk'", timeout=8000)
            r = await pg.evaluate(CARD)
            c.ok(r['label'] == 'Sam scored 72/100. Beat it?' and r['title'] == 'Uptown Funk', f'{tag}: a YouTube song gets its clean name from the video, with the score to beat ({r})')
            await shot(pg, f'beat_{tag}_youtube')
            if tag == 'phone':
                await pg.click('#tonight'); await pg.wait_for_selector('#yt.on', timeout=8000)
                s = await pg.evaluate("[belt.yt.session.name,belt.yt.session.artist]")
                c.ok(s == ['Uptown Funk', 'Bruno Mars'], f'and Sing it goes straight onto the stage with it {s}')
            c.ok(not pg.errs, f'{tag}: no page errors {pg.errs[:2]}')
            await pg.close()

        # older links with no score, and Belt's own songs' challenge links, still land well
        pg = await open_link(b, '/s/sweet-caroline/beat/')
        r = await pg.evaluate(CARD)
        c.ok(r['title'] == 'Sweet Caroline' and r['label'] == 'Can you beat a friend’s score?', f'a beat link from before scores were sent along still shows the song ({r})')
        await pg.goto(BASE + '/s/espresso/'); await pg.wait_for_timeout(1200); r = await pg.evaluate(CARD)
        c.ok(r['title'] == 'Espresso' and r['label'] == 'A friend sent you this song', f'a song link shows the song ({r})')
        await pg.goto(BASE + '/?c=jingle.80.Adrian'); await pg.wait_for_timeout(1200); r = await pg.evaluate(CARD)
        c.ok(r['label'] == 'Adrian scored 80%. Beat it?' and r['title'] == 'Jingle Bells', f'Belt’s own songs’ challenge links work as before ({r})')
        await pg.close(); await b.close()
    if srv: srv.terminate()
    c.done()


def urlparts(u):
    from urllib.parse import urlparse
    p = urlparse(u); return p.path + ('?' + p.query if p.query else '')


if __name__ == '__main__': asyncio.run(main())
