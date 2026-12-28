---
name: sales-inquiry-to-deal-practice
description: "Set up the sales workflow from a website booking to a signed deal in one Kylon Room, on top of the Self-driving CRM (KylonAI/self-driving-crm). Seven steps: a booking opens a lead, the agent researches the company and person, drafts a prep note, reminds the host before the call with a brief, writes the recap, drafts the proposal, and hands the won deal to onboarding. People send every email. Use when a team asks for a sales pipeline from Cal.com or Calendly bookings, a pre-call reminder or brief, prep notes, call recaps or proposal drafts."
---

# Sales inquiry to deal

One sales Room. Each booking becomes a lead with its own thread; everything about that lead (booking, research, prep note, brief, recap, proposal) lands in that thread. The agent drafts; the sales lead reads and sends every email.

This skill builds on the Self-driving CRM. Install it first: [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm) (`install-crm`, `crm-template-source`, then `crm-practice` for the syncs). This skill adds only what that repo does not have: the pre-call reminder Automation, the prep note and proposal prompts, and the order the steps run in. Step by step: `references/workflow.md`.

## Before building anything

Ask the sales lead, one question at a time, and write each answer into the Room guideline with their name and the date:

1. Which scheduler (Cal.com, Calendly) and which event types are sales calls. Internal calls, interviews and group sessions get no reminder.
2. Who hosts sales calls, their time zones, and whether each wants the calendar check (it needs that host's own Google Calendar connection, made in their own turn).
3. Which note taker records calls (Read AI, Fireflies, Granola, Fathom, a Plaud device), or none.
4. Whether they want a prep note sent to the guest before every call, only for some event types, or never.
5. Proposal rules: who may set a price, the standard packages if any, a proposal document to link.
6. What happens when a deal is won: who takes over, where onboarding lives.

Show the plan (which Automations, which Room, which connections, what each card looks like with made-up data) and build only after the sales lead approves it.

## Build

1. CRM and syncs from KylonAI/self-driving-crm: `booking-sync.ts` (step 1), research with `prompts/company-research.md` and `prompts/people-search.md` (step 2), `meeting-recap-check.ts` (step 5), the deal reader (step 6 stage moves).
2. `code/automations/pre-call-reminder.ts` from this skill (step 4). Fill the placeholders (see its header and `references/pre-call-reminder.md`), rehearse with `DRY_RUN = true` on real upcoming meetings, show the log, then save it with schedule `*/10 * * * *`.
3. Prep note (step 3) and proposal (step 6): paste `prompts/prep-note.md` and `prompts/proposal.md` into the Room guideline as the team's procedure, with their answers from the questions above filled in. They run as agent turns in the lead's thread, because only a turn can present an email Draft Card.
4. Won (step 7): a short rule in the guideline: when the deal reaches Won, post the recap, scope, launch date and open promises in the account's thread and mention the onboarding owner.

## Rules that hold everywhere

- Nothing is emailed to a customer by itself. Every email is a Draft Card from the host's own mailbox, in the guest's email thread when one exists.
- Research cites a source on every fact; a name match alone does not confirm someone's job.
- Say it once in the thread: when the sales lead asks for a lead to be handled differently, write it into the guideline as a rule with their name and date, and follow it from the next lead on.
- No prices, discounts or terms in any draft unless the team set them.
