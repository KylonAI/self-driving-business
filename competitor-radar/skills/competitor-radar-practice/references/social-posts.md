# Reading posts

`social()` in `weekly-competitor-brief.ts` reads only the accounts set for each competitor, keeps the last `WINDOW_DAYS` (14), and sorts by engagement.

| Platform | Read |
| --- | --- |
| X | `treg.x.user.posts` `{ username }`; retweets dropped |
| LinkedIn company page | `harvestapi.linkedin.company.posts`, query `{ companyUniversalName, page: 1 }` |
| TikTok | `anyapi.tiktok.user.videos` `{ handle }`; `paidPartnership` marks paid posts |
| YouTube | the channel's public feed by channel id |

A post is marked paid when the platform says so or the text carries `#ad`, `#sponsored`, `sponsored by`, `paid partnership` or a discount code (an upper-case token with a digit, or five or more capitals, right after "code"). Ordinary phrases such as "code review" or "we sponsor" do not count.

Only the competitor's own accounts are read. Creator posts that mention a competitor are not part of this template.

A channel that reads fine but has no posts in 14 days is quiet. A channel that fails is listed under No data with the reason. A handle that does not exist reads as quiet, which is why handles are confirmed at setup.
