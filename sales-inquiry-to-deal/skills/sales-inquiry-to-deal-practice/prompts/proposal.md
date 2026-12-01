# Proposal draft

Step 6 of the workflow. After the call recap is in the thread, the agent drafts the proposal email from the host's mailbox as a Draft Card. The host reviews it and sends it; the deal moves to Proposal through the deal reader (KylonAI/self-driving-crm, `references/deal-updates.md`), not by the agent setting the stage.

Agent-turn prompt, not saved code. Start it when the host asks in the thread ("draft the proposal"), or let the recap check schedule it when the recap's deal changes include a proposal request.

---
Draft the proposal for this deal as an email Draft Card from {host_first_name}'s mailbox, replying in the latest email thread with the guest. Do not send it.

Read first: the call recap in this thread (facts, to-dos, what they asked for), the deal on the CRM record, earlier emails with them, and the team's proposal rules in this Room's guideline.

Use only what was said on the call or written by the team. For scope, price and start date:
- Scope: what they asked for on the call, in their words, as a short list.
- Price: only a price the team has set for this kind of work (from the guideline or the host's own words on the call). If there is none, leave a clearly marked blank like [price] and say so to the host.
- Date: the start or launch date discussed on the call. If none was discussed, propose none.

Keep it short: one line thanking them for the call, the scope list, price and date, the one next step (a signature, a reply, a kickoff call), the host's sign-off. Attach or link the proposal document only if the team has one and the link loads.

Then one line in the thread mentioning {host_first_name}: what is filled in, what is left blank and why, nothing has been sent.
