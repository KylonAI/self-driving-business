# AI answers

Part 2 of `weekly-seo-geo-check.ts`. Each question goes once to each engine through the Kylon proxy:

- **ChatGPT:** the OpenAI Responses API with the `web_search` tool. Citations are the `url_citation` annotations on the answer.
- **Gemini:** `generateContent` with the `googleSearch` tool (Gemini with Google Search grounding). It is close to, but not the same as, the AI Overviews and AI Mode answers on google.com; report it as Gemini. Citations are the grounding chunks. Their links are Google redirect URLs; the cited site's domain is in each chunk's `title`, so that is what is recorded.

Each answer is one of:

- **cited:** a link to the site is among the sources.
- **mentioned:** the business name is in the answer text but no source links to the site.
- **absent:** neither.
- **error:** the call failed, returned an error status, or came back with no answer text. Errors are counted on their own and never as absent.

Both search tools run on the provider's side inside one model call. The template makes no agent sub-steps.

The report also lists the other domains cited most often across the answers. Those are the pages a new or better page has to beat.

Citation targets come from the answers the site is left out of only: every other domain cited there, minus the site's own and the rival addresses listed in setup, ranked by how many missed questions it wins. They are the places to get listed, reviewed or mentioned.

## Choosing questions

- Mostly questions without the brand in them: what a buyer types before they know the business ("best implant dentist in Austin", "same day crown cost"). Two or three brand questions show whether the AI describes the business correctly.
- Keep the list fixed week to week, or the trend means nothing. Change it on purpose and say so in the guideline.
- Search Console's top queries are the best source once it is connected.

## Limits

- One answer per question per engine per week. Answers vary between runs; a move of one is noise.
- Perplexity is not included: the proxy we use has no Perplexity route.
- Each run makes two model calls per question plus one for the report. Keep the list short enough for the client's credit budget.
