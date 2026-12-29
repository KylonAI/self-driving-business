# SEO and AI search audit

A site check that also asks up to five AI search engines (ChatGPT, Gemini, Claude, Perplexity, and Google AI Overviews) what they say about your market, every week.

- **Unblended SEO health and AI visibility readiness.** Technical crawl health, AI crawler `robots.txt` access, and AI answer citations are reported separately so a clean site never hides missing AI answers. (When starting from the hosted V3 audit on `kylon.io`, live HTTP crawler probes for `Googlebot`, `Bingbot`, `OAI-SearchBot`, `Claude-SearchBot`, and `PerplexityBot` are also included in the baseline handoff.)
- **The site, page by page.** Robots rules for AI crawlers, the sitemap, llms.txt, and on each page the canonical tag, noindex, title, description, heading, structured data and share image. Every problem names its page.
- **The AI answers, at real sample size.** Your buyers' questions (30 to 50 from Search Console and sales calls, or 12 for a quick V3 baseline) go to ChatGPT (web search), Gemini (Google Search grounding), Claude (web search), Perplexity (`perplexity/sonar`), and Google AI Overviews (`anyapi.google.serp.ai_overview`). Answers separate **cited with a link** from **named without a link**, and repeated runs (`RUNS_PER_QUESTION = 3`, ~600 answers/week at 40 questions) with a 95% noise band separate real changes from run-to-run variance, with automatic multi-pass resume so large samples never time out.
- **Where to get named.** The sites that win the answers you are left out of, minus the rival sites you list: review sites, "best of" lists, directories, news and community pages. Getting listed or mentioned there is the off-site step, ranked by how many of your missed questions each one wins.
- **Only what changed.** From the second week the report says what is new, what was fixed, whether the citation rate moved outside normal noise, and the fix it would draft next.

It reads public pages and queries search-grounded models through the Kylon proxy (no extra provider keys required). It never changes the site: fixes are drafted for a person to approve. The AI calls use your workspace's Kylon credits; see [which Agent should run it](#which-agent-should-run-it). Try the free live V3 check on [kylon.io](https://kylon.io/use-cases/seo-geo-audit?utm_source=github&utm_medium=referral&utm_campaign=seo-geo-audit).

## What runs each step

| Step in the launch prompt | What runs it |
| --- | --- |
| 1 Prefilled site address, brand name, and starter questions | the agent, with [`SKILL.md`](skills/seo-geo-audit-practice/SKILL.md) |
| 2 Check the homepage and sitemap pages | [`weekly-seo-geo-check.ts`](skills/seo-geo-audit-practice/code/automations/weekly-seo-geo-check.ts), part 1 |
| 3 Ask ChatGPT, Gemini, Claude, Perplexity and Google AI Overviews | [`weekly-seo-geo-check.ts`](skills/seo-geo-audit-practice/code/automations/weekly-seo-geo-check.ts), part 2 |
| 4 One score card | the same run's report, or [`prompts/scorecard.md`](skills/seo-geo-audit-practice/prompts/scorecard.md) for the first one in chat |
| 5 Draft the fixes and one new page | [`prompts/fix-drafts.md`](skills/seo-geo-audit-practice/prompts/fix-drafts.md) |
| 6 Search Console and the weekly re-check | Search Console: not included (connect it in Kylon); weekly re-check: the Automation on a Monday schedule |

A report, with made-up data:

```
SEO and AI search check, 2026-12-15
40 pages checked, 36 without problems. AI answers cite the site in 42 of 560 (7.5% ± 2.2 pp), within normal variation against last week (±3.1 pp).
Fix first
• /services/implants: marked noindex, so search and AI answers skip it. Remove the tag.
• /pricing: canonical points to /pricing-old. Point it at itself.
AI answers by engine
• chatgpt: 12/120 (10.0%), cited for "same day crown cost"
• gemini: 9/120 (7.5%)
• claude: 8/120 (6.7%)
• perplexity: 10/120 (8.3%)
• google_ai_overview: 3/80 (3.8%, 40 no overview)
Where to get named
• reviews.example wins 6 of the questions you miss, including "best dentist for implants near me". New this week.
Next step
A page that answers "how long do implants take" in its first paragraph, drafted for you to approve.
Since last week: 1 new problem(s), 2 fixed.
```

## Which Agent should run it

Use a Kylon-hosted Agent. It can pay for the AI calls with any credits in the workspace, including free ones.

A connected Agent on your own computer (for example Claude Code or Codex) can only pay for them with credits from a paid plan or a credit pack. Free credits, such as sign-up, campaign and reward credits, normally don't count, even when the workspace shows a large balance: the calls are refused with HTTP 402 and the run stops with that reason.

## Set it up for a client

1. Add `skills/seo-geo-audit-practice/` from this folder as a workspace skill in Kylon (or point your own agent at it).
2. In the client's Room, paste the launch prompt below, or ask: "Set up the SEO and AI search audit with the seo-geo-audit-practice skill." The agent asks for the site and the questions, runs the first check and shows the score card before saving anything.
3. Fill the placeholders in `weekly-seo-geo-check.ts` (site, brand name, questions, model names, and optionally the rivals' own website addresses), choose `ENGINES` and `RUNS_PER_QUESTION` (3 for scaled tracking, 1 for a light check), rehearse with `DRY_RUN = true`, then save it as an Automation run by a Kylon-hosted Agent ([why](#which-agent-should-run-it)) with cron `0,25,50 8 * * 1` (scaled multi-pass resume) or `0 8 * * 1` (light check) in the client's time zone.
4. Optional: connect Google Search Console in Kylon so the questions come from real searches.

The launch prompt:

```text
Audit our website for search and AI answers and show me the V3 baseline result first. Wait for my approval before enabling any recurring schedule.

1. Before asking me anything, infer our canonical site address, business name, and initial buyer questions from any pre-loaded V3 diagnosis or our workspace and live site. Show your guesses on one prefilled card so I only correct what is wrong. Do not ask me to connect anything yet.
2. Check the homepage and priority pages from our sitemap: robots.txt rules for search and AI crawlers, llms.txt, titles, descriptions, canonical tags, indexing, structured data, and share images (plus any live crawler HTTP probe findings if a pre-loaded V3 diagnosis was passed in). List every problem with the page it is on.
3. Ask search-grounded AI engines (starting with ChatGPT and Gemini, expanding to Claude, Perplexity, and Google AI Overviews for the weekly run) our buyer questions. Separate answers where we are cited with a link from answers where we are only named without a link, and log who wins the missed questions.
4. Give me one unblended score card: SEO health, AI visibility readiness, live AI answers won and lost, and the three copy-paste fixes that matter most.
5. Draft those fixes and one new page for a question where a competitor is cited instead of us. Nothing is published until I approve it.
6. Offer to connect Google Search Console so the next check uses our real search data, and propose a weekly re-check that reports only what changed.

Rules: never change or publish anything on our site without my approval. Start with step 1.
```

The weekly template queries both real Google AI Overviews (`anyapi.google.serp.ai_overview` via Treg, counted separately as `no_overview` when Google does not display one) and Gemini with Google Search grounding, and reports each engine on its own line alongside ChatGPT, Claude, and Perplexity.

## What has been tested

| Part | Status |
| --- | --- |
| `weekly-seo-geo-check.ts` | Generalised from the weekly SEO/GEO report we run on our own site every Monday. Strict TypeScript check passes. Dry run (`DRY_RUN = true`: posts nothing, saves no state) on our own live site with 5 questions: 40 pages checked plus robots, sitemap, llms.txt and share images, 10 AI answers (5 per engine, 0 errors), the report written by the model, about 32 seconds. A second dry run with a made-up previous week found the fixed problem and the carried-over one, and said cited answers went from 1 to 2. Not yet run on a client's site or saved as a live Automation from this file. After review fixes (sitemap found through robots.txt and redirects, pages fetched exactly as listed, failed or empty AI answers counted as errors, "fixed" only for pages checked again, shared robots groups, share images checked for a real image): dry run again on the same site, 41 pages, 10 AI answers, 0 errors, about 30 seconds. With a made-up previous week that had a problem on a page outside this week's sample, that problem was kept, not reported as fixed. Five robots.txt cases, including two crawlers sharing one `Disallow: /`, pass as a quick check. |
| Citation targets (added 2026-12-13) | Strict TypeScript check passes. The ranking, rival filter, per-question winners and new or gone since last week were run on a made-up set of answers (two lost questions, one rival with a subdomain, one cited, one name-only and one failed answer) with and without a previous week: rivals and their subdomains drop out, only answers we are left out of count, rival addresses typed with https, www or capitals still match, a site is called gone only when it stopped winning any missed answer, and a week where every AI call fails compares nothing and keeps last week's list. Not yet run against live AI answers. |
| Scaled 5-engine sampling (added 2026-12-15) | Strict TypeScript check passes. Live 10-call proxy probe (2 questions × all 5 engines: ChatGPT `gpt-5.4` web search, Gemini `2.5-flash` grounding, Claude `sonnet-4-6` `web_search_20250305`, Perplexity `sonar` via OpenRouter, Google AI Overview via `anyapi.google.serp.ai_overview`): 10/10 HTTP 200 with citations (median latencies: Perplexity 2.7s, Gemini 8s, ChatGPT 9s, Google AI Overview 22s, Claude 22s). Wilson 95% interval and Agresti-Caffo noise threshold unit-tested across small and 600-answer samples. Full 600-call multi-pass Automation run not yet run live; run week 1 and audit logged `usage_by_engine` before locking in cadence. |
| Stopping on refused or failed AI calls (added 2026-12-29) | Strict TypeScript check passes. Run against a local stand-in for the Kylon proxy, with 4 questions, 5 engines and a made-up previous week. When model calls were refused with HTTP 402 (from the start or partway through), or when no engine answered, the run failed, posted nothing and left last week's baseline alone, in a dry run too. When one engine failed and the others answered, the report still went out. Not yet run on a live workspace whose credits are refused. |
| Posting and saved state | **Not run.** A dry run never posts or saves, so the Room message and the week-over-week state across real runs are untested from this file. |
| `prompts/scorecard.md`, `prompts/fix-drafts.md` | Not run as written. They follow the way we review our own report and hand fixes to the site owner. |

## License

[MIT](../LICENSE)
