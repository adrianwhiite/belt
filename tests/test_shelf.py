"""The starter shelf: a first visit has songs to sing, explicit ones are tagged, plays are counted,
YouTube songs end with a sing-along score and a share card, and the shelf steps aside once you add your own."""
import asyncio,sys,os,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT,singer_wav,thumb_jpg
SHELF=[{'id':'00000000-0000-0000-0000-000000000001','position':10,'title':'Espresso','artist':'Sabrina Carpenter','youtube_id':'karaoke0001','explicit':True,'lyrics_offset':0},
       {'id':'00000000-0000-0000-0000-000000000002','position':20,'title':'Mr. Brightside','artist':'The Killers','youtube_id':'karaoke0002','explicit':False,'lyrics_offset':0},
       {'id':'00000000-0000-0000-0000-000000000003','position':30,'title':'Hidden Song','artist':'Nobody','youtube_id':None,'explicit':False,'lyrics_offset':0}]
async def main():
    srv=serve();c=Check('shelf')
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME,args=['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+singer_wav()])
        pg=await page(b);await pg.add_init_script(FAKE_YT)
        await pg.route('https://www.youtube.com/**',lambda r:r.abort())
        lrc={'trackName':'Espresso','artistName':'Sabrina Carpenter','duration':40,'instrumental':False,
             'syncedLyrics':'\n'.join(f'[00:{t:02d}.00]Line number {i+1} of the song' for i,t in enumerate(range(1,15,2))),'plainLyrics':'x'}
        await pg.route('https://lrclib.net/api/search**',lambda r:r.fulfill(status=200,content_type='application/json',body=json.dumps([lrc])))
        thumb=thumb_jpg();await pg.route('https://i.ytimg.com/**',lambda r:r.fulfill(path=thumb,content_type='image/jpeg'))
        await fresh(pg,prefs={'testSongs':'0','testNoVideo':'1','testShelf':json.dumps(SHELF)})
        await pg.click('#go');await pg.wait_for_timeout(1600)
        c.ok(await pg.is_visible('#welcome'),'a first visit still says hello')
        steps=await pg.inner_text('.wel-steps');c.ok('Start with one of ours' in steps,'the welcome points at the starter songs')
        await shot(pg,'shelf_welcome')
        await pg.click('#welGo');await pg.wait_for_timeout(500)
        c.ok(not await pg.is_visible('#welcome') and not await pg.evaluate("document.getElementById('addSheet').classList.contains('on')"),'Let’s Belt! goes to the shelf')
        names=await pg.evaluate("[...document.querySelectorAll('#drum .wi b')].map(b=>b.textContent)")
        c.ok(names==['Espresso','Mr. Brightside'],f'the shelf is the list, in order, and rows without a video stay hidden {names}')
        c.ok(not await pg.evaluate("document.getElementById('pick').classList.contains('no-songs')"),'no empty setlist on a first visit')
        tag=await pg.evaluate("[...document.querySelectorAll('#drum .wi')].map(r=>!!r.querySelector('.tag-x'))")
        c.ok(tag==[True,False],f'explicit songs carry a tag {tag}')
        chips=await pg.inner_text('#chips');c.ok('Ready to sing (2)' in chips and 'Party' not in chips,f'just one chip on a first visit ({chips!r})')
        await shot(pg,'shelf_first')
        await pg.click('#pickGo');await pg.wait_for_selector('#yt.on',timeout=8000)
        await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=8000);await pg.wait_for_timeout(1500)
        c.ok(await pg.evaluate("belt.yt.session.starter===true&&belt.yt.session.sid==='00000000-0000-0000-0000-000000000001'"),'the stage knows it’s a starter song')
        c.ok(await pg.is_visible('#ytWordsShow') and not await pg.is_visible('#ytWords'),'the karaoke video shows the words, so Belt’s are tucked away (one tap to show)')
        await pg.wait_for_timeout(13000)
        await pg.click('#ytDone');await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'",timeout=30000);await pg.wait_for_timeout(1400)
        sa=await pg.evaluate("belt.yt.session.take.sa")
        c.ok(not sa['light'] and sa['lines']>=3 and sa['score']>0,f"a sing-along score from the timed words: {sa['score']} ({sa['sung']} of {sa['lines']} lines, slid {sa['shift']}s; parts {sa['parts']})")
        c.ok(await pg.inner_text('#ytScore')==str(sa['score']) and 'Words on time' in await pg.inner_text('#ytScoreWhy'),'the results show the number and what it’s made of')
        c.ok(await pg.is_visible('#ytShare'),'with a Share my score button')
        c.ok(await pg.evaluate("belt.yt.session.take.card instanceof Blob&&belt.yt.session.take.card.size>20000"),'the share card is drawn with the score')
        await shot(pg,'shelf_done')
        c.ok(await pg.evaluate("JSON.parse(localStorage.getItem('belt.best')||'{}')['yt:karaoke0001']")==sa['score'],'your best is kept for the picker')
        c.ok(await pg.evaluate("JSON.parse(localStorage.getItem('belt.ytSongs')||'[]').length")==0,'a starter song doesn’t become one of your songs')
        await pg.wait_for_timeout(800)
        local=await pg.evaluate("JSON.parse(localStorage.getItem('belt.perfs')||'[]')")
        c.ok(any(r['song_id']=='yt:karaoke0001' and r['score'] is None and r.get('singalong')==sa['score'] for r in local),'stats keep the sing-along score apart from the pitch score')
        # the card itself, to look at
        await pg.evaluate("""(async()=>{const b=belt.yt.session.take.card,r=new FileReader();r.readAsDataURL(b);await new Promise(x=>r.onload=x);window.__card=r.result;})()""")
        import base64;open(os.path.join(OUT,'shelf_card.png'),'wb').write(base64.b64decode((await pg.evaluate("window.__card")).split(',')[1]))
        while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"):await pg.click('#uOk');await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(500);await shot(pg,'shelf_results')
        await pg.click('#ytShare');await pg.wait_for_timeout(400)
        ev=await pg.evaluate("window.__events.map(e=>e.name)")
        want=['starter_picked','song_started','song_finished','results_viewed','share_tapped']
        c.ok([e for e in ev if e in want]==want,f'the funnel events fire in order {ev}')
        pr=await pg.evaluate("window.__events.find(e=>e.name==='song_finished').props")
        c.ok(pr.get('kind')=='starter' and pr.get('song')=='Espresso' and pr.get('score')==sa['score'],f'with small, non-personal details {pr}')
        await pg.click('#ytNew');await pg.wait_for_timeout(800)
        c.ok(await pg.inner_text('#fBest')==str(sa['score']),'the picker shows your best sing-along score')
        # once you add a song of your own, the shelf moves under its chip
        await pg.evaluate("localStorage.setItem('belt.ytSongs',JSON.stringify([{id:'karaoke0003',name:'My Song',artist:'Me',kara:true,dur:40}]))")
        await pg.reload();await pg.click('#go');await pg.wait_for_timeout(1500)
        names=await pg.evaluate("[...document.querySelectorAll('#drum .wi b')].map(b=>b.textContent)")
        c.ok(names==['My Song'],f'your songs are the list now {names}')
        c.ok('Starter songs' in await pg.inner_text('#chips'),'and the starter songs have their own chip')
        await pg.click('#chips [data-f=Starter]');await pg.wait_for_timeout(400)
        names=await pg.evaluate("[...document.querySelectorAll('#drum .wi b')].map(b=>b.textContent)")
        c.ok(names==['Espresso','Mr. Brightside'],f'still there under Starter songs {names}')
        p2=await b.new_page();await p2.goto(BASE+'/');await p2.wait_for_timeout(1500)
        c.ok(await p2.evaluate("window.__events.filter(e=>e.name==='visit').length")==1,'a new visit is counted once')
        await p2.reload();await p2.wait_for_timeout(1200)
        c.ok(await p2.evaluate("window.__events.filter(e=>e.name==='visit').length")==0,'and not again on a reload in the same tab')
        await p2.close()
        # a shared link opens that song
        await pg.goto(BASE+'/?v=karaoke0002');await pg.wait_for_timeout(2500)
        c.ok(await pg.evaluate("document.querySelector('.screen.on').id")=='pick' and 'v=' not in pg.url,'a shared link opens Belt on that song')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
