---
name: seo-geo-audit-practice
description: Set up a weekly SEO and AI search audit for one website in Kylon. Checks the site's plumbing page by page (robots rules for AI crawlers, sitemap, llms.txt, canonical, noindex, titles, descriptions, headings, structured data, share images), asks ChatGPT with web search and Gemini with Google Search the buyer questions that matter, records whether the site is cited, only named or left out and who wins instead, turns the non-rival winners into a list of sites to get named on, and reports only what changed each week. Fixes and new pages are drafted for a person to approve. Use when someone asks for an SEO audit, an AI search or GEO visibility check, why ChatGPT does not recommend them, or a weekly site health report.
---

# SEO and AI search audit

One site, one Room. The first check runs in the conversation and shows its result before anything is saved; the weekly check is an Automation that posts one report in the Room. The agent reads and drafts; a person approves every change to the site.

## Before building anything

Ask, one question at a time, and write each answer into the Room guideline with the person's name and the date:

1. The site address (the canonical host, with or without www).
2. How people write the business name, so a mention without a link is still caught.
3. Five to fifteen questions a buyer asks before choosing a business like this one. Offer a draft list from the site's own pages and let them edit it. Include two or three that name the business, the rest should not.
4. Optional: the website addresses of their main rivals, so those sites stay out of the "where to get named" list. Skip if they don't know.
5. Who approves changes to the site, and the day and time zone for the weekly report.

Do not ask them to connect anything before the first result. Google Search Console is offered after it, as a way to pick questions from real searches.

## First result, in the conversation

Run the checks in `code/automations/weekly-seo-geo-check.ts` once with `DRY_RUN = true` (or the same steps by hand), then write the score card with `prompts/scorecard.md`. Show it before proposing the weekly Automation.

## Build

| Step | What runs it |
| --- | --- |
| Weekly check and report | `code/automations/weekly-seo-geo-check.ts`, cron `0 8 * * 1` in the client's time zone |
| Fix drafts and a new page | `prompts/fix-drafts.md`, when the owner asks or after the report |
| How the site part works | `references/site-check.md` |
| How the AI answer part works | `references/ai-answers.md` |

## Rules that hold everywhere

- Read only. The Automation never changes the site; fixes are drafts the owner approves and publishes.
- Report only numbers the check produced. Never estimate traffic, rankings or what a fix will bring.
- One snapshot of AI answers is not a trend: each question is asked once per engine per week, and answers vary. Say so when a number moves by one.
- When the owner corrects a report, write the rule into the guideline with their name and the date and follow it from the next report on.
