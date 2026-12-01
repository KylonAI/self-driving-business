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

// Social account check: what works for each account, measured against the account's own normal, and three actions.
// Schedule: cron "0 9 1,15 * *" (every two weeks) in the client's time zone. Guide: references/account-check.md.
// Read only: public posts through the Kylon data catalog. It never posts, replies or follows.
type Platform = 'x' | 'linkedin' | 'instagram' | 'tiktok' | 'youtube';
type Account = { platform: Platform; handle: string; linkedinCompany?: boolean; youtubeChannelId?: string };
const ACCOUNTS: Account[] = __ACCOUNTS__; // e.g. [{ platform: 'x', handle: 'harborclinic' }, { platform: 'linkedin', handle: 'harbor-clinic', linkedinCompany: true }]
const TIME_ZONE = '__TIME_ZONE__'; // the client's IANA time zone, e.g. America/New_York; posting hours are reported in it
const POSTS_PER_ACCOUNT = 30; // the most posts used per account; one read per platform often returns fewer (see the README)
const HIT_MULTIPLE = 3; // a hit is a post at least 3x the account's own median
const POST_TYPES = ['how-to or tip', 'opinion or take', 'customer or result story', 'product or offer', 'behind the scenes', 'news or event', 'question or poll', 'other'];

type Post = { id: string; url: string; text: string; published: string; views: number | null; likes: number; comments: number; shares: number };
const toIso = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  const d = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(v));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

async function youtubeChannelId(handle: string): Promise<string> {
  const r = await fetch(`https://www.youtube.com/@${handle.replace(/^@/, '')}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  const id = (await r.text()).match(/"externalId":"(UC[\w-]{22})"/)?.[1];
  if (!id) throw new Error(`no YouTube channel found for @${handle}`);
  return id;
}

/** The newest public posts of one account, in one shape. Each platform's reader answers in its own field names. */
async function collect(a: Account): Promise<Post[]> {
  const h = a.handle.replace(/^@/, '');
  if (a.platform === 'x') {
    const o = await data('treg.x.user.posts', { username: h });
    return (o?.posts ?? []).filter((p: any) => !p.is_retweet && !String(p.text ?? '').startsWith('RT @')).map((p: any) => ({
      id: String(p.id), url: p.url ?? `https://x.com/${h}/status/${p.id}`, text: String(p.text ?? ''), published: toIso(p.created ?? p.created_at),
      views: num(p.views ?? p.view_count), likes: num(p.likes ?? p.favorite_count) ?? 0, comments: num(p.replies ?? p.reply_count) ?? 0, shares: (num(p.retweets ?? p.retweet_count) ?? 0) + (num(p.quotes) ?? 0),
    }));
  }
  if (a.platform === 'linkedin') {
    if (a.linkedinCompany) {
      const o = await data('harvestapi.linkedin.company.posts', { companyUniversalName: h, page: 1 }, true);
      return (o?.elements ?? []).map((p: any) => ({
        id: String(p.id), url: p.linkedinUrl ?? `https://www.linkedin.com/feed/update/${p.id}`, text: String(p.content ?? ''), published: toIso(p.postedAt?.date),
        views: null, likes: num(p.engagement?.likes) ?? 0, comments: num(p.engagement?.comments) ?? 0, shares: num(p.engagement?.shares) ?? 0,
      }));
    }
    const o = await data('treg.linkedin.user.posts', { linkedin_handle: h, limit: POSTS_PER_ACCOUNT });
    return (o?.posts ?? []).map((p: any) => ({
      id: String(p.id), url: p.url ?? p.postUrl ?? `https://www.linkedin.com/feed/update/${p.id}`, text: String(p.content ?? ''), published: toIso(p.date),
      views: null, likes: num(p.reactionCount) ?? 0, comments: num(p.commentCount) ?? 0, shares: num(p.sharesCount) ?? 0,
    }));
  }
  if (a.platform === 'instagram') {
    const o = await data('treg.instagram.user.posts', { username: h });
    return (o?.posts ?? []).map((p: any) => ({
      id: String(p.code ?? p.id), url: p.url ?? `https://www.instagram.com/p/${p.code}/`, text: String(p.caption ?? ''), published: toIso(p.taken_at),
      views: num(p.views ?? p.play_count), likes: num(p.likes) ?? 0, comments: num(p.comments) ?? 0, shares: 0,
    }));
  }
  if (a.platform === 'tiktok') {
    const o = await data('anyapi.tiktok.user.videos', { handle: h });
    return (o?.data?.videos ?? o?.videos ?? []).map((p: any) => ({
      id: String(p.id), url: `https://www.tiktok.com/@${h}/video/${p.id}`, text: String(p.caption ?? ''), published: toIso(p.createdUtc ?? p.create_time),
      views: num(p.views), likes: num(p.likes) ?? 0, comments: num(p.comments) ?? 0, shares: num(p.shares) ?? 0,
    }));
  }
  // YouTube: the channel's public feed (newest 15 videos with views and likes).
  const id = a.youtubeChannelId || (await youtubeChannelId(h));
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!r.ok) throw new Error(`YouTube feed ${r.status}`);
  const pick = (e: string, re: RegExp) => e.match(re)?.[1] ?? '';
  return (await r.text()).split('<entry>').slice(1).map((e) => ({
    id: pick(e, /<yt:videoId>([^<]+)</), url: pick(e, /<link rel="alternate" href="([^"]+)"/), text: pick(e, /<title>([^<]*)</), published: toIso(pick(e, /<published>([^<]+)</)),
    views: num(pick(e, /<media:statistics views="(\d+)"/)), likes: num(pick(e, /<media:starRating count="(\d+)"/)) ?? 0, comments: 0, shares: 0,
  }));
}

/** Numbers for one account. Score is views when the platform shows them, otherwise likes + comments + shares. */
function measure(posts: Post[]) {
  const withViews = posts.filter((p) => p.views !== null).length >= posts.length * 0.8;
  const score = (p: Post) => (withViews ? p.views ?? 0 : p.likes + p.comments + p.shares);
  const med = median(posts.map(score));
  const hits = posts.filter((p) => med > 0 && score(p) >= HIT_MULTIPLE * med);
  const best = [...posts].sort((a, b) => score(b) - score(a)).slice(0, 3);
  // Seen but not picked up: at or above the median in views, bottom quarter in replies and shares per view.
  const pickup = (p: Post) => (p.views ? (p.comments + p.shares) / p.views : 0);
  const cut = withViews ? [...posts].map(pickup).sort((a, b) => a - b)[Math.floor(posts.length / 4)] ?? 0 : 0;
  const unpicked = withViews ? posts.filter((p) => (p.views ?? 0) >= med && pickup(p) <= cut).slice(0, 3) : [];
  const dated = posts.filter((p) => p.published).sort((a, b) => a.published.localeCompare(b.published));
  const spanDays = dated.length > 1 ? Math.max(1, daysSince(dated[0].published) - daysSince(dated[dated.length - 1].published)) : 0;
  const perWeek = spanDays ? Math.round((dated.length / spanDays) * 7 * 10) / 10 : null;
  const hours = new Map<number, number>();
  const hourIn = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hour: 'numeric', hourCycle: 'h23' });
  for (const p of dated) { const hr = Number(hourIn.format(new Date(p.published))) % 24; hours.set(hr, (hours.get(hr) ?? 0) + 1); }
  return {
    metric: withViews ? 'views' : 'likes + comments + shares', posts: posts.length, median: med, hits: hits.length,
    hit_rate: posts.length ? Math.round((hits.length / posts.length) * 100) : 0, posts_per_week: perWeek,
    busiest_hours_local: [...hours.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([hr]) => hr),
    best: best.map((p) => ({ url: p.url, score: score(p), text: short(p.text, 120) })),
    seen_not_picked_up: unpicked.map((p) => ({ url: p.url, views: p.views, replies_and_shares: p.comments + p.shares, text: short(p.text, 120) })),
    score,
  };
}

const prev = await lastState();
const results = await pool(ACCOUNTS, 2, async (a) => {
  try {
    const posts = (await collect(a)).filter((p) => p.id).sort((x, y) => y.published.localeCompare(x.published)).slice(0, POSTS_PER_ACCOUNT);
    if (!posts.length) return { account: a, error: 'no public posts found' };
    const m = measure(posts);
    // The model only sorts posts into types; every number above comes from the code.
    const labels = await modelJson(`Sort each social post into one type from this list: ${POST_TYPES.join('; ')}. Answer {"types": {"<id>": "<type>"}}.`, posts.map((p) => ({ id: p.id, text: short(p.text, 300) })), 2000);
    // If the labelling call failed, say the types are unavailable instead of filing every post under "other".
    if (!labels?.types) {
      const { score: _s, ...nums } = m;
      return { account: a, numbers: nums, types: null, types_unavailable: true };
    }
    const byType = new Map<string, { n: number; hits: number }>();
    for (const p of posts) {
      const t = POST_TYPES.includes(labels?.types?.[p.id]) ? labels.types[p.id] : 'other';
      const row = byType.get(t) ?? { n: 0, hits: 0 };
      row.n++; if (m.median > 0 && m.score(p) >= HIT_MULTIPLE * m.median) row.hits++;
      byType.set(t, row);
    }
    const { score: _drop, ...numbers } = m;
    return { account: a, numbers, types: [...byType.entries()].map(([type, r]) => ({ type, posts: r.n, hits: r.hits })).sort((x, y) => y.posts - x.posts) };
  } catch (e) { return { account: a, error: String((e as any)?.message ?? e).slice(0, 160) }; }
});
const usable = results.filter((r: any) => !r.error);
if (!usable.length) { console.error('no account could be read: ' + results.map((r: any) => `${r.account.platform}/${r.account.handle}: ${r.error}`).join('; ')); process.exit(1); }

const material = {
  date: TODAY, hit_rule: `a hit is a post at ${HIT_MULTIPLE}x the account's own median`, posting_hours_time_zone: TIME_ZONE,
  accounts: results.map((r: any) => ({ platform: r.account.platform, handle: r.account.handle, error: r.error ?? null, numbers: r.numbers ?? null, types: r.types ?? null, post_types_unavailable: !!r.types_unavailable,
    two_weeks_ago: prev?.accounts?.[`${r.account.platform}:${r.account.handle}`] ?? null })),
};
const SYSTEM = `You write a social account check for a business owner. Use only the numbers and links in the data. Never compare accounts on different platforms as if their numbers meant the same thing, and never promise growth.
Shape, as chat markdown:
**Social account check, {date}**
Per account, two or three lines: posts read, median, hit rate and posts per week; which post types make the hits; the best post as a link.
**Seen but not picked up** up to three posts with views but few replies or shares, linked, with one line on why that matters.
**Next two weeks** three numbered actions. Each names the account, ties to one of its own posts or types, and ends with the number to beat at the next check (hit rate, median or posts per week from the data).
When two_weeks_ago is present for an account, add one line on what moved since then (its checked_at says when it was measured).
busiest_hours_local are hours of the day in posting_hours_time_zone; name that time zone when you mention a posting time. When post_types_unavailable is true, say the post types could not be sorted this time and do not name a winning type.
Rules: every link sits inside link text, never a bare URL; start bullets with •; no em or en dashes; no emojis; under 260 words. An account with an error gets one line saying it could not be read and why.`;
let report = await modelText(SYSTEM, material, 1500);
if (!report) report = [`**Social account check, ${TODAY}** (summary model unavailable, raw numbers)`, ...results.map((r: any) => r.error ? `• ${r.account.platform} @${r.account.handle}: not read (${r.error})` : `• ${r.account.platform} @${r.account.handle}: ${r.numbers.posts} posts, median ${r.numbers.median} ${r.numbers.metric}, hit rate ${r.numbers.hit_rate}%, ${r.numbers.posts_per_week ?? '?'} posts a week`)].join('\n');
await post(report);
// An account that could not be read this time keeps its previous entry, so its baseline is not lost.
await saveState({ accounts: { ...(prev?.accounts ?? {}), ...Object.fromEntries(usable.map((r: any) => [`${r.account.platform}:${r.account.handle}`, { median: r.numbers.median, hit_rate: r.numbers.hit_rate, posts_per_week: r.numbers.posts_per_week, metric: r.numbers.metric, checked_at: TODAY }])) } });
console.log(JSON.stringify(results.map((r: any) => ({ platform: r.account.platform, ok: !r.error, posts: r.numbers?.posts ?? 0, error: r.error ?? null }))));
