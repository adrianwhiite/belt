"""A first visit: no songs yet, a friendly empty setlist, and the way to add one."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT
async def main():
    srv=serve();c=Check('empty')
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME,args=['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream'])
        pg=await page(b);await pg.add_init_script(FAKE_YT)
        for u in ('https://www.youtube.com/**','https://i.ytimg.com/**','https://lrclib.net/**'):await pg.route(u,lambda r:r.abort())
        await fresh(pg,prefs={'testSongs':'0','testNoVideo':'1'})
        await pg.click('#go');await pg.wait_for_timeout(1600)
        c.ok(await pg.evaluate("document.getElementById('pick').classList.contains('no-songs')"),'with no songs, the picker shows an empty setlist')
        c.ok(await pg.is_visible('#emptyAdd') and not await pg.is_visible('#pickGo') and not await pg.is_visible('.chips'),'one clear way forward: Add your first song')
        c.ok(await pg.evaluate("getComputedStyle(document.querySelector('.ghosts')).pointerEvents")=='none','the faded rows behind it can’t be picked')
        await shot(pg,'pick_empty')
        await pg.click('#emptyAdd');await pg.wait_for_timeout(400)
        c.ok(await pg.evaluate("document.getElementById('addSheet').classList.contains('on')"),'it opens Add a song')
        await pg.click('#addYT');await pg.fill('#addUrl','https://youtu.be/karaoke0001');await pg.wait_for_selector('#addGo:not([disabled])',timeout=8000)
        await pg.click('#addGo');await pg.wait_for_selector('#yt.on',timeout=8000);await pg.wait_for_timeout(1500)
        await pg.click('#ytQuit');await pg.wait_for_timeout(400)
        if await pg.is_visible('#ytGoAway'):await pg.click('#ytGoAway');await pg.wait_for_timeout(400)
        c.ok(not await pg.evaluate("document.getElementById('pick').classList.contains('no-songs')") and await pg.inner_text('#drum .wi b')=='Test Song','after a song is added, the setlist has it')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:2]));await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
