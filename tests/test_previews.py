"""Link previews: the site and every starter song have Open Graph tags that apps can read without running the page
(absolute https image, 1200x630 JPEG under WhatsApp's size limit), and a shared song link sends people straight on to
that song in Belt."""
import asyncio,sys,os,re,glob
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def tags(path):
    t=open(path,encoding='utf-8').read()
    return {m.group(1):m.group(2) for m in re.finditer(r'<meta (?:property|name)="([^"]+)" content="([^"]*)"',t)}
async def main():
    srv=serve();c=Check('previews')
    from PIL import Image
    pages=['index.html']+sorted(glob.glob(os.path.join(ROOT,'s','*','index.html')))+sorted(glob.glob(os.path.join(ROOT,'s','*','beat','index.html')))
    c.ok(len(pages)>=1+2*12,f'a preview page for the site and for each starter song, plain and challenge ({len(pages)})')
    bad=[]
    for p in pages:
        m=tags(os.path.join(ROOT,p) if not os.path.isabs(p) else p)
        img=m.get('og:image','');local=os.path.join(ROOT,img.split('letsbelt.com/')[-1].split('?')[0])
        ok=img.startswith('https://letsbelt.com/') and m.get('twitter:card')=='summary_large_image' and m.get('og:title') and m.get('og:description') and os.path.exists(local)
        if ok:
            im=Image.open(local);ok=im.size==(1200,630) and im.format=='JPEG' and os.path.getsize(local)<300_000
        if not ok:bad.append(os.path.relpath(p,ROOT) if os.path.isabs(p) else p)
    c.ok(not bad,f'each has a title, description and an absolute 1200x630 JPEG under 300 KB {bad[:3]}')
    beat=tags(os.path.join(ROOT,'s','espresso','beat','index.html'))
    c.ok(beat['og:title']=='Can you beat my score on Espresso?','a challenge link reads as a challenge')
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME);pg=await page(b)
        await pg.goto(BASE+'/s/espresso/beat/');await pg.wait_for_timeout(2500)
        c.ok('/s/' not in pg.url and not await pg.evaluate("document.getElementById('tonight').hidden") and await pg.evaluate("document.getElementById('tonightTitle').textContent")=='Espresso','opening it goes straight to the song in Belt')
        c.ok(await pg.evaluate("import('/js/util.js').then(m=>m.songSlug('Don’t Stop Believin’'))")=='dont-stop-believin','song addresses are tidy')
        c.ok(not pg.errs,'no page errors '+str(pg.errs[:2]));await b.close()
    if srv:srv.terminate()
    return c.done()
if __name__=='__main__':sys.exit(asyncio.run(main()))
