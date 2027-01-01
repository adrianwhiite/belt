"""The weekly challenge: the card at the top of the song list, the board (and its empty state), and the pin."""
import asyncio,sys,os,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import datetime as _dt
# this week's Monday (UTC), so the countdown never runs out under the test
WEEK=(_dt.datetime.utcnow().date()-_dt.timedelta(days=_dt.datetime.utcnow().weekday())).isoformat()
CH={'week':WEEK,'id':'FHO6JqggbXE','title':'Livin’ on a Prayer','artist':'Bon Jovi'}
BOARD=[{'rank':1,'name':'Maya R.','belter':'moxie','score':91,'is_me':False,'singers':3},{'rank':2,'name':'Jordan T.','belter':'rio','score':87,'is_me':False,'singers':3},
       {'rank':3,'name':'A singer','belter':None,'score':60,'is_me':False,'singers':3}]
async def open_with(b,board):
    pg=await page(b);await pg.goto(BASE+'/')
    await pg.evaluate("([c,bd])=>{localStorage.clear();localStorage.setItem('belt.welcomed','1');localStorage.setItem('belt.testChallenge',JSON.stringify(c));localStorage.setItem('belt.testBoard',JSON.stringify(bd));}",[CH,board])
    await pg.reload();await pg.wait_for_timeout(700);await pg.click('.tab[data-tab=songs]');await pg.wait_for_timeout(1200);return pg
async def main():
    srv=serve();c=Check('challenge')
    async with async_playwright() as pw:
        b=await browser(pw)
        pg=await open_with(b,BOARD)
        t=await pg.inner_text('#chal');c.ok('Weekly challenge, ends in' in t and 'Livin’ on a Prayer' in t and '91' in t,f'the card shows the song and the top score ({t!r})')
        await pg.click('#chal');await pg.wait_for_timeout(500)
        rows=await pg.evaluate("[...document.querySelectorAll('#boardBody .bd-r')].map(r=>r.innerText.replace(/\\s+/g,' ').trim())")
        c.ok(len(rows)==3 and 'Maya R.' in rows[0] and '91' in rows[0],f'the board lists the top singers {rows}')
        c.ok(await pg.is_visible('[data-board-signin]'),'signed out: a way to get on the board')
        c.ok(await pg.inner_text('#boardSing')=='Sing Livin’ on a Prayer','the sheet sings the challenge song')
        ends=await pg.evaluate("w=>import('/js/challenge.js').then(m=>{const [y,mo,d]=w.split('-').map(Number),at=(dd,h,mi=0)=>Date.UTC(y,mo-1,d+dd,h,mi);return [m.endsIn(at(0,12)),m.endsIn(at(6,10)),m.endsIn(at(6,23,30)),m.endsIn(at(7,1))]})",WEEK)
        c.ok(ends==['Ends in 6 days','Ends in 14 hours','Ends in under an hour','Ending now'],f'the countdown: days, then hours on the last day {ends}')
        await shot(pg,'challenge_board');await pg.close()
        pg=await open_with(b,[])
        c.ok(not await pg.is_visible('#chal'),'an empty week shows no challenge card on Songs')
        await pg.evaluate("import('/js/picker.js').then(m=>m.openBoardSheet())");await pg.wait_for_timeout(500)
        c.ok('Nobody’s on the board yet' in await pg.inner_text('#boardBody'),'the empty board still says so when opened')
        await pg.evaluate("document.getElementById('boardClose').click()")
        await pg.evaluate("w=>localStorage.setItem('belt.challengeWeeks',JSON.stringify([w]))",WEEK)
        pins=await pg.evaluate("import('/js/badges.js').then(m=>m.pinState([{song_id:'yt:FHO6JqggbXE',cover:.5,singalong:70,created_at:new Date().toISOString()}],[]).filter(p=>p.earned).map(p=>p.id))")
        c.ok('weekly_contender' in pins,f'taking part earns Weekly contender {pins}')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
