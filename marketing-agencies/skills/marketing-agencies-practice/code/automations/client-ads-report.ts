// ===== Shared helpers: identical in every template in this folder (see README.md). =====
// Fill every __PLACEHOLDER__ before saving. Never paste a credential value into the code:
// the Automation runtime injects its own credential into the environment.
import { ctx, proxy, state } from '@kylon/workflow-sdk';

const WS = '__WORKSPACE_ID__';
const APP = '__CRM_APP_ID__'; // the CRM App
const CRM_ROOM = '__CRM_ROOM_ID__'; // the Room the CRM App lives in (record threads are created there)
const MODEL = '__MODEL__'; // a fast Claude model for sorting and short summaries; a stronger one for recaps
const RUNTIME_CREDENTIAL_ENV = '__RUNTIME_CREDENTIAL_ENV__'; // variable name from `workflow help` (Data APIs)
// Rehearsal switch: true reads everything (Connections, the CRM, the model) and writes nothing: no CRM writes,
// no workspace posts, no Connection tool that changes anything, no saved state. Each skipped write is logged.
const DRY_RUN = false;

const PX = (process.env.PROXY_API_BASE || '').replace(/\/$/, '');
const P2 = (process.env.P2_API_BASE || '').replace(/\/$/, '');
const runtimeIdentity = (): string => process.env[RUNTIME_CREDENTIAL_ENV] || '';
const proxyHeaders = () => Object.fromEntries([['x-api-key', runtimeIdentity()]]);
const authHeaders = () => Object.fromEntries([['Authorization', 'Bearer ' + runtimeIdentity()]]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Run one tool of a Connection. Rate limits and server errors are retried; any other error fails at once. */
async function tool(connection: string, name: string, args: Record<string, unknown>): Promise<any> {
  if (DRY_RUN && /SEND|CREATE|DELETE|REPLY|UPDATE|PATCH|MODIFY|MOVE|TRASH|ADD_|REMOVE_/i.test(name)) {
    console.log('[dry-run] skipped tool', name);
    return { successful: true, data: {}, dry_run: true };
  }
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${PX}/proxy/tools/execute`, {
      method: 'POST',
      headers: { ...proxyHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ connection_id: connection, tool: name, arguments: args }),
      signal: AbortSignal.timeout(90_000),
    });
    if ((r.status === 429 || r.status >= 500) && attempt < 2) { await sleep(3000 * (attempt + 1)); continue; }
    if (!r.ok) throw new Error(`${name} ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const b: any = await r.json();
    if (b?.successful === false) throw new Error(`${name}: ${String(b?.error ?? '').slice(0, 200)}`);
    return b;
  }
}

/** Call the CRM App's API. A 404 returns null: "not found" is an answer, not a failure. */
async function crm(method: string, path: string, body?: unknown, query: Record<string, string> = {}): Promise<any> {
  // A call that itself asks for a dry run ({ dry_run: true }) writes nothing, so it goes through.
  if (DRY_RUN && method !== 'GET' && (body as any)?.dry_run !== true) {
    console.log('[dry-run] crm', method, path, JSON.stringify(body ?? null).slice(0, 1500));
    return { dry_run: true };
  }
  const r = await fetch(`${P2}/workspaces/${WS}/apps/${APP}/api`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ method, path, query, ...(body !== undefined ? { body } : {}) }),
  });
  const j: any = await r.json().catch(() => null);
  const resp = j?.result?.response;
  if (resp?.status === 404) return null;
  if (!r.ok || !resp?.ok) throw new Error(`crm ${method} ${path}: ${r.status}/${resp?.status ?? ''} ${String(resp?.text ?? '').slice(0, 200)}`);
  return resp.body;
}

/** Workspace REST (messages, threads, follow-ups). POSTs are never retried, so nothing is posted twice. */
async function workspace(method: string, path: string, body?: unknown): Promise<any> {
  if (DRY_RUN && method !== 'GET') {
    console.log('[dry-run] workspace', method, path.split('?')[0], JSON.stringify(body ?? null).slice(0, 1500));
    return { dry_run: true };
  }
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`${P2}/workspaces/${WS}${path}`, {
      method,
      headers: { ...authHeaders(), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (r.ok) return r.status === 204 ? {} : r.json().catch(() => ({}));
    if (method === 'GET' && (r.status === 429 || r.status >= 500) && attempt < 2) { await sleep(2000 * (attempt + 1)); continue; }
    throw new Error(`workspace ${method} ${path.split('?')[0]} -> ${r.status}: ${(await r.text()).slice(0, 200)}`);
  }
}

/** One tool-free model call over supplied material. Returns the parsed JSON object, or null. */
async function modelJson(system: string, input: unknown, maxTokens = 1500, model = MODEL): Promise<any | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await proxy.fetch('/proxy/anthropic-vertex/v1/messages', {
        method: 'POST',
        headers: { 'anthropic-version': '2023-06-01' },
        body: {
          model,
          max_tokens: maxTokens,
          system: system + (attempt ? '\nReturn exactly one JSON object and nothing else.' : ''),
          messages: [{ role: 'user', content: JSON.stringify(input) }],
        },
        timeoutMs: 60_000,
      });
      const out: any = await res.json();
      const text = (out?.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
      const a = text.indexOf('{');
      const z = text.lastIndexOf('}');
      if (a >= 0 && z > a) return JSON.parse(text.slice(a, z + 1));
    } catch (e) {
      if (attempt === 1) console.error('model', String(e).slice(0, 200));
      await sleep(3000);
    }
  }
  return null;
}

// ---- small helpers ----
const TEAM_DOMAINS = new Set<string>(__TEAM_DOMAINS__); // the team's own email domains, lowercase
const FREE_MAIL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'yandex.com', 'qq.com', '163.com', '126.com']);
const MACHINE_LOCAL = /(no-?reply|do-?not-?reply|donotreply|mailer-daemon|postmaster|notifications?|bounces?|alerts?|billing|receipts?)/i;
const ADDR = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const addrs = (v: unknown): string[] => ((Array.isArray(v) ? v.join(', ') : String(v ?? '')).match(ADDR) ?? []).map((a) => a.toLowerCase());
const domainOf = (email: string) => (email.split('@').pop() || '').toLowerCase();
const isTeam = (email: string) => [...TEAM_DOMAINS].some((d) => domainOf(email) === d || domainOf(email).endsWith('.' + d));
const workDomain = (email: string) => (FREE_MAIL.has(domainOf(email)) ? null : domainOf(email));

/** Relation and owner fields come back as [{ id, label }] (or a plain id); these read either shape. */
const relId = (v: any): string | null => (Array.isArray(v) ? (v[0]?.id ?? v[0] ?? null) : (v?.id ?? v ?? null));
const relLabel = (v: any): string => (Array.isArray(v) ? String(v[0]?.label ?? '') : String(v?.label ?? ''));

/** Find a CRM person by exact email. */
async function findPerson(email: string): Promise<any | null> {
  const b = await crm('GET', '/api/people', undefined, { filters: JSON.stringify([{ field_id: 'email', operator: 'eq', value: email.toLowerCase() }]), limit: '1' });
  return b?.records?.[0] ?? null;
}

/** Read every record of a CRM entity, page by page. */
async function listAll(path: string, filters: unknown[] = []): Promise<any[]> {
  const out: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 200; page++) {
    const b = await crm('GET', path, undefined, { limit: '500', ...(filters.length ? { filters: JSON.stringify(filters) } : {}), ...(cursor ? { cursor } : {}) });
    out.push(...(b?.records ?? []));
    cursor = b?.pagination?.next_cursor;
    if (!cursor) break;
  }
  return out;
}

/** Root message id from a thread-create response (field names differ between versions; log one response on the rehearsal). */
function rootIdOf(b: any): string | null {
  const c = [b?.rootMessageId, b?.root_message_id, b?.thread?.rootMessageId, b?.thread?.root_message_id, b?.thread?.id, b?.message?.parentId, b?.message?.parent_id];
  return (c.find((x) => typeof x === 'string' && x) as string) || null;
}

/** Post text in a CRM record's own thread (creates the thread on first use). Returns the thread root id. */
async function postInRecordThread(entity: string, recordId: string, text: string, mentions: string[] = []): Promise<string | null> {
  const target = [APP, entity, recordId].map(encodeURIComponent).join('/');
  const b = await workspace('POST', `/rooms/${CRM_ROOM}/agent/threads`, { target_type: 'app_record', target_id: target, text, mentions });
  return rootIdOf(b);
}

/** Update this sync's row on the CRM's Settings > Data sources page. */
async function reportSource(sourceId: string, written: number, total: number, error: string | null) {
  await crm('PATCH', `/api/sync-sources/${sourceId}`, {
    data: { status: error ? 'error' : 'syncing', last_synced_at: new Date().toISOString(), items_last_run: written, items_total: total, last_error: error },
  });
}
/** Save this Automation's state; a dry run never moves a cursor. */
async function saveState(value: Record<string, unknown>) {
  if (DRY_RUN) {
    console.log('[dry-run] state not saved', JSON.stringify(value).slice(0, 300));
    return;
  }
  await state.set(value);
}
// ===== End of shared helpers. =====

// Client ads report: one card per client each week, in the client's record thread, from Google Ads and Meta Ads.
// Schedule: cron "0 9 * * 1" in the agency's time zone (Monday morning, after the week has closed).
// Guide: references/client-ads-report.md. Read-only on every ad account: it never changes a campaign or a budget.
// Credentials: grant the Automation a Google Ads API Connection and a Meta Ads read Connection; the runtime injects
// their variables under the names below. Names only, never values.
const GOOGLE_ENV = { clientId: '__GOOGLE_ADS_CLIENT_ID_ENV__', clientSecret: '__GOOGLE_ADS_CLIENT_SECRET_ENV__', devToken: '__GOOGLE_ADS_DEV_TOKEN_ENV__', refreshToken: '__GOOGLE_ADS_REFRESH_TOKEN_ENV__' };
const META_TOKEN_ENV = '__META_ADS_TOKEN_ENV__';
const GOOGLE_API = 'https://googleads.googleapis.com/v25'; // Google switches old versions off; check the current one on the rehearsal
const META_API = 'https://graph.facebook.com/v21.0';
const TIME_ZONE = '__AGENCY_TIME_ZONE__'; // e.g. America/New_York; weeks are Monday to Sunday in this zone

// One entry per client. Ids come from the client's own accounts, shared with the agency's manager account.
// lead: which number opens the report (the client's rule, e.g. "booked visits, not clicks"). conversions: which
// conversion actions count as a result. Google: action names; an empty list counts every primary conversion.
// Meta: action types, required (for example "lead", or "offsite_conversion.fb_pixel_custom.<event>"). Meta reports one
// lead under several types (lead, offsite_conversion.fb_pixel_lead, onsite_conversion.lead_grouped): list one of them.
type Client = {
  name: string; companyDomain: string; owner: string; resultLabel: string; lead: 'results' | 'cost_per_result' | 'spend';
  google?: { customerId: string; loginCustomerId?: string; conversions: string[] };
  meta?: { adAccount: string; conversions: string[] };
  flagSpendWithoutResults?: number; // a campaign that spent more than this in the week with no result is flagged
};
const CLIENTS: Client[] = __CLIENTS__;
const DAY = 86_400_000;

type Row = { id: string; campaign: string; spend: number; clicks: number; impressions: number; results: number; currency: string };
type Week = { since: string; until: string };

/** The last three closed Monday-to-Sunday weeks in the agency's time zone, oldest first. */
function weeks(now: Date): Week[] {
  const local = new Date(now.toLocaleString('en-US', { timeZone: TIME_ZONE }));
  const dow = (local.getDay() + 6) % 7; // Monday = 0
  const lastSunday = new Date(local.getFullYear(), local.getMonth(), local.getDate() - dow - 1);
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return [2, 1, 0].map((k) => {
    const end = new Date(lastSunday.getFullYear(), lastSunday.getMonth(), lastSunday.getDate() - 7 * k);
    const start = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6);
    return { since: ymd(start), until: ymd(end) };
  });
}

let googleToken: string | null = null;
async function googleAccessToken(): Promise<string> {
  if (googleToken) return googleToken;
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env[GOOGLE_ENV.clientId] || '', client_secret: process.env[GOOGLE_ENV.clientSecret] || '', refresh_token: process.env[GOOGLE_ENV.refreshToken] || '', grant_type: 'refresh_token' }),
  });
  if (!r.ok) throw new Error(`google oauth ${r.status}`);
  googleToken = String(((await r.json()) as any).access_token ?? '');
  return googleToken;
}

/** One GAQL query through searchStream; returns the flattened result rows. */
async function gaql(customerId: string, loginCustomerId: string | undefined, query: string): Promise<any[]> {
  const headers: Record<string, string> = { Authorization: `Bearer ${await googleAccessToken()}`, 'developer-token': process.env[GOOGLE_ENV.devToken] || '', 'Content-Type': 'application/json' };
  if (loginCustomerId) headers['login-customer-id'] = loginCustomerId.replace(/-/g, '');
  const r = await fetch(`${GOOGLE_API}/customers/${customerId.replace(/-/g, '')}/googleAds:searchStream`, { method: 'POST', headers, body: JSON.stringify({ query }) });
  if (!r.ok) throw new Error(`google ads ${r.status}: ${(await r.text()).slice(0, 300)}`);
  const chunks: any[] = await r.json();
  return chunks.flatMap((c) => c.results ?? []);
}

async function googleWeek(c: NonNullable<Client['google']>, w: Week): Promise<Row[]> {
  const byCampaign = new Map<string, Row>();
  for (const x of await gaql(c.customerId, c.loginCustomerId, `SELECT campaign.id, campaign.name, customer.currency_code, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM campaign WHERE segments.date BETWEEN '${w.since}' AND '${w.until}' AND metrics.impressions > 0`)) {
    const id = String(x.campaign?.id ?? x.campaign?.name ?? '?');
    const row = byCampaign.get(id) ?? { id, campaign: String(x.campaign?.name ?? '?'), spend: 0, clicks: 0, impressions: 0, results: 0, currency: String(x.customer?.currencyCode ?? 'USD') };
    row.spend += Number(x.metrics?.costMicros ?? 0) / 1e6;
    row.clicks += Number(x.metrics?.clicks ?? 0);
    row.impressions += Number(x.metrics?.impressions ?? 0);
    if (!c.conversions.length) row.results += Number(x.metrics?.conversions ?? 0);
    byCampaign.set(id, row);
  }
  if (c.conversions.length) {
    // Only the conversion actions the client counts as a result. all_conversions, because metrics.conversions only
    // includes actions marked primary, and a client's real result (booked visits) is often a secondary action.
    for (const x of await gaql(c.customerId, c.loginCustomerId, `SELECT campaign.id, segments.conversion_action_name, metrics.all_conversions FROM campaign WHERE segments.date BETWEEN '${w.since}' AND '${w.until}'`)) {
      if (!c.conversions.includes(String(x.segments?.conversionActionName ?? ''))) continue;
      const row = byCampaign.get(String(x.campaign?.id ?? ''));
      if (row) row.results += Number(x.metrics?.allConversions ?? 0);
    }
  }
  return [...byCampaign.values()];
}

async function metaWeek(c: NonNullable<Client['meta']>, w: Week): Promise<Row[]> {
  if (!c.conversions.length) throw new Error('meta.conversions is empty: list the action type that counts as a result');
  const act = c.adAccount.startsWith('act_') ? c.adAccount : `act_${c.adAccount}`;
  // inline_link_clicks is closest to Google's clicks. "conversions" carries custom pixel events one by one, where
  // "actions" only has their total (offsite_conversion.fb_pixel_custom).
  const params = new URLSearchParams({ level: 'campaign', fields: 'campaign_id,campaign_name,account_currency,spend,inline_link_clicks,impressions,actions,conversions', time_range: JSON.stringify({ since: w.since, until: w.until }), limit: '500' });
  let url: string | null = `${META_API}/${act}/insights?${params}`;
  const out: Row[] = [];
  while (url) {
    const r: Response = await fetch(url, { headers: { Authorization: `Bearer ${process.env[META_TOKEN_ENV] || ''}` } });
    if (!r.ok) throw new Error(`meta ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const b: any = await r.json();
    for (const x of b.data ?? []) {
      // Each type once: from "conversions" when it is there, else from "actions", so nothing counts twice.
      const valueOf = (t: string) => { const hit = (x.conversions ?? []).find((a: any) => a.action_type === t) ?? (x.actions ?? []).find((a: any) => a.action_type === t); return Number(hit?.value ?? 0); };
      const results = c.conversions.reduce((sum: number, t: string) => sum + valueOf(t), 0);
      out.push({ id: String(x.campaign_id ?? x.campaign_name ?? '?'), campaign: String(x.campaign_name ?? '?'), spend: Number(x.spend ?? 0), clicks: Number(x.inline_link_clicks ?? 0), impressions: Number(x.impressions ?? 0), results, currency: String(x.account_currency ?? 'USD') });
    }
    url = b.paging?.next ?? null;
  }
  return out;
}

const sum = (rows: Row[]) => rows.reduce((t, r) => ({ spend: t.spend + r.spend, clicks: t.clicks + r.clicks, results: t.results + r.results }), { spend: 0, clicks: 0, results: 0 });
let CUR = 'USD'; // set per client from its accounts; Google and Meta in different currencies are never added up
const usd = (n: number) => `${CUR === 'USD' ? '$' : CUR + ' '}${n.toLocaleString('en-US', { maximumFractionDigits: n < 100 ? 2 : 0 })}`;
const per = (spend: number, results: number) => (results > 0 ? usd(spend / results) : 'none');
const series = (xs: string[]) => xs.join(' → ');

/** The client's account in the CRM, found by the company's domain. */
async function accountOf(domain: string): Promise<{ id: string; name: string } | null> {
  const co = await crm('GET', '/api/companies', undefined, { filters: JSON.stringify([{ field_id: 'domain', operator: 'eq', value: domain.toLowerCase() }]), limit: '1' });
  const coId = co?.records?.[0]?.record_id;
  if (!coId) return null;
  const a = await crm('GET', '/api/accounts', undefined, { filters: JSON.stringify([{ field_id: 'company_id', operator: 'eq', value: coId }]), limit: '1' });
  const r = a?.records?.[0];
  return r ? { id: r.record_id, name: String(r.data?.name ?? '') } : null;
}

const saved: any = (await state.get({ view: 'latest' }))?.state ?? {};
const done: Record<string, string> = saved.done ?? {}; // client name -> week (until) already posted
const ws = weeks(new Date());
const thisWeek = ws[2];
const out: Record<string, number> = {};
const count = (k: string) => { out[k] = (out[k] ?? 0) + 1; };

for (const c of CLIENTS) {
  if (done[c.name] === thisWeek.until) { count('already posted'); continue; }
  try {
    // Find the client's account first: no record means no card, so the ad accounts are not read at all.
    const acc = await accountOf(c.companyDomain);
    if (!acc) { count('no CRM account'); console.error(c.name, 'no account found for', c.companyDomain); continue; }
    const g = c.google ? await Promise.all(ws.map((w) => googleWeek(c.google!, w))) : null;
    const m = c.meta ? await Promise.all(ws.map((w) => metaWeek(c.meta!, w))) : null;
    const currencies = new Set([...(g?.flat() ?? []), ...(m?.flat() ?? [])].map((r) => r.currency));
    if (currencies.size > 1) throw new Error(`Google and Meta report in different currencies (${[...currencies].join(', ')}): not added up`);
    CUR = [...currencies][0] ?? 'USD';
    const gT = g?.map(sum) ?? null;
    const mT = m?.map(sum) ?? null;
    const all = [0, 1, 2].map((i) => ({ spend: (gT?.[i].spend ?? 0) + (mT?.[i].spend ?? 0), results: (gT?.[i].results ?? 0) + (mT?.[i].results ?? 0) }));
    const now = all[2];
    const tiles = {
      results: { label: c.resultLabel, value: String(Math.round(now.results)), hint: series(all.map((x) => String(Math.round(x.results)))) },
      cost_per_result: { label: `Cost per ${c.resultLabel.replace(/s$/, '')}`, value: per(now.spend, now.results), hint: series(all.map((x) => per(x.spend, x.results))) },
      spend: { label: 'Spend', value: usd(now.spend), hint: series(all.map((x) => usd(x.spend))) },
    };
    const order = [c.lead, ...(['results', 'cost_per_result', 'spend'] as const).filter((k) => k !== c.lead)];
    const table = (title: string, rows: Row[]) => {
      const sorted = [...rows].sort((a, b) => b.spend - a.spend);
      return `**${title}**\n\n| Campaign | Spend | Clicks | ${c.resultLabel} | Cost per result |\n| --- | --- | --- | --- | --- |\n${sorted.slice(0, 10).map((r) => `| ${r.campaign} | ${usd(r.spend)} | ${r.clicks} | ${Math.round(r.results)} | ${per(r.spend, r.results)} |`).join('\n')}${sorted.length > 10 ? `\n\n${sorted.length - 10} smaller campaigns not shown.` : ''}`;
    };
    const flags = [...(g?.[2] ?? []), ...(m?.[2] ?? [])].filter((r) => r.results === 0 && r.spend > (c.flagSpendWithoutResults ?? 100)).map((r) => `${r.campaign}: ${usd(r.spend)} with no ${c.resultLabel}`);
    const blocks: any[] = [
      { type: 'item', media: { type: 'icon', name: 'bar-chart-3' }, title: `Ads week ${thisWeek.since} to ${thisWeek.until}: ${c.name}`, subtitle: 'The two weeks before are shown as a series under each number, oldest first.' },
      { type: 'stats', items: order.map((k) => tiles[k]) },
      ...(g ? [{ type: 'markdown', content: table('Google Ads', g[2]) }] : []),
      ...(m ? [{ type: 'markdown', content: table('Meta Ads', m[2]) }] : []),
      ...(flags.length ? [{ type: 'alert', tone: 'warning', text: `Spent with no result: ${flags.join('; ')}` }] : []),
    ];
    const fallback = [`Ads week ${thisWeek.since} to ${thisWeek.until}: ${c.name}`, ...order.map((k) => `${tiles[k].label}: ${tiles[k].value} (${tiles[k].hint})`), ...(flags.length ? [`Spent with no result: ${flags.join('; ')}`] : [])].join('\n');
    // Mark the week before posting: a POST is never retried, so a failed post is reported once, not posted twice.
    done[c.name] = thisWeek.until;
    await saveState({ done });
    const root = await postInRecordThread('accounts', acc.id, `@${c.owner} Last week's ads for ${c.name}. Card below; ask here for the client update draft.`, [c.owner]);
    if (DRY_RUN) console.log('[dry-run] card', JSON.stringify(blocks));
    else {
      if (!root) throw new Error('record thread root missing');
      const r = await workspace('POST', `/rooms/${CRM_ROOM}/messages/ui`, { fallback_text: fallback, blocks, parent_id: root });
      if (!(r?.message?.id ?? r?.id)) throw new Error('card receipt missing');
    }
    // The intake matches the account by name within its company, so the company goes with it.
    await crm('POST', '/api/intake', { source: 'Client ads report', source_ref: `ads:${acc.id}:${thisWeek.until}`, company: { domain: c.companyDomain }, account: { name: acc.name }, activity: { kind: 'note', subject: `Ads week ${thisWeek.since} to ${thisWeek.until}`, occurred_at: new Date().toISOString(), summary: fallback } });
    count('posted');
  } catch (e) {
    count('failed');
    console.error(c.name, String(e).slice(0, 300));
  }
}
await saveState({ done });
console.log(JSON.stringify({ week: thisWeek, ...out }));
if (out.failed) process.exit(1);
