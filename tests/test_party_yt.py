"""Party with a YouTube song: the singer picks a link, the room watches and cheers, and the cheers are the score."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_party import ROOM
from test_youtube import FAKE_YT,singer_wav
async def main():
    srv=serve();c=Check('party_yt')
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME,args=['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+singer_wav()])
        ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2);await ctx.add_init_script(FAKE_YT);await ctx.add_init_script(NO_ASK)
        pgs=[]
        for i in range(2):
            pg=await ctx.new_page();pg.errs=[];pg.on('pageerror',lambda e,pg=pg:pg.errs.append(str(e)))
            for u in ('https://fonts.googleapis.com/**','https://cdn.jsdelivr.net/**','https://www.youtube.com/**','https://i.ytimg.com/**'):await pg.route(u,lambda r:r.abort())
            await pg.goto(BASE+'/')
            if i==0:await pg.evaluate("indexedDB.deleteDatabase('belt');localStorage.clear();localStorage.setItem('belt.entered','1');localStorage.setItem('belt.testNoVideo','1');localStorage.setItem('belt.testSongs','1');localStorage.setItem('belt.pvOff','1')");await pg.reload()
            await pg.wait_for_timeout(600);await pg.evaluate(ROOM);pgs.append(pg)
        h,g=pgs
        await h.click('.tab[data-tab=party]');await h.fill('#pName','Hana');await h.click('#pGo');await h.wait_for_selector('.p-tk-l b')
        code=await h.inner_text('.p-tk-l b')
        await g.click('.tab[data-tab=party]');await g.click('[data-tab=join]');await g.fill('#pName','Gus');await g.fill('#pCode',code);await g.click('#pGo');await g.wait_for_selector('.p-tk-l b',timeout=8000)
        await h.wait_for_timeout(400);await h.click('[data-rounds="1"]');await h.click('#pStart');await h.wait_for_timeout(500)
        # the host's turn: a YouTube link
        await h.click('#pSing');await h.wait_for_timeout(600)
        await h.fill('#q','https://youtu.be/karaoke0001');await h.wait_for_function("(document.querySelector('#dlist .dr[aria-selected=true] .dr-t b')||{}).textContent==='Test Song'&&!document.querySelector('#dlist .dr[aria-selected=true] .dr-sing').disabled",timeout=6000);await h.click('#dlist .dr[aria-selected=true] .dr-sing')
        await h.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=6000);await h.wait_for_timeout(2500)
        t=await g.inner_text('.p-stage');c.ok('Now singing' in t and 'Test Song' in t and 'Cheers add bonus points' in t,'the room sees a YouTube song, and that cheers add bonus points')
        for _ in range(3):await g.click('[data-cheer="0"]');await g.wait_for_timeout(250)
        await g.wait_for_timeout(400);c.ok('3 cheers' in await g.inner_text('#pScore'),'the cheer count goes up for everyone')
        await shot(g,'party_yt_watch')
        await h.wait_for_timeout(3000);await h.click('#ytDone')
        await h.wait_for_function("document.getElementById('party').classList.contains('on')",timeout=30000)
        c.ok(True,'the singer lands back in the party')
        await g.wait_for_timeout(800);st=await h.evaluate("belt.party.state")
        last=st.get('last') or {}
        c.ok(last.get('cheers')==3 and last.get('pts',0)>=45,f"cheers become points ({last.get('cheers')} cheers, {last.get('pts')} points)")
        c.ok('3 cheers' in await g.inner_text('.p-stage'),'everyone sees the cheers on the result');await shot(g,'party_yt_result')
        c.ok(await h.evaluate("!belt.run"),'the YouTube stage is cleared after the turn')
        for pg in pgs:c.ok(not pg.errs,f'no page errors {pg.errs[:2]}')
        await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
