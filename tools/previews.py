"""Link previews for letsbelt.com: renders the Open Graph images (1200x630 JPEGs, in the brand font) and writes a
tiny static page for each starter song, so a shared link shows the song (and "Can you beat my score?") in Messages,
WhatsApp, Instagram DMs, Slack and X. Run it again whenever the starter shelf changes:

    python3 tools/previews.py                  # from the app's built-in copy of the shelf
    python3 tools/previews.py --from-supabase  # from the live shelf, and refresh the app's built-in copy too

The nightly GitHub job (.github/workflows/previews.yml) runs the second one and commits only if something changed.

  og.jpg                      the site preview (letsbelt.com)
  s/<song>/index.html, og.jpg a song: "Sing Espresso by Sabrina Carpenter on Belt"
  s/<song>/beat/…             the same song as a challenge: "Can you beat my score?"

The pages send people straight on to the song in Belt, passing along a challenge link's ?c=score.name (the score to beat). Image addresses carry a short hash of the picture, so
when a picture changes, apps fetch the new one instead of a cached copy.
"""
import asyncio,base64,hashlib,html,os,re,sys
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0,os.path.join(ROOT,'tests'))
from common import serve,async_playwright,CHROME,BASE
SITE='https://letsbelt.com'
MAX=300_000  # WhatsApp skips preview images much bigger than this

import json,urllib.request
YT=os.path.join(ROOT,'js','youtube.js')
SB_URL='https://wksewqwujfrqmqliltbn.supabase.co'
def sb_key():  # the publishable key the app already uses (public; the shelf is readable by anyone)
    return re.search(r"SB_KEY='([^']+)'",open(os.path.join(ROOT,'js','account.js'),encoding='utf-8').read()).group(1)
def built_in():
    src=open(YT,encoding='utf-8').read()
    return json.loads(src[src.index('/*shelf*/')+9:src.index('/*end shelf*/')])
def live():
    q='/rest/v1/starter_songs?select=id,position,title,artist,youtube_id,explicit,lyrics_offset,genres,level&order=position'
    r=urllib.request.Request(SB_URL+q,headers={'apikey':sb_key(),'Authorization':'Bearer '+sb_key()})
    with urllib.request.urlopen(r,timeout=30) as f:rows=json.load(f)
    rows=[x for x in rows if x.get('youtube_id')]
    assert rows,'the live shelf came back empty; keeping the built-in copy'
    return rows
def keep_built_in(rows):  # write the live rows into the app's built-in copy (between the markers)
    src=open(YT,encoding='utf-8').read();a=src.index('/*shelf*/')+9;b=src.index('/*end shelf*/')
    # Supabase has no song lengths: keep the ones the built-in copy has (the song wheel shows them before a first play)
    old={r['youtube_id']:r.get('duration_s') for r in json.loads(src[a:b])}
    rows=[{**r,'duration_s':r.get('duration_s') or old.get(r['youtube_id'])} if (r.get('duration_s') or old.get(r['youtube_id'])) else r for r in rows]
    new=json.dumps(rows,ensure_ascii=False,separators=(',',':'))
    if src[a:b]!=new:open(YT,'w',encoding='utf-8').write(src[:a]+new+src[b:]);return True
    return False
MANIFEST=os.path.join(ROOT,'s','previews.json')
# sitemap.xml: the site, its two legal pages and each song's page (not the beat versions, which are the same song)
def write_sitemap(rels):
    urls=[f'{SITE}/',f'{SITE}/privacy/',f'{SITE}/terms/']+[f'{SITE}/{r}/' for r in rels if r.startswith('s/') and not r.endswith('/beat')]
    body=''.join(f'  <url><loc>{html.escape(u)}</loc></url>\n' for u in urls)
    open(os.path.join(ROOT,'sitemap.xml'),'w',encoding='utf-8').write(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}</urlset>\n')
def fingerprint(rows):
    h=hashlib.sha1(json.dumps([[r['title'],r['artist'],r['youtube_id']] for r in rows],ensure_ascii=False).encode())
    for f in ('js/preview.js','js/results.js','js/util.js','js/toons.js','tools/previews.py','tools/fonts/BricolageGrotesque.ttf'):
        h.update(open(os.path.join(ROOT,f),'rb').read())
    return h.hexdigest()[:16]
def shelf(rows):
    return [dict(title=r['title'],artist=r['artist'],id=r['youtube_id']) for r in rows]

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
<script>location.replace({go!r}+location.search.replace(/^\\?/,'&')+location.hash)</script>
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
    rows=live() if FROM_SB else built_in()
    if FROM_SB and keep_built_in(rows):print('  the app\'s built-in shelf was updated from Supabase')
    # only re-render when something that shows in a preview changed: the shelf, or the preview design itself
    fp=fingerprint(rows)
    if not only and not FORCE and os.path.exists(MANIFEST) and json.load(open(MANIFEST)).get('fingerprint')==fp:
        print('  previews are up to date');return
    srv=serve();songs=shelf(rows);made=[]
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME)
        pg=await b.new_page(viewport={'width':1200,'height':630},device_scale_factor=1)
        await pg.route('https://fonts.googleapis.com/**',lambda r:r.abort());await pg.route('https://cdn.jsdelivr.net/**',lambda r:r.abort())
        await pg.add_init_script("(()=>{let x=20261201;Math.random=()=>((x=Math.imul(x^x>>>15,2246822507)^Math.imul(x^x>>>13,3266489909),(x^=x>>>16)>>>0)/4294967296);})()")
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
    if not only:json.dump({'fingerprint':fp,'songs':[r for r,_ in made]},open(MANIFEST,'w'),indent=1);write_sitemap([r for r,_ in made])
    for r,h in made:print(f'  {r:44s} {h}')
FROM_SB='--from-supabase' in sys.argv
FORCE='--force' in sys.argv
if __name__=='__main__':asyncio.run(main(set(a for a in sys.argv[1:] if not a.startswith('--')) or None))
