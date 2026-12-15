#!/usr/bin/env python3
"""Inlines everything into one index.html and writes the files needed to install it."""
import base64, hashlib, json, pathlib, sys
from PIL import Image, ImageDraw

root = pathlib.Path(__file__).parent
src = root / "src"
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "dist" / "liftlog"
out.mkdir(parents=True, exist_ok=True)

fonts = ""
for weight in (600, 700):
    data = (root / "fonts/package/files" / f"barlow-condensed-latin-{weight}-normal.woff2").read_bytes()
    fonts += ("@font-face{font-family:'Barlow Condensed';font-weight:%d;font-display:swap;"
              "src:url(data:font/woff2;base64,%s) format('woff2')}\n" % (weight, base64.b64encode(data).decode()))

strip = lambda f: (src / f).read_text().split("if (typeof module")[0]
core = strip("core.js") + strip("schedule.js").replace("if (typeof require !== 'undefined' && typeof estimate === 'undefined') Object.assign(globalThis, require('./core.js'));", "")
app = "".join((src / f).read_text() for f in ("app.js", "plans.js", "calendar.js", "reorder.js", "presets.js", "progress.js", "sync.js")) + "\ngate();\n"
app = app.replace("__BUILD__", hashlib.sha256(app.encode()).hexdigest()[:7])   # shown in Settings so you can tell which version is running
html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Lift log</title>
<meta name="claude:search" content="A password-protected strength training log. Build workouts and multi-week plans, get weights from RPE or percent of max, log sets live, and see estimated one-rep maxes and weekly work for each muscle group.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Lift log">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="referrer" content="no-referrer">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png">
<style>
{fonts}{(src / "style.css").read_text()}</style>
</head>
<body>
<main id="app"></main>
<div id="sheet"></div>
<div id="toast" role="status"></div>
<script>
{core}
{app}
</script>
</body>
</html>
"""
(out / "index.html").write_text(html)

# icon: a loaded bar, seen head on
def icon(size):
    s = size * 4
    im = Image.new("RGB", (s, s), "#171b21")
    d = ImageDraw.Draw(im)
    box = lambda x, w, h, c: d.rounded_rectangle([x*s, (.5-h/2)*s, (x+w)*s, (.5+h/2)*s], radius=.025*s, fill=c)
    box(.08, .84, .07, "#9aa5b5")
    for x, w, h, c in [(.20,.10,.62,"#c2332a"), (.315,.085,.50,"#1f57c8"), (.70,.10,.62,"#c2332a"), (.60,.085,.50,"#1f57c8")]:
        box(x, w, h, c)
    im.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png")
for n in (180, 192, 512):
    icon(n)

(out / "manifest.webmanifest").write_text(json.dumps({
    "name": "Lift log", "short_name": "Lift log", "start_url": "./", "scope": "./", "display": "standalone",
    "background_color": "#11151b", "theme_color": "#11151b",
    "icons": [{"src": f"icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png"} for n in (192, 512)]}, indent=1))

version = hashlib.sha256(html.encode()).hexdigest()[:10]
(out / "sw.js").write_text(f"""// Keeps the app working with no signal. A new version is picked up the next time you open it.
const CACHE = 'liftlog-{version}';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {{cache: 'reload'}})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('liftlog-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {{
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, {{ignoreSearch: true}}).then(hit => hit || fetch(e.request)));
}});
""")
print("built", len(html) // 1024, "KB")
