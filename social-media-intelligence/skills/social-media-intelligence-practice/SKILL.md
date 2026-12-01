---
name: social-media-intelligence-practice
description: Set up a social account check in Kylon for a business's own accounts on X, LinkedIn, Instagram, TikTok or YouTube. Reads up to the last 30 public posts per account, measures each post against the account's own median (a hit is 3x), sorts posts into types to show which kinds make the hits, finds posts that got views but no replies or shares, and gives three actions for the next two weeks, each with a number that the next check measures again. Drafts next week's posts for a person to approve. Use when someone asks for a social media audit, why their posts do not take off, what to post next, or a regular social performance report.
---

# Social media intelligence

The accounts the business runs, checked against themselves. The first check runs in the conversation; the regular one is an Automation that posts one report in the Room every two weeks. The agent reads and drafts; a person approves every post.

## Before building anything

Ask, one question at a time, and write each answer into the Room guideline with the person's name and the date:

1. Which accounts the business runs: platform and handle. For LinkedIn, whether it is a company page or a person.
2. Confirm each handle is theirs: open the profile and check the name and bio. Similar handles belong to other people (a magazine and a software company can share a short name).
3. The goal for the next two weeks: more hits, a steadier rhythm, or more replies and shares.
4. Who approves posts, and the time zone.

Reading public posts needs no connection. Connecting an account is only for publishing approved posts.

## First result, in the conversation

Run `code/automations/account-check.ts` once with `DRY_RUN = true` and show its report. Then offer `prompts/weekly-posts.md` and the two-week schedule.

## Build

| Step | What runs it |
| --- | --- |
| Account check and report | `code/automations/account-check.ts`, cron `0 9 1,15 * *` in the client's time zone |
| Two-week plan in more depth | `prompts/two-week-plan.md` |
| Next week's posts | `prompts/weekly-posts.md` |
| How the numbers are made | `references/account-check.md` |
| Where the posts come from | `references/data-sources.md` |

## Rules that hold everywhere

- Every number comes from the code over public posts. The model only sorts posts into types and writes sentences around the numbers.
- An account is only compared with itself. Never compare an X account's numbers with an Instagram account's as if they meant the same.
- Never recommend bought engagement, engagement pods or follow-for-follow.
- Never post, reply, like or follow. Drafts wait for a person.
- Product launches and paid promotion ride other distribution. Point them out; do not tell the client to post more launches to get more hits.
