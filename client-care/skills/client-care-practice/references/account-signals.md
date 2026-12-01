# Account signals: expansion and advocacy

`posthog-usage.ts` in KylonAI/self-driving-crm pushes churn risk. This is the other end: accounts that are growing or that love the product. Code template: `code/automations/account-signals.ts`.

## Signals

- **team_growing:** at least one person did a key action for the first time in the last 14 days, in an account that already had someone using it. A good moment to ask how the team is getting on; seats or a bigger plan only if they bring it up.
- **deep_usage:** someone active on 15 of the last 30 days, 80 key actions in 30 days, active at least 2 days this week, and paying for 21 days or more. A good moment to ask for a testimonial and a review. Ours: one or two sentences for the website and an honest G2 review, $50 in credits for either, whatever they write.

Set the thresholds from your own data: look at the accounts that gave you a testimonial or grew last quarter, and check what the signal would have said a month before.

## How the push behaves

- Paying accounts only (status active). Never partner, vendor, competitor or investor companies.
- One card per signal in the account's record thread, mentioning its account manager (or a fallback person). Numbers and one suggested next step. Never emails anyone.
- Team growing at most once per 14 days per account, deep usage once per 60 days, at most 5 cards per manager per signal per run. Pushes logged in the CRM count too, so a reset state does not re-ask.
- First run: accounts that already show a signal are the baseline, listed once in one Room message, never pushed one by one.
- If analytics returns no usage for any customer email, the run fails instead of judging everyone idle.

## Pitfalls we hit

- PostHog returns at most 100 rows unless the query sets a LIMIT. A batch of 500 emails without one silently drops most people.
- An analytics connection switched project without telling anyone, and every account read as idle. The empty-answer check exists for that.
- Our own team using a customer's workspace is not growth: team domains are excluded.
