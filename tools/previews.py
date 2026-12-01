"""Link previews for letsbelt.com: renders the Open Graph images (1200x630 JPEGs, in the brand font) and writes a
tiny static page for each starter song, so a shared link shows the song (and "Can you beat my score?") in Messages,
WhatsApp, Instagram DMs, Slack and X. Run it again whenever the starter shelf changes:

    python3 tools/previews.py

  og.jpg                      the site preview (letsbelt.com)
  s/<song>/index.html, og.jpg a song: "Sing Espresso by Sabrina Carpenter on Belt"
  s/<song>/beat/…             the same song as a challenge: "Can you beat my score?"

The pages send people straight on to the song in Belt. Image addresses carry a short hash of the picture, so
when a picture changes, apps fetch the new one instead of a cached copy.
"""
import asyncio,base64,hashlib,html,os,re,sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0,os.path.join(ROOT,'tests'))
from common import serve,async_playwright,CHROME,BASE
SITE='https://letsbelt.com'
MAX=300_000  # WhatsApp skips preview images much bigger than this

def shelf():
    src=open(os.path.join(ROOT,'js','youtube.js'),encoding='utf-8').read()
    block=src[src.index('const SHELF_FALLBACK=['):src.index('];',src.index('const SHELF_FALLBACK=['))]
    return [dict(title=t,artist=a,id=y) for t,a,y in re.findall(r"title:'([^']*)',artist:'([^']*)',youtube_id:'([^']*)'",block)]

def page(*,url,title,desc,img,alt,go):
    e=lambda s:html.escape(s,quote=True)
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Belt">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(url)}">
<meta property="og:image" content="{e(img)}">
<meta property="og:image:secure_url" content="{e(img)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{e(img)}">
<meta name="twitter:image:alt" content="{e(alt)}">
<meta name="theme-color" content="#1d1631">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="canonical" href="{e(url)}">
<meta http-equiv="refresh" content="0; url={e(go)}">
<script>location.replace({go!r}+location.hash)</script>
<style>body{{margin:0;min-height:100vh;display:grid;place-items:center;background:#1d1631;color:#fbf9ff;font:700 18px system-ui,sans-serif}}a{{color:#ffd27a}}</style>
</head><body><a href="{e(go)}">Open {e(title)} on Belt</a></body></html>
"""

async def render(pg,js):
    d=await pg.evaluate(f"(async()=>{{const m=await import('/js/preview.js');const b=await {js};const r=new FileReader();r.readAsDataURL(b);await new Promise(x=>r.onload=x);return r.result}})()")
    return base64.b64decode(d.split(',')[1])

def save(path,data):
    os.makedirs(os.path.dirname(path),exist_ok=True)
    with open(path,'wb') as f:f.write(data)
    assert len(data)<MAX,f'{path} is {len(data)} bytes; WhatsApp needs it under {MAX}'
    return hashlib.sha1(data).hexdigest()[:8]

async def main(only=None):
    srv=serve();songs=shelf();made=[]
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME)
        pg=await b.new_page(viewport={'width':1200,'height':630},device_scale_factor=1)
        await pg.route('https://fonts.googleapis.com/**',lambda r:r.abort());await pg.route('https://cdn.jsdelivr.net/**',lambda r:r.abort())
        await pg.goto(BASE+'/');await pg.evaluate("localStorage.clear()");await pg.reload();await pg.wait_for_timeout(600)
        await pg.add_style_tag(content="@font-face{font-family:'Bricolage Grotesque';src:url('/tools/fonts/BricolageGrotesque.ttf') format('truetype');font-weight:200 800;font-stretch:75% 100%}")
        await pg.evaluate("document.fonts.load('800 100px \"Bricolage Grotesque\"')")
        h=save(os.path.join(ROOT,'og.jpg'),await render(pg,"m.drawSite()"));made.append(('og.jpg',h))
        for s in songs:
            slug=await pg.evaluate("t=>import('/js/util.js').then(m=>m.songSlug(t))",s['title'])
            if only and slug not in only:continue
            for beat in (False,True):
                d=os.path.join(ROOT,'s',slug,*(['beat'] if beat else []))
                js=f"m.drawSong({{title:{s['title']!r},artist:{s['artist']!r},id:{s['id']!r},challenge:{'true' if beat else 'false'}}})"
                h=save(os.path.join(d,'og.jpg'),await render(pg,js))
                rel='s/'+slug+('/beat' if beat else '')
                title=f"Can you beat my score on {s['title']}?" if beat else f"Sing {s['title']} by {s['artist']} on Belt"
                desc=f"Sing {s['title']} by {s['artist']} on Belt and see what you score. Karaoke anywhere, right in your browser."
                alt=(f"Can you beat my score? {s['title']} by {s['artist']} on Belt" if beat else f"{s['title']} by {s['artist']} on Belt")
                with open(os.path.join(d,'index.html'),'w',encoding='utf-8') as f:
                    f.write(page(url=f"{SITE}/{rel}/",title=title,desc=desc,img=f"{SITE}/{rel}/og.jpg?v={h}",alt=alt,go=f"/?v={s['id']}&from={'beat' if beat else 'song'}"))
                made.append((rel,h))
        await b.close()
    if srv:srv.terminate()
    # the site's own page points at the new site picture
    ix=os.path.join(ROOT,'index.html');t=open(ix,encoding='utf-8').read()
    t=re.sub(r'(<meta property="og:image" content=")[^"]*(")',lambda m:m.group(1)+f'{SITE}/og.jpg?v={made[0][1]}'+m.group(2),t)
    t=re.sub(r'(<meta name="twitter:image" content=")[^"]*(")',lambda m:m.group(1)+f'{SITE}/og.jpg?v={made[0][1]}'+m.group(2),t)
    open(ix,'w',encoding='utf-8').write(t)
    for r,h in made:print(f'  {r:44s} {h}')
if __name__=='__main__':asyncio.run(main(set(sys.argv[1:]) or None))
