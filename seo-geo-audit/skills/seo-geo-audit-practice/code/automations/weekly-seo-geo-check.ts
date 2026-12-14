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
// Schedule: cron "0 8 * * 1" in the client's time zone. Guide: references/site-check.md and references/ai-answers.md.
// Read only: it fetches public pages and asks two search-grounded models. It never changes the site.
const SITE = '__SITE_URL__'; // e.g. https://www.harborclinic.example, no trailing slash
const BRAND = '__BRAND_NAME__'; // how people write the name, used to spot a mention without a link
const QUESTIONS: string[] = __QUESTIONS__; // 5 to 15 questions a buyer asks before choosing a business like this one
const PAGE_LIMIT = 40; // sitemap pages checked each week (the homepage is always checked)
const GEMINI_PATH = '/proxy/gemini/publishers/google/models/__GEMINI_MODEL__:generateContent'; // a Flash model with Google Search grounding
const OPENAI_MODEL = '__OPENAI_MODEL__'; // a GPT model that supports the web_search tool
// Optional: the rival businesses' own domains, e.g. ['rivalclinic.example']. Their sites are kept out of the citation
// targets (you cannot get listed on a rival's site); leave [] when unknown and the owner can strike them from the list.
const COMPETITORS: string[] = [];
// Both answers use the provider's own built-in search (Gemini's Google Search grounding, OpenAI's web_search). That
// search runs on the provider's side inside one model call; this template makes no agent sub-steps. Gemini with
// grounding is close to, but not the same as, the AI Overviews shown on google.com.
const AI_CRAWLERS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Googlebot', 'Bingbot'];

const HOST = new URL(SITE).hostname.replace(/^www\./, '');
const UA = 'Mozilla/5.0 (compatible; SiteCheck/1.0)';
type Finding = { id: string; page: string; severity: 'P1' | 'P2' | 'P3'; detail: string };
type Got = { url: string; status: number | 'ERR'; location?: string; type?: string; body?: string };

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
async function checkSite() {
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
  return { findings, sitemapCount, checked: pages.length, healthy, checkedPages: checked };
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

// ---------- Part 2: AI answers ----------
type Answer = { question: string; engine: 'gemini' | 'chatgpt'; status: 'cited' | 'mentioned' | 'absent' | 'error'; ourPages: string[]; domains: string[] };
const domainOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const isOurs = (d: string) => d === HOST || d.endsWith('.' + HOST);
function classify(question: string, engine: Answer['engine'], text: string, urls: string[]): Answer {
  const domains = [...new Set(urls.map(domainOf).filter(Boolean))];
  const ourPages = [...new Set(urls.filter((u) => isOurs(domainOf(u))).map((u) => u.split('?')[0]))];
  const mentioned = new RegExp(`\\b${BRAND.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text);
  return { question, engine, status: ourPages.length ? 'cited' : mentioned ? 'mentioned' : 'absent', ourPages, domains };
}
async function askGemini(q: string): Promise<Answer> {
  try {
    const res = await proxy.fetch(GEMINI_PATH, { method: 'POST', body: { contents: [{ role: 'user', parts: [{ text: q }] }], tools: [{ googleSearch: {} }] }, timeoutMs: 90_000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d: any = await res.json();
    const c = d?.candidates?.[0] ?? {};
    const text = (c.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
    if (!text.trim()) throw new Error('empty answer'); // an error, never scored as "absent"
    // Grounding links are redirect URLs; the cited site's domain is in web.title.
    const urls = (c.groundingMetadata?.groundingChunks ?? []).map((ch: any) => ch.web ?? {}).map((w: any) => {
      const t = String(w.title ?? '').toLowerCase().replace(/^www\./, '');
      return domainOf(String(w.uri ?? '')) === 'vertexaisearch.cloud.google.com' ? (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(t) ? `https://${t}/` : '') : String(w.uri ?? '');
    }).filter(Boolean);
    return classify(q, 'gemini', text, urls);
  } catch (e) { console.error('gemini', String(e).slice(0, 160)); return { question: q, engine: 'gemini', status: 'error', ourPages: [], domains: [] }; }
}
async function askChatGpt(q: string): Promise<Answer> {
  try {
    const res = await proxy.fetch('/proxy/openai/v1/responses', { method: 'POST', body: { model: OPENAI_MODEL, tools: [{ type: 'web_search' }], input: q }, timeoutMs: 120_000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d: any = await res.json();
    const parts = (d?.output ?? []).filter((o: any) => o.type === 'message').flatMap((m: any) => m.content ?? []);
    const text = parts.map((p: any) => p.text ?? '').join('');
    if (!text.trim()) throw new Error('empty answer'); // an error, never scored as "absent"
    const urls = parts.flatMap((p: any) => p.annotations ?? []).filter((a: any) => a.type === 'url_citation').map((a: any) => String(a.url));
    return classify(q, 'chatgpt', text, urls);
  } catch (e) { console.error('chatgpt', String(e).slice(0, 160)); return { question: q, engine: 'chatgpt', status: 'error', ourPages: [], domains: [] }; }
}

// ---------- Run, compare with last week, report ----------
const [site, answers] = await Promise.all([
  checkSite(),
  pool(QUESTIONS.flatMap((q) => [{ q, e: 'gemini' as const }, { q, e: 'chatgpt' as const }]), 4, (j) => (j.e === 'gemini' ? askGemini(j.q) : askChatGpt(j.q))),
]);
const prev = await lastState();
const key = (f: Finding) => `${f.id}|${f.page}`;
const prevKeys = new Set<string>((prev?.findings ?? []).map(key));
const nowKeys = new Set(site.findings.map(key));
const fresh = site.findings.filter((f) => !prevKeys.has(key(f)));
// Fixed means: checked again this run and the problem is gone. A page that dropped out of this week's sample keeps
// its old findings in the baseline, so they are neither "fixed" now nor "new" when the page is checked again.
const resolved = (prev?.findings ?? []).filter((f: Finding) => site.checkedPages.has(f.page) && !nowKeys.has(key(f)));
const carried = (prev?.findings ?? []).filter((f: Finding) => !site.checkedPages.has(f.page));
const cited = answers.filter((a) => a.status === 'cited').length;
const mentioned = answers.filter((a) => a.status === 'mentioned').length;
const errors = answers.filter((a) => a.status === 'error').length;
const answered = answers.length - errors;
const rivals = new Map<string, number>();
for (const a of answers) if (a.status !== 'error') for (const d of a.domains) if (!isOurs(d)) rivals.set(d, (rivals.get(d) ?? 0) + 1);
const topRivals = [...rivals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
const lost = [...new Set(answers.filter((a) => a.status === 'absent').map((a) => a.question))];
// Where to get named: the other sites that win the answers we are left out of. One that is not a rival business (a
// review site, a "best of" list, a directory, a news or community page) is a place to get mentioned, so it becomes a
// citation target. Ranked by how many of the missed questions it wins, then by how many answers.
// Subdomains count as their own site (m.yelp.com and yelp.com are scored apart).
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
// New and gone are judged against every non-rival winner, not only the top of the list, so a site sliding from 8th to
// 9th is not reported gone. A week where no AI call succeeded compares nothing and keeps last week's list.
const winnerSites = [...winners.keys()].filter((d) => !isRival(d));
const prevTargets: string[] | null = answered > 0 && Array.isArray(prev?.targets) ? prev.targets : null;
const citationTargets = [...winners.entries()]
  .filter(([d]) => !isRival(d))
  .sort((a, b) => b[1].questions.size - a[1].questions.size || b[1].answers - a[1].answers)
  .slice(0, 8)
  .map(([d, w]) => ({ site: d, questions_won: w.questions.size, answers_won: w.answers, questions: [...w.questions].slice(0, 3),
    new_this_week: prevTargets ? !prevTargets.includes(d) : null }));
const droppedTargets = prevTargets ? prevTargets.filter((d) => !winners.has(d) && !isRival(d)) : [];
const winnersByQuestion = lost.map((q) => ({ question: q,
  won_by: [...new Set(answers.filter((a) => a.question === q && a.status === 'absent').flatMap((a) => a.domains).filter((d) => !isOurs(d)))].slice(0, 4) }));

const material = {
  site: SITE, date: TODAY, first_run: !prev,
  pages: { in_sitemap: site.sitemapCount, checked: site.checked, without_problems: site.healthy },
  findings: site.findings.map((f) => ({ ...f, new_this_week: prev ? !prevKeys.has(key(f)) : null })),
  resolved_since_last_week: resolved.map((f: Finding) => `${f.id} ${f.page}`),
  ai_answers: { asked: answers.length, answered, cited, mentioned_without_link: mentioned, last_week_cited: prev?.cited ?? null },
  questions_where_we_are_absent: winnersByQuestion,
  citation_targets: citationTargets,
  citation_targets_gone_since_last_week: droppedTargets,
  most_cited_other_sites: topRivals,
  our_pages_cited: [...new Set(answers.flatMap((a) => a.ourPages))].slice(0, 10),
};
const SYSTEM = `You write a weekly SEO and AI search report for the owner of ${SITE}. Use only the numbers and pages in the data; never estimate traffic or rankings. Plain words for a business owner, no jargon without a short explanation.
Shape, as chat markdown:
**SEO and AI search check, {date}**
One line: pages checked and how many have no problems; AI answers that cite the site out of those answered${prev ? ', against last week' : ''}.
**Fix first** up to three bullets, the most serious problems (P1 before P2), each naming the page and what to change.
**AI answers** where the site is cited, where only the name is mentioned, which questions it is missing from, and which other sites win those answers.
**Where to get named** up to three citation_targets, each with one of its questions and its questions_won (how many of the missed questions it wins); say which are new this week when that is known, and name any in citation_targets_gone_since_last_week in one short clause. Getting listed, reviewed or mentioned on these sites is the off-site step. Skip this part when citation_targets is empty.
**Next step** one line: the fix or new page that would matter most, offered as a draft for the owner to approve.
Rules: start bullets with •, no em or en dashes, no emojis, under 260 words. When first_run is false, say what is new and what was fixed since last week.`;
let report = await modelText(SYSTEM, material, 1200);
if (!report) {
  report = [`**SEO and AI search check, ${TODAY}** (summary model unavailable, raw counts)`,
    `Pages: ${site.healthy}/${site.checked} checked pages have no problems; ${site.sitemapCount} in the sitemap.`,
    `AI answers: cited in ${cited}/${answered}, name only in ${mentioned}${errors ? `, ${errors} errors` : ''}.`,
    ...site.findings.filter((f) => f.severity === 'P1').slice(0, 5).map((f) => `• ${f.page}: ${f.detail}`),
    ...(citationTargets.length ? [`Where to get named: ${citationTargets.slice(0, 3).map((t) => `${t.site} (${t.questions_won} missed question(s))`).join(', ')}.`] : [])].join('\n');
}
if (prev) report += `\n\nSince last week: ${fresh.length} new problem(s), ${resolved.length} fixed.`;
await post(report);
await saveState({ findings: [...site.findings, ...carried], cited, targets: answered > 0 ? winnerSites.slice(0, 60) : (prev?.targets ?? []), checkedAt: NOW.toISOString() });
console.log(JSON.stringify({ pages: site.checked, findings: site.findings.length, answers: answers.length, cited, mentioned, errors, citation_targets: citationTargets.length }));
