# Where the posts come from

All reads go through the Kylon data catalog (`proxy.treg`) or the platform's own public feed. No account connection is needed to read.

| Platform | Read | Notes |
| --- | --- | --- |
| X | `treg.x.user.posts` `{ username }` | Routed: the catalog picks a provider. Retweets are dropped. Views may be missing. |
| LinkedIn company page | `harvestapi.linkedin.company.posts`, query `{ companyUniversalName, page: 1 }` | Takes query parameters, not a JSON body. The slug is the part after `/company/`. |
| LinkedIn person | `treg.linkedin.user.posts` `{ linkedin_handle, limit }` | The handle is the part after `/in/`. |
| Instagram | `treg.instagram.user.posts` `{ username }` | Usually the newest 12. Reels carry views; photos do not. |
| TikTok | `anyapi.tiktok.user.videos` `{ handle }` | Views, likes, comments, shares, saves. |
| YouTube | the channel's public feed `youtube.com/feeds/videos.xml?channel_id=` | The newest 15 videos with views and likes. The channel id is read from the `@handle` page, or set `youtubeChannelId`. Some cloud networks get errors from this feed; the catalog's YouTube readers are the fallback. |

Field names differ by provider. `collect()` maps each into one shape: id, url, text, published, views (or null), likes, comments, shares. If a provider changes a field name, that is the one place to fix.
