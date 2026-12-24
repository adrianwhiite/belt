"""The app shell: the top bar, the four tabs, Home (one Start singing, a warm-up row), the Songs list with its live preview row, the Coach tab,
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
            c.ok(not await pg.query_selector('.hero-card, .hero-h, #todayCard, #homeStrip, .jump-it'), f'{tag}: Home has no hero card, coach box or quick-pick strip')
            c.ok(await pg.evaluate("(()=>{const l=document.getElementById('hdemo'),b=l.parentElement;return getComputedStyle(b).boxShadow==='none'&&getComputedStyle(b).backgroundColor==='rgba(0, 0, 0, 0)'})()"), f'{tag}: the pitch lane floats on the background with no card behind it')
            c.ok(await pg.inner_text('#go') == 'Start singing' and await pg.locator('#modes button').count() == 1, f'{tag}: Home has one Start singing button')
            c.ok((await pg.inner_text('#warmUp')).strip() == '2-min warm-up', f'{tag}: one slim 2-min warm-up row under Start singing')
            gear = await pg.evaluate("(()=>{const s=document.querySelector('#abGear svg');return {paths:s.querySelectorAll('path').length,circles:s.querySelectorAll('circle').length,rays:s.querySelector('path').getAttribute('d').includes('M12 2.8v2.4'),vb:s.getAttribute('viewBox'),stroke:getComputedStyle(s).fill==='none'}})()")
            c.ok(not gear['rays'] and gear['circles'] == 1 and gear['vb'] == '0 0 24 24' and gear['stroke'], f'{tag}: the settings button draws a gear (toothed outline and a centre ring), not sun rays {gear}')
            c.ok(await pg.is_visible('#abMark') and await pg.is_visible('#abGear') and await pg.is_visible('#homeMe'), f'{tag}: the top bar has the wordmark, profile and settings')
            tabs = await pg.eval_on_selector('#tabs', "e=>({pos:getComputedStyle(e).position,top:e.getBoundingClientRect().top,h:innerHeight})")
            c.ok((tabs['top'] > tabs['h'] / 2) if w < 900 else (tabs['top'] < 80), f'{tag}: the tabs sit {"along the bottom" if w < 900 else "in the top bar"}')
            c.ok(not await pg.evaluate(CLIP), f'{tag}: nothing on Home runs off the side')
            bar = await pg.evaluate("(()=>{const s=getComputedStyle(document.getElementById('appbar'),'::before');return s.backgroundColor})()")
            c.ok(bar.startswith('rgba(19, 17, 36') and not bar.endswith(', 0)'), f'{tag}: the top bar has a solid stage-indigo backdrop ({bar})')
            c.ok(not await pg.query_selector('.home-big') and not await pg.query_selector('.hs-lyric'), f'{tag}: no second TV card and no caption under the ribbon')
            if w >= 900: c.ok(await pg.is_visible('#homeTV'), f'{tag}: the quiet “Use this screen as the TV” link stays')
            await shot(pg, f'shell_{tag}_home')
            # Songs: starts on Espresso, banner pinned while the list scrolls
            await pg.click('.tab[data-tab=songs]'); await pg.wait_for_timeout(1200)
            c.ok((await pg.inner_text('#dlist .dr[aria-selected=true] .dr-t b')).startswith('Espresso') and await pg.inner_text('#dlist .dr[aria-selected=true] .dr-sing') == 'Sing', f'{tag}: Songs opens on Espresso with a Sing pill on its row')
            c.ok(not await pg.query_selector('#pickHero, #pickGo, #phTitle'), f'{tag}: no banner card at the top of Songs')
            order = await pg.evaluate("(()=>{const y=id=>document.querySelector(id).getBoundingClientRect().top;return [y('.search'),y('#chips'),y('#dlist .dr')]})()")
            c.ok(order[0] < order[1] < order[2], f'{tag}: Songs goes search, then filters, then the list {order}')
            c.ok(await pg.inner_text('#abTab') == 'Songs', f'{tag}: the top bar says Songs')
            await pg.evaluate("document.getElementById('dlist').scrollTop=300"); await pg.wait_for_timeout(200)
            c.ok(await pg.evaluate("document.getElementById('dlist').scrollTop>0"), f'{tag}: the list scrolls')
            await pg.evaluate("document.getElementById('dlist').scrollTop=0")
            posters = await pg.evaluate("[...document.querySelectorAll('#dlist .dr-art')].slice(0,12).map(e=>e.innerHTML.length)")
            c.ok(len(set(posters)) >= 10, f'{tag}: each starter song has its own poster ({len(set(posters))} different)')
            c.ok(not await pg.is_visible('#chal'), f'{tag}: no empty Weekly Challenge card')
            await pg.click('#dlist .dr:nth-child(3)'); await pg.wait_for_timeout(300)
            c.ok((await pg.inner_text('#dlist .dr[aria-selected=true] .dr-t b')).startswith('Pink Pony Club') and await pg.is_visible('#dlist .dr[aria-selected=true] .dr-sing') and await pg.locator('#dlist .dr-sing:visible').count() == 1, f'{tag}: tapping a song selects it and shows its Sing pill')
            c.ok(not await pg.evaluate(CLIP), f'{tag}: nothing on Songs runs off the side')
            await shot(pg, f'shell_{tag}_songs')
            # the list ends above the two pills (tall phone), or the pills close the list (short phone): they're always reachable
            r = await pg.evaluate("(()=>{const d=document.getElementById('dlist').getBoundingClientRect(),o=document.getElementById('ownBtn'),t=document.getElementById('tvBtn');o.scrollIntoView({block:'nearest'});const a=o.getBoundingClientRect(),b=t.getBoundingClientRect(),tb=document.getElementById('tabs').getBoundingClientRect();return {dB:d.bottom,oT:a.top,oB:a.bottom,tT:b.top,vis:a.width>0&&b.width>0,inList:!!o.closest('#dlist'),tabsTop:tb.top,H:innerHeight,R:Math.max(a.right,b.right),W:innerWidth}})()")
            c.ok(r['vis'] and (w >= 900 or r['inList'] or r['dB'] <= r['oT']), f'{tag}: the list ends above the pills, nothing slides behind them {r}')
            c.ok(r['R'] <= r['W'] - 12, f'{tag}: the two pills sit inside the screen edges')
            if w < 900: c.ok(r['oB'] <= r['tabsTop'] + 1, f'{tag}: the pills clear the tab bar')
            await pg.evaluate("document.getElementById('dlist').scrollTop=0")
            # pasted-link toast clears the tab bar and the pills
            await pg.evaluate("import('/js/account.js').then(m=>m.toast('This one has the singer in it.',{label:'Find karaoke',ms:20000,fn:()=>{}}))"); await pg.wait_for_timeout(400)
            tb = await pg.evaluate("(()=>{const t=document.querySelector('.toast.on').getBoundingClientRect(),o=document.getElementById('ownBtn').getBoundingClientRect(),b=document.getElementById('tabs').getBoundingClientRect();return {tb:t.bottom,tt:t.top,oT:o.top,oIn:!!document.getElementById('ownBtn').closest('#dlist'),bT:b.top}})()")
            if w < 900: c.ok(tb['tb'] <= tb['bT'] and (tb['oIn'] or tb['tb'] <= tb['oT']), f'{tag}: the toast clears the pills and the tab bar {tb}')
            await pg.wait_for_timeout(100)
            # a pasted YouTube link keeps its badge
            await pg.fill('#q', 'https://youtu.be/dQw4w9WgXcQ'); await pg.wait_for_timeout(700)
            await pg.wait_for_selector('#dlist .dr[aria-selected=true] .dr-sing'); yt = await pg.evaluate("(()=>{const r=document.querySelector('#dlist .dr[aria-selected=true]'),b=r.querySelector('.dr-sing');return {t:b.textContent,vis:b.getBoundingClientRect().width>0,eq:getComputedStyle(r.querySelector('.dr-eq')).display,prog:getComputedStyle(r.querySelector('.dr-prog')).display,live:r.classList.contains('pv-live')}})()")
            c.ok(yt['vis'] and yt['eq'] == 'none' and yt['prog'] == 'none' and not yt['live'], f'{tag}: a pasted YouTube link selects its row with a pill and no preview indicators {yt}')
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
            # Party: no old Home link and no second Party heading under the top bar's title
            await pg.click('.tab[data-tab=party]'); await pg.wait_for_timeout(600)
            c.ok(await pg.inner_text('#abTab') == 'Party' and not await pg.is_visible('#partyBack') and not await pg.is_visible('#party h2'), f'{tag}: Party has one title and no Home link')
            # Profile: dark stage look, and Back goes to the tab you came from
            await pg.click('#homeMe'); await pg.wait_for_timeout(500)
            c.ok('Party' in await pg.inner_text('#mineBack'), f'{tag}: Profile opened from Party says Back to Party')
            bg = await pg.evaluate("getComputedStyle(document.getElementById('mine')).backgroundColor+'|'+getComputedStyle(document.querySelector('#mine .hero')).backgroundColor")
            c.ok('rgb(19, 17, 36)' in bg and 'rgb(29, 26, 51)' in bg, f'{tag}: Profile uses the stage indigo and dark surfaces ({bg})')
            await shot(pg, f'shell_{tag}_profile')
            await pg.click('#mineBack'); await pg.wait_for_timeout(500)
            c.ok(await pg.inner_text('#abTab') == 'Party', f'{tag}: Back returns to Party')
            await pg.click('.tab[data-tab=home]'); await pg.wait_for_timeout(300)
            # settings sheet
            await pg.click('#abGear'); await pg.wait_for_timeout(400)
            c.ok(await pg.evaluate("document.getElementById('setSheet').classList.contains('on')"), f'{tag}: the gear opens settings')
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
            c.ok(not await pg.evaluate("document.getElementById('setSheet').classList.contains('on')"), f'{tag}: Escape closes settings')
            if tag == 'phone':
                # Start singing goes straight to Songs
                await pg.click('#go'); await pg.wait_for_selector('#pick.on'); await pg.wait_for_timeout(600)
                c.ok((await pg.inner_text('#dlist .dr[aria-selected=true] .dr-t b')).startswith('Espresso'), f'{tag}: Start singing lands on Espresso, not song 8')
                # the warm-up row opens Coach; Start drill there opens Pitch Lock, hides the tabs, and closing brings them back
                await pg.click('.tab[data-tab=home]'); await pg.wait_for_timeout(300)
                await pg.click('#warmUp'); await pg.wait_for_selector('#coach.on'); await pg.wait_for_timeout(300)
                c.ok(await pg.inner_text('#abTab') == 'Coach', f'{tag}: the warm-up row opens the Coach tab')
                await pg.click('#coachStart'); await pg.wait_for_selector('#drill:not([hidden])'); await pg.wait_for_timeout(400)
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
