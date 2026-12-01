# Account check

`code/automations/account-check.ts`, one report for every account in `ACCOUNTS`.

## The numbers

- **Score:** views when the platform shows them for at least 80% of the posts (TikTok, YouTube, Instagram reels), otherwise likes + comments + shares (LinkedIn, and X when the reader returns no views). The report names which one it used.
- **Median:** of the score over the newest posts read (up to `POSTS_PER_ACCOUNT`, 30).
- **Hit:** a post at `HIT_MULTIPLE` (3) times the median or more. Hit rate is hits over posts read.
- **Seen but not picked up:** only where views exist. Posts at or above the median in views and in the bottom quarter for replies and shares per view. These reached people and did not start anything.
- **Posts per week:** posts read over the days between the oldest and newest of them.
- **Busiest hours:** the three hours most posts went out, in the client's time zone (`TIME_ZONE`). The report names that time zone.
- **Post types:** if the labelling call fails, the types are reported as unavailable for that run, never as "other".
- **Saved state:** an account that cannot be read on a run keeps its previous numbers and their date, so the next comparison still has a baseline.
- **Types:** one tool-free model call sorts each post into one of eight types (how-to or tip, opinion or take, customer or result story, product or offer, behind the scenes, news or event, question or poll, other). Hits are counted per type by the code.

## Every two weeks

The run saves median, hit rate, posts per week and the score used, per account. The next run passes those to the report as `two_weeks_ago`, and the report says what moved. If the score changed (views appeared or disappeared), the numbers are not comparable; say so.

## Pitfalls we hit

- A 12,000-view post with zero reposts looked like a hit by views alone. Seen but not picked up exists for that case.
- Short handles collide across platforms and owners. Confirm each one before the first check.
- X readers differ in what they return; some give no views. Do not mix a views median with an engagement median across two runs.
- A YouTube channel can have an empty public feed. The report says "no public posts found" rather than zero.
