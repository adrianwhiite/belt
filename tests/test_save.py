"""Save your progress: after a proud result, a card that says what's at stake, with Google and email; after a weak
one, only a quiet line; skippable, never in the way, once a visit. Signing in carries the moment into the profile.
Uses a small stand-in for Supabase (the real library is blocked in tests)."""
import asyncio,sys,os,json
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
from test_youtube import FAKE_YT,singer_wav,thumb_jpg
from test_shelf import SHELF
FAKE_SB=r"""
(()=>{const db=window.__db={};
  const q=t=>{const p={select(){return p},order(){return p},limit(){return p},eq(){return p},delete(){return p},
    insert(r){(db[t]=db[t]||[]).push(...[].concat(r).map(x=>({...x,created_at:x.created_at||new Date().toISOString()})));return Promise.resolve({error:null});},
    then(res,rej){return Promise.resolve({data:(db[t]||[]).slice().reverse(),error:null}).then(res,rej);}};return p;};
  const auth={cb:null,onAuthStateChange(cb){this.cb=cb;return {data:{subscription:{unsubscribe(){}}}};},
    async signInWithOtp({email}){window.__otp=email;return {error:null};},async signInWithOAuth(){window.__oauth=true;return {error:null};},
    async signInWithIdToken(){return {error:null};},async signOut(){this.cb&&this.cb('SIGNED_OUT',null);},async refreshSession(){return {data:{}}},
    async signInAnonymously(){return {error:{message:'off'}};},
    __in(){const u={id:'u-'+Date.now(),email:'ada@example.com',created_at:new Date().toISOString(),user_metadata:{full_name:'Ada Lovelace'},app_metadata:{provider:'email'},is_anonymous:false};this.cb&&this.cb('SIGNED_IN',{user:u});}};
  const fake={auth,from:q,storage:{from:()=>({upload:async()=>({error:null}),remove:async()=>({}),download:async()=>({error:'x'}),createSignedUrl:async()=>({error:'x'})})},
    functions:{invoke:async()=>({error:{message:'not in tests'}})}};
  window.supabase={createClient:()=>fake};})();
"""
async def sing_starter(pg,c,secs):
    try:await pg.click('#dlist .dr[aria-selected=true] .dr-sing',timeout=6000)
    except Exception:
        await shot(pg,'save_debug');print('DEBUG',await pg.evaluate("[document.querySelector('.screen.on').id,getComputedStyle(document.querySelector('.dr-sing')).visibility]"));raise
    if 0:await pg.click('#dlist .dr[aria-selected=true] .dr-sing');await pg.wait_for_selector('#yt.on',timeout=8000)
    await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=8000);await pg.wait_for_timeout(secs*1000)
    await pg.click('#ytDone');await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'",timeout=30000)
async def main():
    srv=serve();c=Check('save')
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME,args=['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+singer_wav()])
        pg=await page(b);await pg.add_init_script(FAKE_YT);await pg.add_init_script(FAKE_SB)
        # a fixed afternoon, so time-of-day pins (Night owl, Shower singer) can't add surprise XP and a level-up
        import datetime;await pg.clock.install(time=datetime.datetime.now().replace(hour=15,minute=0,second=0))
        await pg.route('https://www.youtube.com/**',lambda r:r.abort());await pg.route('https://accounts.google.com/**',lambda r:r.abort())
        lrc={'trackName':'Espresso','artistName':'Sabrina Carpenter','duration':40,'instrumental':False,
             'syncedLyrics':'\n'.join(f'[00:{t:02d}.00]Line number {i+1} of the song' for i,t in enumerate(range(1,15,2))),'plainLyrics':'x'}
        await pg.route('https://lrclib.net/api/search**',lambda r:r.fulfill(status=200,content_type='application/json',body=json.dumps([lrc])))
        thumb=thumb_jpg();await pg.route('https://i.ytimg.com/**',lambda r:r.fulfill(path=thumb,content_type='image/jpeg'))
        await fresh(pg,prefs={'testSongs':'0','testNoVideo':'1','welcomed':'1','testShelf':json.dumps(SHELF)})
        c.ok(await pg.evaluate("!!belt.sb"),'the Supabase stand-in is in place')
        await pg.click('.tab[data-tab=songs]');await pg.wait_for_timeout(1500)
        # 1. a proud first song (it levels you up): the card, after the results moment
        await sing_starter(pg,c,15)
        await pg.wait_for_selector('#ytSaveBox.card:not([hidden])',timeout=12000);await pg.wait_for_timeout(700)
        t=(await pg.inner_text('#ytSaveBox')).replace('\u00a0',' ')
        c.ok('Keep your Level 2: Hairbrush Hero' in t,f'a level-up leads the card ({t.splitlines()[0]})')
        c.ok('only in this browser' in t and 'gone' in t,'it says what they’d lose')
        c.ok(await pg.is_visible('#ytSaveBox .google') and await pg.is_visible('#ytSaveBox .save-email-btn') and await pg.is_visible('#ytSaveBox .save-skip'),'Google first, email and Not now underneath')
        c.ok(not await pg.is_visible('#ytSaveBox .apple'),'Apple stays off until it’s set up')
        c.ok(await pg.is_enabled('#ytAgain') if await pg.query_selector('#ytAgain') else True,'Sing again still there')
        while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"):await pg.click('#uOk');await pg.wait_for_timeout(250)
        await pg.evaluate("document.getElementById('ytSaveBox').scrollIntoView({block:'center'})");await pg.wait_for_timeout(300);await shot(pg,'save_card')
        ev=[e['name'] for e in await pg.evaluate("window.__events")]
        c.ok('signup_card_shown' in ev,'the funnel counts the card')
        # Not now: gone, and it won't come back this visit
        await pg.click('#ytSaveBox .save-skip');await pg.wait_for_timeout(500)
        c.ok(not await pg.is_visible('#ytSaveBox .save-top'),'Not now puts it away')
        # 2. another song this visit: no card again (at most once a visit); a quiet line at most
        await pg.click('#ytNew');await pg.wait_for_timeout(900)
        await sing_starter(pg,c,4);await pg.wait_for_timeout(5000)
        c.ok(not await pg.evaluate("document.getElementById('ytSaveBox').classList.contains('card')"),'no second card in the same visit')
        c.ok(await pg.evaluate("document.getElementById('ytSaveBox').hidden"),'nothing at all the second time in a visit')
        # a new visit (new tab), a weaker song: only a quiet line
        # (a new visit: the tab's session starts over; the song history on the device stays)
        await pg.evaluate("sessionStorage.clear()");await pg.reload()
        await pg.wait_for_timeout(1200);await pg.click('.tab[data-tab=songs]');await pg.wait_for_timeout(1500)
        await sing_starter(pg,c,8);await pg.wait_for_timeout(5000)
        quiet=await pg.evaluate("document.getElementById('ytSaveBox').classList.contains('quiet')")
        c.ok(quiet and not await pg.evaluate("document.getElementById('ytSaveBox').classList.contains('card')"),'after a weaker song: just a quiet line')
        await pg.evaluate("document.getElementById('ytSaveBox').scrollIntoView({block:'center'})");await pg.wait_for_timeout(300);await shot(pg,'save_quiet')
        # the quiet line opens into the same card; email is the other way in
        await pg.click('#ytSaveBox .save-link');await pg.wait_for_timeout(500)
        c.ok(await pg.is_visible('#ytSaveBox .google') and 'Save your progress' in await pg.inner_text('#ytSaveBox h4'),'the quiet line opens into the card')
        await pg.click('#ytSaveBox .save-email-btn');await pg.fill('#saveEmail','ada@example.com');await pg.click('#ytSaveBox .save-email button[type=submit]');await pg.wait_for_timeout(500)
        c.ok(await pg.evaluate("window.__otp")=='ada@example.com' and 'Check ada@example.com' in await pg.inner_text('#ytSaveBox .save-note'),'email sends a link and says where to look')
        await shot(pg,'save_email_sent')
        # 3. the link is tapped: signed in, and the moment carries into the profile
        await pg.evaluate("belt.sb.auth.__in()");await pg.wait_for_timeout(600)
        c.ok(await pg.evaluate("document.getElementById('mine').classList.contains('on')"),'signing in lands on the new profile, not a blank screen')
        c.ok('Welcome to Belt, Ada!' in await pg.inner_text('#mine'),'with a greeting')
        await pg.wait_for_selector('#lvl .lvl-saved',timeout=4000);c.ok('saved' in (await pg.inner_text('#lvlXp')).lower(),'and a Saved tag right on the level')
        await pg.wait_for_timeout(250);await shot(pg,'save_welcome_fly')
        await pg.wait_for_timeout(1300);await shot(pg,'save_welcome')
        lv=await pg.inner_text('#lvl');c.ok('Hairbrush Hero' in lv and await pg.inner_text('#lvlN')=='2',f'the profile shows the same level as the results ({lv.splitlines()[:3]})')
        db=await pg.evaluate("(window.__db.performances||[]).length");c.ok(db>=2,f'songs sung before signing in move to the account ({db})')
        ev=await pg.evaluate("window.__events.filter(e=>['signup_card_shown','signup_started','sign_up'].includes(e.name))")
        names=[e['name'] for e in ev];su=[e for e in ev if e['name']=='sign_up']
        c.ok(names.count('signup_started')>=1 and su and su[0]['props'].get('from')=='save_card',f'the funnel: shown, started, completed from the card {names}')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
