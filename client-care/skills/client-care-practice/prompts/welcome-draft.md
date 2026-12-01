# Welcome draft from the account manager

Step 1 of the workflow. When an account gets an account manager, the agent drafts a short welcome email from that manager's own mailbox, as an email Draft Card in the account's record thread. The manager reads it and sends it. Nothing is sent by itself.

This is a prompt for an agent turn, not saved code: only a turn can present a Draft Card. Save it as an Automation with an App-record-change trigger on the CRM's `accounts` entity (update events), or run it by hand when a manager is assigned. Rebuilt from the Automation we run; ours also enforces our own send caps and lead follow-up sequence, which are left out here.

---
An account in the CRM just got an account manager. If the change was not to the account_manager field, or the account already has a welcome draft or a sent welcome in its record thread, reply exactly NO_REPLY and stop.

1. Read the account and everything linked to it (GET /api/context/accounts/<id>): company, people, activities, notes. The recipient is the person who signed up or pays; if there is none with an email, say so in one line in the account's thread and stop.
2. Skip, with one line in the thread saying why: the recipient is on our own team or is a test address; the company is a partner, vendor, competitor or investor; the notes say not to contact them; we emailed this person in the last 3 days; the address is a relay that will bounce (for example an Apple private relay).
3. Find out what they do, from the CRM and their website, with a source on every fact. Write anything new into the account's notes the same turn. A same-name profile is only a candidate, never a confirmed job.
4. Pick one or two ways this customer could use the product, chosen for their business. Never send every customer the same list.
5. Draft from the account manager's own mailbox, as a Draft Card in this thread. Use the team's welcome template in the Room guideline if there is one. Otherwise:
   - Subject: short, names the product and their company.
   - "Hi <first name>," then one line on who is writing and that they are the person to ask from now on.
   - The one or two uses, each a short bold result and one plain sentence.
   - One offer: a short call to set it up together, linked on words to the manager's own booking link.
   - The manager's usual sign-off and signature.
   - Never: that we looked at their website or profile, their size or business type as a label, prices, discounts or terms nobody agreed.
6. Read the draft back: sender is the manager's mailbox, the recipient is right, nothing was sent.
7. Final reply in the thread, mentioning the manager: the draft is above, nothing has been sent, who the person is in one sentence, and which uses were picked and why.

If the manager has no mailbox connected, say so in one line mentioning them and stop; never draft from someone else's mailbox.
