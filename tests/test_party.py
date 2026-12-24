"""Party: two phones in one room (a stand-in room relays messages between two tabs), one round, a winner."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
ROOM="""()=>{belt.sb={channel:t=>{const bc=new BroadcastChannel(t);let cb;return {_bc:bc,on(a,b,f){cb=f;return this},subscribe(f){bc.onmessage=e=>cb&&cb({payload:e.data});setTimeout(()=>f('SUBSCRIBED'),20);return this},send(m){bc.postMessage(m.payload);return Promise.resolve('ok')}}},removeChannel(c){c._bc.close()}};}"""
async def turn(pg):
    await pg.click('#pSing');await pg.wait_for_timeout(700);await pg.click('#dlist .dr[aria-selected=true] .dr-sing');await pg.wait_for_selector('#start:not([disabled])',timeout=30000)
    await pg.click('#start');await pg.wait_for_timeout(400);await pg.click('#readyGo');await pg.wait_for_timeout(9000)
async def main():
    srv=serve();c=Check('party')
    async with async_playwright() as pw:
        b=await browser(pw);ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=2);await ctx.add_init_script(NO_ASK)
        pgs=[]
        for i in range(2):
            pg=await ctx.new_page();pg.errs=[];pg.on('pageerror',lambda e,pg=pg:pg.errs.append(str(e)))
            await pg.route('https://fonts.googleapis.com/**',lambda r:r.abort());await pg.route('https://cdn.jsdelivr.net/**',lambda r:r.abort())
            await pg.goto(BASE+'/')
            if i==0:await pg.evaluate("indexedDB.deleteDatabase('belt');localStorage.clear();localStorage.setItem('belt.entered','1');localStorage.setItem('belt.testNoVideo','1');localStorage.setItem('belt.testSongs','1');localStorage.setItem('belt.pvOff','1')");await pg.reload()
            await pg.wait_for_timeout(600);await pg.evaluate(ROOM);pgs.append(pg)
        h,g=pgs
        c.ok(await h.locator('.tab[data-tab=party]').count()==1,'the tab bar has a Party tab')
        await h.click('.tab[data-tab=party]');await h.fill('#pName','Hana');await h.fill('#pPw','duck');await h.click('#pGo');await h.wait_for_selector('.p-tk-l b')
        code=await h.inner_text('.p-tk-l b');c.ok(len(code)==6 and not set(code)&set('ILO01'),f'host gets a 6-letter code with no I, L, O, 0 or 1 ({code})')
        # wrong password can't find the room
        await g.click('.tab[data-tab=party]');await g.click('[data-tab=join]');await g.fill('#pName','Gus');await g.fill('#pCode',code);await g.fill('#pPw','goose');await g.click('#pGo')
        await g.wait_for_selector('.p-err',timeout=12000);c.ok('find' in await g.inner_text('.p-err'),'wrong password does not get in')
        await g.fill('#pPw','duck');await g.click('#pGo');await g.wait_for_selector('.p-tk-l b',timeout=8000)
        await h.wait_for_timeout(500);c.ok(await h.locator('.p-lineup .p-row').count()==2 and await g.locator('.p-lineup .p-row').count()==2,'both see two singers in the lobby')
        await shot(h,'party_lobby')
        c.ok(code in await h.inner_text('.ps-t b') and await h.is_visible('#pCopy') and 'in this order' in await g.inner_text('.p-how'),'the lobby has the link to text friends, Copy, and how turns work')
        await h.click('[data-rounds="1"]');await h.click('#pStart');await g.wait_for_timeout(600)
        c.ok('picking' in (await g.inner_text('.p-stage')).lower(),'guest sees the host picking a song')
        await turn(h)
        c.ok('now singing' in (await g.inner_text('.p-stage')).lower(),'guest sees who is singing and what');await shot(g,'party_watch')
        c.ok(await g.inner_text('#pLine')!='' ,'guest sees the lyric line live')
        await g.click('[data-cheer="1"]');await h.wait_for_timeout(500);c.ok('Gus' in await h.inner_text('#toast'),'cheers reach the singer')
        await h.click('#quit');await h.wait_for_timeout(300);await h.click('#qFinish');await g.wait_for_selector('.p-stage.done',timeout=30000);await g.wait_for_timeout(900);await shot(g,'party_result');await g.wait_for_selector('#pSing',timeout=30000);await shot(g,'party_me')
        c.ok(await h.evaluate("document.getElementById('party').classList.contains('on')"),'singer lands back in the party, not on the results page')
        await turn(g);await g.click('#quit');await g.wait_for_timeout(300);await g.click('#qFinish')
        await h.wait_for_selector('#pAgain',timeout=30000);await g.wait_for_selector('#pLeave',timeout=10000);await shot(h,'party_final')
        st=await h.evaluate("belt.party.state");c.ok(st['phase']=='final' and len(st['order'])==2,'the party ends with a final scoreboard')
        c.ok('wins' in await g.inner_text('.p-stage h3') or 'tie' in await g.inner_text('.p-stage h3'),'guest sees the winner')
        # a first song earns a pin, which pops up over the scoreboard: close it like a person would
        try:await g.wait_for_selector('#unlock.on',timeout=3000)
        except Exception:pass
        while await g.evaluate("document.getElementById('unlock').classList.contains('on')"):await g.click('#uOk');await g.wait_for_timeout(250)
        await g.click('#pLeave');await h.wait_for_timeout(600)
        for pg in pgs:c.ok(not pg.errs,f'no page errors {pg.errs[:2]}')
        await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
