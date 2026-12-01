---
name: client-care-practice
description: Set up client care from welcome email to renewal in Kylon, on top of the Self-driving CRM (KylonAI/self-driving-crm). A welcome draft from the account manager when an account gets one, churn risk and expansion or advocacy signals from product usage pushed to the account manager in the account's thread, Stripe billing events (new subscription, failed payment, cancellation, plan change, end) as cards on the account, and the team's tone kept as rules. People send every email. Use when a team asks for customer success, account management, renewal, failed-payment alerts, upsell or testimonial prompts, or a welcome flow for new customers.
---

# Client care

Every customer account has one record thread in the CRM. Everything about the account (welcome, usage signals, billing events, check-ins) lands there and mentions its account manager. The agent drafts; the account manager reads and sends.

This skill builds on the Self-driving CRM. Install it first: [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm) (`install-crm`, `crm-template-source`, then `crm-practice`). It adds what that repo does not have: billing cards from Stripe, expansion and advocacy signals, and the welcome draft. Churn risk is `posthog-usage.ts` there.

## Before building anything

Ask the person who owns client care, one question at a time, and write each answer into the Room guideline with their name and the date:

1. Who manages accounts, and who is mentioned when an account has no manager.
2. Billing: Stripe or something else; which events they want to hear about; whether renewals get a card.
3. Product analytics: which tool, which project, and which actions mean real use (key events).
4. What they offer for a testimonial or review, if anything.
5. Their welcome email: a template, or the default in `prompts/welcome-draft.md`; each manager's booking link.
6. Who must never get proactive email (partners, vendors, investors, named accounts).

Show the plan (Automations, triggers, what each card looks like with made-up data) and build only after they approve it.

## Build

| Step | What runs it | Trigger |
| --- | --- | --- |
| Welcome | `prompts/welcome-draft.md`, agent turn | account manager assigned (record change on accounts) |
| Daily usage, churn risk | `posthog-usage.ts` in self-driving-crm | daily |
| Expansion and advocacy | `code/automations/account-signals.ts` | weekdays |
| Billing events | `code/automations/billing-cards.ts` | Stripe webhook |
| Check-in draft | the account manager replies "draft a check-in" in the card's thread | on request |
| Tone fixed once | a rule in the Room guideline, with name and date | when someone corrects a draft |

Fill each template's placeholders (see its header and `references/`), rehearse with `DRY_RUN = true` on real data, show the result, then save.

## Rules that hold everywhere

- Nothing is emailed to a customer by itself. Drafts come from the account manager's own mailbox as Draft Cards.
- Cards go to the account's own thread and mention its manager. Nothing internal (other customers, internal numbers) in any email.
- When someone corrects a draft's tone or content, write the rule into the guideline with their name and date and follow it from the next draft on.
- Billing is the source of truth for paid status; analytics never decides who pays.
