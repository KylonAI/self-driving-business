# Competitor radar

What your competitors are running and posting, every Monday, with three things worth testing yourself.

- **Their Meta ads.** Each competitor's active ads from the public Meta Ad Library, grouped so copies of one ad count once, with how long each has run. An ad that has run for weeks is the only public sign it is being kept.
- **Their posts.** The last 14 days on each competitor's own X, LinkedIn, TikTok and YouTube accounts, with posts that carry a sponsor marker or a discount code flagged. Creator posts about them are not read by this template.
- **What is new, and what to test.** Compared with last week: new ads, more or fewer running, and three test ideas for your business, each linked to the ad or post it comes from.

It reads public ad libraries and posts. It never runs ads or posts: test ideas are drafts. See the page on [kylon.io](https://kylon.io/use-cases/competitor-radar?utm_source=github&utm_medium=referral&utm_campaign=competitor-radar).

## What runs each step

| Step in the launch prompt | What runs it |
| --- | --- |
| 1 Three to five competitors and their accounts | the agent, with [`SKILL.md`](skills/competitor-radar-practice/SKILL.md) |
| 2 Meta ads and 14 days of posts | [`weekly-competitor-brief.ts`](skills/competitor-radar-practice/code/automations/weekly-competitor-brief.ts), the competitors' own accounts only |
| 2 Creator posts that mention them | not included (the template reads only each competitor's own accounts) |
| 3 One brief | the same run's report |
| 4 Three angles, and copy for the one picked | the report, then [`prompts/angle-to-ad.md`](skills/competitor-radar-practice/prompts/angle-to-ad.md) |
| 5 An App with one row per ad and post | not included (the weekly state keeps last week's ads for the comparison only) |
| 6 The brief every Monday | the Automation on a Monday schedule |

A brief, with made-up data:

```
Competitor radar, 2026-11-30
Brightline Dental: 14 active ads (12 last week), 3 new this week.
  Longest-running: [Same day crowns, no second visit], 61 days live.
Northside Smiles: 4 active ads, none new. TikTok quiet.
New this week
• Brightline started [a free whitening consult offer].
Worth testing for us
1. Brightline has run [the no-second-visit hook] for 61 days. Test a reel that shows the whole visit in 30 seconds.
2. ...
No data: Northside Smiles TikTok (no answer from the reader)
```

## Set it up for a client

1. Add `skills/competitor-radar-practice/` from this folder as a workspace skill in Kylon (or point your own agent at it).
2. In the client's Room, paste the launch prompt below, or ask: "Set up a competitor radar with the competitor-radar-practice skill." The agent asks for the competitors, finds and confirms their Facebook pages and accounts, runs the first brief and shows it.
3. Fill the placeholders in `weekly-competitor-brief.ts` (competitors, one sentence about the client, model), rehearse with `DRY_RUN = true`, then save it as an Automation with cron `0 9 * * 1` in the client's time zone.

The launch prompt:

```text
Watch our competitors' ads and posts and show me what they are doing first. Then help us act on it one step at a time, and wait for my OK before you move on.

1. Ask for three to five competitors, by name or website. Find their official pages and accounts. Do not ask me to connect anything yet.
2. Pull each competitor's active Meta ads with how long each has run, their posts from the last 14 days on X, LinkedIn, TikTok and YouTube, and creator posts that mention them.
3. Give me one brief: what each one is pushing now, which ads have run longest (those are working), and what is new this week, with a link to every ad and post.
4. Suggest three angles worth testing for us, and draft the ad copy and an image brief for the one I pick.
5. Make an App with one row per ad and post, so the history builds up week by week.
6. Send me the brief every Monday, new items only.

Rules: never run ads or post anything without my approval. Start with step 1.
```

## What has been tested

| Part | Status |
| --- | --- |
| `weekly-competitor-brief.ts` | Generalised from the competitor ad radar and the daily competitor social scans we run for our own market. Strict TypeScript check passes. Dry runs (`DRY_RUN = true`: posts nothing, saves no state) on three well-known public software companies plus one made-up name: Meta ads read for all three real ones (one page of about 20 ads each), 22 posts from X, LinkedIn and TikTok, the brief written by the model, 20 to 40 seconds. A second dry run with a made-up previous week reported the change in active ads. The made-up name returned no ads and no posts without an error, so **check every handle at setup**: a wrong handle reads as quiet, not as a failure. Not yet run for a client or saved as a live Automation from this file. After review fixes (paid markers no longer match phrases like "code review", copies of one ad merged around its oldest copy, the same X and TikTok field mapping as the social pack, every concept compared with last week (new only if it also started since the last check, stopped left blank when the read was partial), an unread competitor keeping last week's entry): dry run again on the same three companies, 20 ads each, 23 posts, about 20 seconds; with a made-up previous week it reported one company going from 18 to 20 active ads and the new concepts. Nine paid-marker cases pass as a quick check. |
| Ads beyond the first page | **Not tested.** The provider that answered returned one page (about 20 ads) and no next page, so a competitor with more ads shows only its first 20. |
| Posting and saved state | **Not run.** A dry run never posts or saves. |
| `prompts/angle-to-ad.md` | Not run as written. |

## License

[MIT](../LICENSE)
