"""Use your own song and Add to home screen: the add button and list row open Add a song, and the install card
shows once, after the second song, and never on top of the save card."""
import asyncio,sys,os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
OFFER="""([sung,kind,card])=>{localStorage.setItem('belt.sung',String(sung));if(kind)localStorage.setItem('belt.testInstall',kind);else localStorage.removeItem('belt.testInstall');
  const box=document.getElementById('resSave');box.className='save'+(card?' card':'');box.hidden=!card;
  return import('/js/install.js').then(m=>{m.offerInstall(box,{});return document.querySelectorAll('.inst').length;});}"""
async def main():
    srv=serve();c=Check('install')
    async with async_playwright() as pw:
        b=await browser(pw);pg=await page(b);await pg.goto(BASE+'/')
        await pg.evaluate("localStorage.clear();localStorage.setItem('belt.welcomed','1')");await pg.reload();await pg.wait_for_timeout(700)
        await pg.click('.tab[data-tab=songs]');await pg.wait_for_timeout(800)
        c.ok('Add your own song' in await pg.inner_text('#ownBtn'),'the button says Add your own song')
        await pg.click('#ownBtn');await pg.wait_for_timeout(400)
        c.ok(await pg.evaluate("document.getElementById('addSheet').classList.contains('on')"),'and opens Add a song');await pg.click('#addClose')
        c.ok(await pg.evaluate("getComputedStyle(document.querySelector('.dr-add')).display")!='none','the song list ends with an Add a song row on a phone')
        c.ok(await pg.evaluate(OFFER,[1,'prompt',False])==0,'no card after the first song')
        c.ok(await pg.evaluate(OFFER,[2,'',False])==0,'no card where the browser can’t install')
        c.ok(await pg.evaluate(OFFER,[2,'prompt',True])==0,'no card while the save card is showing')
        c.ok(await pg.evaluate(OFFER,[2,'ios',False])==1 and 'Add to Home Screen' in await pg.inner_text('.inst'),'iPhone: the card says the two taps')
        await pg.evaluate("document.querySelector('.inst-no').click()");await pg.wait_for_timeout(400)
        c.ok(await pg.evaluate("document.querySelectorAll('.inst').length")==0,'Got it puts it away')
        c.ok(await pg.evaluate(OFFER,[3,'prompt',False])==0,'and it only ever shows once')
        await pg.evaluate("localStorage.removeItem('belt.installSeen')")
        c.ok(await pg.evaluate(OFFER,[2,'prompt',False])==1 and await pg.evaluate("!!document.querySelector('.inst-add')"),'Chrome: an Add to home screen button')
        c.ok(await pg.evaluate("fetch('/sw.js').then(r=>r.text()).then(t=>!/addEventListener\\(['\"]fetch/.test(t))"),'the service worker caches nothing')
        await pg.close()
        pg=await page(b,1440,900,1)
        await pg.goto(BASE+'/');await pg.evaluate("localStorage.clear();localStorage.setItem('belt.welcomed','1')");await pg.reload();await pg.wait_for_timeout(700)
        await pg.click('.tab[data-tab=songs]');await pg.wait_for_timeout(900)
        await pg.evaluate("document.querySelector('.dr-add').scrollIntoView()");await pg.click('.dr-add');await pg.wait_for_timeout(400)
        c.ok(await pg.evaluate("document.getElementById('addSheet').classList.contains('on')"),'laptop: Add a song at the end of the list opens it')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
