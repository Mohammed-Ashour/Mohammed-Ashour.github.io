// Builds /blog/ from blog/<slug>/index.md folders.
//
// Each post folder holds index.md (a JSON front-matter object between --- lines, then Markdown),
// cover.svg (the pixel-art header) and any images the Markdown references by plain file name.
// Posts are written by the private writing editor's "Publish to website" button and are trusted,
// repository-owned content, like cv.md.
import { mkdir, readFile, readdir, writeFile, copyFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { marked } from 'marked';
import { themeButton, themeScript } from '../portfolio/theme.mjs';

const SITE = 'https://m-ashour.space';
const SUBSCRIBE_URL = 'https://blog.m-ashour.space/subscribe';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ASSET = /^[a-z0-9][a-z0-9._-]*\.(png|jpe?g|gif|webp|svg)$/i;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const words = (html) => html.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
const longDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const meta = (p) => `${longDate(p.date)} · ${Math.max(1, Math.round(p.words / 220))} min read`;

export function parsePost(slug, source) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(source.replace(/\r\n/g, '\n'));
  if (!m) throw new Error(`blog/${slug}/index.md needs a JSON front-matter block between --- lines`);
  let front;
  try { front = JSON.parse(m[1]); } catch { throw new Error(`blog/${slug}/index.md front matter is not valid JSON`); }
  for (const key of ['title', 'date', 'coverAlt']) if (typeof front[key] !== 'string' || !front[key].trim()) throw new Error(`blog/${slug}/index.md is missing "${key}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(front.date) || Number.isNaN(Date.parse(front.date))) throw new Error(`blog/${slug}/index.md has an invalid date`);
  if (front.substackUrl != null && !/^https:\/\//.test(front.substackUrl)) throw new Error(`blog/${slug}/index.md substackUrl must be https`);
  return { slug, title: front.title, subtitle: front.subtitle || '', description: front.description || front.subtitle || '', date: front.date, coverAlt: front.coverAlt, substackUrl: front.substackUrl || null, markdown: m[2] };
}

// Markdown to article HTML. An image on its own line followed by an all-italic line becomes a figure with a caption.
export function articleHtml(post, assets) {
  let html = marked.parse(post.markdown, { gfm: true });
  html = html.replace(/<img src="([^"]+)"/g, (all, src) => {
    if (/^https:\/\//.test(src)) return all;
    if (!ASSET.test(src) || !assets.has(src)) throw new Error(`blog/${post.slug}: image "${src}" must be a file in the post folder`);
    return `<img loading="lazy" src="${src}"`;
  });
  html = html.replace(/<p>(<img [^>]+>)<\/p>\s*<p><em>([\s\S]*?)<\/em><\/p>/g, '<figure>$1<figcaption>$2</figcaption></figure>');
  html = html.replace(/<p>(<img [^>]+>)<\/p>/g, '<figure>$1</figure>');
  return html;
}

const READ_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h7v2H5v8h8v-5h2v7H3zM11 3h6v6h-2V7h-2v2h-2v2H9V9h2V7h2V5h-2z"/></svg>';
const MAIL_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 4h16v12H2V4zm2 2v1l6 4 6-4V6l-6 4-6-4zm0 3v5h12V9l-6 4-6-4z"/></svg>';
const subscribe = () => '<aside class="subscribe" aria-label="Email subscription"><h2>New essays, by email</h2>'
  + '<p>Software engineering, space, and the occasional detour. Subscribe for free on Substack.</p>'
  + `<a class="button" href="${SUBSCRIBE_URL}">${MAIL_ICON}Subscribe by email</a><span class="hint">Signup opens on Substack.</span></aside>`;

const PERSON = { '@type': 'Person', '@id': `${SITE}/#person`, name: 'Mohamed Ashour', url: `${SITE}/` };
// JSON inside <script>: escape '<' so content can never close the element.
const jsonLd = (data) => `<script type="application/ld+json">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`;

function shell({ title, description, canonical, image = `${SITE}/og.png`, type = 'website', body, current, date = null, ld = null }) {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + `<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${canonical}">`
    + `<meta property="og:type" content="${type}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${canonical}">`
    + '<meta name="author" content="Mohamed Ashour"><meta property="og:site_name" content="Mohamed Ashour">'
    + (date ? `<meta property="article:published_time" content="${date}"><meta property="article:author" content="${SITE}/">` : '')
    + (image ? `<meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${image}">` : '')
    + `<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">`
    + (ld ? jsonLd(ld) : '')
    + '<link rel="stylesheet" href="/blog/blog.css"><link rel="icon" href="/favicon.svg"><link rel="alternate" type="application/rss+xml" title="Mohamed Ashour · Blog" href="/blog/feed.xml">'
    + `<meta name="theme-color" content="#141c38">${themeScript}</head><body><a class="skip" href="#content">Skip to content</a><nav aria-label="Main">`
    + '<a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt=""><span>Mohamed Ashour</span></a>'
    + `<div class="links"><a href="/">Portfolio</a><a href="/blog/"${current ? ' aria-current="page"' : ''}>Blog</a><a href="https://blog.m-ashour.space/">Substack</a>${themeButton}</div></nav>`
    + `<main id="content">${body}</main><footer>© Mohamed Ashour · <a href="/blog/feed.xml">RSS</a></footer></body></html>`;
}

function articlePage(post, newer, older) {
  let body = '<a class="back" href="/blog/">All posts</a><header class="post-header">'
    + `<h1>${esc(post.title)}</h1><p class="meta">Mohamed Ashour · <time datetime="${post.date}">${meta(post)}</time></p>`
    + (post.subtitle ? `<p class="intro">${esc(post.subtitle)}</p>` : '')
    + `<img class="post-cover" src="cover.svg" width="240" height="104" alt="${esc(post.coverAlt)}"></header>`
    + `<article class="article">${post.html}</article>`;
  if (post.substackUrl) body += '<aside class="read-substack" aria-label="Read on Substack"><p>This essay is also on Substack, where the comments and discussion happen.</p>'
    + `<a class="button outline" href="${esc(post.substackUrl)}">${READ_ICON}Read on Substack</a></aside>`;
  body += subscribe();
  if (newer || older) {
    body += '<nav class="post-nav" aria-label="More posts">';
    if (newer) body += `<a href="/blog/${newer.slug}/"><span>Newer post</span>${esc(newer.title)}</a>`;
    if (older) body += `<a class="older" href="/blog/${older.slug}/"><span>Older post</span>${esc(older.title)}</a>`;
    body += '</nav>';
  }
  const canonical = `${SITE}/blog/${post.slug}/`;
  const image = post.og ? canonical + 'og.png' : `${SITE}/og.png`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.description,
    datePublished: post.date, url: canonical, mainEntityOfPage: canonical, image, author: PERSON, publisher: PERSON,
    wordCount: post.words, inLanguage: 'en', ...(post.substackUrl ? { sameAs: post.substackUrl } : {}),
  };
  return shell({ title: `${post.title} | Mohamed Ashour`, description: post.description, canonical, image, type: 'article', body, current: true, date: post.date, ld });
}

function indexPage(posts) {
  let body = '<header class="writing-title"><h1>Blog</h1><p class="intro">Notes on software engineering, space, and the ideas behind the work.</p></header>';
  if (!posts.length) body += '<p class="empty">No posts yet. Older essays are on <a href="https://blog.m-ashour.space/">Substack</a>.</p>';
  for (const p of posts) {
    body += `<a class="entry" href="/blog/${p.slug}/"><div class="copy"><p class="meta">${meta(p)}</p><h2>${esc(p.title)}</h2>`
      + `<p class="description">${esc(p.subtitle || p.description)}</p><span class="read">Read post</span></div>`
      + `<img src="/blog/${p.slug}/cover.svg" width="240" height="104" alt=""></a>`;
  }
  body += subscribe();
  const ld = { '@context': 'https://schema.org', '@type': 'Blog', name: 'Mohamed Ashour · Blog', url: `${SITE}/blog/`, author: PERSON,
    blogPost: posts.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: `${SITE}/blog/${p.slug}/`, datePublished: p.date })) };
  return shell({ title: 'Blog | Mohamed Ashour', description: 'Essays by Mohamed Ashour on software engineering, space, and the ideas behind the work.', canonical: `${SITE}/blog/`, body, current: true, ld });
}

function feed(posts) {
  const items = posts.map((p) => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}/</link><guid>${SITE}/blog/${p.slug}/</guid><pubDate>${new Date(p.date + 'T00:00:00Z').toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Mohamed Ashour · Blog</title><link>${SITE}/blog/</link><description>Essays on software engineering, space, and the ideas behind the work.</description><language>en</language>${items}</channel></rss>\n`;
}

/** Newest-first post summaries for the homepage's Latest writing section. */
export async function listPosts(root = '.') {
  const src = join(root, 'blog'), posts = [];
  let names; try { names = await readdir(src); } catch { return []; }
  for (const slug of names.sort()) {
    if (!SLUG.test(slug)) continue;
    let source; try { source = await readFile(join(src, slug, 'index.md'), 'utf8'); } catch { continue; }
    const { title, subtitle, description, date } = parsePost(slug, source);
    posts.push({ slug, title, subtitle, description, date, when: longDate(date) });
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

/** Reads blog/, writes dist/blog/. Pass a Playwright browser to also render 1200×630 social images. */
export async function buildBlog({ root = '.', out = 'dist', browser = null } = {}) {
  const src = join(root, 'blog'), dest = join(out, 'blog');
  await mkdir(dest, { recursive: true });
  await copyFile(join(src, 'blog.css'), join(dest, 'blog.css'));
  const posts = [];
  for (const slug of (await readdir(src)).sort()) {
    if (!(await stat(join(src, slug))).isDirectory()) continue;
    if (!SLUG.test(slug)) throw new Error(`blog/${slug}: folder names must be lowercase-hyphenated slugs`);
    const files = await readdir(join(src, slug));
    if (!files.includes('index.md') || !files.includes('cover.svg')) throw new Error(`blog/${slug} needs index.md and cover.svg`);
    const assets = new Set(files.filter((f) => f !== 'index.md'));
    for (const f of assets) if (!ASSET.test(f)) throw new Error(`blog/${slug}/${f}: only images belong next to index.md`);
    const post = parsePost(slug, await readFile(join(src, slug, 'index.md'), 'utf8'));
    post.html = articleHtml(post, assets);
    post.words = words(post.html);
    post.assets = assets;
    posts.push(post);
  }
  posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  for (const [i, post] of posts.entries()) {
    const dir = join(dest, post.slug);
    await mkdir(dir, { recursive: true });
    for (const f of post.assets) await copyFile(join(src, post.slug, f), join(dir, f));
    if (browser) {
      // Social cards cannot use SVG: draw the pixel cover on the page background at 5x.
      const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
      const svg = await readFile(join(src, post.slug, 'cover.svg'), 'utf8');
      await page.setContent(`<body style="margin:0;background:#141c38;display:grid;place-items:center;height:630px"><img style="width:1200px;height:520px;image-rendering:pixelated" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body>`);
      await page.screenshot({ path: join(dir, 'og.png') });
      await page.close();
      post.og = true;
    }
    await writeFile(join(dir, 'index.html'), articlePage(post, posts[i - 1], posts[i + 1]));
  }
  await writeFile(join(dest, 'index.html'), indexPage(posts));
  await writeFile(join(dest, 'feed.xml'), feed(posts));
  return posts.map(({ slug, title, date }) => ({ slug, title, date }));
}
