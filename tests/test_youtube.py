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

def thumb_jpg():
    """A stand-in video thumbnail: a warm stage shot, so the lit stage can be seen in screenshots."""
    from PIL import Image, ImageDraw, ImageFilter
    path=os.path.join(FIX,'thumb.jpg')
    if os.path.exists(path):return path
    im=Image.new('RGB',(480,360),(40,16,60));d=ImageDraw.Draw(im)
    for (x,y,r,c) in [(110,120,140,(255,93,143)),(360,110,150,(76,201,240)),(240,300,170,(255,176,32))]:d.ellipse([x-r,y-r,x+r,y+r],fill=c)
    im.filter(ImageFilter.GaussianBlur(30)).save(path,quality=85);return path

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
        await pg.route('https://www.youtube.com/**',lambda r:r.abort())
        lrc={'trackName':'Test Song','artistName':'Test Artist','duration':40,'instrumental':False,
             'syncedLyrics':'[00:01.00]First line of the song\n[00:04.00]Second line comes next\n[00:07.00]Third line is here\n[00:10.00]Fourth line to sing\n[00:13.00]Fifth line and done',
             'plainLyrics':'First line of the song\nSecond line comes next\nThird line is here\nFourth line to sing\nFifth line and done'}
        await pg.route('https://lrclib.net/api/search**',lambda r:r.fulfill(status=200,content_type='application/json',body=json.dumps([lrc])))
        thumb=thumb_jpg();await pg.route('https://i.ytimg.com/**',lambda r:r.fulfill(path=thumb,content_type='image/jpeg'))
        await fresh(pg,prefs={'testNoVideo':'1'})

        # reading links
        ids=await pg.evaluate("""['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42','https://youtu.be/dQw4w9WgXcQ?si=abc','youtube.com/shorts/dQw4w9WgXcQ',
          'https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ','https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=x','Check this out! https://youtu.be/dQw4w9WgXcQ',
          'dQw4w9WgXcQ','https://vimeo.com/123','hello'].map(belt.yt.videoId)""")
        c.ok(ids[:7]==['dQw4w9WgXcQ']*7 and ids[7] is None and ids[8] is None,f'reads every kind of YouTube link {ids}')
        t=await pg.evaluate("[belt.yt.readTitle('Rick Astley - Never Gonna Give You Up (Karaoke Version)','Sing King'),belt.yt.readTitle('Never Gonna Give You Up (Official Music Video)','RickAstleyVEVO'),belt.yt.readTitle('Adele - Hello [HD] | Lyrics','Some Channel')]")
        c.ok(t[0]=={'name':'Never Gonna Give You Up','artist':'Rick Astley','kara':True},f'karaoke title read {t[0]}')
        c.ok(t[1]['name']=='Never Gonna Give You Up' and t[1]['artist']=='Rick Astley' and not t[1]['kara'],f'official video read {t[1]}')
        c.ok(t[2]['name']=='Hello' and t[2]['artist']=='Adele',f'title clutter removed {t[2]}')
        u=await pg.evaluate("[belt.yt.readTitle('Tenacious D- Tribute','Uploader Of Good Music'),belt.yt.readTitle('Tribute','Uploader Of Good Music'),belt.yt.readTitle('Tribute (Official Video)','TenaciousDVEVO')]")
        c.ok(u[0]['name']=='Tribute' and u[0]['artist']=='Tenacious D',f'a dash with no space before it still splits artist and song {u[0]}')
        c.ok(u[1]['name']=='Tribute' and u[1]['artist']=='',f'an uploader isn’t taken for the artist {u[1]}')
        c.ok(u[2]['artist']=='Tenacious D',f'a channel that says Official, or is named in the title, is the artist {u[2]}')
        # song names, cleaned the same way for uploads and links
        cases=[['Gene Chandler - Rainbow 65 (Full Version)','Gene Chandler','Rainbow 65'],['Bohemian Rhapsody (Remastered 2011) [Official Video]','Queen','Bohemian Rhapsody'],
          ['Hotel California (Live on MTV, 1994)','Eagles','Hotel California (Live on MTV, 1994)'],['Shallow ft. Bradley Cooper','Lady Gaga','Shallow (feat. Bradley Cooper)'],
          ['Lana Del Rey - Video Games','Lana Del Rey','Video Games'],['Old Town Road (feat. Billy Ray Cyrus) [Remix]','Lil Nas X','Old Town Road (feat. Billy Ray Cyrus) [Remix]'],
          ["(I Can't Get No) Satisfaction - Mono Version",'The Rolling Stones',"(I Can't Get No) Satisfaction"],["All Too Well (10 Minute Version) (Taylor's Version) (From The Vault)",'Taylor Swift',"All Too Well (10 Minute Version) (Taylor's Version)"],
          ['Layla - Live at the Royal Albert Hall','Eric Clapton','Layla - Live at the Royal Albert Hall'],['Mr. Brightside (Radio Edit)','The Killers','Mr. Brightside']]
        got=await pg.evaluate("cs=>import('/js/titles.js').then(m=>cs.map(([r,a])=>m.songTitle(r,a)))",cases)
        c.ok(got==[w for _,_,w in cases],f'song names keep just the song, plus live, featured artists and versions that matter {[g for g,(_,_,w) in zip(got,cases) if g!=w]}')
        g2=await pg.evaluate("belt.yt.readTitle('Tribute (Official Video)','TenaciousDVEVO')")
        c.ok(g2=={'name':'Tribute','artist':'Tenacious D','kara':False},f'a channel name run together reads as the artist {g2}')
        g=await pg.evaluate("belt.yt.readTitle('Gene Chandler - Rainbow 65 (Full Version)','GeneChandlerVEVO')")
        tc=[['Tenacious D- Tribute','TenaciousDVEVO','Tribute','Tenacious D'],['Shaggy - Angel (Official Music Video) ft. Rayvon','ShaggyVEVO','Angel (feat. Rayvon)','Shaggy'],
            ['Shaggy feat. Rayvon - Angel','Shaggy','Angel (feat. Rayvon)','Shaggy'],['Shaggy - Angel(','Shaggy','Angel','Shaggy'],['Shaggy - Angel (Official Music Video','Shaggy','Angel','Shaggy'],
            ['Angel (Official Video) [ft. Rayvon]','ShaggyVEVO','Angel (feat. Rayvon)','Shaggy'],['Ne-Yo - So Sick (Official Music Video)','NeYoVEVO','So Sick','Ne-Yo'],['Song Name -','Artist','Song Name','']]
        got=await pg.evaluate("cs=>cs.map(([t,a])=>{const r=belt.yt.readTitle(t,a);return [r.name,r.artist]})",tc)
        miss=[f'{t!r} → {g}' for (t,a,n,ar),g in zip(tc,got) if g!=[n,ar]]
        c.ok(not miss,'loose dashes, unclosed brackets and featured artists come out clean: '+('; '.join(miss) or 'Tribute / Tenacious D, Angel (feat. Rayvon) / Shaggy'))
        w=await pg.evaluate("""async()=>{const {findWords}=await import('/js/youtube.js');const real=window.fetch;
          window.fetch=async u=>{u=String(u);const only=/track_name=Tribute$/.test(u);
            const body=only?[{trackName:'Tribute',artistName:'Some Cover Band',duration:200,plainLyrics:'wrong band'},{trackName:'Tribute',artistName:'Tenacious D',duration:248,plainLyrics:'This is the greatest\\nand best song'}]:[];
            return new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});};
          try{return await findWords({name:'Tribute',artist:'TenaciousD',dur:290});}finally{window.fetch=real;}}""")
        c.ok(w and w['lines'][0]['text']=='This is the greatest' and not w['timed'],f"when the artist search finds nothing, the title alone finds the right band's words {w and w['lines'][:1]}")
        c.ok(g['name']=='Rainbow 65' and g['artist']=='Gene Chandler',f'a YouTube title with the artist and Full Version reads as the song {g}')

        await pg.click('.tab[data-tab=songs]');await pg.wait_for_timeout(600)
        c.ok('YouTube' in await pg.get_attribute('#q','placeholder'),'the song search invites a YouTube link')
        await pg.fill('#q','bohemian');await pg.wait_for_timeout(400)
        c.ok(await pg.evaluate("![...document.querySelectorAll('#drum .wi b')].some(b=>/YouTube|Find/.test(b.textContent))"),'the song wheel only holds songs')
        await pg.fill('#q','');await pg.wait_for_timeout(300)
        await pg.click('#ownBtn');await pg.wait_for_timeout(350);await shot(pg,'add_sheet')
        await pg.click('#addYT');await pg.wait_for_timeout(400)
        c.ok(await pg.is_visible('#addUrl') and await pg.get_attribute('#addYT','aria-pressed')=='true','From YouTube opens a paste box right in the sheet')
        await pg.wait_for_timeout(400);c.ok(await pg.evaluate("document.activeElement.id")!='addUrl','no keyboard pops up on its own')
        await pg.context.grant_permissions(['clipboard-read','clipboard-write'])
        await pg.evaluate("navigator.clipboard.writeText('https://youtu.be/karaoke0001?si=abc')")
        await pg.click('#addPaste');await pg.wait_for_selector('#addGo:not([disabled])',timeout=8000)
        c.ok(await pg.input_value('#addUrl')=='https://youtu.be/karaoke0001?si=abc' and await pg.evaluate("document.activeElement.id")!='addUrl','Paste puts the copied link in and checks it, still no keyboard')
        await pg.fill('#addUrl','');await pg.wait_for_timeout(300)
        await pg.evaluate("window._reads=0;navigator.clipboard.readText=()=>{window._reads++;return Promise.reject(new Error('blocked'))};0")
        await pg.click('#addPaste');await pg.wait_for_timeout(300)
        c.ok(await pg.evaluate("document.activeElement.id")=='addUrl' and 'Paste' in await pg.inner_text('#addMsg'),'a browser that blocks the clipboard (Opera on Android): Paste opens the box and says how to paste')
        await pg.evaluate("document.activeElement.blur()");await pg.click('#addPaste');await pg.wait_for_timeout(300)
        c.ok(await pg.evaluate("window._reads")==1 and await pg.evaluate("document.activeElement.id")=='addUrl','next time it goes straight to the box, no failed try first')
        await pg.evaluate("localStorage.removeItem('belt.noClip');document.activeElement.blur()")
        await pg.fill('#addUrl','not a link');await pg.wait_for_timeout(500)
        c.ok('doesn’t look like a YouTube link' in await pg.inner_text('#addMsg'),'a wrong link says how to copy one')
        await pg.fill('#addUrl','https://youtu.be/blockedvid1');await pg.wait_for_function("document.getElementById('addMsg').textContent.includes('outside YouTube')",timeout=6000)
        c.ok(await pg.is_disabled('#addGo'),'a video that can’t play here can’t be sung, and says why')
        await pg.fill('#addUrl','https://www.youtube.com/watch?v=original001');await pg.wait_for_function("document.getElementById('addTag').textContent==='Singer included'",timeout=6000)
        c.ok('sing along with you' in await pg.inner_text('#addMsg'),'an original video can be sung, with a nudge toward karaoke')
        await pg.fill('#addUrl','https://www.youtube.com/watch?v=karaoke0001&t=3');await pg.wait_for_function("document.getElementById('addTag').textContent==='Karaoke version'",timeout=6000)
        c.ok(await pg.inner_text('#addGo')=='Sing Test Song' and await pg.inner_text('#addName')=='Test Song','a karaoke link is ready to sing');await shot(pg,'add_yt')
        await pg.click('#addGo');await pg.wait_for_selector('#yt.on',timeout=6000)
        await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=6000)
        c.ok(await pg.evaluate("document.getElementById('yt').dataset.mode")=='sing','the stage is up and the video plays')
        await pg.wait_for_selector('#ytWords:not([hidden])',timeout=6000)
        c.ok(await pg.evaluate("document.getElementById('ytWordsBody').classList.contains('timed')"),'Belt finds timed words for the song and shows them, even on a karaoke video')
        await pg.click('#ytWordsBtn');await pg.wait_for_timeout(200)
        c.ok(await pg.is_hidden('#ytWordsBody') and await pg.inner_text('#ytWordsBtn')=='Show lyrics','the lyrics can be hidden, and the button stays where it was')
        await pg.click('#ytWordsBtn');await pg.wait_for_timeout(200)
        c.ok(await pg.is_visible('#ytWordsBody') and await pg.inner_text('#ytWordsBtn')=='Hide lyrics','and brought back')
        await pg.click('#ytHideVid');await pg.wait_for_timeout(300)
        h=await pg.evaluate("document.getElementById('ytFrame').getBoundingClientRect().height")
        c.ok(h<2 and await pg.is_visible('#ytPlayPause') and await pg.evaluate("belt.yt.session.playing"),f'the video can be hidden and keeps playing, with a Play/Pause button in its place ({h})')
        await shot(pg,'yt_novideo')
        await pg.click('#ytPlayPause');await pg.wait_for_timeout(300);c.ok(not await pg.evaluate("belt.yt.session.playing"),'Pause works with the video hidden')
        await pg.click('#ytPlayPause');await pg.wait_for_timeout(300);c.ok(await pg.evaluate("belt.yt.session.playing"),'and Play')
        await pg.click('#ytHideVid');await pg.wait_for_timeout(300)
        c.ok(await pg.evaluate("document.getElementById('ytFrame').getBoundingClientRect().height")>100,'Show video brings it back')
        await pg.wait_for_timeout(6000);await shot(pg,'yt_sing')
        now=await pg.evaluate("(document.querySelector('#ytWordsBody p.now')||{}).textContent")
        c.ok(now in ('Third line is here','Fourth line to sing'),f'the line being sung lights up ({now})')
        await pg.click('#ytBig');await pg.wait_for_timeout(300);await shot(pg,'yt_big')
        r=await pg.evaluate("(()=>{const b=document.getElementById('ytFrame').getBoundingClientRect();return [b.width,b.height]})()")
        c.ok(await pg.evaluate("document.getElementById('yt').classList.contains('big')") and r[1]>600,f'Bigger video turns the video sideways to fill the screen {r}')
        await pg.click('#ytSmall');await pg.wait_for_timeout(300)
        c.ok(not await pg.evaluate("document.getElementById('yt').classList.contains('big')"),'and back to normal size')
        hint=await pg.inner_text('#ytHint');c.ok(hint=='Sing along!' or hint.startswith('Hold it') or 'yet' in hint or 'high' in hint,f'plain words for what’s happening, no note names ({hint})')
        c.ok((await pg.text_content('#ytSungT'))!='0:00' and (await pg.text_content('#ytLongest'))!='–',f"live counters: longest note {await pg.text_content('#ytLongest')}, time singing {await pg.text_content('#ytSungT')}")
        c.ok(await pg.evaluate("belt.run&&belt.run.chunks.length>20"),'your voice records while the video plays')
        c.ok(await pg.evaluate("belt.run.trail.some(p=>p.m!=null)"),'your voice draws its line')
        await pg.evaluate("belt.yt.session.p.pauseVideo()");await pg.wait_for_timeout(300)
        n=await pg.evaluate("belt.run.chunks.length");c.ok('Paused' in await pg.inner_text('#ytHint'),'pausing the video pauses Belt')
        await pg.wait_for_timeout(800);c.ok(await pg.evaluate(f"belt.run.chunks.length<={n+1}"),'nothing records while paused')
        await pg.evaluate("belt.yt.session.p.playVideo()");await pg.wait_for_timeout(3000)
        segs=await pg.evaluate("belt.yt.session.segs.map(s=>s.offs.length)");c.ok(len(segs)>=3 and all(x>3 for x in segs),f'each stretch of playing keeps its own clock {segs}')

        await pg.click('#ytDone');await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'",timeout=30000);await pg.wait_for_timeout(700)
        await shot(pg,'yt_done')
        v=await pg.inner_text('#ytVerdict');h=await pg.evaluate("belt.yt.session.take.h")
        c.ok(v and v!='That was a quiet one' and h['sung']>2,f"the crowd reacts ({v}, {h['sung']:.1f}s sung)")
        c.ok((await pg.inner_text('#ytHigh'))!='–' and (await pg.inner_text('#ytTime'))!='–',f"highlights filled ({await pg.inner_text('#ytHigh')}, {await pg.inner_text('#ytHeld')}, {await pg.inner_text('#ytTime')})")
        co=await pg.evaluate("belt.yt.session.take.coach")
        c.ok(co and co['frames']>300 and co['tracker'] in ('swiftf0','yin'),f"the pitch worker's frames score the take ({co})")
        tk=await pg.evaluate("(()=>{const t=belt.yt.session.take;return {first:t.first,last:t.last,len:t.voice.length/48000}})()")
        c.ok(0<=tk['first']<3 and 10<tk['last']<20,f"your voice sits on the video's timeline ({tk['first']:.2f}s to {tk['last']:.2f}s)")
        await pg.wait_for_timeout(800)
        local=await pg.evaluate("JSON.parse(localStorage.getItem('belt.perfs')||'[]')")
        c.ok(any(r['song_id']=='yt:karaoke0001' and r['score'] is None and r['mode']=='youtube' and r['high_midi'] for r in local),'stats are kept, with no score and no audio')
        await pg.wait_for_selector('#unlock.on',timeout=9000)
        c.ok(await pg.evaluate("document.getElementById('unlock').classList.contains('on')"),'a first YouTube song earns its pin right on the stage, after the results moment')
        while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"):await pg.click('#uOk');await pg.wait_for_timeout(250)
        await pg.evaluate("document.getElementById('ytTakeSec').open=true");await pg.click('#ytPlay');await pg.wait_for_timeout(1200)
        c.ok(await pg.evaluate("belt.yt.session.playing"),'replay plays the video with your take')
        vol=await pg.evaluate("window.__players.at(-1).vol");await pg.fill('#ytBal','90');await pg.dispatch_event('#ytBal','input')
        c.ok(await pg.evaluate(f"window.__players.at(-1).vol<{vol}"),'the mix turns the video down for more you')
        await pg.click('#ytPlay');await pg.wait_for_timeout(300);c.ok(not await pg.evaluate("belt.yt.session.playing"),'and pauses')
        await pg.click('#ytAgain');await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=6000);await pg.wait_for_timeout(5000)
        await pg.click('#ytQuit');await pg.wait_for_timeout(400)
        c.ok(await pg.is_visible('#ytLeave') and not await pg.evaluate("belt.yt.session.playing"),'leaving early pauses and asks, in the middle of the screen');await shot(pg,'yt_leave')
        await pg.click('#ytStay');await pg.wait_for_timeout(400)
        c.ok(not await pg.is_visible('#ytLeave') and await pg.evaluate("belt.yt.session.playing"),'Keep singing carries on')
        await pg.click('#ytQuit');await pg.wait_for_timeout(300);await pg.click('#ytFinishNow')
        await pg.wait_for_function("document.getElementById('yt').dataset.mode==='done'",timeout=30000)
        c.ok((await pg.inner_text('#ytVerdict'))!='' and (await pg.inner_text('#ytTime'))!='–','Finish and see how I did shows your highlights for what you sang')
        while await pg.evaluate("document.getElementById('unlock').classList.contains('on')"):await pg.click('#uOk');await pg.wait_for_timeout(250)
        await pg.click('#ytAgain');await pg.wait_for_function("belt.yt.session&&belt.yt.session.playing",timeout=6000);await pg.wait_for_timeout(3000)
        await pg.click('#ytQuit');await pg.wait_for_timeout(300);await pg.click('#ytGoAway');await pg.wait_for_timeout(500)
        c.ok(await pg.evaluate("document.querySelector('.screen.on').id")=='pick','Leave without saving goes back to the picker')
        c.ok(await pg.evaluate("!belt.run"),'the stage is cleared')
        await pg.click('#chips [data-f=YouTube]');await pg.wait_for_timeout(400)
        names=await pg.evaluate("[...document.querySelectorAll('#drum .wi b')].map(b=>b.textContent)")
        c.ok(names==['Test Song'],f'the YouTube chip keeps songs you’ve sung, ready to sing again {names}')
        c.ok('Ready to sing (18)' in await pg.inner_text('#chips'),'they count as ready to sing, with the 12 starter songs and the 5 test songs')
        pins=await pg.evaluate("import('/js/badges.js').then(m=>m.pinState([{song_id:'yt:abc',song_title:'Happy Birthday',cover:.08,singalong:40,created_at:new Date().toISOString()}],[]).filter(p=>p.earned).map(p=>p.id))")
        c.ok('open_mic' in pins and 'make_a_wish' in pins,f'a first song always earns Open mic, even a short sing-along on YouTube {pins}')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:3]));await b.close()
    if srv:srv.terminate()
    c.done()

if __name__=="__main__":asyncio.run(main())
