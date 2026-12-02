// Link-preview cards for the home page and the essays, made with each build, as darioamodei.com makes
// its own: 霧雲 on the base plane, an essay's title under it, and the portrait beside them with her eyes
// on the name, as on the home page. Chrome draws each card from dist/ with the site's own stylesheet and fonts, in
// the light scheme.
//
// An essay is a page in dist/ whose og:type is article, and its title is its first h1. Its card goes
// to dist/<essay>/og.png, and the home page's, which has only the name, to dist/og.png: each at twice
// 1200×630, and named as og:image in its page's head.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const [W, H, SCALE] = [1200, 630, 2];

const stylesheet = /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"/.exec(
  readFileSync(join(dist, 'index.html'), 'utf8'),
)?.[1];
if (!stylesheet) throw new Error('dist/index.html links no built stylesheet');

const essays = readdirSync(dist, { withFileTypes: true })
  .filter(entry => entry.isDirectory() && existsSync(join(dist, entry.name, 'index.html')))
  .map(entry => ({ slug: entry.name, page: readFileSync(join(dist, entry.name, 'index.html'), 'utf8') }))
  .filter(({ page }) => page.includes('<meta property="og:type" content="article">'))
  .map(({ slug, page }) => ({ slug, title: /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(page)[1] }));
const pages = [{ slug: '', title: null }, ...essays];

// The portrait is set as on the home page (.portrait in src/styles.css): her face at 79% across, her
// eyes 34.7% down her height, faded in from the left. The name and title sit on one ink line and are
// centred on the card; once their fonts are in, she moves so her eyes meet the name.
const card = title => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="stylesheet" href="${stylesheet}">
<style>
:root { color-scheme: light; }
html, body { width: ${W}px; height: ${H}px; min-height: 0; min-width: 0; overflow: hidden; }
body { position: relative; }
.card-portrait {
  --h: 780px;
  position: absolute;
  left: calc(${W}px * 0.79 - var(--h) * 0.75 * 0.489);
  width: calc(var(--h) * 0.75);
  height: var(--h);
  opacity: var(--portrait-opacity);
  mask-image:
    linear-gradient(to right, transparent, #000 18%),
    radial-gradient(14% 11% at 21% 47%, rgb(0 0 0 / 0.55) 30%, #000),
    radial-gradient(13% 10% at 80% 54%, rgb(0 0 0 / 0.55) 30%, #000);
  mask-composite: intersect;
}
.card-text { position: absolute; left: 96px; top: 50%; width: 600px; translate: 0 -50%; }
.card-name { font: var(--text-display); font-size: 88px; }
.card-name:only-child { font-size: 144px; }
.card-name ruby { ruby-align: center; ruby-position: over; }
.card-name rt { color: var(--ink-2); font: var(--text-ruby); }
.card-title { margin-top: 28px; font: 400 64px / 1.06 var(--font); letter-spacing: -0.02em; text-wrap: balance; }
</style>
</head>
<body>
<img class="card-portrait" src="/portrait.svg" alt="">
<div class="card-text">
<p class="card-name" lang="ja"><ruby><span>霧雲</span><rt>きりぐも</rt></ruby></p>
${title === null ? '' : `<p class="card-title">${title}</p>`}
</div>
<script>
document.fonts.ready.then(() => {
  const portrait = document.querySelector('.card-portrait');
  const name = document.querySelector('.card-name span').getBoundingClientRect();
  portrait.style.top = name.top + name.height / 2 - portrait.offsetHeight * 0.347 + 'px';
});
</script>
</body>
</html>`;

const chrome =
  process.env.CHROME_PATH ??
  ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
    .map(name => (name.startsWith('/') ? (existsSync(name) ? name : null) : Bun.which(name)))
    .find(Boolean);
if (!chrome) throw new Error('No Chrome to draw the link-preview cards with. Set CHROME_PATH.');

const cards = new Map(pages.map(({ slug, title }) => [`/__card/${slug}`, card(title)]));
const server = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (cards.has(pathname)) return new Response(cards.get(pathname), { headers: { 'content-type': 'text/html; charset=utf-8' } });
    const file = Bun.file(join(dist, decodeURIComponent(pathname)));
    return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
  },
});

const profile = mkdtempSync(join(tmpdir(), 'og-'));
try {
  for (const { slug } of pages) {
    const out = join(dist, slug, 'og.png');
    const run = Bun.spawn(
      [
        chrome,
        '--headless=new',
        '--disable-gpu',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        // A CI runner's kernel may not allow Chrome's sandbox. The page is this build's own.
        ...(process.env.CI ? ['--no-sandbox'] : []),
        `--user-data-dir=${profile}`,
        `--window-size=${W},${H}`,
        `--force-device-scale-factor=${SCALE}`,
        '--virtual-time-budget=5000',
        `--screenshot=${out}`,
        `http://127.0.0.1:${server.port}/__card/${slug}`,
      ],
      { stdout: 'ignore', stderr: 'pipe' },
    );
    if ((await run.exited) !== 0) throw new Error(`Chrome failed on ${slug}: ${await new Response(run.stderr).text()}`);
    const png = new DataView(await Bun.file(out).arrayBuffer());
    if (png.getUint32(16) !== W * SCALE || png.getUint32(20) !== H * SCALE) {
      throw new Error(`${slug}/og.png is ${png.getUint32(16)}×${png.getUint32(20)}, not ${W * SCALE}×${H * SCALE}`);
    }
    console.log(`og: ${join(slug, 'og.png')}`);
  }
} finally {
  server.stop(true);
  rmSync(profile, { recursive: true, force: true });
}
