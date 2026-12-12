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
  const preview = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce', colorScheme: 'dark' });
  await preview.goto(pathToFileURL(resolve('dist/index.html')).href);
  await preview.addStyleTag({ content: '#now, header .links, .proof, .lead, .hint, .key { display:none } header { margin-top:38px }' });
  await preview.evaluate(() => document.fonts.ready);
  await preview.screenshot({ path: 'dist/og.png' });
  // Blog posts under /blog/, with a social image per post.
  // PNG icons for clients that ignore SVG favicons: favicon.ico (a PNG inside an ICO container) and the Apple touch icon.
  const favicon = await readFile('dist/favicon.svg');
  const pngIcon = async (size, background) => {
    const icon = await browser.newPage({ viewport: { width: size, height: size } });
    await icon.setContent(`<body style="margin:0;background:${background}"><img style="width:${size}px;height:${size}px;display:block" src="data:image/svg+xml;base64,${favicon.toString('base64')}"></body>`);
    const png = await icon.screenshot({ omitBackground: background === 'transparent' });
    await icon.close();
    return png;
  };
  await writeFile('dist/apple-touch-icon.png', await pngIcon(180, '#141c38'));
  const png32 = await pngIcon(32, 'transparent');
  const ico = Buffer.alloc(22);
  ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4); // type icon, one image
  ico.writeUInt8(32, 6); ico.writeUInt8(32, 7); ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12);
  ico.writeUInt32LE(png32.length, 14); ico.writeUInt32LE(22, 18);
  await writeFile('dist/favicon.ico', Buffer.concat([ico, png32]));
  const posts = await buildBlog({ browser });
  const newest = posts.map(({ date }) => date).sort().at(-1);
  const sitemapPaths = [['/', null], ['/blog/', newest], ...posts.map(({ slug, date }) => [`/blog/${slug}/`, date])];
  const sitemapEntries = sitemapPaths.map(([path, date]) => `  <url><loc>${siteUrl}${path}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`).join('\n');
  await writeFile('dist/sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n'
    + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries}\n</urlset>\n`);
  // llms.txt: a short plain-text profile for AI search tools, built from the same sources as the site.
  const { POSTS } = await import('../portfolio/work.mjs');
  const summary = markdown.split('## Professional Summary')[1].split('\n').find((line) => line.trim()).replaceAll('**', '').trim();
  await writeFile('dist/llms.txt', `# Mohamed Ashour\n\n> ${summary}\n\n`
    + 'Also written Mohammed Ashour. Based in Luxembourg. Senior Data Engineer at Hydrosat; previously Software Engineer at Spire Global.\n\n'
    + `## Profile\n\n- [Portfolio](${siteUrl}/): career, projects and writing\n- [Plain CV](${siteUrl}/plain.html)\n- [CV (PDF)](${siteUrl}/Mohamed-Ashour-CV.pdf)\n- [CV (Markdown)](${siteUrl}/cv.md)\n`
    + '- [LinkedIn](https://www.linkedin.com/in/malyashour)\n- [GitHub](https://github.com/Mohammed-Ashour)\n\n'
    + `## Writing\n\n${posts.map(({ slug, title }) => `- [${title}](${siteUrl}/blog/${slug}/)`).join('\n')}\n`
    + `${POSTS.map(([title, url]) => `- [${title}](${url})`).join('\n')}\n`);
  console.log(`Built ${posts.length} blog post(s) in dist/blog/`);
} finally {
  await browser.close();
}
console.log('Built website and PDF in dist/');
