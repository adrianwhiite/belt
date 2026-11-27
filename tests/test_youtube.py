"""Sing from YouTube: paste a link, check it plays, sing over it, see your highlights, replay. YouTube's player is a stand-in."""
import asyncio, json, os
from common import *
import make_fixtures

# A stand-in for YouTube's IFrame player: same calls, a clock that moves in quarter-second steps like the real one.
FAKE_YT = """
window.YT={Player:class{
  constructor(el,o){this.o=o;this.id=o.videoId;this.state=-1;this.t=0;this.t0=null;this.vol=100;
    const f=document.createElement('div');f.className='fakeyt';f.style.cssText='position:absolute;inset:0;background:#241a3d;color:#fff;display:grid;place-items:center;font:700 15px system-ui';
    f.textContent='YouTube video '+o.videoId;el.replaceWith(f);this.el=f;(window.__players=window.__players||[]).push(this);
    setTimeout(()=>{o.events.onReady&&o.events.onReady({target:this});},40);}
  _set(s){this.state=s;this.o.events.onStateChange&&this.o.events.onStateChange({data:s,target:this});}
  playVideo(){if(this.id==='blockedvid1'){setTimeout(()=>this.o.events.onError({data:150}),20);return;}if(this.state===1)return;this.t0=performance.now()-this.t*1000;this._set(1);}
  pauseVideo(){if(this.state!==1)return;this.t=(performance.now()-this.t0)/1000;this.t0=null;this._set(2);}
  seekTo(s){this.t=s;if(this.t0!=null)this.t0=performance.now()-s*1000;}
  getCurrentTime(){const raw=this.t0!=null?(performance.now()-this.t0)/1000:this.t;return Math.floor(raw*4)/4;}
  getDuration(){return 40}
  getVideoData(){const k=this.id==='karaoke0001';return {title:k?'Test Artist - Test Song (Karaoke Version)':'Test Artist - Test Song (Official Video)',author:k?'Sing King':'TestArtistVEVO',video_id:this.id};}
  mute(){} unMute(){} setVolume(v){this.vol=v} destroy(){this.el.remove();}
}};
"""

def singer_wav():
    """A voice-like tone that moves between notes, held long enough to count, for the fake mic."""
    import math, struct, wave
    path=os.path.join(FIX,'sing.wav')
    if os.path.exists(path):return path
    sr=48000;notes=[57,59,60,62,64,62,60,59];out=[]
    for k,m in enumerate(notes*2):
        f=440*2**((m-69)/12);n=int(sr*.75)
        ph=0.0
        for i in range(n):
            t=i/sr;ph+=2*math.pi*f*(1+.004*math.sin(2*math.pi*5.5*t))/sr;env=min(1,i/2000,(n-i)/2000)
            out.append(env*.35*sum(math.sin(h*ph)/h for h in (1,2,3)))
        out+= [0.0]*int(sr*.12)
    with wave.open(path,'wb') as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(b''.join(struct.pack('<h',int(max(-1,min(1,x))*32767)) for x in out))
    return path

async def main():
    make_fixtures.main();c=Check('youtube');srv=serve()
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME,args=['--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+singer_wav()])
        pg=await page(b);await pg.add_init_script(FAKE_YT)
        await pg.route('https://www.youtube.com/**',lambda r:r.abort());await pg.route('https://i.ytimg.com/**',lambda r:r.abort())
        await fresh(pg,prefs={'video':'0'})

        # reading links
        ids=await pg.evaluate("""['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42','https://youtu.be/dQw4w9WgXcQ?si=abc','youtube.com/shorts/dQw4w9WgXcQ',
          'https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ','https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x','Check this out! https://youtu.be/dQw4w9WgXcQ',
          'dQw4w9WgXcQ','https://vimeo.com/123','hello'].map(belt.yt.videoId)""")
        c.ok(ids[:7]==['dQw4w9WgXcQ']*7 and ids[7] is None and ids[8] is None,f'reads every kind of YouTube link {ids}')
        t=await pg.evaluate("[belt.yt.readTitle('Rick Astley - Never Gonna Give You Up (Karaoke Version)','Sing King'),belt.yt.readTitle('Never Gonna Give You Up (Official Music Video)','RickAstleyVEVO'),belt.yt.readTitle('Adele - Hello [HD] | Lyrics','Some Channel')]")
        c.ok(t[0]=={'name':'Never Gonna Give You Up','artist':'Rick Astley','kara':True},f'karaoke title read {t[0]}')
        c.ok(t[1]['name']=='Never Gonna Give You Up' and t[1]['artist']=='RickAstley' and not t[1]['kara'],f'official video read {t[1]}')
        c.ok(t[2]['name']=='Hello' and t[2]['artist']=='Adele',f'title clutter removed {t[2]}')

        await pg.click('#go');await pg.wait_for_timeout(600)
        c.ok(await pg.is_visible('#ytBtn'),'picker offers Sing from YouTube')
        await pg.click('#ytBtn');await pg.wait_for_timeout(400)
        c.ok(await pg.evaluate("document.getElementById('ytSheet').classList.contains('on')"),'the link sheet opens')
        await pg.fill('#ytUrl','not a link');await pg.wait_for_timeout(500)
        c.ok('doesn’t look like a YouTube link' in await pg.inner_text('#ytMsg'),'a wrong link says how to copy one')
        await pg.fill('#ytUrl','https://youtu.be/blockedvid1');await pg.wait_for_function("document.getElementById('ytMsg').textContent.includes('outside YouTube')",timeout=6000)
        c.ok(await pg.is_disabled('#ytGo'),'a video that can’t play here can’t be picked');await shot(pg,'yt_sheet_blocked')
        await pg.fill('#ytUrl','https://www.youtube.com/watch?v=original001');await pg.wait_for_selector('#ytGo:not([disabled])',timeout=6000)
        c.ok('has the singer in it' in await pg.inner_text('#ytMsg'),'an original video suggests a karaoke version')
        await pg.fill('#ytUrl','https://www.youtube.com/watch?v=karaoke0001&t=3');await pg.wait_for_function("document.getElementById('ytMsg').textContent.includes('your voice leads')&&!document.getElementById('ytGo').disabled",timeout=6000)
        c.ok(await pg.inner_text('#ytName')=='Test Song','a karaoke version is welcomed, with the song’s name');await shot(pg,'yt_sheet')

        await pg.click('#ytGo');await pg.wait_for_selector('#yt.on',timeout=6000)
        await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=6000)
        c.ok(await pg.evaluate("document.getElementById('yt').dataset.mode")=='sing','the stage is up and the video plays')
        await pg.wait_for_timeout(6000);await shot(pg,'yt_sing')
        c.ok(len(await pg.inner_text('#ytHint'))>0,'beside your Belter: the note you’re on, or that Belt is listening')
        c.ok(await pg.evaluate("belt.run&&belt.run.chunks.length>20"),'your voice records while the video plays')
        c.ok(await pg.evaluate("belt.run.trail.some(p=>p.m!=null)"),'your voice draws its line')
        await pg.evaluate("belt.yt.session.p.pauseVideo()");await pg.wait_for_timeout(300)
        n=await pg.evaluate("belt.run.chunks.length");c.ok('Paused' in await pg.inner_text('#ytHint'),'pausing the video pauses Belt')
        await pg.wait_for_timeout(800);c.ok(await pg.evaluate(f"belt.run.chunks.length<={n+1}"),'nothing records while paused')
        await pg.evaluate("belt.yt.session.p.playVideo()");await pg.wait_for_timeout(3000)
        segs=await pg.evaluate("belt.yt.session.segs.map(s=>s.offs.length)");c.ok(len(segs)==2 and all(x>3 for x in segs),f'each stretch of playing keeps its own clock {segs}')

        await pg.click('#ytDone');await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'",timeout=30000);await pg.wait_for_timeout(700)
        await shot(pg,'yt_done')
        v=await pg.inner_text('#ytVerdict');h=await pg.evaluate("belt.yt.session.take.h")
        c.ok(v and v!='We couldn’t hear you' and h['sung']>2,f"the crowd reacts ({v}, {h['sung']:.1f}s sung)")
        c.ok((await pg.inner_text('#ytHigh'))!='–' and (await pg.inner_text('#ytTime'))!='–',f"highlights filled ({await pg.inner_text('#ytHigh')}, {await pg.inner_text('#ytHeld')}, {await pg.inner_text('#ytTime')})")
        tk=await pg.evaluate("(()=>{const t=belt.yt.session.take;return {first:t.first,last:t.last,len:t.voice.length/48000}})()")
        c.ok(0<=tk['first']<3 and 8<tk['last']<14,f"your voice sits on the video's timeline ({tk['first']:.2f}s to {tk['last']:.2f}s)")
        await pg.wait_for_timeout(800)
        local=await pg.evaluate("JSON.parse(localStorage.getItem('belt.perfs')||'[]')")
        c.ok(any(r['song_id']=='yt:karaoke0001' and r['score'] is None and r['mode']=='youtube' and r['high_midi'] for r in local),'stats are kept, with no score and no audio')
        await pg.wait_for_timeout(1800)
        c.ok(await pg.evaluate("document.getElementById('unlock').classList.contains('on')"),'a first YouTube song earns its pin right on the stage')
        while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"):await pg.click('#uOk');await pg.wait_for_timeout(250)
        await pg.click('#ytPlay');await pg.wait_for_timeout(1200)
        c.ok(await pg.evaluate("belt.yt.session.playing"),'replay plays the video with your take')
        vol=await pg.evaluate("window.__players.at(-1).vol");await pg.fill('#ytBal','90');await pg.dispatch_event('#ytBal','input')
        c.ok(await pg.evaluate(f"window.__players.at(-1).vol<{vol}"),'the mix turns the video down for more you')
        await pg.click('#ytPlay');await pg.wait_for_timeout(300);c.ok(not await pg.evaluate("belt.yt.session.playing"),'and pauses')
        await pg.click('#ytNew');await pg.wait_for_timeout(500)
        c.ok(await pg.evaluate("document.querySelector('.screen.on').id")=='pick','New song goes back to the picker')
        c.ok(await pg.evaluate("!belt.run"),'the stage is cleared')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    c.done()

if __name__=="__main__":asyncio.run(main())
