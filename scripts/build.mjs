import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright';
import { buildPortfolio } from './build-portfolio.mjs';
import { buildBlog } from './build-blog.mjs';
import { earth } from '../portfolio/objects.mjs';

// cv.md is trusted, repository-owned content, including its layout CSS.
const markdown = await readFile('cv.md', 'utf8');
const content = marked.parse(markdown.replaceAll('<!-- page-break -->', '<div class="page-break"></div>'));
const template = await readFile('index.html', 'utf8');
if (!template.includes('<!-- CV_CONTENT -->')) throw new Error('Missing CV template marker');
await mkdir('dist', { recursive: true });
await writeFile('dist/plain.html', template.replace('<!-- CV_CONTENT -->', content));
await writeFile('dist/index.html', await buildPortfolio(markdown));
await copyFile('cv.css', 'dist/cv.css');
await copyFile('cv.md', 'dist/cv.md');
await writeFile('dist/.nojekyll', '');
await copyFile('CNAME', 'dist/CNAME');
const siteUrl = `https://${(await readFile('CNAME', 'utf8')).trim()}`;
await writeFile('dist/robots.txt', `User-agent: *\nDisallow:\n\nSitemap: ${siteUrl}/sitemap.xml\n`);
// Self-hosted serif so the homepage looks the same on every platform (latin subset only).
await mkdir('dist/fonts', { recursive: true });
for (const style of ['normal', 'italic']) {
  await copyFile(`node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-${style}.woff2`, `dist/fonts/source-serif-4-${style}.woff2`);
}
// The pixel Earth doubles as the favicon; it carries its own palette because it loads outside the page.
const palette = await readFile('portfolio/palette.css', 'utf8');
await writeFile('dist/favicon.svg', earth().replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('>', `><style>${palette}</style>`));

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve('dist/plain.html')).href);
  await page.evaluate(() => document.fonts.ready);
  await page.pdf({
    path: 'dist/Mohamed-Ashour-CV.pdf',
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    outline: true,
  });
  // Social preview: the introduction and orbit as they first appear, at the standard 1200 x 630.
  const preview = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' });
  await preview.goto(pathToFileURL(resolve('dist/index.html')).href);
  await preview.evaluate(() => { document.getElementById('now').style.display = 'none'; document.querySelector('header .links').style.display = 'none'; });
  await preview.evaluate(() => document.fonts.ready);
  await preview.screenshot({ path: 'dist/og.png' });
  // Blog posts under /blog/, with a social image per post.
  const posts = await buildBlog({ browser });
  const sitemapPaths = ['/', '/blog/', ...posts.map(({ slug }) => `/blog/${slug}/`)];
  const sitemapEntries = sitemapPaths.map((path) => `  <url><loc>${siteUrl}${path}</loc></url>`).join('\n');
  await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n'
    + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries}\n</urlset>\n`);
  console.log(`Built ${posts.length} blog post(s) in dist/blog/`);
} finally {
  await browser.close();
}
console.log('Built website and PDF in dist/');
