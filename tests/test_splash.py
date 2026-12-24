"""The front door: a first-time, signed-out visitor lands on the Splash (a wall of song posters, a live stage card, the wordmark, one line, two buttons) instead of Home.
Get started goes to Home for good; Log in opens the sign-in sheet above it; returning visitors and shared links skip it.
Phone and desktop, no sideways scroll. Never touches real Google."""
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

SHOWN = "id=>{const e=document.getElementById(id),r=e.getBoundingClientRect(),s=getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden'&&r.width>0&&r.height>0}"
NOSIDE = "()=>document.documentElement.scrollWidth<=innerWidth+1&&document.getElementById('splash').scrollWidth<=innerWidth+1"
TOP = "()=>{const s=document.getElementById('authSheet').getBoundingClientRect(),x=s.left+s.width/2,y=s.top+Math.min(40,s.height/2),e=document.elementFromPoint(x,y);return !!e&&document.getElementById('authSheet').contains(e)}"
ROW = [{'created_at': '2026-12-03T20:00:00Z', 'song_id': 'yt:43PhCBPFNkE', 'song_title': 'Espresso', 'singalong': 70, 'span_seconds': 150, 'cover': .8}]

async def cold(b, w, h, path='/'):
    pg = await page(b, w, h, door=True); await pg.goto(BASE + path)
    await pg.evaluate("localStorage.clear();localStorage.setItem('belt.testSongs','1');indexedDB.deleteDatabase('belt')"); await pg.reload(); await pg.wait_for_timeout(900)
    return pg

async def main():
    srv = serve(); c = Check('splash')
    async with async_playwright() as pw:
        b = await browser(pw, mic=True)
        for w, h, tag in ((390, 844, 'phone'), (375, 667, 'se'), (360, 640, 'small'), (1440, 900, 'desktop')):
            pg = await cold(b, w, h)
            c.ok(await pg.evaluate(SHOWN, 'splash'), f'{tag}: a first visit lands on the front door')
            c.ok((await pg.inner_text('.sp-h')) == 'Sing any song on pitch', f'{tag}: it says Sing any song on pitch')
            c.ok(not await pg.evaluate("!!document.getElementById('spRio')") and await pg.evaluate(SHOWN, 'spLane') and await pg.locator('#splash .sp-mark svg').count() == 1, f'{tag}: the pitch lane and the belt wordmark are there, and no Rio')
            c.ok(await pg.locator('#spWall svg.poster').count() == 60 and (await pg.inner_text('#spLyric')).strip() != '' and 'ON PITCH' in await pg.inner_text('.sp-on'), f'{tag}: a wall of song posters and a live card with a lyric line and ON PITCH')
            c.ok(await pg.evaluate("()=>{const r=document.getElementById('splashTry').getBoundingClientRect(),q=document.getElementById('splashAuth').getBoundingClientRect(),k=document.querySelector('.sp-card').getBoundingClientRect();return r.bottom<=innerHeight&&q.bottom<=innerHeight&&k.top>=0&&document.getElementById('splash').scrollHeight<=innerHeight+1}"), f'{tag}: card and buttons fit, nothing clipped, no scroll')
            c.ok(await pg.inner_text('#splashTry') == 'Get started' and await pg.inner_text('#splashAuth') == 'Log in', f'{tag}: two buttons, Get started and Log in')
            c.ok(not await pg.is_visible('#appbar') and not await pg.is_visible('#tabs'), f'{tag}: no top bar or tabs behind it')
            lg = await pg.evaluate("()=>{const l=document.querySelector('#splash .legal'),r=l.getBoundingClientRect(),q=document.getElementById('splashAuth').getBoundingClientRect(),a=[...l.querySelectorAll('a')].map(x=>x.textContent);return {a,top:r.top,bot:r.bottom,authB:q.bottom,H:innerHeight,sh:document.getElementById('splash').scrollHeight}}")
            c.ok(lg['a'] == ['Privacy', 'Terms'] and lg['top'] >= lg['authB'] and lg['bot'] <= lg['H'] and lg['sh'] <= lg['H'] + 1, f'{tag}: Privacy and Terms sit under the buttons without overflow {lg}')
            c.ok(await pg.evaluate(NOSIDE), f'{tag}: nothing scrolls sideways')
            r = await pg.evaluate("()=>{const s=document.getElementById('splash').getBoundingClientRect();return [s.width,s.height,innerWidth,innerHeight]}")
            c.ok(r[0] >= r[2] - 1 and r[1] >= r[3] - 1, f'{tag}: it fills the whole screen')
            c.ok(await pg.evaluate("()=>document.getElementById('authSheet').inert"), f'{tag}: the closed sign-in sheet is out of Tab reach')
            if w < 500 and h > 800:
                bt = await pg.evaluate("()=>{const r=document.getElementById('splashTry').getBoundingClientRect();return [r.width,innerWidth,r.top,innerHeight]}")
                c.ok(bt[0] > bt[1] * .8 and bt[2] > bt[3] / 2, f'{tag}: the buttons are full width near the bottom')
            await shot(pg, f'splash_{tag}')
            # log in: the sign-in sheet opens above the splash; Not now leaves us here
            await pg.click('#splashAuth'); await pg.wait_for_timeout(600)
            c.ok(await pg.evaluate("document.getElementById('authSheet').classList.contains('on')") and await pg.evaluate(TOP), f'{tag}: Log in opens the sign-in sheet above the splash')
            c.ok(not await pg.evaluate("document.getElementById('authSheet').inert"), f'{tag}: it can be tabbed into once open')
            await shot(pg, f'splash_{tag}_auth')
            await pg.evaluate("document.getElementById('scrim').click()"); await pg.wait_for_timeout(500)
            c.ok(not await pg.evaluate("document.getElementById('authSheet').classList.contains('on')") and await pg.evaluate(SHOWN, 'splash'), f'{tag}: closing it stays on the front door')
            c.ok(await pg.evaluate("document.getElementById('authSheet').inert"), f'{tag}: and the sheet is out of Tab reach again')
            # try a song: Home, for good
            await pg.click('#splashTry'); await pg.wait_for_timeout(900)
            c.ok(not await pg.evaluate(SHOWN, 'splash') and await pg.is_visible('#go') and await pg.is_visible('#appbar'), f'{tag}: Get started lands on Home with the bars back')
            c.ok(await pg.evaluate("localStorage.getItem('belt.entered')=='1'&&localStorage.getItem('belt.welcomed')=='1'"), f'{tag}: it remembers you came in, so no welcome card follows')
            await pg.reload(); await pg.wait_for_timeout(700)
            c.ok(not await pg.evaluate(SHOWN, 'splash') and await pg.is_visible('#go'), f'{tag}: after a reload it stays on Home')
            c.ok(await pg.evaluate("localStorage.getItem('belt_seen_splash_v1')=='1'"), f'{tag}: it remembers the front door was seen')
            c.ok(not pg.errs, f'{tag}: no page errors {pg.errs[:2]}')
            await pg.close()
        # signing in from the splash counts as entering
        pg = await cold(b, 390, 844)
        await pg.evaluate("()=>{belt.user={id:'u1',email:'a@b.c'};dispatchEvent(new Event('belt:auth'))}"); await pg.wait_for_timeout(900)
        c.ok(not await pg.evaluate(SHOWN, 'splash') and await pg.evaluate("localStorage.getItem('belt.entered')=='1'&&localStorage.getItem('belt.welcomed')=='1'"), 'signing in from the front door takes you to Home')
        await pg.close()
        # returning visitors and special links skip it
        pg = await cold(b, 390, 844)
        await pg.evaluate("r=>localStorage.setItem('belt.perfs',JSON.stringify(r))", ROW); await pg.reload(); await pg.wait_for_timeout(900)
        c.ok(not await pg.evaluate(SHOWN, 'splash') and await pg.is_visible('#nextGo'), 'a returning singer (with takes here) goes straight to Home')
        await pg.close()
        for q in ('/?mic', '/?room=ABCDEF', '/?tv'):
            pg = await cold(b, 390, 844)
            await pg.goto(BASE + q); await pg.wait_for_timeout(900)
            c.ok(not await pg.evaluate(SHOWN, 'splash'), f'a {q} link skips the front door')
            await pg.close()
        await b.close()
    if srv: srv.terminate()
    c.done()
asyncio.run(main())
