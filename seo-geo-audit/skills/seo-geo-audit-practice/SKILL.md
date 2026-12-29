---
name: seo-geo-audit-practice
description: Set up a weekly SEO and AI search audit for one website in Kylon. Checks the site's plumbing page by page (robots rules for AI crawlers, sitemap, llms.txt, canonical, noindex, titles, descriptions, headings, structured data, share images), asks up to five search-grounded AI engines (ChatGPT, Gemini, Claude, Perplexity, and Google AI Overviews) the buyer questions that matter with repeated runs and 95% noise bands, turns non-rival winners into a list of sites to get named on, and reports only what changed each week. Fixes and new pages are drafted for a person to approve. Use when someone asks for an SEO audit, an AI search or GEO visibility check, why ChatGPT does not recommend them, or a weekly site health report.
---

# SEO and AI search audit

One site, one Room. The first check runs in the conversation and shows its result before anything is saved; the weekly check is an Automation that posts one report in the Room. The agent reads and drafts; a person approves every change to the site.

## Before building anything

Before asking the owner anything, infer as much as you can from any pre-loaded V3 diagnosis (`seo-diagnosis:<scanId>`), the workspace context, and the live site. Put all setup guesses on **one prefilled card** marked as guesses so the owner only corrects what is wrong, and write the confirmed answers into the Room guideline with their name and date:

1. The site address (the canonical host, with or without www).
2. How people write the business name, so a mention without a link is still caught.
3. Buyer questions: start with 12 questions (or 5 to 15) for the first quick V3 score card, then expand to 30 to 50 questions from Google Search Console queries and sales calls once the weekly Automation is set up. Keep most questions unbranded; include two or three brand questions.
4. Sampling tier: **Light** (12 questions, 2 engines, 1 run, fast baseline) or **Scaled** (30 to 50 questions, 5 engines: ChatGPT, Gemini, Claude, Perplexity, Google AI Overview, 3 runs each = ~450 to 750 answers/week; run one week first to measure cost).
5. Optional: the website addresses of their main rivals, so those sites stay out of the "where to get named" list. Skip if they don't know.
6. Who approves changes to the site, and the day and time zone for the weekly report.

Do not ask them to connect anything before the first result. Google Search Console is offered after it, as a way to expand the question list from real searches.

Check which Agent will run the check. Use a Kylon-hosted Agent unless the workspace has a paid plan or a credit pack: a connected Agent on someone's own computer cannot pay for the AI calls with free credits, and the run stops with HTTP 402 (`references/ai-answers.md`, "Who pays for the AI calls"). If you are that connected Agent, tell the owner before the first run.

## First result, in the conversation

Run the checks in `code/automations/weekly-seo-geo-check.ts` once with `DRY_RUN = true` (start with `RUNS_PER_QUESTION = 1` for a quick interactive score card), then write the score card with `prompts/scorecard.md`. Show it before proposing the weekly Automation.

## Build

| Step | What runs it |
| --- | --- |
| Weekly check and report | `code/automations/weekly-seo-geo-check.ts`, cron `0 8 * * 1` (Light) or `0,25,50 8 * * 1` (Scaled multi-pass resume) in the client's time zone |
| Fix drafts and a new page | `prompts/fix-drafts.md`, when the owner asks or after the report |
| How the site part works | `references/site-check.md` |
| How the AI answer part works | `references/ai-answers.md` |

## Rules that hold everywhere

- Read only. The Automation never changes the site; fixes are drafts the owner approves and publishes.
- Report only numbers the check produced. Never estimate traffic, rankings or what a fix will bring.
- Respect the noise band: always report the 95% margin of error and never call a week-over-week shift an increase or drop when `week_over_week.signal` is `within_noise`.
- A run that stops with HTTP 402, or because no engine answered, has no result. Tell the owner why it stopped; never present it as 0 citations.
- When running Scaled sampling for the first time, review the logged `usage_by_engine` and credit spend after week 1 before locking in the recurring cadence.
- When the owner corrects a report, write the rule into the guideline with their name and the date and follow it from the next report on.
