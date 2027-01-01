"""Delete account in Settings: the quiet link only shows when signed in, a plain confirm says what goes and that it can't be undone,
Keep my account backs out, a failed delete says so and stays signed in, and a good one clears Belt from the device and lands on the Splash.
Uses the small Supabase stand-in (the real library is blocked in tests). Never touches real Supabase or Google."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_save import FAKE_SB
async def main():
    srv=serve();c=Check('account')
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME,args=['--autoplay-policy=no-user-gesture-required'])
        for w,h,tag in ((390,844,'phone'),(375,667,'se'),(360,640,'tiny'),(1440,900,'desktop')):
            pg=await page(b,w,h,door=True);await pg.add_init_script(FAKE_SB)
            await fresh(pg,prefs={'welcomed':'1'});await pg.wait_for_timeout(500)
            opn="document.getElementById('abGear').click()"
            # signed out: no delete option
            await pg.evaluate(opn);await pg.wait_for_timeout(500)
            c.ok(not await pg.is_visible('#setDel'),f'{tag}: signed out, Settings has no Delete account')
            await pg.click('#setClose');await pg.wait_for_timeout(400)
            # signed in
            await pg.evaluate("belt.sb.auth.__in()");await pg.wait_for_timeout(600)
            await pg.evaluate(opn);await pg.wait_for_timeout(500)
            c.ok(await pg.is_visible('#setDel') and (await pg.inner_text('#setDel')).strip()=='Delete account',f'{tag}: signed in, Settings shows a quiet Delete account')
            c.ok(not await pg.is_visible('#delAsk'),f'{tag}: nothing is asked until you tap it')
            await pg.click('#setDel');await pg.wait_for_timeout(300)
            t=(await pg.inner_text('#delAsk')).replace(' ',' ')
            c.ok('deletes your saved takes' in t and 'can’t be undone' in t,f'{tag}: the confirm says what goes and that it can’t be undone')
            c.ok(' — ' not in t and '—' not in t and ';' not in t,f'{tag}: the confirm copy has no dashes or semicolons')
            box=await pg.evaluate("(()=>{const r=document.getElementById('delYes').getBoundingClientRect(),s=document.getElementById('setSheet').getBoundingClientRect();return {b:r.bottom,h:innerHeight,l:r.left,r:r.right,w:innerWidth,sb:s.bottom}})()")
            c.ok(box['l']>=0 and box['r']<=box['w'] and box['b']<=box['h']+1,f'{tag}: the confirm button is fully on screen {box}')
            await shot(pg,f'account_confirm_{tag}')
            # Keep my account
            await pg.click('#delNo');await pg.wait_for_timeout(300)
            c.ok(not await pg.is_visible('#delAsk') and await pg.is_visible('#setDel'),f'{tag}: Keep my account goes back to the quiet link')
            # a failed delete: says so, stays signed in
            await pg.evaluate("belt.sb.functions.invoke=async()=>({error:{message:'down'}})")
            await pg.click('#setDel');await pg.click('#delYes');await pg.wait_for_timeout(500)
            c.ok(await pg.is_visible('#delErr') and 'try again' in (await pg.inner_text('#delErr')),f'{tag}: a failed delete says what to do next')
            c.ok(await pg.evaluate("!!belt.user")and await pg.is_enabled('#delYes'),f'{tag}: a failed delete leaves you signed in, able to retry')
            # a good delete: one call to belt-ai, device cleared, Splash
            await pg.evaluate("window.__calls=[];belt.sb.functions.invoke=async(n,o)=>{__calls.push([n,o.body.action]);return {data:{deleted:true},error:null}};localStorage.setItem('belt.streakX','1');localStorage.setItem('other.app','keep')")
            await pg.click('#delYes')
            await pg.wait_for_function("document.documentElement.classList.contains('splashing')",timeout=8000);await pg.wait_for_timeout(500)
            c.ok(await pg.evaluate("!localStorage.getItem('belt.streakX')&&!localStorage.getItem('belt.welcomed')&&!localStorage.getItem('belt.entered')&&localStorage.getItem('other.app')==='keep'"),f'{tag}: Belt’s own saved data is cleared from the device and nothing else')
            c.ok(await pg.is_visible('#splash'),f'{tag}: you land back on the Splash')
            await shot(pg,f'account_after_{tag}')
            c.ok(not pg.errs,f'{tag}: no page errors {pg.errs[:2]}')
            await pg.close()
        await b.close()
    if srv:srv.terminate()
    c.done()
asyncio.run(main())
