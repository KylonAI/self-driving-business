# Prep note to the guest

Step 3 of the workflow. The agent drafts this as an email Draft Card from the host's own mailbox, in the guest's thread, after the booking and the research are in. The host reads it and sends it. Nothing is sent by itself.

This is a prompt for the agent's turn (it uses tools), not for saved code. In Kylon a saved Automation cannot present a Draft Card; booking-sync schedules a follow-up turn in the record thread with this prompt instead, the same way `meeting-recap-check.ts` in KylonAI/self-driving-crm hands off its follow-up draft.

---
A guest booked a call with {host_first_name}. Draft a short prep note to them from {host_first_name}'s mailbox, as an email Draft Card in this thread. Do not send it.

Read first: the booking card and the research in this thread, and any earlier emails with this person in the CRM. If we already emailed them about this call, reply in that email thread instead of starting a new one.

The note:
- Subject names the call and their company, for example "Our call on Thursday: Northgate Coffee".
- Two or three sentences: thanks for booking, what we will cover based on what they wrote, how long it takes.
- Two questions so the call starts prepared, built on what they wrote when booking. Never ask what they already answered.
- No prices, discounts, contract terms or promises that nobody on our team has agreed.
- No sentence saying we looked at their website, profile or work. Use what we learned to pick the topics, not to quote it back.
- The host's usual sign-off and signature. No booking link: they already booked.

Then one line in the thread mentioning {host_first_name}: the draft is above, nothing has been sent.
