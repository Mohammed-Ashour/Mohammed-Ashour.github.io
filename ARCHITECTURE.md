# Mohamed Ashour’s portfolio architecture

## Purpose

Publish an illustrated portfolio, plain CV, PDF and blog as static files.

## Scope and Assumptions

As of December 12, 2026, the Node build publishes `dist/`. The legacy Jekyll site is outside this build.

## System Overview

The build renders trusted Markdown and repository templates. Browser scripts add navigation and theme controls to the generated HTML.

## Architecture Diagram

```text
cv.md ──┬─ plain template ── plain.html ── Chromium ── PDF
        └─ portfolio template + artwork + latest posts ── index.html
blog/ ──── blog renderer ── archive, articles, RSS, social images
portfolio/theme.mjs ── portfolio and blog renderers
```

## Runtime Entry Points

`npm run build` runs `scripts/build.mjs`. The published entry points are `/`, `/plain.html` and `/blog/`.

## Architectural Layers

`scripts/build-portfolio.mjs` maps CV headings to sections. `scripts/build-blog.mjs` parses posts and exposes the post list to the portfolio. Both import the theme button and startup script from `portfolio/theme.mjs`.

## External Integrations

GitHub Actions runs the checks and deploys to GitHub Pages on pushes to `master`. The blog links to Substack. Fonts and artwork ship with the site.

## Core Data Flow (Current)

The browser reads `ashour-cv-theme` from local storage before rendering. Without a saved choice it follows the system preference. The plain CV and its PDF use independent styles.

## Module Ownership Boundaries

Edit `cv.md` for CV content, `portfolio/work.mjs` for featured work, and `blog/<slug>/index.md` for articles. Edit `portfolio/objects.mjs` and `portfolio/palette.css` for sprites and their colors. Do not edit generated pages.

## Architecture Change Protocol

Run `npm run build`, `npm test` and `python3 scripts/check-pdf.py` before publishing. Keep the portfolio mapping and navigation checks in sync when roles change.

## Future Clarifications

The external writing editor is maintained outside this repository.
