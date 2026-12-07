"""The home hero: a full-width field of bars humming in the brand gradient, for everyone. Under it: the
headline and a suggested first song on a first visit; coming back, your level, this week's challenge and Sing
again. No sideways scrolling. Very short screens keep the bars."""
import asyncio,sys,os,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
VIS="s=>getComputedStyle(document.querySelector(s)).display!=='none'"
CH={'week':'2026-11-30','id':'FHO6JqggbXE','title':'Livin’ on a Prayer','artist':'Bon Jovi'}
ROWS=[{'created_at':'2026-12-03T20:00:00Z','song_id':'yt:43PhCBPFNkE','song_title':'Espresso','singalong':70,'span_seconds':150,'cover':.8}]
async def main():
    srv=serve();c=Check('demo')
    async with async_playwright() as pw:
        b=await browser(pw,mic=True)
        pg=await page(b);await pg.goto(BASE+'/');await pg.evaluate("localStorage.clear();indexedDB.deleteDatabase('belt')");await pg.reload();await pg.wait_for_timeout(1500)
        c.ok(await pg.evaluate(VIS,'#hdemo') and not await pg.evaluate(VIS,'#meter'),'phone: the stage takes the bars’ place')
        c.ok(await pg.evaluate("belt.humming"),'the bars hum while home is on screen')
        px=lambda t:pg.evaluate(f"(()=>{{belt.demoAt({t});const c=document.querySelector('#hdemo canvas'),g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;let n=0,s=0;for(let i=3;i<d.length;i+=16){{if(d[i]>0){{n++;s+=i%997;}}}}return [n,s]}})()")
        a=await px(4);b2=await px(8)
        c.ok(a[0]>1000 and a!=b2,f'a field of bars, moving slowly ({a[0]} lit pixels)')
        c.ok(not await pg.query_selector('#hdemo .belter, .hs-beam, .hs-name'),'no Belters, spotlight or name on the home page')
        c.ok(await pg.evaluate("document.getElementById('hdemo').getBoundingClientRect().width")==390,'edge to edge on a phone')
        pk=await pg.evaluate("(()=>{let m=1e9;for(let i=0;i<=3600;i++){const p=belt.humPeak(i/60);if(p<m)m=p;}return m})()")
        c.ok(pk>=19.5,f'a full minute of motion: the tallest bar stays {pk:.1f}px below the top edge')
        c.ok(await pg.inner_text('#homeHead')=='Sing any song. Get scored. Beat your friends.' and await pg.is_visible('#homeHead') and not await pg.is_visible('#homeStrip'),'a first visit: the headline')
        await pg.wait_for_function("/^Try /.test(document.querySelector('#go span').textContent)",timeout=6000)
        c.ok(True,'and Start singing suggests a first song: '+await pg.inner_text('#go span'))
        c.ok(await pg.evaluate("document.getElementById('home').scrollWidth<=innerWidth"),'no sideways scrolling at 390px')
        sug=(await pg.inner_text('#go span'))[4:].split(' · ')[0]
        await pg.click('#go');await pg.wait_for_timeout(1500)
        c.ok(not await pg.evaluate("belt.humming"),'and stop when you leave home')
        c.ok(sug in await pg.inner_text('#pick'),f'Start singing opens the list on {sug}')
        await pg.evaluate("document.querySelector('#pick .back, #pickBack, [data-back]') ? null : null");await pg.goto(BASE+'/');await pg.wait_for_timeout(1500)
        c.ok(await pg.evaluate("document.getElementById('home').scrollHeight<=innerHeight"),'everything still fits on the screen')
        await pg.evaluate("([c,rows])=>{rows[0].created_at=new Date(Date.now()-864e5).toISOString();localStorage.setItem('belt.testChallenge',JSON.stringify(c));localStorage.setItem('belt.perfs',JSON.stringify(rows));}",[CH,ROWS]);await pg.reload();await pg.wait_for_timeout(2000)
        c.ok(not await pg.is_visible('#homeHead') and await pg.is_visible('.hst-lvl'),'coming back: no headline, your level instead')
        await pg.wait_for_selector('.hst-again',timeout=6000)
        c.ok('Espresso' in await pg.inner_text('.hst-again'),'Sing again, for your last song')
        await pg.wait_for_selector('.hst-chal:not([hidden])',timeout=6000)
        c.ok('Livin’ on a Prayer' in await pg.inner_text('.hst-chal'),'and this week’s challenge')
        await pg.click('.hst-chal');await pg.wait_for_timeout(500)
        c.ok(await pg.evaluate("document.getElementById('boardSheet').classList.contains('on')"),'which opens the challenge')
        await pg.click('#boardClose');await pg.wait_for_timeout(400);await pg.click('.hst-again');await pg.wait_for_timeout(2500)
        c.ok(await pg.evaluate("document.getElementById('yt').classList.contains('on')"),'Sing again starts the last song')
        await pg.close()
        for w,h in [(1440,900),(1280,720)]:
            pg=await page(b,w,h,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(1200)
            r=await pg.evaluate("[document.getElementById('go').getBoundingClientRect().bottom,document.getElementById('hdemo').getBoundingClientRect().height]")
            c.ok(await pg.evaluate(VIS,'#hdemo') and r[0]<h and r[1]>=110,f'laptop {w}x{h}: the field, with Start singing above the fold {r}');await pg.close()
        for who in ['new','back']:
            pg=await page(b,375,667,2);await pg.goto(BASE+'/')
            await pg.evaluate("who=>{localStorage.clear();if(who==='back')localStorage.setItem('belt.perfs',JSON.stringify([{created_at:new Date().toISOString(),song_id:'yt:43PhCBPFNkE',song_title:'Espresso',singalong:78,span_seconds:150,cover:.8}]))}",who)
            await pg.reload();await pg.wait_for_timeout(2000)
            r=await pg.evaluate("[document.querySelector('#modes [data-mode=party]').getBoundingClientRect().bottom,innerHeight,document.getElementById('home').scrollHeight]")
            c.ok(r[0]<=r[1] and r[2]<=r[1],f'375x667, {who}: Start singing and Party fit without scrolling {r}');await pg.close()
        for w,h in [(1280,800),(1440,900)]:
            pg=await page(b,w,h,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(1500)
            r=await pg.evaluate("[document.querySelector('#home .legal').getBoundingClientRect().bottom,innerHeight]")
            c.ok(r[0]<=r[1],f'laptop {w}x{h}: the footer is on screen {r}');await pg.close()
        pg=await page(b,320,568,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(800)
        c.ok(await pg.evaluate(VIS,'#meter') and not await pg.evaluate(VIS,'#hdemo'),'a very short phone: the bars stay');c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await pg.close()
        await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
