# Social media intelligence

What actually works on each of your social accounts, measured against the account's own normal, and three things to do in the next two weeks.

- **Each account against itself.** Up to the last 30 public posts on X, LinkedIn, Instagram, TikTok or YouTube (one read per platform: often about 20 on X, 12 on Instagram, 15 on YouTube). A hit is a post at three times the account's own median, so a small account is never compared with a big one.
- **Which kinds of post make the hits.** Each post is sorted into a type (how-to, opinion, customer story, offer and so on) and the hits are counted per type. Posts that got views but almost no replies or shares are called out.
- **Actions you can check.** Three actions, each tied to the account's own posts and carrying a number to beat. Every two weeks the check runs again and says what moved.

It reads public posts only. It never posts, replies or follows: post drafts wait for a person. See the page on [kylon.io](https://kylon.io/use-cases/social-media-intelligence?utm_source=github&utm_medium=referral&utm_campaign=social-media-intelligence).

## What runs each step

| Step in the launch prompt | What runs it |
| --- | --- |
| 1 Which accounts | the agent, with [`SKILL.md`](skills/social-media-intelligence-practice/SKILL.md) |
| 2 Up to the last 30 posts against the account's median | [`account-check.ts`](skills/social-media-intelligence-practice/code/automations/account-check.ts) |
| 3 Three actions for two weeks | the same run's report |
| 4 Next week's five posts | [`prompts/weekly-posts.md`](skills/social-media-intelligence-practice/prompts/weekly-posts.md) |
| 5 Connect and schedule approved posts | not included (connect the account in Kylon; a person approves each post) |
| 6 Re-check every two weeks | the Automation on a twice-a-month schedule |

A report, with made-up data:

```
Social account check, 2026-11-30
• X @harborclinic: 30 posts, median 41 likes + comments + shares, hit rate 10%, 4.5 posts a week.
  Hits came from customer stories. Best post: [the 7-minute crown]
• Instagram @harborclinic: 24 posts, median 1,180 views, hit rate 8%.
Seen but not picked up
• [Whitening offer reel]: 3,900 views, 2 replies and shares.
Next two weeks
1. X: two customer stories a week like [the 7-minute crown]. Beat a 10% hit rate.
2. Instagram: open reels with the result, not the offer. Beat a median of 1,180 views.
3. Both: post before 9am New York time, when most hits went out. Hold 4.5 posts a week.
```

## Set it up for a client

1. Add `skills/social-media-intelligence-practice/` from this folder as a workspace skill in Kylon (or point your own agent at it).
2. In the client's Room, paste the launch prompt below, or ask: "Check our social accounts with the social-media-intelligence-practice skill." The agent asks for the handles, confirms each one is the client's own account, runs the first check and shows it.
3. Fill the placeholders in `account-check.ts` (accounts, time zone, model), rehearse with `DRY_RUN = true`, then save it as an Automation with cron `0 9 1,15 * *` in the client's time zone.
4. To publish approved posts, the client connects the account in Kylon. Nothing posts without a person's approval.

The launch prompt:

```text
Check how our social accounts are really doing and show me the result first. Then help us post better one step at a time, and wait for my OK before you move on.

1. Ask which accounts we run on X, LinkedIn, Instagram, TikTok or YouTube. Read their public posts. Do not ask me to connect anything yet.
2. For each account, take the last 30 posts and compare each with the account's own median: which kinds of post work, the three best posts, posts that got views but no replies or shares, and when we post.
3. Give me three actions for the next two weeks, each tied to our own posts and to a number we will check again in two weeks.
4. Draft next week's five posts from what works. I approve each one.
5. When I am ready to publish, connect the account and schedule the approved posts.
6. Re-check every two weeks against the same numbers and tell me what moved.

Rules: never post, reply or message anyone without my approval. Start with step 1.
```

## What has been tested

| Part | Status |
| --- | --- |
| `account-check.ts` | Generalised from the X account check and the competitor social scans we run every day. Strict TypeScript check passes. Dry run (`DRY_RUN = true`: posts nothing, saves no state) on five public accounts, one per platform: X 20 posts, LinkedIn company page 30, TikTok 30, YouTube 15, Instagram 12, all read, report written by the model, 40 to 50 seconds. A second dry run with a made-up check from two weeks earlier reported what moved for that account. The first dry run caught a LinkedIn company read sent the wrong way (fixed and rerun) and a YouTube channel with an empty public feed (reported as no public posts, not zero). X does not always return view counts, so on X the score is likes + comments + shares. Not yet run for a client or saved as a live Automation from this file. After review fixes (posting hours in the client's time zone, post types reported as unavailable when the labelling call fails, an unread account keeping its previous numbers): dry run again on the same five accounts, X 20, LinkedIn 30, TikTok 20, YouTube 15, Instagram 12, about 35 seconds, with posting hours named in the given time zone; the two-week comparison run reported what moved. |
| Posting and saved state | **Not run.** A dry run never posts or saves, so the Room message and the two-week comparison across real runs are untested from this file. |
| `prompts/weekly-posts.md`, `prompts/two-week-plan.md` | Not run as written. |

## License

[MIT](../LICENSE)
