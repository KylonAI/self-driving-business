---
name: marketing-agencies-practice
description: "Set up a marketing agency's client reporting in Kylon on top of the Self-driving CRM (KylonAI/self-driving-crm): a weekly card per client from Google Ads and Meta Ads in the client's record thread, the client's own rule for what leads the report, and a monthly results email drafted from the account owner's mailbox. People send every email. Use when an agency asks for client ad reports, a weekly or monthly client update, or one place to see every client's Google and Meta numbers."
---

# Marketing agencies

Every client is an account in the CRM with its own record thread. The weekly ads card and the monthly update land there; the client's rules live in the Room guideline. The agent reads and drafts; the account owner sends.

Install the Self-driving CRM first: [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm) (`install-crm`, `crm-template-source`, and `crm-practice` for the mail sync and email log).

## Before building anything

Ask the agency lead, one question at a time, and write each answer into the Room guideline with their name and the date:

1. Which clients, and for each: the owner, the Google Ads and Meta ad account ids, which conversion actions count as a result, and what the result is called with that client (leads, booked visits, sales).
2. Each client's rule for the report: what leads it, what never to show them.
3. The agency's time zone, and which day the weekly card should land.
4. Who sends the monthly update, and when.

Show the plan with one made-up card and build only after they approve it.

## Build

| Step on kylon.io | What runs it |
| --- | --- |
| 2 Read the first week of ads | `code/automations/client-ads-report.ts`, weekly |
| 3 Draft the monthly report | the weekly cards plus `prompts/monthly-update.md` |
| 5 Send the monthly update | `prompts/monthly-update.md`, Draft Card from the owner's mailbox |
| Client rules ("lead with booked visits") | a Room guideline rule per client, with name and date |

Onboarding boards, the content calendar with approvals, retainer hours and the renewal proposal are not part of this skill.

## Rules that hold everywhere

- Read-only on every ad account. Budget or campaign changes are made by a person in the platform.
- Nothing reaches a client by itself. Every email is a Draft Card from the owner's mailbox.
- One client's numbers never appear in another client's thread, email or report.
- When an owner corrects a report or an email, write the rule into the guideline with their name and date and follow it from the next one on.
