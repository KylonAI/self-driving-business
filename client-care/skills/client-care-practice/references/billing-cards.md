# Billing cards (Stripe)

Every billing event that matters to the account manager lands on the account in the CRM and as one card in the account's record thread. Code template: `code/automations/billing-cards.ts`.

## Events

| Stripe event | Card | Account fields written |
| --- | --- | --- |
| `invoice.paid`, first invoice of a subscription | New subscription (a $0 first invoice says so: trial or promo code) | status active, plan, renewal date |
| `invoice.paid`, renewal | none by default (`CARD_ON_RENEWAL`), logged as an activity | renewal date when the card is on |
| `invoice.paid` after a failed payment | Payment recovered | status active (only when billing itself set at_risk for a failed payment, not for a scheduled cancellation) |
| `invoice.payment_failed` | Payment failed: amount, attempt, next retry, link to the hosted invoice | status at_risk |
| `customer.subscription.updated`, cancel at period end turned on / off | Cancellation scheduled (with the reason they gave) / withdrawn | status at_risk / active |
| `customer.subscription.updated`, price changed | Plan changed: from, to, monthly value | plan, value |
| `customer.subscription.deleted` | Subscription ended | status churned |

Every event above is written through `POST /api/intake` as an activity with the Stripe event id as `source_ref`, so a retried webhook changes nothing. Account fields are written directly: billing is their source of truth, so they do not go to Review.

## Matching the customer

1. The invoice's `customer_email`, else the email learned from an earlier event of the same Stripe customer, else (optional) a read-only Stripe Connection.
2. The person's company, then the account on that company. The intake matches accounts by name within a company, so the code uses the existing account's name; otherwise a payment would open a second account named after the payer.
3. No email at all: one message in the Room and the run fails, so somebody looks at it in Stripe.

## Setup

1. Create the Automation with a webhook trigger and turn on its Stripe signature check (the platform verifies each request with the endpoint's signing secret before the code runs; the code refuses anything unverified).
2. In Stripe, add a webhook endpoint with the Automation's URL and the four event types above.
3. Fill the placeholders, rehearse with `DRY_RUN = true` by sending Stripe test events, then save.

## Pitfalls we hit

- The endpoint received `invoice.payment_failed` for weeks while our code only allowed three event types: nobody heard about failed payments. List the events in one place and test each one.
- A payment arrived before the account existed in the CRM, and the card said nothing useful. Let the intake create the person, company and account from the payment.
- Stripe does not deliver events in order. An event older than the last one applied to an account is logged only: no card, no field change.
- The card is marked as posted and saved before it is sent, so a failed post is reported once in the run log instead of posting twice on Stripe's retry.
- Two events for the same customer can arrive in the same second. Idempotency on the event id is what keeps the activity and the card single.
- Stripe moved the price on invoice lines in newer API versions. Log one real event of each type on the rehearsal and adjust `readEvent` if the plan comes back empty.
