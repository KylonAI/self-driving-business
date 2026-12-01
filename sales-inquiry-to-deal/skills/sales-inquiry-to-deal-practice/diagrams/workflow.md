# Workflow

```mermaid
flowchart LR
  A[Booking on Cal.com or Calendly] -->|booking-sync| B[Lead and meeting in the CRM, card in the lead's thread]
  B --> C[Research with sources]
  C --> D[Prep note Draft Card, host sends]
  B -->|30 min before| E[Pre-call brief for the host]
  E --> F[Call]
  F -->|meeting-recap-check| G[Recap, to-dos, follow-up Draft Card]
  G -->|deal reader| H[Deal to Proposal, via Review or a learned rule]
  G --> I[Proposal Draft Card, host sends]
  I --> J[Won: onboarding gets notes and launch date]
```

Steps from KylonAI/self-driving-crm: booking-sync, research, meeting-recap-check, deal reader. From this folder: prep note, pre-call brief, proposal, won handoff.
