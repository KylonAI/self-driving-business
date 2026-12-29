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

// Weekly SEO and AI search check for one site.
// Schedule: cron "0,25,50 8 * * 1" in the client's time zone for scaled sampling (30-50 questions x 5 engines x 3 runs
// = 450-750 answers/week), or "0 8 * * 1" for a light check. Multiple Monday passes resume cleanly from saved progress
// and post one report only when the full sample finishes. Guide: references/site-check.md and references/ai-answers.md.
// Read only: it fetches public pages and asks search-grounded engines. It never changes the site.
const SITE = '__SITE_URL__'; // e.g. https://www.harborclinic.example, no trailing slash
const BRAND = '__BRAND_NAME__'; // how people write the name, used to spot a mention without a link
const QUESTIONS: string[] = __QUESTIONS__; // 30 to 50 buyer questions for scaled tracking (or 5 to 15 for a light check)
const PAGE_LIMIT = 40; // sitemap pages checked each week (the homepage is always checked)

type Engine = 'chatgpt' | 'gemini' | 'claude' | 'perplexity' | 'google_ai_overview';
// Pick the engines to track. All 5 run through the Kylon proxy with no extra account connections.
const ENGINES: Engine[] = ['chatgpt', 'gemini', 'claude', 'perplexity', 'google_ai_overview'];
// Repeated runs per question x engine smooth out answer randomness: 3 gives ~600 answers/week at 40 questions x 5 engines.
const RUNS_PER_QUESTION = 3;
const CONCURRENCY = 8; // concurrent AI engine calls
// Stop starting new AI calls after 11 minutes so a 15-minute Automation run saves progress cleanly instead of timing out.
const TIME_BUDGET_MS = 11 * 60_000;

const GEMINI_PATH = '/proxy/gemini/publishers/google/models/__GEMINI_MODEL__:generateContent'; // a Flash model with Google Search grounding
const OPENAI_MODEL = '__OPENAI_MODEL__'; // a GPT model that supports the web_search tool
const CLAUDE_SEARCH_MODEL = '__CLAUDE_SEARCH_MODEL__'; // e.g. claude-sonnet-4-6 on /proxy/anthropic/v1/messages with web_search_20250305
const PERPLEXITY_MODEL = 'perplexity/sonar'; // routed through /proxy/openrouter/v1/chat/completions

// Optional: the rival businesses' own domains, e.g. ['rivalclinic.example']. Their sites are kept out of the citation
// targets (you cannot get listed on a rival's site); leave [] when unknown and the owner can strike them from the list.
const COMPETITORS: string[] = [];
const AI_CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Googlebot', 'Bingbot'];

const STARTED_AT = Date.now();
const HOST = new URL(SITE).hostname.replace(/^www\./, '');
const UA = 'Mozilla/5.0 (compatible; SiteCheck/1.0)';
type Finding = { id: string; page: string; severity: 'P1' | 'P2' | 'P3'; detail: string };
type Got = { url: string; status: number | 'ERR'; location?: string; type?: string; body?: string };
type SiteResult = { findings: Finding[]; sitemapCount: number; checked: number; healthy: number; checkedPages: string[] };

async function get(url: string, withBody = true, follow = false): Promise<Got> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { redirect: follow ? 'follow' : 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25_000) });
      const body = withBody ? await r.text() : (await r.body?.cancel(), undefined);
      if (r.status >= 500 && attempt === 0) continue;
      return { url, status: r.status, location: r.headers.get('location') ?? undefined, type: r.headers.get('content-type') ?? undefined, body };
    } catch (e) { if (attempt === 1) return { url, status: 'ERR', body: String(e).slice(0, 120) }; }
  }
  return { url, status: 'ERR' };
}
const ok = (g: Got) => g.status === 200;
const statusText = (g: Got) => (g.status === 'ERR' ? 'no answer' : g.location ? `${g.status} to ${g.location}` : String(g.status));
const unescapeAttr = (v?: string) => v?.replace(/&(amp|quot|#39|lt|gt);/g, (_, e) => ({ amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' } as Record<string, string>)[e]);
const metaOf = (html: string, key: string) => unescapeAttr(html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*>`, 'i'))?.[0].match(/content=["']([^"']*)["']/i)?.[1]);
const canonicalOf = (html: string) => unescapeAttr(html.match(/<link[^>]+rel=["']canonical["'][^>]*>/i)?.[0].match(/href=["']([^"']+)["']/i)?.[1]);
// norm() is only for comparing URLs; pages are always fetched exactly as the sitemap lists them.
const norm = (u: string) => u.split('#')[0].replace(/\/$/, '');
const pathOf = (u: string) => u.replace(/^https?:\/\/[^/]+/, '') || '/';
const round1 = (x: number) => Math.round(x * 10) / 10;

/** robots.txt as groups: consecutive User-agent lines share the rules that follow them. */
function robotsGroups(txt: string) {
  const groups: { agents: string[]; rules: string[] }[] = [];
  let cur: { agents: string[]; rules: string[] } | null = null;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const field = m[1].toLowerCase();
    if (field === 'user-agent') {
      if (!cur || cur.rules.length) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(m[2].trim().toLowerCase());
    } else if (cur && (field === 'disallow' || field === 'allow')) cur.rules.push(`${field}:${m[2].trim()}`);
  }
  return groups;
}
/** True when the group that applies to this crawler (its own, else *) disallows the whole site. */
function blocksWholeSite(txt: string, bot: string) {
  const groups = robotsGroups(txt);
  const g = groups.find((x) => x.agents.includes(bot.toLowerCase())) ?? groups.find((x) => x.agents.includes('*'));
  return !!g && g.rules.includes('disallow:/') && !g.rules.includes('allow:/');
}
const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));

// ---------- Part 1: the site ----------
async function checkSite(): Promise<SiteResult> {
  const findings: Finding[] = [];
  const checked = new Set<string>(); // every page or item looked at this run; only these can count as fixed
  const add = (f: Finding) => findings.push(f);
  const robots = await get(`${SITE}/robots.txt`);
  checked.add('/robots.txt');
  if (!ok(robots)) add({ id: 'robots_missing', page: '/robots.txt', severity: 'P2', detail: statusText(robots) });
  else {
    if (!/^sitemap:/im.test(robots.body!)) add({ id: 'robots_no_sitemap_line', page: '/robots.txt', severity: 'P3', detail: 'no Sitemap: line' });
    for (const bot of AI_CRAWLERS) {
      checked.add(bot);
      if (blocksWholeSite(robots.body!, bot)) add({ id: 'crawler_blocked', page: bot, severity: 'P1', detail: 'robots.txt blocks the whole site for this crawler' });
    }
  }
  const llms = await get(`${SITE}/llms.txt`, false);
  checked.add('/llms.txt');
  if (!ok(llms)) add({ id: 'llms_txt_missing', page: '/llms.txt', severity: 'P3', detail: `${statusText(llms)}: AI assistants get no short index of the site` });

  // The sitemap: the robots.txt Sitemap: lines first, then the usual paths. Redirects are followed (many CMSs send
  // /sitemap.xml on to /sitemap_index.xml); it is only "missing" when none of them answers with XML.
  const declared = ok(robots) ? [...robots.body!.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]) : [];
  const candidates = [...new Set([...declared, `${SITE}/sitemap.xml`, `${SITE}/sitemap_index.xml`])];
  let urls: string[] = [];
  let sitemapFound = false;
  for (const c of candidates) {
    const sm = await get(c, true, true);
    if (ok(sm) && /<(urlset|sitemapindex)[\s>]/i.test(sm.body ?? '')) { urls = locs(sm.body!); sitemapFound = true; break; }
  }
  checked.add('/sitemap.xml');
  if (!sitemapFound) add({ id: 'sitemap_missing', page: '/sitemap.xml', severity: 'P1', detail: `no sitemap found at ${candidates.map(pathOf).join(', ')}` });
  else {
    for (const nested of urls.filter((u) => u.endsWith('.xml')).slice(0, 10)) { const s = await get(nested, true, true); checked.add(pathOf(nested)); if (ok(s)) urls.push(...locs(s.body!)); else add({ id: 'sitemap_missing', page: pathOf(nested), severity: 'P1', detail: statusText(s) }); }
    const seen = new Set<string>();
    urls = urls.filter((u) => !u.endsWith('.xml') && !seen.has(norm(u)) && seen.add(norm(u)));
  }
  const listed = new Set(urls.map(norm));
  const sitemapCount = urls.length;
  const homepage = `${SITE}/`;
  const sample = [homepage, ...urls.filter((u) => norm(u) !== norm(homepage)).slice(0, PAGE_LIMIT)];
  const pages = await pool(sample, 8, (u) => get(u));
  const shareImages = new Map<string, string>();
  let healthy = 0;
  for (const p of pages) {
    const path = pathOf(p.url);
    checked.add(path);
    if (!ok(p)) { add({ id: 'page_not_200', page: path, severity: 'P1', detail: `${statusText(p)}${listed.has(norm(p.url)) ? ', listed in the sitemap' : ''}` }); continue; }
    if (!(p.type ?? '').includes('html')) continue;
    const h = p.body!;
    let clean = true;
    const flag = (f: Finding) => { add(f); clean = false; };
    const canon = canonicalOf(h);
    if (!canon) flag({ id: 'canonical_missing', page: path, severity: 'P2', detail: 'no rel=canonical' });
    else if (norm(new URL(canon, p.url).toString()) !== norm(p.url)) flag({ id: 'canonical_elsewhere', page: path, severity: 'P2', detail: `canonical points to ${canon}` });
    if (/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(h)) flag({ id: 'noindex', page: path, severity: 'P1', detail: 'marked noindex, so search and AI answers skip it' });
    const title = h.match(/<title>([^<]*)<\/title>/i)?.[1]?.trim() ?? '';
    if (title.length < 3) flag({ id: 'title_missing', page: path, severity: 'P2', detail: 'no <title>' });
    else if (title.length > 65) flag({ id: 'title_long', page: path, severity: 'P3', detail: `title is ${title.length} characters; search shows about 60` });
    if (!metaOf(h, 'description')) flag({ id: 'description_missing', page: path, severity: 'P3', detail: 'no meta description' });
    if (!/<h1[\s>]/i.test(h)) flag({ id: 'h1_missing', page: path, severity: 'P3', detail: 'no <h1>, so the page does not say what it answers' });
    if (!/application\/ld\+json/i.test(h)) flag({ id: 'structured_data_missing', page: path, severity: 'P3', detail: 'no structured data (JSON-LD)' });
    const img = metaOf(h, 'og:image') ?? metaOf(h, 'twitter:image');
    if (!img) flag({ id: 'share_image_missing', page: path, severity: 'P3', detail: 'no og:image, so shared links show no picture' });
    else if (!shareImages.has(img)) shareImages.set(img, path);
    if (clean) healthy++;
  }
  // Share images: redirects followed (CDNs), then it must answer 200 with an image type and a non-empty body.
  const imgs = [...shareImages.keys()].slice(0, 20);
  const imgChecks = await pool(imgs, 6, (u) => imageCheck(new URL(u, SITE).toString()));
  imgChecks.forEach((problem, i) => { if (problem) add({ id: 'share_image_broken', page: shareImages.get(imgs[i])!, severity: 'P2', detail: `share image ${problem}` }); });
  return { findings, sitemapCount, checked: pages.length, healthy, checkedPages: [...checked] };
}

/** Null when the image is fine, else what is wrong with it. */
async function imageCheck(url: string): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(25_000) });
      if (r.status >= 500 && attempt === 0) { await r.body?.cancel(); continue; }
      if (r.status !== 200 && r.status !== 206) { await r.body?.cancel(); return `returns ${r.status}`; }
      const type = r.headers.get('content-type') ?? '';
      const size = (await r.arrayBuffer()).byteLength;
      if (!type.startsWith('image/')) return `is not an image (${type || 'no content type'})`;
      if (size === 0) return 'is empty';
      return null;
    } catch (e) { if (attempt === 1) return 'does not answer'; }
  }
  return 'does not answer';
}

// ---------- Part 2: AI answers across 5 engines ----------
type CallUsage = { inputTokens?: number; outputTokens?: number; webSearchRequests?: number; costUsd?: number; ms?: number };
type Answer = {
  question: string;
  engine: Engine;
  run: number;
  status: 'cited' | 'mentioned' | 'absent' | 'no_overview' | 'error';
  ourPages: string[];
  domains: string[];
  retried?: boolean;
  usage?: CallUsage;
};
/** HTTP 402 means the workspace's credits cannot pay for this call, so asking again cannot succeed. Rethrow it to fail the
 *  run; every other error is counted on its own answer. Common cause: a connected Agent on someone's own computer runs
 *  this Automation without a paid plan or credit pack (references/ai-answers.md, "Who pays for the AI calls"). */
function stopOnRefusedCredits(engine: Engine, e: unknown) {
  if (Number((e as any)?.status) !== 402) return;
  throw new Error(`Stopped: the ${engine} call was refused with HTTP 402, so this workspace's credits cannot pay for it. Nothing was posted or saved. If a connected Agent on your own computer runs this Automation, switch it to a Kylon-hosted Agent, or add a paid plan or credit pack. Answer from the proxy: ${short((e as any)?.message ?? e, 500)}`);
}
const jobKey = (question: string, engine: Engine, run: number) => `${question}\0${engine}\0${run}`;
const domainOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };
const isOurs = (d: string) => d === HOST || d.endsWith('.' + HOST);

function classify(question: string, engine: Engine, run: number, text: string, urls: string[], usage?: CallUsage): Answer {
  const domains = [...new Set(urls.map(domainOf).filter(Boolean))];
  const ourPages = [...new Set(urls.filter((u) => isOurs(domainOf(u))).map((u) => u.split(/[?#]/)[0]))];
  const mentioned = new RegExp(`\\b${BRAND.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);
  return { question, engine, run, status: ourPages.length ? 'cited' : mentioned ? 'mentioned' : 'absent', ourPages, domains, usage };
}

async function askGemini(q: string, run: number): Promise<Answer> {
  const t0 = Date.now();
  try {
    const res = await proxy.fetch(GEMINI_PATH, { method: 'POST', body: { contents: [{ role: 'user', parts: [{ text: q }] }], tools: [{ googleSearch: {} }] }, timeoutMs: 90_000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d: any = await res.json();
    const c = d?.candidates?.[0] ?? {};
    // Exclude hidden thinking parts (Gemini 2.5 Flash) so reasoning text is never scored as a visible mention.
    const text = (c.content?.parts ?? []).filter((p: any) => !p?.thought).map((p: any) => p.text ?? '').join('');
    if (!text.trim()) throw new Error('empty answer'); // an error, never scored as "absent"
    // Grounding links are redirect URLs; the cited site's domain is in web.title.
    const urls = (c.groundingMetadata?.groundingChunks ?? []).map((ch: any) => ch.web ?? {}).map((w: any) => {
      const t = String(w.domain ?? w.title ?? '').trim().toLowerCase().replace(/^www\./, '');
      return domainOf(String(w.uri ?? '')) === 'vertexaisearch.cloud.google.com' ? (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? `https://${t}/` : '') : String(w.uri ?? '');
    }).filter(Boolean);
    const usage: CallUsage = {
      inputTokens: num(d?.usageMetadata?.promptTokenCount) ?? undefined,
      outputTokens: num(d?.usageMetadata?.candidatesTokenCount) ?? undefined,
      webSearchRequests: Array.isArray(c.groundingMetadata?.webSearchQueries) ? c.groundingMetadata.webSearchQueries.length : undefined,
      ms: Date.now() - t0,
    };
    return classify(q, 'gemini', run, text, urls, usage);
  } catch (e) { stopOnRefusedCredits('gemini', e); console.error('gemini', String(e).slice(0, 160)); return { question: q, engine: 'gemini', run, status: 'error', ourPages: [], domains: [], usage: { ms: Date.now() - t0 } }; }
}

async function askChatGpt(q: string, run: number): Promise<Answer> {
  const t0 = Date.now();
  try {
    const res = await proxy.fetch('/proxy/openai/v1/responses', { method: 'POST', body: { model: OPENAI_MODEL, tools: [{ type: 'web_search' }], input: q }, timeoutMs: 120_000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d: any = await res.json();
    const parts = (d?.output ?? []).filter((o: any) => o.type === 'message').flatMap((m: any) => m.content ?? []);
    const text = parts.map((p: any) => p.text ?? '').join('');
    if (!text.trim()) throw new Error('empty answer');
    const urls = parts.flatMap((p: any) => p.annotations ?? []).filter((a: any) => a.type === 'url_citation').map((a: any) => String(a.url));
    const webSearchRequests = (d?.output ?? []).filter((o: any) => o.type === 'web_search_call').length;
    const usage: CallUsage = { inputTokens: num(d?.usage?.input_tokens) ?? undefined, outputTokens: num(d?.usage?.output_tokens) ?? undefined, webSearchRequests: webSearchRequests || undefined, ms: Date.now() - t0 };
    return classify(q, 'chatgpt', run, text, urls, usage);
  } catch (e) { stopOnRefusedCredits('chatgpt', e); console.error('chatgpt', String(e).slice(0, 160)); return { question: q, engine: 'chatgpt', run, status: 'error', ourPages: [], domains: [], usage: { ms: Date.now() - t0 } }; }
}

async function askClaude(q: string, run: number): Promise<Answer> {
  const t0 = Date.now();
  try {
    const res = await proxy.fetch('/proxy/anthropic/v1/messages', {
      method: 'POST',
      headers: { 'anthropic-version': '2023-06-01' },
      body: { model: CLAUDE_SEARCH_MODEL, max_tokens: 1024, tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3 }], messages: [{ role: 'user', content: q }] },
      timeoutMs: 120_000,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d: any = await res.json();
    const textBlocks = (d?.content ?? []).filter((b: any) => b.type === 'text');
    const text = textBlocks.map((b: any) => String(b.text ?? '')).join('');
    if (!text.trim()) throw new Error('empty answer');
    // Use only links Claude explicitly cited in its text blocks, not uncited search results.
    const urls = textBlocks.flatMap((b: any) => b.citations ?? []).map((c: any) => String(c?.url ?? '')).filter(Boolean);
    const usage: CallUsage = {
      inputTokens: num(d?.usage?.input_tokens) ?? undefined,
      outputTokens: num(d?.usage?.output_tokens) ?? undefined,
      webSearchRequests: num(d?.usage?.server_tool_use?.web_search_requests) ?? undefined,
      ms: Date.now() - t0,
    };
    return classify(q, 'claude', run, text, urls, usage);
  } catch (e) { stopOnRefusedCredits('claude', e); console.error('claude', String(e).slice(0, 160)); return { question: q, engine: 'claude', run, status: 'error', ourPages: [], domains: [], usage: { ms: Date.now() - t0 } }; }
}

async function askPerplexity(q: string, run: number): Promise<Answer> {
  const t0 = Date.now();
  try {
    const res = await proxy.fetch('/proxy/openrouter/v1/chat/completions', {
      method: 'POST',
      body: { model: PERPLEXITY_MODEL, messages: [{ role: 'user', content: q }] },
      timeoutMs: 90_000,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d: any = await res.json();
    if (d?.error) throw new Error(String(d.error.message ?? d.error));
    const msg = d?.choices?.[0]?.message ?? {};
    const text = String(msg.content ?? '');
    if (!text.trim()) throw new Error('empty answer');
    const annotationUrls = (msg.annotations ?? []).filter((a: any) => a?.type === 'url_citation').map((a: any) => String(a?.url_citation?.url ?? ''));
    const topCitations = Array.isArray(d?.citations)
      ? d.citations.map((u: any) => (typeof u === 'string' ? u : String(u?.url ?? '')))
      : [];
    const urls = [...new Set([...annotationUrls, ...topCitations].filter(Boolean))];
    const usage: CallUsage = { inputTokens: num(d?.usage?.prompt_tokens) ?? undefined, outputTokens: num(d?.usage?.completion_tokens) ?? undefined, ms: Date.now() - t0 };
    return classify(q, 'perplexity', run, text, urls, usage);
  } catch (e) { stopOnRefusedCredits('perplexity', e); console.error('perplexity', String(e).slice(0, 160)); return { question: q, engine: 'perplexity', run, status: 'error', ourPages: [], domains: [], usage: { ms: Date.now() - t0 } }; }
}

async function askGoogleAiOverview(q: string, run: number): Promise<Answer> {
  const t0 = Date.now();
  try {
    const r = await proxy.treg('anyapi.google.serp.ai_overview', { body: { prompt: q }, timeoutMs: 90_000 });
    const out: any = r.output ?? {};
    const costUsd = num(out.costUsd) ?? num(out?.data?.costUsd) ?? undefined;
    // Google does not show an AI Overview for every query; record that separately rather than as absent or error.
    if (out.found === false || out?.data?.found === false) {
      return { question: q, engine: 'google_ai_overview', run, status: 'no_overview', ourPages: [], domains: [], usage: { costUsd, ms: Date.now() - t0 } };
    }
    const text = String(out?.data?.answer ?? out?.data?.answerMarkdown ?? out?.answer ?? '');
    if (!text.trim()) throw new Error('empty overview');
    const rawCites = Array.isArray(out?.data?.citations) ? out.data.citations : Array.isArray(out?.citations) ? out.citations : [];
    const urls = rawCites.map((c: any) => (typeof c === 'string' ? c : String(c?.url ?? c?.link ?? ''))).filter(Boolean);
    return classify(q, 'google_ai_overview', run, text, urls, { costUsd, ms: Date.now() - t0 });
  } catch (e) { stopOnRefusedCredits('google_ai_overview', e); console.error('google_ai_overview', String(e).slice(0, 160)); return { question: q, engine: 'google_ai_overview', run, status: 'error', ourPages: [], domains: [], usage: { ms: Date.now() - t0 } }; }
}

function askEngine(q: string, engine: Engine, run: number): Promise<Answer> {
  if (engine === 'gemini') return askGemini(q, run);
  if (engine === 'chatgpt') return askChatGpt(q, run);
  if (engine === 'claude') return askClaude(q, run);
  if (engine === 'perplexity') return askPerplexity(q, run);
  return askGoogleAiOverview(q, run);
}

/** 95% Wilson score interval half-width in percentage points (remains valid near 0% and 100%). */
function wilsonHalfWidthPp(k: number, n: number): number | null {
  if (n <= 0) return null;
  const z = 1.96, p = k / n;
  const half = (z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n)) / (1 + (z * z) / n);
  return round1(half * 100);
}

/** Week-over-week rate difference tested with the unrounded 95% Agresti-Caffo interval. */
function compareRate(k1: number, n1: number, k0: number | null, n0: number | null) {
  if (k0 === null || n0 === null || n1 <= 0 || n0 <= 0) return null;
  const rawDelta = k1 / n1 - k0 / n0;
  const deltaPp = round1(rawDelta * 100);
  const p1 = (k1 + 1) / (n1 + 2), p0 = (k0 + 1) / (n0 + 2);
  const half = 1.96 * Math.sqrt((p1 * (1 - p1)) / (n1 + 2) + (p0 * (1 - p0)) / (n0 + 2));
  const thresholdPp = round1(half * 100);
  const acDelta = p1 - p0;
  const sig = n1 >= 20 && n0 >= 20 && Math.abs(acDelta) > half && Math.sign(acDelta) === Math.sign(rawDelta);
  const signal = sig ? (rawDelta > 0 ? 'up' : 'down') : 'within_noise';
  return { delta_pp: deltaPp, noise_threshold_pp: thresholdPp, signal };
}

// ---------- Run (with multi-pass resume), compare with last week, report ----------
async function main() {
const prev = await lastState();
// If a completed weekly report already shipped in the last 4 hours (and no pass is in progress),
// exit immediately so extra Monday resume cron slots (e.g. 0,25,50 8 * * 1) are zero-cost no-ops.
if (!DRY_RUN && !prev?.inProgress && typeof prev?.checkedAt === 'string' && daysSince(prev.checkedAt) < 4 / 24) {
  console.log(JSON.stringify({ status: 'already_completed_recently', checkedAt: prev.checkedAt }));
  return;
}
// Deduplicate configured questions and engines up front so duplicate entries never stall multi-pass completion.
const uniqueQuestions = [...new Set(QUESTIONS.map((q) => q.trim()).filter(Boolean))];
const uniqueEngines = [...new Set(ENGINES)];

// Resume an unfinished multi-pass run started within the last 6 hours (safe even across UTC midnight).
const rawStart = typeof prev?.inProgress?.startedAt === 'string' ? prev.inProgress.startedAt : null;
const inProgressStart = rawStart && Number.isFinite(Date.parse(rawStart)) ? rawStart : null;
const resuming = !!prev?.inProgress && (inProgressStart ? daysSince(inProgressStart) < 0.25 : prev.inProgress.date === TODAY);
const runStartedAt = resuming && inProgressStart ? inProgressStart : NOW.toISOString();
const doneMap = new Map<string, Answer>();
if (resuming && Array.isArray(prev.inProgress.answers)) {
  for (const a of prev.inProgress.answers as Answer[]) {
    if (a.status !== 'error' || a.retried) doneMap.set(jobKey(a.question, a.engine, a.run), a);
  }
}

const allJobs: { q: string; engine: Engine; run: number; key: string }[] = [];
for (let run = 1; run <= RUNS_PER_QUESTION; run++) {
  for (const q of uniqueQuestions) {
    for (const engine of uniqueEngines) {
      allJobs.push({ q, engine, run, key: jobKey(q, engine, run) });
    }
  }
}
const allowedKeys = new Set(allJobs.map((j) => j.key));
const pendingJobs = allJobs.filter((j) => !doneMap.has(j.key));
const prevErroredKeys = new Set<string>(
  resuming && Array.isArray(prev.inProgress.answers)
    ? (prev.inProgress.answers as Answer[]).filter((a) => a.status === 'error').map((a) => jobKey(a.question, a.engine, a.run))
    : [],
);

const sitePromise: Promise<SiteResult> = resuming && prev.inProgress.site ? Promise.resolve(prev.inProgress.site as SiteResult) : checkSite();

// Run pending AI jobs within TIME_BUDGET_MS; if budget expires, save partial progress and wait for the next Monday pass.
let budgetHit = false;
let stopped = false; // set when a call is refused with 402, so no other worker starts another one
let cursor = 0;
const aiPromise = Promise.all(
  Array.from({ length: Math.min(CONCURRENCY, pendingJobs.length) }, async () => {
    while (!stopped && cursor < pendingJobs.length) {
      if (Date.now() - STARTED_AT >= TIME_BUDGET_MS) { budgetHit = true; return; }
      const job = pendingJobs[cursor++];
      const ans = await askEngine(job.q, job.engine, job.run).catch((e) => { stopped = true; throw e; });
      if (prevErroredKeys.has(job.key)) ans.retried = true;
      doneMap.set(job.key, ans);
    }
  }),
);

const [site] = await Promise.all([sitePromise, aiPromise]);
const collected = [...doneMap.entries()].filter(([k]) => allowedKeys.has(k)).map(([, v]) => v);
const remaining = allowedKeys.size - collected.length;

// No engine gave an answer and some calls failed: there is nothing to report or compare with next week. Fail the run
// (a rehearsal too) before anything is posted or saved, so last week's baseline stays and the next run starts again.
const failedCalls = collected.filter((a) => a.status === 'error').length;
if (failedCalls > 0 && collected.every((a) => a.status === 'error' || a.status === 'no_overview')) {
  throw new Error(`No AI engine answered: ${failedCalls} of ${collected.length} calls failed. Nothing was posted or saved, and last week's baseline is unchanged. Each failed call is logged above.`);
}

if (remaining > 0) {
  // Preserve last completed week's baseline untouched while storing today's partial sample for the follow-up pass.
  const baseline = prev?.checkedAt ? { findings: prev.findings ?? [], cited: prev.cited ?? null, answered: prev.answered ?? null, targets: prev.targets ?? [], byEngine: prev.byEngine ?? null, checkedAt: prev.checkedAt } : {};
  await saveState({ ...baseline, inProgress: { startedAt: runStartedAt, date: TODAY, site, answers: collected } });
  console.log(JSON.stringify({ status: 'in_progress', budget_hit: budgetHit, collected: collected.length, total: allowedKeys.size, remaining, elapsed_ms: Date.now() - STARTED_AT }));
  if (!DRY_RUN) return;
}

// Reached only when allJobs are collected (or in DRY_RUN with partial sample).
const answers = collected;
const checkedPagesSet = new Set(site.checkedPages);
const key = (f: Finding) => `${f.id}|${f.page}`;
const prevKeys = new Set<string>((prev?.findings ?? []).map(key));
const nowKeys = new Set(site.findings.map(key));
const fresh = site.findings.filter((f) => !prevKeys.has(key(f)));
// Fixed means: checked again this run and the problem is gone. A page that dropped out of this week's sample keeps
// its old findings in the baseline, so they are neither "fixed" now nor "new" when the page is checked again.
const resolved = (prev?.findings ?? []).filter((f: Finding) => checkedPagesSet.has(f.page) && !nowKeys.has(key(f)));
const carried = (prev?.findings ?? []).filter((f: Finding) => !checkedPagesSet.has(f.page));

const cited = answers.filter((a) => a.status === 'cited').length;
const mentioned = answers.filter((a) => a.status === 'mentioned').length;
const noOverview = answers.filter((a) => a.status === 'no_overview').length;
const errors = answers.filter((a) => a.status === 'error').length;
const answered = answers.length - errors - noOverview;
const citedRatePct = answered > 0 ? round1((cited / answered) * 100) : null;
const marginOfErrorPp = wilsonHalfWidthPp(cited, answered);
const prevCited = num(prev?.cited);
const prevAnswered = num(prev?.answered);
const weekOverWeek = compareRate(cited, answered, prevCited, prevAnswered);

const byEngine = uniqueEngines.map((engine) => {
  const rows = answers.filter((a) => a.engine === engine);
  const eCited = rows.filter((a) => a.status === 'cited').length;
  const eMentioned = rows.filter((a) => a.status === 'mentioned').length;
  const eAbsent = rows.filter((a) => a.status === 'absent').length;
  const eNoOverview = rows.filter((a) => a.status === 'no_overview').length;
  const eErrors = rows.filter((a) => a.status === 'error').length;
  const eAnswered = eCited + eMentioned + eAbsent;
  return {
    engine,
    answered: eAnswered,
    cited: eCited,
    mentioned: eMentioned,
    absent: eAbsent,
    no_overview: eNoOverview,
    errors: eErrors,
    cited_rate_pct: eAnswered > 0 ? round1((eCited / eAnswered) * 100) : null,
  };
});

const usageByEngine = uniqueEngines.map((engine) => {
  const rows = answers.filter((a) => a.engine === engine);
  return {
    engine,
    calls: rows.length,
    input_tokens: rows.reduce((s, a) => s + (a.usage?.inputTokens ?? 0), 0),
    output_tokens: rows.reduce((s, a) => s + (a.usage?.outputTokens ?? 0), 0),
    web_search_requests: rows.reduce((s, a) => s + (a.usage?.webSearchRequests ?? 0), 0),
    reported_cost_usd: round1(rows.reduce((s, a) => s + (a.usage?.costUsd ?? 0), 0) * 1000) / 1000,
    median_ms: Math.round(median(rows.map((a) => a.usage?.ms ?? 0).filter((m) => m > 0))),
  };
});

// Repeatability across runs per question (useful once RUNS_PER_QUESTION > 1).
const questionConsistency = uniqueQuestions.reduce(
  (acc, q) => {
    const qRows = answers.filter((a) => a.question === q && a.status !== 'error' && a.status !== 'no_overview');
    if (!qRows.length) return acc;
    const qCited = qRows.filter((a) => a.status === 'cited').length;
    const qNamed = qRows.filter((a) => a.status === 'cited' || a.status === 'mentioned').length;
    if (qCited / qRows.length >= 0.5) acc.consistently_cited++;
    else if (qCited > 0) acc.intermittently_cited++;
    else if (qNamed > 0) acc.mentioned_only++;
    else acc.consistently_absent++;
    return acc;
  },
  { consistently_cited: 0, intermittently_cited: 0, mentioned_only: 0, consistently_absent: 0 },
);

const rivals = new Map<string, number>();
for (const a of answers) if (a.status !== 'error' && a.status !== 'no_overview') for (const d of a.domains) if (!isOurs(d)) rivals.set(d, (rivals.get(d) ?? 0) + 1);
const topRivals = [...rivals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
const lost = [...new Set(answers.filter((a) => a.status === 'absent').map((a) => a.question))];

// Where to get named: the other sites that win the answers we are left out of. One that is not a rival business (a
// review site, a "best of" list, a directory, a news or community page) is a place to get mentioned, so it becomes a
// citation target. Ranked by how many of the missed questions it wins, then by how many answers.
const rivalHosts = COMPETITORS.map((c) => c.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter(Boolean);
const isRival = (d: string) => rivalHosts.some((c) => d === c || d.endsWith('.' + c));
const winners = new Map<string, { answers: number; questions: Set<string> }>();
for (const a of answers) {
  if (a.status !== 'absent') continue;
  for (const d of a.domains) {
    if (isOurs(d)) continue;
    const w = winners.get(d) ?? { answers: 0, questions: new Set<string>() };
    w.answers++; w.questions.add(a.question); winners.set(d, w);
  }
}
const rankedWinners = [...winners.entries()]
  .filter(([d]) => !isRival(d))
  .sort((a, b) => b[1].questions.size - a[1].questions.size || b[1].answers - a[1].answers);
const winnerSites = rankedWinners.map(([d]) => d);
const prevTargets: string[] | null = prev?.checkedAt && answered > 0 && Array.isArray(prev?.targets) ? prev.targets : null;
const citationTargets = rankedWinners
  .slice(0, 8)
  .map(([d, w]) => ({ site: d, questions_won: w.questions.size, answers_won: w.answers, questions: [...w.questions].slice(0, 3),
    new_this_week: prevTargets ? !prevTargets.includes(d) : null }));
const droppedTargets = prevTargets ? prevTargets.filter((d) => !winners.has(d) && !isRival(d)) : [];
const winnersByQuestion = lost.slice(0, 12).map((q) => {
  const counts = new Map<string, number>();
  for (const a of answers) {
    if (a.question !== q || a.status !== 'absent') continue;
    for (const d of a.domains) if (!isOurs(d)) counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  return { question: q, won_by: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([d]) => d) };
});

const material = {
  site: SITE, date: TODAY, first_run: !prev?.checkedAt,
  pages: { in_sitemap: site.sitemapCount, checked: site.checked, without_problems: site.healthy },
  findings: site.findings.map((f) => ({ ...f, new_this_week: prev?.checkedAt ? !prevKeys.has(key(f)) : null })),
  resolved_since_last_week: resolved.map((f: Finding) => `${f.id} ${f.page}`),
  ai_answers: {
    questions: uniqueQuestions.length,
    engines: uniqueEngines,
    runs_per_question: RUNS_PER_QUESTION,
    asked: answers.length,
    answered,
    cited,
    cited_rate_pct: citedRatePct,
    margin_of_error_pp: marginOfErrorPp,
    mentioned_without_link: mentioned,
    no_overview: noOverview,
    errors,
    last_week_cited: prevCited,
    last_week_answered: prevAnswered,
    week_over_week: weekOverWeek,
    by_engine: byEngine,
    question_consistency: RUNS_PER_QUESTION > 1 ? questionConsistency : null,
  },
  questions_where_we_are_absent: winnersByQuestion,
  citation_targets: citationTargets,
  citation_targets_gone_since_last_week: droppedTargets,
  most_cited_other_sites: topRivals,
  our_pages_cited: [...new Set(answers.flatMap((a) => a.ourPages))].slice(0, 10),
};

const SYSTEM = `You write a weekly SEO and AI search report for the owner of ${SITE}. Use only the numbers and pages in the data; never estimate traffic or rankings. Plain words for a business owner, no jargon without a short explanation.
Shape, as chat markdown:
**SEO and AI search check, {date}**
One line: pages checked and how many have no problems; overall AI citation rate (cited/answered and %, plus the 95% margin_of_error_pp). If week_over_week is present, only call it an increase or decrease when signal is "up" or "down"; when signal is "within_noise", state that the shift is inside normal run-to-run variation (give noise_threshold_pp).
**Fix first** up to three bullets, the most serious problems (P1 before P2), each naming the page and what to change.
**AI answers by engine** one compact line per engine in by_engine (cited/answered and %), noting no_overview count for google_ai_overview when nonzero, plus where we are cited or missing.
**Where to get named** up to three citation_targets, each with one of its questions and its questions_won (how many of the missed questions it wins); say which are new this week when that is known, and name any in citation_targets_gone_since_last_week in one short clause. Skip this part when citation_targets is empty.
**Next step** one line: the fix or new page that would matter most, offered as a draft for the owner to approve.
Rules: start bullets with •, no em or en dashes, no emojis, under 320 words. When first_run is false, say what is new and what was fixed since last week.`;

let report = await modelText(SYSTEM, material, 1400);
if (!report) {
  const rateLine = citedRatePct !== null ? `${cited}/${answered} (${citedRatePct}% ± ${marginOfErrorPp} pp)` : `${cited}/${answered}`;
  const wowLine = weekOverWeek ? (weekOverWeek.signal === 'within_noise' ? `, within normal noise (±${weekOverWeek.noise_threshold_pp} pp)` : `, ${weekOverWeek.delta_pp > 0 ? '+' : ''}${weekOverWeek.delta_pp} pp vs last week`) : '';
  report = [`**SEO and AI search check, ${TODAY}** (summary model unavailable, raw counts)`,
    `Pages: ${site.healthy}/${site.checked} checked pages have no problems; ${site.sitemapCount} in the sitemap.`,
    `AI answers: cited in ${rateLine}${wowLine}; name only in ${mentioned}${noOverview ? `, ${noOverview} without Google AI Overview` : ''}${errors ? `, ${errors} errors` : ''}.`,
    ...byEngine.map((e) => `• ${e.engine}: ${e.cited}/${e.answered}${e.cited_rate_pct !== null ? ` (${e.cited_rate_pct}%)` : ''}${e.no_overview ? `, ${e.no_overview} no overview` : ''}`),
    ...site.findings.filter((f) => f.severity === 'P1').slice(0, 5).map((f) => `• ${f.page}: ${f.detail}`),
    ...(citationTargets.length ? [`Where to get named: ${citationTargets.slice(0, 3).map((t) => `${t.site} (${t.questions_won} missed question(s))`).join(', ')}.`] : [])].join('\n');
}
if (prev?.checkedAt) report += `\n\nSince last week: ${fresh.length} new problem(s), ${resolved.length} fixed.`;
await post(report);
await saveState({
  findings: [...site.findings, ...carried],
  cited,
  answered,
  byEngine,
  targets: answered > 0 ? winnerSites.slice(0, 300) : (prev?.targets ?? []),
  usageByEngine,
  checkedAt: NOW.toISOString(),
  inProgress: null,
});
console.log(JSON.stringify({
  pages: site.checked,
  findings: site.findings.length,
  answers: answers.length,
  answered,
  cited,
  cited_rate_pct: citedRatePct,
  margin_of_error_pp: marginOfErrorPp,
  mentioned,
  no_overview: noOverview,
  errors,
  citation_targets: citationTargets.length,
  usage_by_engine: usageByEngine,
  elapsed_ms: Date.now() - STARTED_AT,
}));
}

await main();
