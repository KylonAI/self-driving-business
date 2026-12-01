# Marketing agencies

Every client's ads, read for you each week, and the monthly update drafted for the account owner to send.

- **A weekly card per client.** Every Monday, last week's Google Ads and Meta Ads for each client land in that client's thread: results, cost per result and spend, each with the two weeks before, and each platform in its own table. Campaigns that spent with no result are flagged.
- **The client's rule leads.** Tell it once that a client cares about booked visits, not clicks, and every card and email for that client opens with booked visits.
- **The update, drafted.** Once a month the results email is drafted from the account owner's mailbox. The owner reads it and sends it.

It is built on the [Self-driving CRM](https://github.com/KylonAI/self-driving-crm), which keeps the client records, email history and threads. See the film and the steps on [kylon.io](https://kylon.io/use-cases/marketing-agencies?utm_source=github&utm_medium=referral&utm_campaign=marketing-agencies).

## What runs each step

| Step on kylon.io | What runs it |
| --- | --- |
| 1 Set up the new client | not included |
| 2 Read the first week of ads | [`client-ads-report.ts`](skills/marketing-agencies-practice/code/automations/client-ads-report.ts) |
| 3 Draft the monthly report | the weekly cards and [`monthly-update.md`](skills/marketing-agencies-practice/prompts/monthly-update.md) |
| 4 Plan the month's posts | not included |
| 5 Send the monthly update | [`monthly-update.md`](skills/marketing-agencies-practice/prompts/monthly-update.md) |
| 6 Check hours against the retainer | not included (no Harvest connection) |
| 7 Renewal proposal | not included |

The onboarding board, content calendar, Harvest hours and renewal proposal in the film are not things we run, so they are not here.

A weekly card, with made-up data:

```
Ads week 2026-11-23 to 2026-11-29: Harbor Dental Group
Booked visits      41          35 → 38 → 41
Cost per visit     $205        $297 → $240 → $205
Spend              $8,420      $10,400 → $9,120 → $8,420
Google Ads   Campaign · Spend · Clicks · Booked visits · Cost per result
Meta Ads     Campaign · Spend · Clicks · Booked visits · Cost per result
Spent with no result: Whitening promo: $120 with no booked visits
```

## Set it up for a client

1. Set up the CRM with [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm) and add each client as an account.
2. Add `skills/marketing-agencies-practice/` from this folder as a workspace skill.
3. In the agency's Room, ask the agent: "Set up client reporting with the marketing-agencies-practice skill." It asks for each client's accounts and rules one at a time and shows a made-up card before building.
4. Connect Google Ads (through the agency's manager account) and Meta Ads (a read-only system-user token), and each owner connects their own mailbox.

## What has been tested

| Part | Status |
| --- | --- |
| `client-ads-report.ts` | Generalised from the weekly ads review we run on our own Google Ads and Meta accounts. Strict TypeScript check passes. Dry run (`DRY_RUN = true`, nothing written) reading our own real Google Ads and Meta accounts in place of a client's, three weeks each, with a made-up client account in a fresh Self-driving CRM: 17 of 17 checks passed. Covered: both platforms read; separate tables; the client's rule leading; the three-week series; a secondary Google conversion action counted (it reads 0 without `all_conversions`); a custom Meta pixel event counted on its own; a Meta client with no result types failing with a clear error; a spend-without-result flag; a client with no CRM record skipped before any ad account is read; the card in the client's thread mentioning the owner; the intake log with the company. The weekly guard was checked only inside one run: the week is marked before the card in the log, and a week passed in as already posted is skipped. **Google and Meta ran in separate runs** (one Kylon command carries one Connection's credentials), and the combined card was built from what each returned; one Automation run holding both Connections has not been tried. Not yet run for an agency's real client. |
| Posting | **Not run.** A dry run never posts the card or saves state, so the record-thread post, the card receipt and the saved weekly guard across runs are untested. |
| `prompts/monthly-update.md` | Not run. We do not send monthly client reports ourselves. |

## License

[MIT](../LICENSE)
