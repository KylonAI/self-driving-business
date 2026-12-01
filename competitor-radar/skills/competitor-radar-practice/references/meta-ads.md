# Reading the Meta Ad Library

`metaAds()` in `weekly-competitor-brief.ts` calls `treg.meta-ads.library.advertiser` through the Kylon data catalog, a routed endpoint that picks a provider.

- **Identity:** send the competitor's Facebook page URL when you have it; otherwise its domain; otherwise its name. Name lookups can land on the wrong page (a magazine and a software brand can share a name), so confirm the page at setup and store its URL.
- **What comes back:** active ads with the text, start date, format (image, video, carousel, dynamic), call to action and `same_creative_ads` (how many copies of the same creative run).
- **Concepts:** ads with the same opening text are one concept. Copies add up. Days live is the oldest start date in the concept.
- **New:** started in the last 7 days. **Long-running:** live 14 days or more.
- **Week over week:** concept keys and the active count are saved as state; the next run marks concepts not seen last week.

## Limits

- No spend, no impressions, no results for commercial ads. Long-running is the only public signal that an ad is kept.
- The provider that answered our tests returned one page of about 20 ads and no next page. A competitor with more ads shows its first 20. The code reads up to `AD_PAGES` pages when a next page is offered.
- The country the ads are read for depends on the provider's default. If the client's market is not the US, check what the first run returned.
