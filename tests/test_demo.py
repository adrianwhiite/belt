"""The home stage: on a first visit the Belters take the stage one by one and the crowd answers; coming back,
your own Belter with your streak, level and what's next. Very short screens keep the bars."""
import asyncio,sys,os,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
VIS="s=>getComputedStyle(document.querySelector(s)).display!=='none'"
CH={'week':'2026-11-30','id':'FHO6JqggbXE','title':'Livin’ on a Prayer','artist':'Bon Jovi'}
ROWS=[{'created_at':'2026-12-03T20:00:00Z','song_id':'yt:x','song_title':'Espresso','singalong':70,'span_seconds':150,'cover':.8}]
async def main():
    srv=serve();c=Check('demo')
    async with async_playwright() as pw:
        b=await browser(pw)
        pg=await page(b);await pg.goto(BASE+'/');await pg.evaluate("localStorage.clear();indexedDB.deleteDatabase('belt')");await pg.reload();await pg.wait_for_timeout(1500)
        c.ok(await pg.evaluate(VIS,'#hdemo') and not await pg.evaluate(VIS,'#meter'),'phone: the stage takes the bars’ place')
        c.ok(await pg.evaluate("document.getElementById('hdemo').dataset.mode")=='lineup','a first visit gets the lineup')
        await pg.evaluate("belt.demoAt(1.8)");r1=await pg.inner_text('.hs-react');n1=await pg.inner_text('.hs-name')
        await pg.evaluate("belt.demoAt(5.4)");r2=await pg.inner_text('.hs-react');n2=await pg.inner_text('.hs-name')
        c.ok(r1 and r2 and n1!=n2,f'a Belter steps up and the crowd answers, then the next ({n1}: {r1}; {n2}: {r2})')
        c.ok('Hear the crowd' in await pg.inner_text('#home .tag'),'with the line under it')
        c.ok(await pg.evaluate("document.getElementById('home').scrollHeight<=innerHeight"),'everything still fits on the screen')
        await pg.evaluate("([c,rows])=>{rows[0].created_at=new Date(Date.now()-864e5).toISOString();localStorage.setItem('belt.testChallenge',JSON.stringify(c));localStorage.setItem('belt.perfs',JSON.stringify(rows));}",[CH,ROWS]);await pg.reload();await pg.wait_for_timeout(2000)
        c.ok(await pg.evaluate("document.getElementById('hdemo').dataset.mode")=='mine' and 'Day' in await pg.inner_text('.hs-streak') and await pg.is_visible('.hs-lvl'),'coming back: your Belter, your streak and your level')
        await pg.wait_for_selector('.hs-next:not([hidden])',timeout=6000)
        c.ok('Livin’ on a Prayer' in await pg.inner_text('.hs-next'),'and this week’s challenge as what’s next')
        await pg.click('.hs-next');await pg.wait_for_timeout(500)
        c.ok(await pg.evaluate("document.getElementById('boardSheet').classList.contains('on')"),'which opens the challenge')
        await pg.close()
        for w,h in [(1440,900),(1280,720)]:
            pg=await page(b,w,h,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(1200)
            r=await pg.evaluate("[document.getElementById('go').getBoundingClientRect().bottom,document.getElementById('hdemo').getBoundingClientRect().height]")
            c.ok(await pg.evaluate(VIS,'#hdemo') and r[0]<h and r[1]>=150,f'laptop {w}x{h}: the stage, with Start singing above the fold {r}');await pg.close()
        pg=await page(b,320,568,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(800)
        c.ok(await pg.evaluate(VIS,'#meter') and not await pg.evaluate(VIS,'#hdemo'),'a very short phone: the bars stay');c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await pg.close()
        await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
