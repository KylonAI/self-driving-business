---
name: competitor-radar-practice
description: Set up a weekly competitor radar in Kylon for a business. Reads each competitor's active ads in the public Meta Ad Library (grouped into concepts, with days live and copies) and its last 14 days of posts on X, LinkedIn, TikTok and YouTube, compares with last week, and posts one brief with what is new and three test ideas for the business, each linked to the ad or post behind it. Drafts ad copy for the idea the owner picks. Use when someone asks to watch competitors, see what ads competitors run, a competitor brief or radar, or ideas from what competitors are doing.
---

# Competitor radar

Three to five competitors, one brief a week in the client's Room. The first brief runs in the conversation; the weekly one is an Automation. The agent reads and drafts; nothing runs or posts without a person.

## Before building anything

Ask, one question at a time, and write each answer into the Room guideline with the person's name and the date:

1. Three to five competitors, by name or website.
2. For each, find and confirm: the Facebook page that runs its ads (the surest way to read the Ad Library), and its X handle, LinkedIn company page, TikTok handle and YouTube channel if it has them. Show what you found and let them correct it. A wrong handle reads as quiet, not as an error.
3. One sentence on what the client sells and to whom, so test ideas fit.
4. Who reads the brief, the day and the time zone.

No connection is needed. Slack or Gmail only if the brief should also go there.

## First result, in the conversation

Run `code/automations/weekly-competitor-brief.ts` once with `DRY_RUN = true` and show the brief. Then offer the Monday schedule and `prompts/angle-to-ad.md` for the idea they like.

## Build

| Step | What runs it |
| --- | --- |
| Weekly brief | `code/automations/weekly-competitor-brief.ts`, cron `0 9 * * 1` in the client's time zone |
| Copy and an image brief for a picked idea | `prompts/angle-to-ad.md` |
| Reading the Ad Library | `references/meta-ads.md` |
| Reading posts | `references/social-posts.md` |
| Writing the brief | `references/brief.md` |

## Rules that hold everywhere

- The Ad Library shows no spend and no results. Never estimate them and never say an ad works; say how long it has run.
- A failed read is never reported as zero. The code adds a No data line naming every channel it could not read.
- Never copy a competitor's words, claims or visuals into a test idea. Learn the angle, write it for the client.
- Never disparage a competitor in the brief.
- Never run ads or post. Copy and image briefs are drafts.
