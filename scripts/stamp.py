"""Stamp a content version into index.html so a normal reload never mixes old and new files.

GitHub Pages lets browsers cache files for 10 minutes. index.html is re-checked on reload, so it carries
a version (a hash of every JS/CSS/data file) that it puts on the stylesheet, the entry script, every
JS module (via an import map) and the data files (via window.APP_VERSION, read in js/data.js).

Run before every commit that changes js/, css/ or data/:  python scripts/stamp.py
"""
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
files = sorted([*ROOT.glob("js/*.js"), *ROOT.glob("css/*.css"), *ROOT.glob("data/*.json")])
h = hashlib.sha1()
for f in files:
    h.update(f.relative_to(ROOT).as_posix().encode())
    h.update(f.read_bytes().replace(b"\r\n", b"\n"))
v = h.hexdigest()[:10]

index = ROOT / "index.html"
html = index.read_text(encoding="utf-8")
imap = {"imports": {f"./js/{f.name}": f"./js/{f.name}?v={v}" for f in sorted(ROOT.glob("js/*.js"))}}
block = (f'<script>window.APP_VERSION = "{v}";</script>\n'
         f'  <script type="importmap">{json.dumps(imap, separators=(",", ":"))}</script>\n')

html = re.sub(r'<script>window\.APP_VERSION.*?</script>\n\s*<script type="importmap">.*?</script>\n\s*', "", html, flags=re.S)
html = re.sub(r'href="css/style\.css(\?v=\w+)?"', f'href="css/style.css?v={v}"', html)
html = re.sub(r'<script type="module" src="js/app\.js(\?v=\w+)?"></script>', lambda m: block + f'  <script type="module" src="js/app.js?v={v}"></script>', html)
assert f"js/app.js?v={v}" in html and "importmap" in html, "index.html layout changed; update scripts/stamp.py"
index.write_text(html, encoding="utf-8", newline="")
print("version", v)
