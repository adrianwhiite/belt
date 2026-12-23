"""The home hero card: a karaoke pitch lane with one original lyric line filling word by word, and one Start singing
button. Under it: today's coach drill, and Popular to sing for a first-timer (a classic and a modern hit) or Jump back in ( or the songs you sang last with
your best). No sideways scrolling."""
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
        pg=await page(b);await pg.goto(BASE+'/');await pg.evaluate("localStorage.clear();localStorage.setItem('belt.entered','1');indexedDB.deleteDatabase('belt')");await pg.reload();await pg.wait_for_timeout(1500)
        c.ok(await pg.evaluate(VIS,'#hdemo'),'phone: the pitch ribbon sits in the hero card')
        c.ok(await pg.evaluate("belt.humming"),'the bars hum while home is on screen')
        px=lambda t:pg.evaluate(f"(()=>{{belt.demoAt({t});const c=document.querySelector('#hdemo canvas'),g=c.getContext('2d'),d=g.getImageData(0,0,c.width,c.height).data;let n=0,s=0;for(let i=3;i<d.length;i+=16){{if(d[i]>0){{n++;s+=i%997;}}}}return [n,s]}})()")
        a=await px(4);b2=await px(8)
        c.ok(a[0]>300 and a!=b2,f'a pitch lane, moving ({a[0]} lit pixels)')
        c.ok(not await pg.query_selector('#hdemo .belter, .hs-beam, .hs-name'),'no Belters, spotlight or name on the home page')
        c.ok(await pg.evaluate("document.getElementById('hdemo').getBoundingClientRect().width")>300,'the ribbon fills the hero card on a phone')
        pk=await pg.evaluate("belt.lanePeak()")
        c.ok(pk>=10,f'the highest note (and the voice on it) stays {pk:.1f}px below the top edge')
        L=await pg.evaluate("import('/js/lane.js').then(m=>{const loop=m.LANE_LOOP(),seen={},hits=[];for(let t=0;t<loop;t+=.05){const v=m.voiceAt(t);if(v.note)hits.push(v.hit);}const notes=new Set();for(let t=0;t<loop;t+=.05){const v=m.voiceAt(t);if(v.note)notes.add(v.note.w+v.note.a+'|'+v.hit);}const arr=[...notes];return {notes:arr.length,off:arr.filter(x=>x.endsWith('false')).length,lines:m.LANE_PHRASES}})")
        c.ok(L['notes']>=12 and 1<=L['off']<=L['notes']//4,f"about one note in five lands off and stays dark ({L['off']} of {L['notes']})")
        c.ok(not await pg.query_selector('.hs-lyric'),'no caption under the pitch ribbon')
        c.ok(await pg.inner_text('.hero-h')=='Hit every note' and await pg.is_visible('#go'),'a first visit: the headline and one Start singing button')
        await pg.wait_for_selector('.jump-it',timeout=6000)
        nm=await pg.eval_on_selector_all('.jump-it b','e=>e.map(x=>x.textContent)')
        c.ok(await pg.inner_text('#homeStrip h3')=='Popular to sing' and await pg.get_attribute('#homeStrip','aria-label')=='Popular to sing','a first-timer sees Popular to sing')
        c.ok(nm==['Don’t Stop Believin’','Espresso'] and not await pg.query_selector('.jump-it .chip-best'),f'it offers one classic and one modern hit, no Best badge ({nm})')
        c.ok(await pg.evaluate("document.getElementById('home').scrollWidth<=innerWidth"),'no sideways scrolling at 390px')
        sug='Espresso'
        await pg.click('#go');await pg.wait_for_timeout(1500)
        c.ok(not await pg.evaluate("belt.humming"),'and stop when you leave home')
        c.ok(sug==await pg.inner_text('#phTitle'),f'Start singing opens the list on {sug}')
        await pg.evaluate("document.querySelector('#pick .back, #pickBack, [data-back]') ? null : null");await pg.goto(BASE+'/');await pg.wait_for_timeout(1500)
        c.ok(await pg.evaluate("document.getElementById('home').scrollWidth<=innerWidth"),'nothing runs off the side')
        await pg.evaluate("([c,rows])=>{rows[0].created_at=new Date(Date.now()-864e5).toISOString();localStorage.setItem('belt.testChallenge',JSON.stringify(c));localStorage.setItem('belt.perfs',JSON.stringify(rows));}",[CH,ROWS]);await pg.reload();await pg.wait_for_timeout(2000)
        await pg.wait_for_selector('.jump-it .chip-best',timeout=6000)
        c.ok('Espresso' in await pg.inner_text('.jump-it') and 'Best' in await pg.inner_text('.jump-it .chip-best'),'coming back: your last song first, with your best')
        nm=await pg.eval_on_selector_all('.jump-it b','e=>e.map(x=>x.textContent)')
        c.ok(await pg.inner_text('#homeStrip h3')=='Jump back in' and await pg.get_attribute('#homeStrip','aria-label')=='Jump back in','coming back: the card says Jump back in')
        c.ok(len(nm)==2 and nm[1]=='Don’t Stop Believin’' and await pg.locator('.jump-it .chip-best').count()==1,f'one song sung: a classic fills slot two, with no Best badge ({nm})')
        await pg.click('.jump-it');await pg.wait_for_timeout(2500)
        c.ok(await pg.evaluate("document.getElementById('yt').classList.contains('on')"),'tapping it starts the song')
        await pg.close()
        for w,h in [(1440,900),(1280,720)]:
            pg=await page(b,w,h,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(1200)
            r=await pg.evaluate("[document.getElementById('go').getBoundingClientRect().bottom,document.getElementById('hdemo').getBoundingClientRect().height]")
            c.ok(await pg.evaluate(VIS,'#hdemo') and r[0]<h and r[1]>=90,f'laptop {w}x{h}: the field, with Start singing above the fold {r}');await pg.close()
        for w,h in [(1280,800),(1440,900)]:
            pg=await page(b,w,h,1);await pg.goto(BASE+'/');await pg.wait_for_timeout(1500)
            r=await pg.evaluate("[document.querySelector('.hero-card').getBoundingClientRect().bottom,innerHeight]")
            c.ok(r[0]<=r[1],f'laptop {w}x{h}: the hero card (Start singing) is on screen without scrolling {r}');await pg.close()
        pg=await page(b);await pg.goto(BASE+'/');await pg.wait_for_timeout(800)
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await pg.close()
        await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
