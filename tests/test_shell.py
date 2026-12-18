"""The app shell: the top bar, the four tabs, Home (hero, today's drill, Jump back in), the Songs banner and list, the Coach tab,
and the Warm up drill. On a phone, an iPhone SE and a desktop, on the real starter songs. Never touches real YouTube or Google."""
import asyncio, sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_polish import stage_page
from test_drill import VOICE

OVER = "(sel)=>{const r=document.querySelector(sel).getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom}}"
CLIP = """()=>{const bad=[],W=innerWidth;document.querySelectorAll('.screen.on *,.appbar *,.tabs *').forEach(e=>{const r=e.getBoundingClientRect();
  if(r.width&&r.height&&getComputedStyle(e).visibility!=='hidden'&&(r.right>W+1||r.left<-1)&&!e.closest('.chips,.dlist,svg,.hero-lane,.hdemo'))bad.push(e.className||e.tagName)});return bad.slice(0,5)}"""

async def main():
    srv = serve(); c = Check('shell')
    async with async_playwright() as pw:
        b = await pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        for w, h, tag in ((390, 844, 'phone'), (375, 667, 'se'), (1440, 900, 'desktop')):
            pg = await stage_page(b, w, h); await pg.wait_for_timeout(900)
            # Home: one hero, one button, no old second button
            c.ok(await pg.inner_text('.hero-h') == 'Hit every note.', f'{tag}: Home says Hit every note.')
            c.ok(await pg.inner_text('#go') == 'Start singing' and await pg.locator('#modes button').count() == 1, f'{tag}: Home has one Start singing button')
            c.ok('Pitch Lock' in await pg.inner_text('#todayCard') and await pg.inner_text('#warmUp') == 'Warm up', f'{tag}: today’s coach drill card with a Warm up button')
            await pg.wait_for_selector('.jump-it'); names = await pg.eval_on_selector_all('.jump-it b', 'e=>e.map(x=>x.textContent)')
            c.ok(names[:2] == ['Espresso', 'Pink Pony Club'], f'{tag}: Jump back in offers the first two starter songs ({names})')
            c.ok(await pg.is_visible('#abMark') and await pg.is_visible('#abGear') and await pg.is_visible('#homeMe'), f'{tag}: the top bar has the wordmark, profile and settings')
            tabs = await pg.eval_on_selector('#tabs', "e=>({pos:getComputedStyle(e).position,top:e.getBoundingClientRect().top,h:innerHeight})")
            c.ok((tabs['top'] > tabs['h'] / 2) if w < 900 else (tabs['top'] < 80), f'{tag}: the tabs sit {"along the bottom" if w < 900 else "in the top bar"}')
            c.ok(not await pg.evaluate(CLIP), f'{tag}: nothing on Home runs off the side')
            await shot(pg, f'shell_{tag}_home')
            # Songs: starts on Espresso, banner pinned while the list scrolls
            await pg.click('.tab[data-tab=songs]'); await pg.wait_for_timeout(1200)
            c.ok(await pg.inner_text('#phTitle') == 'Espresso' and await pg.inner_text('#pickGo') == 'Sing this song', f'{tag}: Songs opens on Espresso with Sing this song')
            c.ok(await pg.inner_text('#abTab') == 'Songs', f'{tag}: the top bar says Songs')
            before = await pg.evaluate(OVER, '#pickHero')
            await pg.evaluate("document.getElementById('dlist').scrollTop=300"); await pg.wait_for_timeout(200)
            after = await pg.evaluate(OVER, '#pickHero')
            c.ok(before == after, f'{tag}: the banner stays put while the list scrolls')
            c.ok(await pg.evaluate("document.getElementById('dlist').scrollTop>0"), f'{tag}: the list scrolls')
            await pg.evaluate("document.getElementById('dlist').scrollTop=0")
            posters = await pg.evaluate("[...document.querySelectorAll('#dlist .dr-art')].slice(0,12).map(e=>e.innerHTML.length)")
            c.ok(len(set(posters)) >= 10, f'{tag}: each starter song has its own poster ({len(set(posters))} different)')
            c.ok(not await pg.is_visible('#chal'), f'{tag}: no empty Weekly Challenge card')
            await pg.click('#dlist .dr:nth-child(3)'); await pg.wait_for_timeout(300)
            c.ok(await pg.inner_text('#phTitle') == 'Pink Pony Club', f'{tag}: tapping a song puts it in the banner')
            c.ok(not await pg.evaluate(CLIP), f'{tag}: nothing on Songs runs off the side')
            await shot(pg, f'shell_{tag}_songs')
            # a pasted YouTube link keeps its badge
            await pg.fill('#q', 'https://youtu.be/dQw4w9WgXcQ'); await pg.wait_for_timeout(700)
            c.ok(await pg.locator('#pickHero').count() == 1, f'{tag}: pasting a link still works')
            await pg.fill('#q', ''); await pg.wait_for_timeout(300)
            # Coach
            await pg.click('.tab[data-tab=coach]'); await pg.wait_for_timeout(500)
            c.ok('up next' in (await pg.inner_text('.upnext')).lower() and 'Pitch Lock' in await pg.inner_text('.upnext'), f'{tag}: Coach leads with Up next: Pitch Lock')
            items = await pg.eval_on_selector_all('.path-it b', 'e=>e.map(x=>x.textContent)')
            c.ok(items == ['Pitch Lock', 'Clean Start', 'Steady Hold', 'Even Phrase', 'Step & Jump', 'Easy Top'], f'{tag}: the 6-drill path ({items})')
            c.ok(await pg.locator('.soon').count() == 5, f'{tag}: five drills say Coming soon')
            c.ok(not await pg.is_visible('.last-strip'), f'{tag}: no From your last song strip before a coached take')
            c.ok(not await pg.evaluate(CLIP), f'{tag}: nothing on Coach runs off the side')
            await shot(pg, f'shell_{tag}_coach')
            await pg.click('.tab[data-tab=home]'); await pg.wait_for_timeout(300)
            # settings sheet
            await pg.click('#abGear'); await pg.wait_for_timeout(400)
            c.ok(await pg.evaluate("document.getElementById('setSheet').classList.contains('on')"), f'{tag}: the gear opens settings')
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            c.ok(not await pg.evaluate("document.getElementById('setSheet').classList.contains('on')"), f'{tag}: Escape closes settings')
            if tag == 'phone':
                # Start singing goes straight to Songs
                await pg.click('#go'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(600)
                c.ok(await pg.inner_text('#phTitle') == 'Espresso', f'{tag}: Start singing lands on Espresso, not song 8')
                # Warm up opens Pitch Lock, hides the tabs, and closing brings them back
                await pg.click('.tab[data-tab=home]'); await pg.wait_for_timeout(300)
                await pg.click('#warmUp'); await pg.wait_for_selector('#drill:not([hidden])'); await pg.wait_for_timeout(400)
                c.ok(not await pg.is_visible('#tabs') and not await pg.is_visible('#appbar'), f'{tag}: the tabs step away during the drill')
                c.ok(not await pg.is_visible('#drGhost') or 'Retry' not in await pg.inner_text('#drGhost'), f'{tag}: a warm-up has no Retry that part')
                await pg.click('#drClose'); await pg.wait_for_timeout(300)
                c.ok(await pg.is_visible('#tabs'), f'{tag}: the tabs come back after the drill')
            c.ok(not pg.errs, f'{tag}: no page errors ({pg.errs[:2]})')
            await pg.close()
        await b.close()
    if srv: srv.terminate()
    c.done()
asyncio.run(main())
