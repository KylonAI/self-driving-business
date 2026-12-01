# Pre-call reminder

About 30 minutes before every customer meeting, the host gets one brief in the guest's record thread: who they are, their company, earlier meetings and emails, what they wrote when booking, and three questions worth asking. Code template: `code/automations/pre-call-reminder.ts`. Prompt: `prompts/pre-call-brief.md`.

## What it reads

Only what is already in the CRM: the meeting activity written by `booking-sync.ts` (start time, host in `recorded_by`, booking answers in the summary, `source_ref` = `booking:<id>:<email>`), the person and company records, and their earlier meetings and emails. It does not research again: research belongs to step 2.

It also reads the host's own calendar when that host has a Google Calendar connection, to catch what the scheduler misses.

## Each run (every 10 minutes)

1. List meeting activities starting 5 to 35 minutes from now. Skip ones marked `[Cancelled]`, `[Rescheduled]` or `[No-show]`, ones without a guest or a known host, and internal guests.
2. Skip a meeting already reminded at this start time. A meeting moved to a new time is reminded again.
3. Calendar check:
   - the event tied to this booking (its booking id in the description) is cancelled, or the guest declined: no reminder; it is checked again next run, so a re-accepted invite still gets one.
   - the event tied to this booking is at another time in the next 30 days (the host moved it before the scheduler caught up): no reminder for the old time.
   - an event that only shares the guest (a follow-up call next week) is never a reason to skip: the card posts with a note.
   - no calendar connection, read error, or not found: the reminder still posts, with a Calendar line saying so.
   Calendly booking ids are URLs; the code matches on their last path segment. Check on the rehearsal that your scheduler writes the booking id into the calendar event's description (Cal.com does); if it does not, cancelled and moved calls end in a "not found" card instead of no card. A deleted event that Google returns without its description is not recognised either, with the same safe result.
4. Earlier emails: if one from the guest in the last three days mentions moving or cancelling, the card adds a "Reschedule?" line asking the host to confirm the call is on.
5. One tool-free model call writes three questions and an optional "keep in mind" line from the supplied material only. If it returns no valid JSON, the card posts without them.
6. Save the reminder in state, then post a one-line mention to the host in the guest's record thread and the card under it. Saving first means a failed post is reported once in the run log rather than mentioning the host again on the next runs.

## Placeholders

- `__HOSTS__`: `{"<user id>": {"firstName": "Lee", "timeZone": "America/Los_Angeles", "calendarConnection": "<that host's Google Calendar connection id, or empty>"}}`.
- `__PASTE_prompts/pre-call-brief.md__`: the prompt text, or empty to skip the questions.
- The shared ones (`__WORKSPACE_ID__`, `__CRM_APP_ID__`, `__CRM_ROOM_ID__`, `__MODEL__`, `__RUNTIME_CREDENTIAL_ENV__`, `__TEAM_DOMAINS__`) as in KylonAI/self-driving-crm.

## Pitfalls we hit

- A reminder went out for a call the host had already cancelled in their calendar; the scheduler still showed it as booked. That is why the calendar check exists.
- A reminder went out for an old time after the host moved the call in their calendar; the scheduler's reschedule arrived later. Hence the 30-day look for the same guest.
- A card said "no earlier emails" while the guest had emailed twice, including to move the call. Read the CRM's email activities, and flag reschedule words.
- Group sessions with many registrants on one booking are not sales calls: give them no reminder.
