#!/usr/bin/env python3
"""Download the 24 Coach v7 WebP assets from the asset-bundle issue into assets/coach/ and verify them."""
import base64, hashlib, io, json, os, re, subprocess, sys, tarfile, urllib.request

REPO = "adrianwhiite/belt"
BUNDLE = 19
EXPECTED_SHA256 = "6f004e6b094479e54b9b2e22beeecb91f58a5a4c181cdc4db453ba1c27754daf"
EXPECTED = sorted(
    [f"{v}-{i}.webp" for v in ("bed", "reh", "om") for i in range(1, 8)]
    + ["rio-idle.webp", "rio-sing.webp", "rio-belt.webp"]
)
DEST = sys.argv[1] if len(sys.argv) > 1 else "assets/coach"


def fetch_comments():
    path = f"repos/{REPO}/issues/{BUNDLE}/comments?per_page=100"
    try:
        out = subprocess.run(["gh", "api", "--paginate", path], check=True, capture_output=True, text=True).stdout
        return json.loads(out)
    except (FileNotFoundError, subprocess.CalledProcessError):
        pass
    comments, page = [], 1
    while True:
        url = f"https://api.github.com/{path}&page={page}"
        req = urllib.request.Request(url, headers={"User-Agent": "belt-coach-assets", "Accept": "application/vnd.github+json"})
        token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        with urllib.request.urlopen(req, timeout=60) as resp:
            batch = json.load(resp)
        comments.extend(batch)
        if len(batch) < 100:
            return comments
        page += 1


chunks = {}
for c in fetch_comments():
    m = re.search(r"<!-- COACH_V7_CHUNK:(\d+)/(\d+) -->", c.get("body") or "")
    if not m:
        continue
    fence = re.search(r"```text\s*\n(.*?)\n```", c["body"], re.S)
    if not fence:
        sys.exit(f"chunk {m.group(1)} has no base64 block")
    chunks[int(m.group(1))] = (int(m.group(2)), re.sub(r"\s+", "", fence.group(1)))

if not chunks:
    sys.exit(f"no asset chunks found on issue #{BUNDLE}")
total = next(iter(chunks.values()))[0]
missing = [i for i in range(1, total + 1) if i not in chunks]
if missing:
    sys.exit(f"missing chunks: {missing}")
b64 = "".join(chunks[i][1] for i in range(1, total + 1))
tar_bytes = base64.b64decode(b64)
digest = hashlib.sha256(tar_bytes).hexdigest()
if digest != EXPECTED_SHA256:
    sys.exit(f"SHA-256 mismatch: got {digest}, expected {EXPECTED_SHA256}")

os.makedirs(DEST, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(tar_bytes), mode="r:") as t:
    members = t.getmembers()
    names = sorted(os.path.basename(m.name) for m in members)
    if names != EXPECTED:
        sys.exit(f"unexpected file list: {names}")
    for m in members:
        if not m.isfile() or os.path.basename(m.name) != m.name:
            sys.exit(f"unexpected tar entry: {m.name}")
        with open(os.path.join(DEST, m.name), "wb") as f:
            f.write(t.extractfile(m).read())

absent = [n for n in EXPECTED if not os.path.isfile(os.path.join(DEST, n))]
if absent:
    sys.exit(f"missing after extract: {absent}")
print(f"OK: {len(EXPECTED)} files in {DEST}, tarball SHA-256 {digest}")
