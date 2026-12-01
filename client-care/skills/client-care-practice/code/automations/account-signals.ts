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

// ---- PostHog: one exact SQL (HogQL) query per call, through a PostHog personal API key Connection ----
// The key needs read access to query and persons. Create the API-key Connection once (team source) and grant it
// to this Automation; the runtime injects it under the variable name the Connection declares.
const POSTHOG_HOST = '__POSTHOG_HOST__'; // https://us.posthog.com or https://eu.posthog.com (or self-hosted)
const POSTHOG_PROJECT = '__POSTHOG_PROJECT_ID__'; // confirm from the project settings, never from memory
const POSTHOG_KEY_ENV = '__POSTHOG_KEY_ENV__'; // the variable name the Connection declares

async function hogql(query: string): Promise<Record<string, any>[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`${POSTHOG_HOST}/api/projects/${POSTHOG_PROJECT}/query/`, {
      method: 'POST',
      headers: { ...Object.fromEntries([['Authorization', 'Bearer ' + (process.env[POSTHOG_KEY_ENV] || '')]]), 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
      signal: AbortSignal.timeout(120_000),
    });
    if (r.ok) {
      const b: any = await r.json();
      const cols: string[] = b.columns ?? [];
      return (b.results ?? []).map((row: any[]) => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
    }
    // Timeouts and rate limits are retried with backoff; a lost run is caught up by the cursor, not by a missed-day list.
    if (r.status !== 429 && r.status < 500) throw new Error(`posthog ${r.status}: ${(await r.text()).slice(0, 300)}`);
    await sleep(10_000 * (attempt + 1));
  }
  throw new Error('posthog: no answer after 3 tries');
}
const sqlString = (s: string) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

// Account signals: expansion and advocacy, the opposite end of the churn-risk push in posthog-usage.ts.
// Daily, schedule cron "0 9 * * 1-5" in the team's time zone. Guide: references/account-signals.md.
//   team_growing  people who did a key action for the first time in the last 14 days (new teammates in the product)
//   deep_usage    active on DEEP_DAYS_MIN of the last 30 days, DEEP_ACTIONS_MIN key actions, active this week,
//                 paying for at least DEEP_PAID_DAYS: a good moment to ask for a testimonial and a review
// Only paying accounts. One card per signal in the account's record thread, mentioning its account manager, with the
// numbers and one suggested next step. Never emails anyone; the manager decides. Accounts that already show a signal
// on the first run are the baseline: listed once in one Room card, not pushed one by one.
const SOURCE = 'Account signals';
const KEY_EVENTS = __KEY_EVENTS__; // the actions that mean real use, e.g. ["report_created", "invite_sent"]
const EMAIL_PROPERTY = '__EMAIL_PERSON_PROPERTY__';
const FALLBACK_OWNER = '__FALLBACK_OWNER_USER_ID__'; // mentioned when an account has no account manager
const ADVOCACY_ASK = '__ADVOCACY_ASK__'; // e.g. "Ask the owner for one or two sentences we can quote on our site, and an honest G2 review. Either one earns $50 in credits, whatever they write."
const NEW_TEAMMATES_MIN = 1;
const DEEP_DAYS_MIN = 15;
const DEEP_ACTIONS_MIN = 80;
const DEEP_PAID_DAYS = 21;
const COOLDOWN_DAYS: Record<string, number> = { team_growing: 14, deep_usage: 60 };
const MAX_PER_OWNER = 5; // per run, per signal; the rest wait for the next run
const NOT_FOR = /partner|vendor|competitor|investor/i; // company relationships we never ask for a testimonial or upsell
const PAID = /^active$/;
const DAY_MS = 86_400_000;
const nowMs = Date.now();
const today = new Date(nowMs).toISOString().slice(0, 10);

type Usage = { email: string; first_action: string | null; active_days_30: number; actions_30: number; active_days_7: number };
type Signal = { kind: 'team_growing' | 'deep_usage'; account: any; numbers: { label: string; value: string }[] };

/** Per-person usage for every customer email in the CRM. Replace the query, not the shape, for another analytics tool.
 *  PostHog returns at most 100 rows unless the query sets a LIMIT, so keep the LIMIT above the batch size. */
async function readUsage(emails: string[]): Promise<Map<string, Usage>> {
  const out = new Map<string, Usage>();
  const keyEvents = KEY_EVENTS.map(sqlString).join(', ');
  for (let i = 0; i < emails.length; i += 500) {
    const list = emails.slice(i, i + 500).map(sqlString).join(', ');
    for (const r of await hogql(`
      SELECT lower(person.properties.${EMAIL_PROPERTY}) AS email,
        min(timestamp) AS first_action,
        uniqIf(toDate(timestamp), timestamp > now() - INTERVAL 30 DAY) AS active_days_30,
        countIf(timestamp > now() - INTERVAL 30 DAY) AS actions_30,
        uniqIf(toDate(timestamp), timestamp > now() - INTERVAL 7 DAY) AS active_days_7
      FROM events WHERE event IN (${keyEvents}) AND lower(person.properties.${EMAIL_PROPERTY}) IN (${list}) AND timestamp > now() - INTERVAL 180 DAY
      GROUP BY email LIMIT 1000`)) out.set(String(r.email), { email: String(r.email), first_action: r.first_action ? String(r.first_action) : null, active_days_30: Number(r.active_days_30 ?? 0), actions_30: Number(r.actions_30 ?? 0), active_days_7: Number(r.active_days_7 ?? 0) });
  }
  return out;
}

const accounts = (await listAll('/api/accounts')).filter((a) => PAID.test(String(a.data?.status ?? '')));
const companies = new Map((await listAll('/api/companies')).map((c) => [c.record_id, c]));
const people = await listAll('/api/people');
const byCompany = new Map<string, string[]>();
for (const p of people) {
  const c = relId(p.data?.company_id);
  const e = lcEmail(p.data?.email);
  if (c && e && !isTeam(e)) byCompany.set(c, [...(byCompany.get(c) ?? []), e]);
}
function lcEmail(v: unknown) { const e = String(v ?? '').trim().toLowerCase(); return e.includes('@') ? e : ''; }
const emails = [...new Set(accounts.flatMap((a) => byCompany.get(relId(a.data?.company_id) ?? '') ?? []))];
const usage = await readUsage(emails);
// An empty answer looks like nobody using the product. Refuse to judge anyone when analytics saw no customer at all.
if (emails.length > 0 && usage.size === 0) throw new Error('analytics returned no usage for any customer email: check the project and the email property');

const signals: Signal[] = [];
for (const a of accounts) {
  const co = companies.get(relId(a.data?.company_id) ?? '');
  if (NOT_FOR.test(String(co?.data?.relationship ?? ''))) continue;
  const rows = (byCompany.get(relId(a.data?.company_id) ?? '') ?? []).map((e) => usage.get(e)).filter(Boolean) as Usage[];
  if (!rows.length) continue;
  const fresh = rows.filter((r) => r.first_action && Date.parse(r.first_action) > nowMs - 14 * DAY_MS && Date.parse(r.first_action) > Date.parse(String(a.data?.start_date ?? '1970-01-01')) + DAY_MS);
  if (fresh.length >= NEW_TEAMMATES_MIN && rows.length > fresh.length) {
    signals.push({ kind: 'team_growing', account: a, numbers: [
      { label: 'New people using it', value: `${fresh.length} in the last 14 days` },
      { label: 'Active people', value: `${rows.filter((r) => r.active_days_30 > 0).length} in the last 30 days` },
    ] });
  }
  const days = Math.max(...rows.map((r) => r.active_days_30));
  const actions = rows.reduce((s, r) => s + r.actions_30, 0);
  const week = Math.max(...rows.map((r) => r.active_days_7));
  const paidDays = a.data?.start_date ? (nowMs - Date.parse(String(a.data.start_date))) / DAY_MS : 0;
  if (days >= DEEP_DAYS_MIN && actions >= DEEP_ACTIONS_MIN && week >= 2 && paidDays >= DEEP_PAID_DAYS) {
    signals.push({ kind: 'deep_usage', account: a, numbers: [
      { label: 'Active days', value: `${days} of the last 30` },
      { label: 'Key actions', value: `${actions} in the last 30 days` },
      { label: 'Paying since', value: String(a.data?.start_date) },
    ] });
  }
}

const saved: any = (await state.get({ view: 'latest' }))?.state ?? {};
const firstRun = !saved.started_at;
const lastPush: Record<string, string> = saved.last_push ?? {}; // "<kind>:<account id>" -> ISO date
const asked = await listAll('/api/activities', [{ field_id: 'source', operator: 'eq', value: SOURCE }]);
for (const act of asked) { // also respect pushes logged in the CRM, for example after state was reset
  const m = String(act.data?.source_ref ?? '').match(/^signal:(\w+):([^:]+):/);
  const k = m ? `${m[1]}:${m[2]}` : '';
  if (k && (!lastPush[k] || lastPush[k] < String(act.data?.occurred_at ?? ''))) lastPush[k] = String(act.data?.occurred_at ?? '');
}
const baseline: string[] = [];
const perOwner: Record<string, number> = {};
const out: Record<string, number> = {};
const count = (k: string) => { out[k] = (out[k] ?? 0) + 1; };

for (const s of signals) {
  const key = `${s.kind}:${s.account.record_id}`;
  const name = String(s.account.data?.name ?? 'Account');
  if (firstRun) { baseline.push(`${name} (${s.kind.replace('_', ' ')})`); lastPush[key] = new Date(nowMs).toISOString(); count('baseline'); continue; }
  if (lastPush[key] && Date.parse(lastPush[key]) > nowMs - COOLDOWN_DAYS[s.kind] * DAY_MS) { count('cooldown'); continue; }
  const am = relId(s.account.data?.account_manager) || FALLBACK_OWNER;
  const quota = `${am}:${s.kind}`;
  if ((perOwner[quota] ?? 0) >= MAX_PER_OWNER) { count('over daily cap'); continue; }
  const next = s.kind === 'team_growing'
    ? 'New people started using it. Ask the owner how the team is getting on and whether anyone needs help; mention more seats or a bigger plan only if they bring it up.'
    : ADVOCACY_ASK;
  const blocks: any[] = [
    { type: 'item', media: { type: 'icon', name: s.kind === 'team_growing' ? 'users' : 'star' }, title: `${s.kind === 'team_growing' ? 'Team growing' : 'Deep usage'}: ${name}`, status: { label: s.kind === 'team_growing' ? 'expansion' : 'advocacy', tone: 'success' } },
    { type: 'key_values', items: s.numbers },
    { type: 'markdown', content: `**Suggested next step** ${next}` },
  ];
  const fallback = [`${s.kind === 'team_growing' ? 'Team growing' : 'Deep usage'}: ${name}`, ...s.numbers.map((n) => `${n.label}: ${n.value}`), `Next: ${next}`, `key: signal ${s.kind} ${s.account.record_id} ${today}`].join('\n');
  try {
    const root = await postInRecordThread('accounts', s.account.record_id, `@${am} ${s.kind === 'team_growing' ? 'This account is growing' : 'This account uses us a lot'}. Card below; reply here if you want a draft.`, [am]);
    if (DRY_RUN) console.log('[dry-run] card', JSON.stringify(blocks));
    else {
      if (!root) throw new Error('record thread root missing');
      const c = await workspace('POST', `/rooms/${CRM_ROOM}/messages/ui`, { fallback_text: fallback, blocks, parent_id: root });
      if (!(c?.message?.id ?? c?.id)) throw new Error('card receipt missing');
    }
    // The card is out: mark it now, so a failed log write below never repeats the card next weekday.
    lastPush[key] = new Date(nowMs).toISOString();
    perOwner[quota] = (perOwner[quota] ?? 0) + 1;
    // The intake matches an account by name within its company: send the company too, or it opens a second account.
    const co = companies.get(relId(s.account.data?.company_id) ?? '');
    const companyRef = co ? (co.data?.domain ? { domain: String(co.data.domain) } : { name: String(co.data?.name ?? '') }) : null;
    await crm('POST', '/api/intake', { source: SOURCE, source_ref: `signal:${s.kind}:${s.account.record_id}:${today}`, ...(companyRef ? { company: companyRef } : {}), account: { name }, activity: { kind: 'note', subject: s.kind === 'team_growing' ? 'Expansion signal: team growing' : 'Advocacy signal: deep usage', occurred_at: new Date(nowMs).toISOString(), summary: s.numbers.map((n) => `${n.label}: ${n.value}`).join('\n') } });
    count(s.kind);
  } catch (e) {
    count('failed');
    console.error(key, String(e).slice(0, 200));
  }
}
if (baseline.length) await workspace('POST', `/rooms/${CRM_ROOM}/messages`, { text: `Account signals, first run: ${baseline.length} accounts already show a signal. They are the baseline and get no card one by one; only new signals are pushed from tomorrow.\n${baseline.slice(0, 40).map((b) => `- ${b}`).join('\n')}` });
await saveState({ started_at: saved.started_at ?? new Date(nowMs).toISOString(), last_push: lastPush });
console.log(JSON.stringify({ accounts: accounts.length, emails: emails.length, with_usage: usage.size, signals: signals.length, ...out }));
if (out.failed) process.exit(1);
