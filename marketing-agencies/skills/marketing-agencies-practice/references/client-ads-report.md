# Client ads report

Every Monday, one card per client in the client's record thread: last week's Google Ads and Meta Ads, with the two weeks before as a series under each number, mentioning the account owner. Code template: `code/automations/client-ads-report.ts`.

## What it reads

- **Google Ads:** the REST `searchStream` endpoint, one GAQL query per week by campaign id (spend, clicks, impressions, conversions), plus one by conversion action when the client names the actions that count. That second query reads `all_conversions`: `conversions` only includes actions marked primary, and a client's real result (booked visits) is often a secondary action. Through the agency's manager account (`loginCustomerId`).
- **Meta Ads:** the Graph API `insights` edge at campaign level per week (spend, link clicks, impressions, actions and conversions). A result is the sum of the action types the client counts, and the list is required. Meta reports one lead under several types (`lead`, `offsite_conversion.fb_pixel_lead`, `onsite_conversion.lead_grouped`): list one of them, or the same lead counts twice. Custom pixel events come one by one in `conversions` (`offsite_conversion.fb_pixel_custom.<event>`); `actions` only has their total.
- **The CRM:** the client's account, found by the company's domain. A client with no account gets no card, and its ad accounts are not read at all.

It never writes to an ad account.

## The card

- Three numbers, in the order the client's rule sets: results, cost per result and spend, each with the three-week series (oldest first).
- Google and Meta in separate tables, top ten campaigns by spend. They count results differently, so they are never added up in one table.
- A warning line for any campaign that spent more than the client's threshold in the week with no result.

## Dates, currency and failures

- Weeks run Monday to Sunday by date in the agency's time zone. Each platform applies those dates in its own account's time zone, and a Monday 9am run reads Sunday before late conversions arrive, so last week's numbers can move a little the following week.
- Amounts show in the accounts' currency. If a client's Google and Meta accounts report in different currencies, that client's card fails with a clear error rather than adding them up.
- If an ad API call fails, that client gets no card that week and the run fails visibly. Rerunning the Automation is safe: posted weeks are skipped.
- Both Connections must be available to the one Automation. We have only run each platform in its own run so far; confirm on the rehearsal that one run sees both sets of variables.

## Setup

1. For each client, the ids of their Google Ads account (linked to the agency's manager account) and Meta ad account (shared with the agency's business), the conversion actions that count, the owner, and their rule for what leads the report.
2. Grant the Automation a Google Ads API Connection (client id, client secret, developer token, refresh token) and a Meta Ads read Connection (a system-user token with `ads_read`). Fill the variable names, never values.
3. Rehearse with `DRY_RUN = true` on the real accounts, show the cards, then save with cron `0 9 * * 1` in the agency's time zone.

## Pitfalls we hit

- Google switches old API versions off. Ours stopped answering on an old version; check the current one on the rehearsal.
- Our ad sets optimise for a custom sign-up event, not Meta's Lead. Counting `lead` showed zero results for weeks. Ask which event each client's campaigns optimise for.
- Daily numbers were compared across time zones (Google in the account's zone, Meta in another). Pick one week definition and say which in the card.
- A weekly report that had only one line for a platform hid most of the spend. Every platform that spends gets its full table.
