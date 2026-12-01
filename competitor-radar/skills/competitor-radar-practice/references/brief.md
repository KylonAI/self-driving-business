# Writing the brief

One tool-free model call writes the brief from a digest the code builds: per competitor, active ads and last week's count, new concepts, the five longest-running concepts with links, the top posts, and which channels were read. The code then appends the No data line itself, so a failed read can never be dropped or turned into zero.

The shape:

1. Per competitor, two lines: active ads (and last week's), new this week; its longest-running ad hook as a link with days live.
2. **New this week:** one bullet per new concept or notable post, linked.
3. **Worth testing for us:** three ideas, each naming what a competitor does (linked) and one concrete test for the client.
4. **No data:** added by the code.

House rules in the prompt: every link inside link text, no bare URLs, bullets start with •, no dashes between clauses, no emojis, under 280 words. `post()` also replaces any spaced dash the model writes.

If the model call fails twice, a plain list of counts is posted instead, so the week is never silent.
