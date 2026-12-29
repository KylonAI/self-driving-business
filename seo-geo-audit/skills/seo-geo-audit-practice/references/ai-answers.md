# AI answers

Part 2 of `weekly-seo-geo-check.ts`. Each buyer question runs across up to five search-grounded engines through the Kylon proxy, with no extra account connections required:

- **ChatGPT:** OpenAI Responses API (`/proxy/openai/v1/responses`) with the `web_search` tool. Citations come from `url_citation` annotations.
- **Gemini:** `generateContent` with the `googleSearch` tool (Gemini with Google Search grounding). Reported separately from Google AI Overviews. Citations come from grounding chunks (resolving Google redirect URLs via each chunk's `title` domain).
- **Claude:** Anthropic Messages API (`/proxy/anthropic/v1/messages`) with the `web_search_20250305` tool. Citations come only from `citations[]` attached to Claude's `text` blocks, never uncited search snippets.
- **Perplexity:** `perplexity/sonar` via OpenRouter (`/proxy/openrouter/v1/chat/completions`). Citations come from `url_citation` annotations and top-level `citations[]`.
- **Google AI Overview:** `anyapi.google.serp.ai_overview` via `proxy.treg`. Returns the live Google AI Overview text and cited sources when Google displays one. Queries where Google does not show an AI Overview (`found: false`) are counted as `no_overview` rather than `absent` or `error`, so they never distort citation rate.

Each answer is one of:

- **cited:** a link to the site is among the sources.
- **mentioned:** the business name is in the answer text but no source links to the site.
- **absent:** neither.
- **no_overview:** Google returned no AI Overview for that query (excluded from the denominator).
- **error:** the call failed, returned an error status, or came back with no answer text. Errors are counted on their own and never as absent.

Two failures stop the whole run instead, in a rehearsal too. The run shows as failed, nothing is posted, and last week's baseline stays as it was:

- **An engine call is refused with HTTP 402.** The workspace's credits cannot pay for it, so the run stops at the first one.
- **No engine gives an answer.** Some calls failed and none of the others returned an answer.

If only the written summary fails after the engines have answered, the report still goes out with the raw counts.

All five engines run inside single proxy calls with no agent sub-steps.

## Scaled sampling and statistical noise

AI answers vary between identical runs. Asking 8 questions once across 2 engines (16 answers) has a 95% Wilson margin of error above ±15 to 20 percentage points, so week-over-week shifts are mostly noise.

For reliable tracking:
- **Questions:** 30 to 50 buyer questions (drawn from Google Search Console query logs and sales/support calls, plus 2 to 3 brand questions).
- **Engines:** all 5 engines (`ENGINES`), or a subset when cost-sensitive.
- **Repeats:** `RUNS_PER_QUESTION = 3`. At 40 questions × 5 engines × 3 runs, that is ~600 answers/week (~2,600/month), narrowing the 95% Wilson margin of error to roughly ±1.8 to ±4 percentage points depending on baseline rate.
- **Multi-pass resume:** a 600-call run can exceed a single 15-minute Automation window. Set `TIME_BUDGET_MS = 11 * 60_000` and schedule two or three Monday passes (for example `0,25,50 8 * * 1`, or four passes at 50 questions). Earlier passes save partial progress in `state.inProgress` (resumed within a 6-hour rolling window, safe across UTC midnight) without overwriting last week's baseline or posting an incomplete report; the pass that finishes the sample posts one report and clears `inProgress`. Once a completed report ships, a 4-hour post-completion guard makes any remaining Monday cron slots zero-cost no-ops.
- **Honest change calls:** the report computes a 95% Agresti-Caffo noise threshold against last week. Moves smaller than the threshold (or with fewer than 20 answered calls in either week) are reported as `within_noise`, never as a real rise or drop.

## Choosing questions

- Pull real buyer questions from Google Search Console (queries starting with who/what/how/best/vs/alternative) and recent sales calls, not guesses.
- Keep the list mostly unbranded ("best implant dentist in Austin", "same day crown cost"). Keep 2 to 3 brand questions to check how AI describes the business.
- Keep the list fixed week to week so trends stay comparable. When you add or retire questions, note the change in the Room guideline.

## Who pays for the AI calls

The ChatGPT, Gemini, Claude and Perplexity calls and the written summary are model calls, paid with the workspace's Kylon credits. Which credits can pay depends on the Agent that runs the Automation:

- **A Kylon-hosted Agent (recommended):** any credits in the workspace, including free ones.
- **A connected Agent on your own computer** (for example Claude Code or Codex): only credits from a paid plan or a credit pack. Free credits, such as sign-up, campaign and reward credits, normally cannot pay for these calls, even when the workspace shows a large balance. The proxy refuses them with HTTP 402.

If a run stops with a 402, switch the Automation to a Kylon-hosted Agent, or add a paid plan or credit pack, then run it again.

## Cost measurement

The Automation logs `usage_by_engine` (calls, input/output tokens, web search requests, and reported Treg USD cost) on every completed run. Run one full week at the scaled settings first, inspect the logged usage and workspace credit ledger, and then decide whether to keep 5 engines × 3 runs or trim to a cheaper subset.

## Citation targets

Citation targets come only from `absent` answers (`no_overview` and `error` are excluded): every other domain cited there, minus the site's own and the rival addresses listed in `COMPETITORS`, ranked by how many missed questions it wins.
