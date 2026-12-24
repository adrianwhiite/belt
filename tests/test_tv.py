"""Big screen: a TV shows a code and a QR code, the phone connects, and the TV follows the song."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_party import ROOM
async def main():
    srv=serve();c=Check('tv')
    async with async_playwright() as pw:
        b=await browser(pw)
        cx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2);await cx.add_init_script(NO_ASK) # one profile, so the stand-in realtime reaches both
        async def mk(ctx,clear):
            pg=await ctx.new_page();pg.errs=[];pg.on('pageerror',lambda e,pg=pg:pg.errs.append(str(e)))
            for u in ('https://fonts.googleapis.com/**','https://cdn.jsdelivr.net/**'):await pg.route(u,lambda r:r.abort())
            await pg.goto(BASE+'/')
            if clear:await pg.evaluate("indexedDB.deleteDatabase('belt');localStorage.clear();localStorage.setItem('belt.entered','1');localStorage.setItem('belt.testNoVideo','1');localStorage.setItem('belt.testSongs','1');localStorage.setItem('belt.pvOff','1')");await pg.reload()
            await pg.wait_for_timeout(600);await pg.evaluate(ROOM);return pg
        tv=await mk(cx,True);await tv.set_viewport_size({'width':1280,'height':720});await tv.reload();await tv.wait_for_timeout(600);await tv.evaluate(ROOM)
        ph=await mk(cx,False)

        await tv.click('.tab[data-tab=party]');await tv.wait_for_timeout(500);await ph.click('.tab[data-tab=party]');await ph.wait_for_timeout(500)
        c.ok(await tv.is_visible('#homeTV'),'a big screen’s Party tab offers to be the TV')
        c.ok(not await ph.is_visible('#homeTV'),'a phone’s Party tab doesn’t')
        await tv.click('#homeTV');await tv.wait_for_timeout(800)
        code=(await tv.inner_text('#tvCode')).replace(' ','')
        c.ok(len(code)==4 and await tv.evaluate("document.getElementById('tv').dataset.view")=='wait',f'the TV shows a 4-letter code ({code})')
        await shot(tv,'tv_wait')
        import cv2
        im=cv2.imread(os.path.join(OUT,'tv_wait.png'));url=cv2.QRCodeDetector().detectAndDecode(im)[0]
        c.ok(url.endswith('/?join='+code),f'the QR code on the TV opens Belt and joins it ({url})')

        await ph.click('.tab[data-tab=songs]');await ph.wait_for_timeout(600)
        c.ok(await ph.inner_text('#tvBtn')=='Sing on your TV','the picker offers Sing on your TV')
        await shot(ph,'tv_pick')
        await ph.click('#tvBtn');await ph.wait_for_timeout(500)
        v=await ph.evaluate("document.getElementById('tvSheet').dataset.v")
        c.ok(v=='other','with no Chromecast or Apple TV around, the sheet goes straight to the steps');await shot(ph,'tv_sheet_steps')
        await ph.fill('#tvCodeIn','ZZZZ');await ph.click('#tvJoin');await ph.wait_for_selector('#tvErr:not(:empty)',timeout=12000)
        c.ok('No TV answered' in await ph.inner_text('#tvErr'),'a wrong code says to check the letters')
        await ph.fill('#tvCodeIn',code.lower());await ph.click('#tvJoin')
        await ph.wait_for_function("belt.tv.phone.on",timeout=10000);await ph.wait_for_timeout(400)
        c.ok(await ph.evaluate("document.getElementById('tvSheet').dataset.v")=='on' and 'On your TV' in await ph.inner_text('#tvBtn'),'the phone says the TV is connected');await shot(ph,'tv_sheet_on')
        await tv.wait_for_function("document.getElementById('tv').dataset.view==='idle'",timeout=5000)
        c.ok('connected' in await tv.inner_text('#tvIdleT'),'the TV says the phone is connected');await shot(tv,'tv_idle')
        off=await tv.evaluate("belt.tv.screen.off");c.ok(off is not None and abs(off)<200,f'the TV has matched its clock to the phone ({off} ms)')

        await ph.click('#tvPick');await ph.wait_for_timeout(500)
        await ph.click('#dlist .dr[aria-selected=true] .dr-sing');await ph.wait_for_selector('#start:not([disabled])',timeout=30000)
        await ph.click('#start');await ph.wait_for_timeout(400)
        await tv.wait_for_function("document.getElementById('tv').dataset.view==='sing'",timeout=5000)
        c.ok(len(await tv.inner_text('#tvTitle'))>0,'the TV shows the song as soon as it’s picked')
        await ph.click('#readyGo');await ph.wait_for_timeout(9000)
        PH="(()=>{let i=0;const L=belt.run.song.lines;const t=belt.ctx.currentTime-(belt.ctx.outputLatency||0)-belt.run.startAt;for(let k=0;k<L.length;k++)if(L[k].start-.35<=t)i=k;return L[i].syl.map(s=>s.text).join('')})()"
        same=False
        for _ in range(4): # read both screens as close together as we can; a line change can land between the two reads
            now,lit,pt=await tv.inner_text('#tvNow'),await tv.evaluate("[...document.querySelectorAll('#tvNow span.lit')].length"),await ph.evaluate(PH)
            if now.strip()==pt.strip() and lit>0:same=True;break
            await ph.wait_for_timeout(700)
        await shot(tv,'tv_sing')
        c.ok(same,f'the words light up on the TV, on the same line as the phone ({now!r} / {pt!r})')
        await ph.evaluate("document.getElementById('quit').click()");await ph.wait_for_timeout(500)
        if await ph.is_visible('#qFinish'):await ph.click('#qFinish')
        await ph.wait_for_timeout(6000)
        while await ph.evaluate("document.getElementById('unlock').classList.contains('on')"):await ph.click('#uOk');await ph.wait_for_timeout(250)
        if await ph.evaluate("document.querySelector('.screen.on').id")=='result':
            await tv.wait_for_function("document.getElementById('tv').dataset.view==='res'",timeout=5000)
            c.ok(len(await tv.inner_text('#tvVerdict'))>0,'the TV shows how it went');await shot(tv,'tv_res')
        await ph.evaluate("belt.tv.leaveTV()");await tv.wait_for_timeout(600)
        c.ok(await tv.evaluate("document.getElementById('tv').dataset.view")=='wait','disconnecting puts the code back up for the next phone')
        for pg in (tv,ph):c.ok(not pg.errs,f'no page errors {pg.errs[:2]}')
        await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
