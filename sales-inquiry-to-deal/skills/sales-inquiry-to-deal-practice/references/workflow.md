# The seven steps, and what runs each one

| Step | What happens | What runs it | Where it comes from |
| --- | --- | --- | --- |
| 1 Booked | A booking opens a lead in the sales Room, with the form answers | `booking-sync.ts` | KylonAI/self-driving-crm |
| 2 Researched | Company and person, with a source on every fact | `prompts/company-research.md`, `prompts/people-search.md` in a follow-up turn | KylonAI/self-driving-crm |
| 3 Prep note | A short email to the guest with two questions, from the host's mailbox; the host sends it | `prompts/prep-note.md`, agent turn | this skill |
| 4 Call reminder | About 30 minutes before the call, a brief for the host in the lead's thread | `code/automations/pre-call-reminder.ts` | this skill |
| 5 Recap | Note taker report into facts, to-dos and a follow-up Draft Card | `meeting-recap-check.ts`, `prompts/meeting-recap.md` | KylonAI/self-driving-crm |
| 6 Proposal | Scope, price and date from the call, as a Draft Card; the deal moves to Proposal through Review or a learned rule | `prompts/proposal.md`, the deal reader | this skill, KylonAI/self-driving-crm |
| 7 Won | Onboarding gets the notes and the launch date | a guideline rule | this skill |

## How this compares with what we run

At Kylon, steps 1, 2, 4 and 5 run every day as Automations on our own bookings. Step 4's template here is our live reminder rewritten for the Self-driving CRM's API, without our internal lookups (product usage and payments, our own Rooms).

Steps 3, 6 and 7 are how we would set them up, written as prompts and rules. We do not run them as automatic steps: our team sends no prep note before calls, and proposals are drafted when someone asks for one. Treat them as a starting point and rehearse them on one real lead before relying on them.

Plaud: the use case film shows Plaud notes joining the recap. `meeting-recap-check.ts` reads any note taker you list in `__NOTE_TAKERS__`; Plaud has no list tool we have tested yet, so add it only after you can list one recording through its connection.
