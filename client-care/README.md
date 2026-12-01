# Client care

From welcome email to renewal, without a customer going quiet unnoticed.

- **Billing you hear about.** A new subscription, a failed payment (and its recovery), a scheduled cancellation, a plan change or an ended subscription in Stripe becomes a card on the customer's account, mentioning its account manager, and updates the account's status and plan in the CRM.
- **Growth and fans, not only risk.** When new people at a customer start using the product, or someone uses it nearly every day, the account manager gets a card with the numbers and one suggested next step: check in, or ask for a testimonial and a review.
- **A welcome from a person.** When an account gets an account manager, a short welcome is drafted from that manager's own mailbox, with one or two uses picked for that customer's business. The manager reads it and sends it.

It is built on the [Self-driving CRM](https://github.com/KylonAI/self-driving-crm), which already has churn-risk pushes from product usage, the email log and the follow-up clock. This folder adds only what that repo does not have. See the film and the steps on [kylon.io](https://kylon.io/use-cases/client-care?utm_source=github&utm_medium=referral&utm_campaign=client-care).

## What runs each step

| Step on kylon.io | What runs it |
| --- | --- |
| 1 Welcome email | [`prompts/welcome-draft.md`](skills/client-care-practice/prompts/welcome-draft.md) |
| 2 Daily usage check | `posthog-usage.ts` in [self-driving-crm](https://github.com/KylonAI/self-driving-crm/tree/main/skills/crm-practice/code/automations), plus [`account-signals.ts`](skills/client-care-practice/code/automations/account-signals.ts) |
| 3 Check-in drafted | the account manager asks for a draft on the risk or signal card |
| 4 Tone fixed once | a Room guideline rule ([`SKILL.md`](skills/client-care-practice/SKILL.md)) |
| 5 Payment failed | [`billing-cards.ts`](skills/client-care-practice/code/automations/billing-cards.ts): a card, not a reminder email |
| 6 Upgrade call | `account-signals.ts` raises the moment; booking the call is the manager's |
| 7 Renewed | `billing-cards.ts` updates the account; renewals get a card only if you turn it on |

The film shows QuickBooks, a drafted payment reminder that finance approves, and the agent booking the upgrade call. We do not run those, so they are not here.

A billing card, with made-up data:

```
Payment failed: Juniper Florals                                   payment failed
Customer      Maya Lund · maya@juniper-florals.example
Amount due    $50
Attempt       2
Next retry    2026-12-04
Invoice       open in Stripe's hosted page
```

## Set it up for a client

1. Set up the CRM with [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm), including `posthog-usage.ts` if they have a product with sign-ups.
2. Add `skills/client-care-practice/` from this folder as a workspace skill.
3. In the Room where accounts are managed, ask the agent: "Set up client care with the client-care-practice skill." It asks for the rules one at a time and shows the plan before building.
4. Connect Stripe's webhook to the billing Automation, and each account manager connects their own mailbox for the welcome drafts.

## What has been tested

| Part | Status |
| --- | --- |
| `billing-cards.ts` | Rewritten from the billing Automation we run on our own Stripe account. Strict TypeScript check passes. Dry run (`DRY_RUN = true`, nothing written) on a fresh Self-driving CRM with one made-up customer written through `/api/intake`, replaying 16 made-up Stripe-shaped events: 23 of 23 checks passed (each card type and the account fields it writes, a recovered payment setting the account back to active with renewal cards off or on, a renewal during a scheduled cancellation left alone, a late older event logged without changing anything, the existing account matched by name, team customers skipped, unverified requests refused, a repeated event not posted twice, an unknown customer failing visibly). Not replayed from a real Stripe event yet. |
| `account-signals.ts` | Strict TypeScript check passes. Its usage query ran read-only on our real PostHog project (counts only). The logic was dry-run on made-up accounts and made-up usage in place of PostHog: 10 of 10 checks passed (baseline on the first run, both signals, paying-for-21-days, partner and churned accounts left out, the 60-day cooldown, cards in the right thread, pushes logged on the right account). Thresholds come from our own product; not yet run live at a client. |
| Posting, both templates | **Not run.** A dry run never posts the card or saves state, so the record-thread post, the card receipt check and the saved duplicate guard are untested. |
| `prompts/welcome-draft.md` | Rebuilt from our own welcome Automation, without our send caps and lead sequence. Not run in this form. |

## License

[MIT](../LICENSE)
