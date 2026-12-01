# Reading the Meta Ad Library

`metaAds()` in `weekly-competitor-brief.ts` calls `treg.meta-ads.library.advertiser` through the Kylon data catalog, a routed endpoint that picks a provider.

- **Identity:** send the competitor's Facebook page URL when you have it; otherwise its domain; otherwise its name. Name lookups can land on the wrong page (a magazine and a software brand can share a name), so confirm the page at setup and store its URL.
- **What comes back:** active ads with the text, start date, format (image, video, carousel, dynamic), call to action and `same_creative_ads` (how many copies of the same creative run).
- **Concepts:** ads with the same opening text are one concept. Copies add up. Days live is the oldest start date in the concept.
- **New:** started in the last 7 days. **Long-running:** live 14 days or more.
- **Week over week:** concept keys and the active count are saved as state. The next run counts every concept not seen last week as new (on the first run, new means started in the last 7 days), counts the ones that stopped, and lists the newest. A competitor whose ads cannot be read keeps last week's entry. The brief is posted before the state is saved.
- **Copies of one ad:** grouped into one concept that runs as long as its oldest copy; that copy's link and start date are kept. An ad with no start date adds a copy but never changes the days live.

## Limits

- No spend, no impressions, no results for commercial ads. Long-running is the only public signal that an ad is kept.
- The provider that answered our tests returned one page of about 20 ads and no next page. A competitor with more ads shows its first 20. The code reads up to `AD_PAGES` pages when a next page is offered.
- The country the ads are read for depends on the provider's default. If the client's market is not the US, check what the first run returned.
