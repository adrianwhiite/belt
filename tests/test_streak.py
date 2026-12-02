"""The daily streak: one song a day, with one free miss each week (Monday to Sunday)."""
import asyncio,sys,os,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
CASES=[
  # (days sung, now, expected days, shield still ready, what it shows)
  (['2026-11-30','2026-12-01','2026-12-03'],'2026-12-04T10:00',3,False,'a missed Wednesday is covered by the week’s free miss'),
  (['2026-11-30','2026-12-03'],'2026-12-03T20:00',1,False,'two misses in one week start the streak again'),
  (['2026-11-27','2026-11-28','2026-11-30','2026-12-02'],'2026-12-02T21:00',4,False,'each week has its own free miss'),
  (['2026-12-01','2026-12-02','2026-12-03'],'2026-12-04T09:00',3,True,'not singing yet today doesn’t break it'),
  ([],'2026-12-04T09:00',0,True,'no songs, no streak'),
]
async def main():
    srv=serve();c=Check('streak')
    async with async_playwright() as pw:
        b=await browser(pw);pg=await page(b);await pg.goto(BASE+'/');await pg.wait_for_timeout(300)
        for days,now,want,shield,what in CASES:
            got=await pg.evaluate("([d,n])=>import('/js/streak.js').then(m=>m.streakOf(d.map(x=>({created_at:x+'T19:00'})),new Date(n)))",[days,now])
            c.ok(got['days']==want and got['shield']==shield,f"{what} ({got})")
        pins=await pg.evaluate("import('/js/badges.js').then(m=>m.pinState(['2026-11-23','2026-11-24','2026-11-26'].map(x=>({song_id:'yt:a',cover:.5,created_at:x+'T19:00'})),[]).filter(p=>p.earned).map(p=>p.id))")
        c.ok('on_a_roll' in pins,f'streak pins count the free miss too {pins}')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    c.done()
if __name__=='__main__':asyncio.run(main())
