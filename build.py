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
# The mark: a loaded bar seen from the side. One list of shapes draws the logo in the app and the home screen icon.
SHAPES = [(0, 25, 96, 6, 3, "bar"), (26, 4, 12, 48, 4, "p1"), (16, 11, 9, 34, 3, "p2"), (10, 21, 4, 14, 2, "bar"),
          (58, 4, 12, 48, 4, "p1"), (71, 11, 9, 34, 3, "p2"), (82, 21, 4, 14, 2, "bar")]
logo = '<svg class="logo" viewBox="0 0 96 56" aria-hidden="true" focusable="false">' + "".join(
    f'<rect class="{c}" x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/>' for x, y, w, h, r, c in SHAPES) + "</svg>"

core = strip("core.js") + strip("schedule.js").replace("if (typeof require !== 'undefined' && typeof estimate === 'undefined') Object.assign(globalThis, require('./core.js'));", "") + strip("speed.js")
app = "".join((src / f).read_text() for f in ("app.js", "plans.js", "calendar.js", "reorder.js", "presets.js", "live.js", "progress.js", "finish.js", "tools.js", "analyze.js", "sync.js")) + "\ngate();\n"
app = app.replace("__LOGO__", logo)
app = app.replace("__BUILD__", hashlib.sha256(app.encode()).hexdigest()[:7])   # shown in Settings so you can tell which version is running
html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>BarPath</title>
<meta name="claude:search" content="A password-protected strength training log. Build workouts and multi-week plans, get weights from RPE or percent of max, log sets live, and see estimated one-rep maxes and weekly work for each muscle group.">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#FFFDF3" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#141C23" media="(prefers-color-scheme: dark)">
<meta name="color-scheme" content="light dark">
<meta name="format-detection" content="telephone=no">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="BarPath">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="referrer" content="no-referrer">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">
<link rel="apple-touch-icon" href="icon-180.png">
<style>
{fonts}{(src / "style.css").read_text()}</style>
</head>
<body>
<div id="livebar"></div>
<div id="scroll"><main id="app"></main></div>
<div id="modal"></div>
<div id="sheet"></div>
<div id="toast" role="status"></div>
<div id="update" role="status"></div>
<script>
{core}
{app}
</script>
</body>
</html>
"""
(out / "index.html").write_text(html)

# icon: the same mark, cream and steel on forest green. The whole square is painted, as iOS rounds the corners itself.
def icon(size):
    s = size * 4
    im = Image.new("RGB", (s, s), "#196432")
    d = ImageDraw.Draw(im)
    k = .84 * s / 96                                  # the mark spans 84% of the width
    x0, y0 = .08 * s, (s - 56 * k) / 2
    paint = {"bar": "#CBDAE8", "p1": "#FFFDF3", "p2": "#CBDAE8"}
    for x, y, w, h, r, c in SHAPES:
        d.rounded_rectangle([x0 + x*k, y0 + y*k, x0 + (x+w)*k, y0 + (y+h)*k], radius=r*k, fill=paint[c])
    im.resize((size, size), Image.LANCZOS).save(out / f"icon-{size}.png")
for n in (180, 192, 512):
    icon(n)

(out / "manifest.webmanifest").write_text(json.dumps({
    "name": "BarPath", "short_name": "BarPath", "start_url": "./", "scope": "./", "display": "standalone",
    "background_color": "#FFFDF3", "theme_color": "#FFFDF3",
    "icons": [{"src": f"icon-{n}.png", "sizes": f"{n}x{n}", "type": "image/png"} for n in (192, 512)]}, indent=1))

version = hashlib.sha256(html.encode()).hexdigest()[:10]
(out / "sw.js").write_text(f"""// Keeps the app working with no signal. The page itself is asked for first, so a new version shows the next time you open
// the app; the saved copy is used only when there is no connection or the reply is slow.
const CACHE = 'liftlog-{version}';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {{cache: 'reload'}})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('liftlog-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const saved = r => caches.match(r, {{ignoreSearch: true}}).then(hit => hit || caches.match('index.html'));
self.addEventListener('fetch', e => {{
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  if (r.mode === 'navigate'){{
    const net = fetch(r, {{cache: 'no-cache'}}).then(res => {{
      if (res.ok){{ try {{ const a = res.clone(), b = res.clone(); caches.open(CACHE).then(c => {{ c.put(r, a); c.put('index.html', b); }}); }} catch (x) {{}} }}
      return res;
    }});
    const slow = new Promise(done => setTimeout(done, 4000)).then(() => saved(r)).then(hit => hit || net);
    e.respondWith(Promise.race([net, slow]).catch(() => saved(r)));
    return;
  }}
  e.respondWith(caches.match(r, {{ignoreSearch: true}}).then(hit => hit || fetch(r)));
}});
""")
print("built", len(html) // 1024, "KB")
