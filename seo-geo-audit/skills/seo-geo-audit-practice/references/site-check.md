# Site check

Part 1 of `weekly-seo-geo-check.ts`. Read only: plain HTTP GETs with redirects not followed, so a redirect is reported as what it is.

## What it checks

- **robots.txt:** present, has a `Sitemap:` line, and does not block the whole site for any of the crawlers AI assistants and search engines use (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended, Googlebot, Bingbot). A crawler with no group of its own falls back to the `*` group.
- **llms.txt:** present. It gives AI assistants a short index of the site. Missing is a P3, not an error.
- **sitemap.xml:** present, nested sitemaps followed (up to ten). The homepage plus the first `PAGE_LIMIT` URLs are checked each week.
- **Each page:** returns 200; canonical present and pointing at itself; not `noindex`; a `<title>` (flagged when over 65 characters), a meta description, an `<h1>`, JSON-LD structured data, and an `og:image` or `twitter:image` that loads.

## Severity

- **P1:** stops a page from being found at all: a sitemap page that does not return 200, `noindex`, a crawler blocked in robots.txt, no sitemap.
- **P2:** makes search or AI answers read the wrong page or nothing useful: canonical missing or pointing elsewhere, no title, a broken share image.
- **P3:** costs clicks or clarity: long title, no description, no `<h1>`, no structured data, no share image, no llms.txt.

## Week over week

Findings are saved as state keyed by check and page. The next run reports new ones and the ones that disappeared (fixed). A dry run never saves, so the first real run is the baseline.

## Pitfalls we hit

- Share image URLs are HTML-escaped in the page (`&amp;`). Decode them the way crawlers do, or the image URL loses its parameters and looks broken.
- A share image can return 200 with an empty body. Treat a non-image answer as broken.
- Sites behind a bot wall answer 403 to plain requests. That is reported as a page problem; check by hand before telling the owner the page is down.
