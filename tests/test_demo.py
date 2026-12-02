"""The home demo: a score counts up, the bars burst, and it becomes the share card. Very short screens keep the bars."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
VIS="s=>getComputedStyle(document.querySelector(s)).display!=='none'"
async def main():
    srv=serve();c=Check('demo')
    async with async_playwright() as pw:
        b=await browser(pw)
        pg=await page(b);await pg.goto(BASE+'/');await pg.wait_for_timeout(2500)
        c.ok(await pg.evaluate(VIS,'#hdemo') and not await pg.evaluate(VIS,'#meter'),'phone: the demo takes the bars’ place')
        await pg.evaluate("belt.demoAt(1.2)");n=int(await pg.inner_text('.hd-num b'))
        await pg.evaluate("belt.demoAt(2.3)");m=int(await pg.inner_text('.hd-num b'))
        c.ok(0<n<87 and m==87,f'the score counts up to 87 ({n}, {m})')
        await pg.evaluate("belt.demoAt(4)");await pg.wait_for_timeout(100)
        o=await pg.evaluate("[+getComputedStyle(document.querySelector('.hd-card')).opacity,+getComputedStyle(document.querySelector('.hd-score')).opacity]")
        c.ok(await pg.evaluate("!!document.querySelector('.hd-card').naturalWidth") and o[0]>.9 and o[1]<.05,f'then the share card takes over {o}')
        c.ok(await pg.evaluate("document.getElementById('home').scrollHeight<=innerHeight"),'everything still fits on the screen')
        await pg.close()
        for w,h in [(1440,900),(1280,720)]:
            pg=await page(b,w,h,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(800)
            r=await pg.evaluate("[document.getElementById('go').getBoundingClientRect().bottom,document.getElementById('hdemo').getBoundingClientRect().height]")
            c.ok(await pg.evaluate(VIS,'#hdemo') and not await pg.evaluate(VIS,'#meter') and r[0]<h and r[1]>=150,f'laptop {w}x{h}: the demo, a comfortable size, with Start singing above the fold {r}');await pg.close()
        pg=await page(b,320,568,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(800)
        c.ok(await pg.evaluate(VIS,'#meter') and not await pg.evaluate(VIS,'#hdemo'),'a very short phone: the bars stay');c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await pg.close()
        await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
