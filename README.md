# Self-driving business

Workflows that run parts of a business by themselves, packaged so an agent can set them up for a team.

![A Kylon Room where agents post an SEO and AI search check, a competitor radar brief and a client's weekly ads results, with an email drafted for a person to send](docs/room.png)

<sub>Example with made-up data: three of the use cases below, set up for one client.</sub>

Each folder is one use case we run with [Kylon](https://kylon.io/?utm_source=github&utm_medium=referral&utm_campaign=self-driving-business): the Skills an agent installs, Automation templates, prompts and a plain account of what has been tested. People stay in charge where it matters: agents draft, a person approves and sends.

They are written for agencies and consultants who build AI systems for their clients, and for teams setting one up for themselves. Nothing here holds real customer data, ids or keys; every company and address in the docs is made up.

## Use cases

Newest first.

| Use case | What it does | Folder | Page |
| --- | --- | --- | --- |
| Self-driving Finance | Accounts payable and creator payouts that run themselves: invoice intake, duplicate and registry checks, two-agent separation of duties, threshold approval cards, and Airwallex receipt reconciliation. Its own repo. | [KylonAI/self-driving-finance](https://github.com/KylonAI/self-driving-finance) | [kylon.io](https://kylon.io/use-cases/vendor-payments?utm_source=github&utm_medium=referral&utm_campaign=self-driving-finance) |
| Self-driving SEO | An open-source SEO loop run by AI agents (Find, Draft, You publish, Watch): four parallel SEO tracks, one daily rolling auto-fix draft, a weekly non-brand Search Console scoreboard, and a 14-day post-publish regression watch. Its own repo. | [KylonAI/self-driving-seo](https://github.com/KylonAI/self-driving-seo) | [kylon.io](https://kylon.io/use-cases/seo-geo-audit?utm_source=github&utm_medium=referral&utm_campaign=self-driving-seo) |
| Self-driving growth | The growth stack we run at Kylon in seven modules: a growth engine that runs each launch as one five-step loop with a daily next-action card, one calendar for every launch, a creator deal desk with a fake-views pre-check, radars that post only when something is new, daily IndexNow pushes with a morning site check and a competitor search plan, signups sent back to Meta and Google Ads, and a daily card plus a Monday brief. Its own repo. | [KylonAI/self-driving-growth](https://github.com/KylonAI/self-driving-growth) | [kylon.io](https://kylon.io/use-cases/self-driving-growth?utm_source=github&utm_medium=referral&utm_campaign=self-driving-growth) |
| Competitor radar | Each competitor's active Meta ads (grouped, with days live) and last 14 days of posts, compared with last week, as one Monday brief with three test ideas linked to the ads behind them. Public data only. | [competitor-radar](competitor-radar/) | [kylon.io](https://kylon.io/use-cases/competitor-radar?utm_source=github&utm_medium=referral&utm_campaign=competitor-radar) |
| SEO and AI search audit | A weekly check of a site's search plumbing page by page, plus the buyer questions asked to ChatGPT and Google's AI: cited, named or left out, and who wins instead. Fixes drafted for approval. | [seo-geo-audit](seo-geo-audit/) | [kylon.io](https://kylon.io/use-cases/seo-geo-audit?utm_source=github&utm_medium=referral&utm_campaign=seo-geo-audit) |
| Social media intelligence | Up to the last 30 posts on each of a business's own X, LinkedIn, Instagram, TikTok and YouTube accounts, measured against the account's own median, which post types make the hits, and three actions rechecked every two weeks. | [social-media-intelligence](social-media-intelligence/) | [kylon.io](https://kylon.io/use-cases/social-media-intelligence?utm_source=github&utm_medium=referral&utm_campaign=social-media-intelligence) |
| Marketing agencies | A weekly Google Ads and Meta Ads card per client in the client's thread, led by the client's own rule, and a monthly update drafted for the account owner to send. Builds on the Self-driving CRM. | [marketing-agencies](marketing-agencies/) | [kylon.io](https://kylon.io/use-cases/marketing-agencies?utm_source=github&utm_medium=referral&utm_campaign=marketing-agencies) |
| Client care | Stripe billing events and usage signals (team growing, deep usage) as cards for the account manager; a welcome drafted from the manager's own mailbox. Builds on the Self-driving CRM. | [client-care](client-care/) | [kylon.io](https://kylon.io/use-cases/client-care?utm_source=github&utm_medium=referral&utm_campaign=client-care) |
| Sales inquiry to deal | A booking opens a lead; the host gets a brief before every call; the agent drafts the prep note, recap and proposal for a person to send. Builds on the Self-driving CRM. | [sales-inquiry-to-deal](sales-inquiry-to-deal/) | [kylon.io](https://kylon.io/use-cases/sales-inquiry-to-deal?utm_source=github&utm_medium=referral&utm_campaign=sales-inquiry-to-deal) |
| Self-driving CRM | A CRM that keeps itself current from email, meetings, bookings and forms, moves deals from what customers say, and learns the team's rules. Its own repo. | [KylonAI/self-driving-crm](https://github.com/KylonAI/self-driving-crm) | [kylon.io](https://kylon.io/use-cases/self-driving-crm?utm_source=github&utm_medium=referral&utm_campaign=self-driving-crm) |

## How to use a folder

1. Read the folder's README first. It says what the use case does, what it needs connected, and what has and has not been tested.
2. Add the folders under its `skills/` as workspace skills in Kylon (or point your own agent, such as Claude Code or Codex, at them).
3. In the Room where the work should happen, ask the agent to set it up with that skill. It asks for your rules one at a time and builds nothing until you approve.

**Using Claude Code or Codex?** Install the Skills with one command:

```bash
npx skills add KylonAI/self-driving-business
```

Your agent also needs a Kylon workspace to build in. If it isn't connected to one yet, tell it: "Read https://kylon.io/SKILL.md and connect me to Kylon."

## Contributing

Issues and pull requests are welcome, especially from people running one of these at a client. Keep demo data made up (`example.com` style addresses, invented companies) and never commit customer data, keys or workspace ids.

## License

[MIT](LICENSE)
