# Sales inquiry to deal

Every booking, from first call to signed deal, run from one sales Room.

- **A brief before every call.** About 30 minutes before a customer call, the host gets one card in the lead's thread: who the guest is, their company, earlier meetings and emails, what they wrote when booking, and three questions worth asking. If the guest emailed about moving the call, the card says so. It is also built to skip a call the host cancelled, or the guest declined, in the host's own calendar.
- **Drafts, never sends.** The agent drafts the prep note before the call and the proposal after it, as email drafts from the host's own mailbox. The host reads each one and sends it.
- **Say it once.** When the sales lead wants a lead handled differently, they say so in the thread. The agent writes it down as a rule with their name and the date, and the next lead follows it.

It is built on the [Self-driving CRM](https://github.com/KylonAI/self-driving-crm), which already does the booking sync, the research, the call recap and moving the deal from what the customer says. This folder adds only what that repo does not have. Watch the film and see the steps on [kylon.io](https://kylon.io/use-cases/sales-inquiry-to-deal?utm_source=github&utm_medium=referral&utm_campaign=sales-inquiry-to-deal).

## The seven steps

| Step | What runs it |
| --- | --- |
| 1 Booking opens a lead | `booking-sync.ts` in [self-driving-crm](https://github.com/KylonAI/self-driving-crm/tree/main/skills/crm-practice/code/automations) |
| 2 Company and person research | `company-research.md`, `people-search.md` in [self-driving-crm](https://github.com/KylonAI/self-driving-crm/tree/main/skills/crm-practice/prompts) |
| 3 Prep note to the guest | [`prompts/prep-note.md`](skills/sales-inquiry-to-deal-practice/prompts/prep-note.md) |
| 4 Call reminder with a brief | [`code/automations/pre-call-reminder.ts`](skills/sales-inquiry-to-deal-practice/code/automations/pre-call-reminder.ts) |
| 5 Call recap and follow-up draft | `meeting-recap-check.ts` in [self-driving-crm](https://github.com/KylonAI/self-driving-crm/tree/main/skills/crm-practice/code/automations) |
| 6 Proposal draft, deal to Proposal | [`prompts/proposal.md`](skills/sales-inquiry-to-deal-practice/prompts/proposal.md) and the deal reader in self-driving-crm |
| 7 Won, onboarding takes over | a Room rule, in [`SKILL.md`](skills/sales-inquiry-to-deal-practice/SKILL.md) |

Details: [`references/workflow.md`](skills/sales-inquiry-to-deal-practice/references/workflow.md). Flow: [`diagrams/workflow.md`](skills/sales-inquiry-to-deal-practice/diagrams/workflow.md).

A pre-call card, with made-up data:

```
Pre-call: Dana Reyes · Northgate Coffee        Mon, Nov 30, 4:54 PM PST · Intro call
Guest              Dana Reyes · Head of Operations
Company            Northgate Coffee · Coffee roaster selling wholesale to cafes and online.
Earlier meetings   1, last 2026-11-19: Discovery call
Earlier emails     1, newest 2026-11-30 from them: Could we move the call to 3pm instead?
Reschedule?        An email on 2026-11-30 mentions moving or cancelling. Confirm the call is still on.
They wrote when booking
  Wholesale orders come in through three inboxes and a form, and we lose track of reorders.
Worth asking
  1. When a reorder slips through right now, what usually happens on your side and with the cafe?
  2. Besides you and your ops team, who else would weigh in before you pick a way to bring those inboxes together?
  3. Is there a date you want this fixed by, and have you set aside a budget for it yet?
```

## Set it up for a client

1. Set up the CRM first with [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm): `install-crm`, then `crm-practice` for the booking sync, research and recap check.
2. Add `skills/sales-inquiry-to-deal-practice/` from this folder as a workspace skill.
3. In the sales Room, ask the agent: "Set up our sales workflow with the sales-inquiry-to-deal-practice skill." It asks for your rules one at a time (which event types are sales calls, who hosts, the note taker, prep notes yes or no, proposal rules, who takes over a won deal) and shows the plan before building anything.
4. Each host connects their own Google Calendar if they want the calendar check, and their own mailbox for the drafts.
5. The agent rehearses the pre-call reminder with `DRY_RUN = true` on your real upcoming meetings and shows you the cards before it saves the Automation.

## What has been tested

| Part | Status |
| --- | --- |
| `pre-call-reminder.ts` | Rewritten from the reminder we run on our own sales calls every day. Passes a strict TypeScript check. Dry-run (`DRY_RUN = true`, nothing written) against a fresh Self-driving CRM with made-up meetings written through its `/api/intake`: 24 of 24 checks passed. The calendar branches (still on, cancelled, declined, moved, a guest's unrelated event, a Calendly booking next to a deleted look-alike) were checked against made-up calendar events fed in place of Google Calendar; the read against one real Google Calendar reached only the "not found" branch. A deleted event is recognised only if Google still returns its description; one returned with only its id and status falls through to a "not found" card. Cancel and move detection assumes the booking id is in the event description: true for Cal.com, not yet checked for Calendly, where those cases would end in a "not found" card (Calendly's own cancel webhook still marks the meeting cancelled). **Posting and the saved duplicate guard have not run:** a dry run never posts the card or saves state, so the record-thread post, the card receipt and dedupe across runs are untested. Not yet run live at a client. |
| `prompts/pre-call-brief.md` | Ran inside that dry run on a real model call. |
| `prompts/prep-note.md`, `prompts/proposal.md` | Not run. We do not send prep notes before calls, and we draft proposals when someone asks rather than automatically. They are how we would set those steps up; rehearse each on one real lead first. |
| Won handoff | A Room rule, not code. Not run. |
| Plaud notes in the recap | Shown in the film. Not wired: `meeting-recap-check.ts` takes any note taker with a tested list tool, and we have not tested Plaud's yet. |

## License

[MIT](../LICENSE)
