// Checks /blog/: the real dist/ output, plus a sample post built into a temporary folder,
// served over HTTP (pages use root-absolute URLs) and viewed at phone and desktop widths.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, readFile, cp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import * as playwright from 'playwright';
import { buildBlog, parsePost, articleHtml } from './build-blog.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAYAAACddGYaAAAAEklEQVR4nGNgYGD4z8DAwMDAAAAPAAGfCZxdAAAAAElFTkSuQmCC', 'base64');
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 104"><path fill="#141c38" d="M0 0h240v104H0z"/><path fill="#f1b24a" d="M100 40h40v24h-40z"/></svg>';
const front = (o) => `---\n${JSON.stringify(o)}\n---\n`;

// ---- parsing and rendering rules
assert.throws(() => parsePost('x', 'no front matter'), /front-matter/);
assert.throws(() => parsePost('x', front({ title: 'T', date: '2026-13-45', coverAlt: 'a' })), /invalid date/);
assert.throws(() => parsePost('x', front({ title: 'T', date: '2026-01-01' })), /coverAlt/);
const sample = parsePost('x', front({ title: 'T', date: '2026-01-01', coverAlt: 'a' }) + '![Fig](fig.png)\n\n*A caption.*\n\nText.');
assert.match(articleHtml(sample, new Set(['fig.png'])), /<figure><img loading="lazy" src="fig.png" alt="Fig"><figcaption>A caption.<\/figcaption><\/figure>/);
assert.throws(() => articleHtml(parsePost('x', front({ title: 'T', date: '2026-01-01', coverAlt: 'a' }) + '![x](../secret.png)'), new Set()), /must be a file in the post folder/);
assert.throws(() => articleHtml(sample, new Set()), /must be a file in the post folder/);

// ---- serve a directory
function serve(dir) {
  const types = { '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/rss+xml' };
  const server = http.createServer(async (req, res) => {
    let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (path.includes('..')) { res.writeHead(400); return res.end(); }
    if (path.endsWith('/')) path += 'index.html';
    try { const body = await readFile(join(dir, path)); res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

async function checkPages(browser, base, paths, linkScope = '/') {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'dark' });
    const failed = [];
    page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
    page.on('pageerror', (e) => failed.push(e.message));
    for (const path of paths) {
      await page.goto(base + path, { waitUntil: 'networkidle' });
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        styled: getComputedStyle(document.body).backgroundColor === 'rgb(20, 28, 56)' || getComputedStyle(document.documentElement).backgroundColor === 'rgb(20, 28, 56)',
        brokenImages: [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src),
        canonical: document.querySelector('link[rel=canonical]')?.href,
        links: [...document.querySelectorAll('a[href^="/"]')].map((a) => a.getAttribute('href')),
      }));
      assert.equal(state.overflow, false, `${path} overflows at ${width}px`);
      assert.ok(state.styled, `${path} is not styled`);
      await page.locator('.theme-switch').click();
      assert.equal(await page.locator('html').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(247, 244, 235)');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${path} overflows in daylight`);
      await page.locator('.theme-switch').click();
      assert.deepEqual(state.brokenImages, [], `${path} has broken images`);
      assert.ok(state.canonical && state.canonical.startsWith('https://m-ashour.space/blog/'), `${path} canonical`);
      for (const link of state.links.filter((l) => l.startsWith(linkScope))) { const r = await fetch(base + link); assert.equal(r.status, 200, `${path} links to missing ${link}`); }
    }
    assert.deepEqual(failed, [], 'failed requests or page errors');
    await page.close();
  }
}

const engine = playwright[process.env.BROWSER ?? 'chromium'];
const browser = await engine.launch();
const fixture = await mkdtemp(join(tmpdir(), 'blog-fixture-'));
try {
  // ---- the real build output
  await access('dist/blog/index.html');
  const real = await serve('dist');
  try {
    const rss = await readFile('dist/blog/feed.xml', 'utf8');
    assert.match(rss, /^<\?xml[\s\S]*<rss version="2.0">[\s\S]*<\/rss>\n$/);
    const slugs = [...rss.matchAll(/<link>https:\/\/m-ashour\.space\/blog\/([a-z0-9-]+)\/<\/link>/g)].map((m) => m[1]);
    for (const slug of slugs) await access(`dist/blog/${slug}/og.png`);
    await checkPages(browser, real.base, ['/blog/', ...slugs.map((s) => `/blog/${s}/`)]);
    const shared = await browser.newPage({ colorScheme: 'light' });
    await shared.goto(real.base + '/');
    assert.equal(await shared.locator('html').getAttribute('data-theme'), 'light');
    await shared.locator('.theme-switch').click();
    for (const path of ['/blog/', ...slugs.map(slug => `/blog/${slug}/`)]) {
      await shared.goto(real.base + path);
      assert.equal(await shared.locator('html').getAttribute('data-theme'), 'dark');
    }
    await shared.close();
    // Homepage: Latest writing shows the newest posts with covers; role illustrations scroll normally.
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      await page.goto(real.base + '/', { waitUntil: 'networkidle' });
      const home = await page.evaluate(() => ({
        links: [...document.querySelectorAll('.latest li a')].map((a) => a.getAttribute('href')),
        beside: getComputedStyle(document.querySelector('main')).display === 'grid' && getComputedStyle(document.querySelector('.latest')).position === 'sticky',
        cardTop: document.querySelector('.latest')?.getBoundingClientRect().top,
        orbitTop: document.querySelector('.system')?.getBoundingClientRect().top,
        covers: [...document.querySelectorAll('.latest img')].map((i) => i.complete && i.naturalWidth > 0),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        sticky: [...document.querySelectorAll('.big')].some((b) => getComputedStyle(b).position === 'sticky'),
        all: !!document.querySelector('.latest .all a[href="blog/"]') && !!document.querySelector('.more a[href="blog/"]'),
      }));
      assert.deepEqual(home.links, slugs.slice(0, 3).map((s) => `blog/${s}/`), `Latest writing at ${width}px lists the newest posts`);
      await page.waitForFunction(() => [...document.querySelectorAll('.latest img')].every((i) => i.complete), null, { timeout: 5000 });
      assert.ok((await page.evaluate(() => [...document.querySelectorAll('.latest img')].every((i) => i.naturalWidth > 0))), `covers load at ${width}px`);
      assert.equal(home.overflow, false, `homepage overflows at ${width}px`);
      assert.equal(home.beside, width >= 1200, `Latest writing is a sticky career sidebar only on wide screens (${width}px)`);
      assert.ok(home.cardTop > home.orbitTop, 'Latest writing starts after the earth orbit');
      assert.equal(home.sticky, false, 'role illustrations must not be sticky');
      assert.ok(home.all, 'homepage links to /blog/');
      await page.close();
    }
  } finally { real.server.close(); }

  // ---- a sample post with an image, caption and Substack link, plus an older post for navigation
  for (const [slug, date, extra] of [['newer-post', '2026-02-02', { substackUrl: 'https://blog.m-ashour.space/p/newer-post', subtitle: 'A subtitle.' }], ['older-post', '2026-01-01', {}]]) {
    await mkdir(join(fixture, 'src', 'blog', slug), { recursive: true });
    await writeFile(join(fixture, 'src', 'blog', slug, 'index.md'), front({ title: slug.replace('-', ' '), date, coverAlt: 'A cover', description: 'Desc', ...extra }) + 'First paragraph with a fairly long unbroken word: verificationbasedreviewsforsmallteamsworkingwithlargemodels.\n\n![A figure](fig.png)\n\n*The caption.*\n\n```js\nconst wide = "' + 'x'.repeat(200) + '";\n```\n');
    await writeFile(join(fixture, 'src', 'blog', slug, 'cover.svg'), SVG);
    await writeFile(join(fixture, 'src', 'blog', slug, 'fig.png'), PNG);
  }
  await cp('blog/blog.css', join(fixture, 'src', 'blog', 'blog.css'));
  await mkdir(join(fixture, 'out'), { recursive: true });
  await cp('dist/favicon.svg', join(fixture, 'out', 'favicon.svg'));
  await cp('dist/fonts', join(fixture, 'out', 'fonts'), { recursive: true });
  const built = await buildBlog({ root: join(fixture, 'src'), out: join(fixture, 'out'), browser });
  assert.deepEqual(built.map((p) => p.slug), ['newer-post', 'older-post']);
  const html = await readFile(join(fixture, 'out', 'blog', 'newer-post', 'index.html'), 'utf8');
  assert.match(html, /<figcaption>The caption.<\/figcaption>/);
  assert.match(html, /class="button outline" href="https:\/\/blog\.m-ashour\.space\/p\/newer-post">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/m-ashour\.space\/blog\/newer-post\/og\.png">/);
  assert.doesNotMatch(await readFile(join(fixture, 'out', 'blog', 'older-post', 'index.html'), 'utf8'), /read-substack/);
  const fx = await serve(join(fixture, 'out'));
  try { await checkPages(browser, fx.base, ['/blog/', '/blog/newer-post/', '/blog/older-post/'], '/blog/'); }
  finally { fx.server.close(); }
} finally {
  await browser.close();
  await rm(fixture, { recursive: true, force: true });
}
console.log('PASS blog: rendering rules, feed, index and posts at 390 and 1440px, images, links, no overflow');
