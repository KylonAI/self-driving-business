// ===== Shared helpers: identical in every template of the marketing packs (seo-geo-audit, social-media-intelligence,
// competitor-radar). Fill every __PLACEHOLDER__ before saving. No credential is ever pasted into the code: public data
// and model calls go through the Kylon proxy with the Automation's own identity.
import { ctx, proxy, state, sendMessage } from '@kylon/workflow-sdk';

const MODEL = '__MODEL__'; // a Claude model for the written summary, for example a current Sonnet
// Rehearsal switch: true reads everything (public data, the models, last run's state) and writes nothing: no message is
// posted and no state is saved. Each skipped write is logged instead.
const DRY_RUN = false;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NOW = new Date(ctx.now());
const TODAY = NOW.toISOString().slice(0, 10);
const short = (t: unknown, n = 140) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const daysSince = (iso: string | null | undefined) => (iso ? (NOW.getTime() - Date.parse(iso)) / 86_400_000 : Infinity);
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const median = (xs: number[]) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** One public-data read through the Kylon data catalog (routed endpoints pick a provider). Retried once.
 *  Most endpoints take a JSON body; a few take query parameters (asQuery). The catalog entry says which. */
async function data(endpoint: string, params: Record<string, unknown>, asQuery = false): Promise<any> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await proxy.treg(endpoint, asQuery ? { query: params, timeoutMs: 120_000 } : { body: params, timeoutMs: 120_000 });
      return r.output;
    } catch (e) { last = e; await sleep(4000); }
  }
  throw new Error(`${endpoint}: ${String((last as any)?.message ?? last).slice(0, 200)}`);
}

/** Run fn over items with at most n at a time, keeping order. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

/** One tool-free model call over supplied material. Returns the text, or null after two failed tries. */
async function modelText(system: string, input: unknown, maxTokens = 1500): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await proxy.fetch('/proxy/anthropic-vertex/v1/messages', {
        method: 'POST',
        headers: { 'anthropic-version': '2023-06-01' },
        body: { model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: typeof input === 'string' ? input : JSON.stringify(input) }] },
        timeoutMs: 90_000,
      });
      const out: any = await res.json();
      const text = (out?.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
      if (text) return text;
    } catch (e) { console.error('model', String(e).slice(0, 200)); }
    await sleep(3000);
  }
  return null;
}

/** Same call, parsed as one JSON object (or null). */
async function modelJson(system: string, input: unknown, maxTokens = 1500): Promise<any | null> {
  const text = await modelText(system + '\nReturn exactly one JSON object and nothing else.', input, maxTokens);
  if (!text) return null;
  const a = text.indexOf('{');
  const z = text.lastIndexOf('}');
  try { return a >= 0 && z > a ? JSON.parse(text.slice(a, z + 1)) : null; } catch { return null; }
}

/** Last run's saved state, or null on the first run. */
async function lastState(): Promise<any | null> {
  try { const g = await state.get({ view: 'latest' }); return g?.found ? g.state : null; } catch (e) { console.error('state read', String(e).slice(0, 200)); return null; }
}
/** Save this run's state; a dry run never saves. */
async function saveState(value: Record<string, unknown>) {
  if (DRY_RUN) { console.log('[dry-run] state not saved', JSON.stringify(value).slice(0, 300)); return; }
  const s = await state.set(value, { businessDate: TODAY });
  if (!s?.saved) console.error('state.set did not confirm; the next run has no baseline');
}
/** Post the run's one message in this Automation's Room; a dry run prints it instead. Post before saving state, so a
 *  failed post leaves last run's baseline in place and the same changes are reported next time. */
async function post(text: string) {
  text = text.replace(/[ \t]+(?:—|–|--)[ \t]+/g, ', ').replace(/[—–]/g, ', '); // house style: no dashes between clauses
  if (DRY_RUN) { console.log('[dry-run] message not posted:\n' + text); return; }
  await sendMessage(text); // a failed post fails the run, so it shows in run history
}
// ===== End of shared helpers. =====

// Competitor radar: each competitor's active Meta ads and its last 14 days of posts, compared with last week, as one brief.
// Schedule: cron "0 9 * * 1" in the client's time zone. Guide: references/meta-ads.md, references/social-posts.md, references/brief.md.
// Read only: the public Meta Ad Library and public posts through the Kylon data catalog.
type Competitor = {
  name: string;
  facebookUrl?: string; // the brand's Facebook page; the surest way to find its ads
  domain?: string; // used when there is no Facebook page
  x?: string; linkedinCompany?: string; tiktok?: string; youtubeChannelId?: string;
};
const COMPETITORS: Competitor[] = __COMPETITORS__; // e.g. [{ name: 'Brightline Dental', facebookUrl: 'https://www.facebook.com/brightlinedental', x: 'brightlinedental' }]
const AD_PAGES = 5; // pages of ads read per competitor (each page holds about 20 ads)
const WINDOW_DAYS = 14;
const ABOUT_US = '__ABOUT_THE_CLIENT__'; // one sentence: what the client sells and to whom, so the test ideas fit

type Concept = { key: string; text: string; url: string; copies: number; daysLive: number; started: string; format: string; cta: string; isNew: boolean; longRunning: boolean };
type SocialPost = { platform: string; url: string; text: string; published: string; engagement: number; views: number | null; paid: boolean };
// Paid or partner markers. The words are matched in any case; a discount code only as an upper-case token after
// "code", so ordinary phrases such as "code review" or "ship code that scales" do not count.
const PAID_WORDS = /#(ad|ads|sponsored|partner)\b|\bsponsored by\b|\(sponsored\)|paid partnership/i;
const PAID_CODE = /\b(?:[Cc]ode|CODE):?\s+(?=[A-Z0-9]*[0-9]|[A-Z]{5,})[A-Z0-9]{4,}\b/;
const isPaid = (t: unknown) => { const s = String(t ?? ''); return PAID_WORDS.test(s) || PAID_CODE.test(s); };
const toIso = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

/** Active Meta ads, grouped into concepts (copies of the same text count once). */
async function metaAds(c: Competitor) {
  const identity: Record<string, string> = c.facebookUrl ? { facebook_url: c.facebookUrl } : c.domain ? { company_domain: c.domain } : { company_name: c.name };
  const ads: any[] = [];
  let cursor: string | undefined;
  let page = '';
  let pagesRead = 0;
  for (let p = 0; p < AD_PAGES; p++) {
    pagesRead++;
    const o = await data('treg.meta-ads.library.advertiser', { ...identity, ...(cursor ? { cursor } : {}) });
    page = o?.page_name ?? page;
    ads.push(...(o?.ads ?? []).filter((a: any) => a.is_active !== false));
    cursor = o?.next_cursor ?? undefined;
    if (!cursor) break;
  }
  // Copies of one text are one concept: it runs as long as its oldest copy, and that copy's link and start date are kept.
  // An ad with no start date adds a copy but never changes the days live.
  const byKey = new Map<string, Concept>();
  for (const a of ads) {
    const text = String(a.body || a.title || a.cards?.[0]?.body || '').replace(/\s+/g, ' ').trim();
    const k = text.toLowerCase().replace(/[^a-z0-9 ]/g, '').slice(0, 70) || `id${a.ad_archive_id}`;
    const started = toIso(a.start_date);
    const days = started ? Math.floor(daysSince(started)) : null;
    const url = a.ad_url ?? `https://www.facebook.com/ads/library/?id=${a.ad_archive_id}`;
    const copies = Math.max(1, num(a.same_creative_ads) ?? 1);
    const prevC = byKey.get(k);
    if (prevC) {
      prevC.copies += copies;
      if (days !== null && (prevC.started === '' || days > prevC.daysLive)) { prevC.daysLive = days; prevC.started = started.slice(0, 10); prevC.url = url; }
      continue;
    }
    byKey.set(k, {
      key: k, text: short(text, 200), url, copies, daysLive: days ?? 0, started: started.slice(0, 10),
      format: a.videos?.length ? 'video' : (a.cards?.length ?? 0) > 1 ? 'carousel' : String(a.display_format ?? 'image').toLowerCase(), cta: String(a.cta ?? ''), isNew: false, longRunning: false,
    });
  }
  for (const x of byKey.values()) { x.isNew = !!x.started && x.daysLive <= 7; x.longRunning = x.daysLive >= 14; }
  const concepts = [...byKey.values()].sort((x, y) => y.daysLive - x.daysLive);
  // Partial: more pages were left unread, or one full page came back with no next page (the provider may not page further).
  const partial = !!cursor || (pagesRead === 1 && ads.length >= 20);
  return { page, activeAds: ads.length, concepts, partial };
}

/** Posts from the last WINDOW_DAYS on the accounts given for this competitor. */
async function social(c: Competitor): Promise<{ posts: SocialPost[]; errors: string[] }> {
  const posts: SocialPost[] = [];
  const errors: string[] = [];
  const keep = (p: SocialPost) => { if (p.published && daysSince(p.published) <= WINDOW_DAYS) posts.push(p); };
  const jobs: [string, () => Promise<void>][] = [];
  // Field names follow the social-media-intelligence pack: each provider behind a catalog endpoint may use either name.
  if (c.x) jobs.push(['x', async () => {
    const h = c.x!.replace(/^@/, '');
    const o = await data('treg.x.user.posts', { username: h });
    for (const p of o?.posts ?? []) if (!p.is_retweet && !String(p.text ?? '').startsWith('RT @')) keep({ platform: 'x', url: p.url ?? `https://x.com/${h}/status/${p.id}`, text: short(p.text, 200), published: toIso(p.created ?? p.created_at), engagement: (num(p.likes ?? p.favorite_count) ?? 0) + (num(p.replies ?? p.reply_count) ?? 0) + (num(p.retweets ?? p.retweet_count) ?? 0) + (num(p.quotes) ?? 0), views: num(p.views ?? p.view_count), paid: isPaid(p.text) });
  }]);
  if (c.linkedinCompany) jobs.push(['linkedin', async () => {
    const o = await data('harvestapi.linkedin.company.posts', { companyUniversalName: c.linkedinCompany, page: 1 }, true);
    for (const p of o?.elements ?? []) keep({ platform: 'linkedin', url: p.linkedinUrl ?? '', text: short(p.content, 200), published: toIso(p.postedAt?.date), engagement: (num(p.engagement?.likes) ?? 0) + (num(p.engagement?.comments) ?? 0) + (num(p.engagement?.shares) ?? 0), views: null, paid: false });
  }]);
  if (c.tiktok) jobs.push(['tiktok', async () => {
    const h = c.tiktok!.replace(/^@/, '');
    const o = await data('anyapi.tiktok.user.videos', { handle: h });
    for (const p of o?.data?.videos ?? o?.videos ?? []) keep({ platform: 'tiktok', url: `https://www.tiktok.com/@${h}/video/${p.id}`, text: short(p.caption, 200), published: toIso(p.createdUtc ?? p.create_time), engagement: (num(p.likes) ?? 0) + (num(p.comments) ?? 0) + (num(p.shares) ?? 0), views: num(p.views), paid: !!p.paidPartnership || isPaid(p.caption) });
  }]);
  if (c.youtubeChannelId) jobs.push(['youtube', async () => {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${c.youtubeChannelId}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`feed ${r.status}`);
    const pick = (e: string, re: RegExp) => e.match(re)?.[1] ?? '';
    for (const e of (await r.text()).split('<entry>').slice(1)) keep({ platform: 'youtube', url: pick(e, /<link rel="alternate" href="([^"]+)"/), text: pick(e, /<title>([^<]*)</), published: toIso(pick(e, /<published>([^<]+)</)), engagement: num(pick(e, /<media:starRating count="(\d+)"/)) ?? 0, views: num(pick(e, /<media:statistics views="(\d+)"/)), paid: false });
  }]);
  for (const [label, run] of jobs) { try { await run(); } catch (e) { errors.push(`${label}: ${String((e as any)?.message ?? e).slice(0, 100)}`); } }
  return { posts: posts.sort((a, b) => b.engagement - a.engagement), errors };
}

const prev = await lastState();
const results = await pool(COMPETITORS, 3, async (c) => {
  let ads: Awaited<ReturnType<typeof metaAds>> | null = null;
  let adError: string | null = null;
  try { ads = await metaAds(c); } catch (e) { adError = String((e as any)?.message ?? e).slice(0, 120); }
  const s = await social(c);
  return { c, ads, adError, ...s };
});
if (results.every((r) => !r.ads && !r.posts.length)) { console.error('no competitor returned ads or posts: ' + results.map((r) => `${r.c.name}: ${r.adError ?? ''} ${r.errors.join('; ')}`).join(' | ')); process.exit(1); }

const digest = results.map((r) => {
  const last = prev?.competitors?.[r.c.name] ?? null;
  const lastKeys = new Set<string>(last?.conceptKeys ?? []);
  // New this week: started in the last 7 days or since the last check, and (with a saved week) not seen last week.
  // Being absent from last week's keys alone is not enough: only the first pages are read, so an old ad can drop in and out.
  const startedSinceLast = (x: Concept) => !!x.started && (x.daysLive <= 7 || (!!last?.checkedAt && x.started >= String(last.checkedAt)));
  const isNewNow = (x: Concept) => (last ? !lastKeys.has(x.key) && startedSinceLast(x) : x.isNew);
  const fresh = r.ads ? r.ads.concepts.filter(isNewNow) : [];
  return {
    competitor: r.c.name,
    meta_ads: r.ads ? {
      facebook_page: r.ads.page, active_ads: r.ads.activeAds, concepts: r.ads.concepts.length, last_week_active_ads: last?.activeAds ?? null,
      compared_with_last_week: !!last, read_partial: r.ads.partial,
      new_this_week: fresh.length,
      // Unknown when this week's read was partial: an ad missing from the first pages may still be running.
      stopped_since_last_week: last && !r.ads.partial ? (last.conceptKeys ?? []).filter((k: string) => !r.ads!.concepts.some((x) => x.key === k)).length : null,
      longest_running: r.ads.concepts.slice(0, 5).map(({ key: _k, ...x }) => ({ ...x, new_since_last_week: last ? isNewNow({ key: _k, ...x } as Concept) : null })),
      newest: [...fresh].sort((a, b) => a.daysLive - b.daysLive).slice(0, 3).map(({ key: _k, ...x }) => x),
    } : { error: r.adError },
    posts_last_14_days: r.posts.length,
    top_posts: r.posts.slice(0, 4),
    creator_or_paid_posts: r.posts.filter((p) => p.paid).length,
    channels_read: [...(r.ads ? ['meta ads'] : []), ...(['x', 'linkedin', 'tiktok', 'youtube'].filter((p) => (p === 'x' ? r.c.x : p === 'linkedin' ? r.c.linkedinCompany : p === 'tiktok' ? r.c.tiktok : r.c.youtubeChannelId) && !r.errors.some((e) => e.startsWith(p))))],
    read_errors: r.errors,
  };
});
const SYSTEM = `You write a weekly competitor brief for a business. About the business: ${ABOUT_US}
Use only the facts, counts and links in the data. The Meta Ad Library shows no spend or results: never estimate them, and never say an ad works; say it has run long, which is the only public signal that it is kept.
Shape, as chat markdown:
**Competitor radar, {date}**
Per competitor, two lines: active ads (and last week's number when present), new this week; then its longest-running ad hook as a link with days live.
**New this week** one bullet per new ad concept or notable post, linked.
**Worth testing for us** three numbered ideas. Each names what a competitor does (linked) and one concrete test for this business. Never copy a competitor's words or claims.
Do not write a No data section; the code adds it. A channel in channels_read with no posts was read and had nothing new: say "quiet" in its competitor line. Never report a failed read as zero.
Rules: every link sits inside link text, never a bare URL; start bullets with •; no em or en dashes; no emojis; under 280 words; do not disparage competitors.`;
let brief = await modelText(SYSTEM, { date: TODAY, competitors: digest }, 1800);
if (!brief) brief = [`**Competitor radar, ${TODAY}** (summary model unavailable, raw counts)`, ...digest.map((d: any) => `• **${d.competitor}**: ${d.meta_ads.error ? `ads not read (${d.meta_ads.error})` : `${d.meta_ads.active_ads} active ads, ${d.meta_ads.new_this_week} new`}; ${d.posts_last_14_days} posts in 14 days`)].join('\n');
const gaps = results.flatMap((r) => [...(r.adError ? [`${r.c.name} Meta ads (${r.adError})`] : []), ...r.errors.map((e) => `${r.c.name} ${e}`)]);
brief += `\n\n**No data** ${gaps.length ? gaps.join('; ') : 'none, every channel was read'}`;
await post(brief);
// A competitor whose ads could not be read this week keeps last week's entry, so next week still has a baseline.
await saveState({ competitors: { ...(prev?.competitors ?? {}), ...Object.fromEntries(results.filter((r) => r.ads).map((r) => [r.c.name, { activeAds: r.ads!.activeAds, conceptKeys: r.ads!.concepts.map((x) => x.key), checkedAt: TODAY }])) } });
console.log(JSON.stringify(results.map((r) => ({ ads: r.ads?.activeAds ?? null, concepts: r.ads?.concepts.length ?? null, posts: r.posts.length, adError: !!r.adError, socialErrors: r.errors.length }))));
