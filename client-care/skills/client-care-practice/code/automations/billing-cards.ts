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

// Billing cards: Stripe billing events -> the account in the CRM, and one card in the account's record thread.
// Trigger: webhook. Paste the Automation's webhook URL into Stripe (Developers > Webhooks) with the events below,
// and turn on the webhook's Stripe signature check so the platform verifies every request before this code runs.
// Guide: references/billing-cards.md.
// Account status uses the template's options: active, at_risk (payment failed, cancellation scheduled), churned.
// Writes only through the CRM: an activity per event (idempotent on the Stripe event id) and, from billing as the
// source of truth, the account's plan, value, status and renewal date. Never changes a subscription, refunds,
// or emails the customer.

const EVENTS = new Set(['invoice.paid', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted']);
const FALLBACK_OWNER = '__FALLBACK_OWNER_USER_ID__'; // who is mentioned when an account has no account manager
const STRIPE_CONNECTION = '__STRIPE_CONNECTION_ID__'; // read-only Stripe Connection to look up a customer's email; '' to skip
const STRIPE_CUSTOMER_TOOL = '__STRIPE_RETRIEVE_CUSTOMER_TOOL__'; // confirm with `connection tool search --toolkit stripe --query "retrieve customer"`
const CARD_ON_RENEWAL = false; // true posts a card for every paid renewal too; by default renewals are logged only
const SOURCE = 'Stripe';
const DAY = 86_400_000;

const money = (cents: unknown, cur: unknown) => `${String(cur ?? 'usd').toUpperCase() === 'USD' ? '$' : String(cur ?? '').toUpperCase() + ' '}${(Number(cents ?? 0) / 100).toFixed(2).replace(/\.00$/, '')}`;
const ymd = (sec: unknown) => (Number(sec) > 0 ? new Date(Number(sec) * 1000).toISOString().slice(0, 10) : null);
const planOf = (sub: any) => { const p = sub?.items?.data?.[0]?.price ?? sub?.plan ?? {}; return String(p.nickname ?? p.lookup_key ?? p.product?.name ?? p.id ?? ''); };
const monthlyCents = (sub: any) => (sub?.items?.data ?? []).reduce((sum: number, it: any) => {
  const p = it.price ?? it.plan ?? {};
  const unit = Number(p.unit_amount ?? p.amount ?? 0) * Number(it.quantity ?? 1);
  const iv = p.recurring?.interval ?? p.interval;
  const n = Number(p.recurring?.interval_count ?? p.interval_count ?? 1);
  return sum + (iv === 'year' ? unit / (12 * n) : iv === 'week' ? (unit * 52) / (12 * n) : iv === 'day' ? (unit * 365) / (12 * n) : unit / n);
}, 0);

type Card = { kind: string; title: string; tone: 'success' | 'warning' | 'danger' | 'info'; facts: { label: string; value: string }[]; account: Record<string, unknown> };

/** What this event means for the account; null when it needs no card (it is still logged). */
function readEvent(ev: any): Card | null {
  const o = ev.data?.object ?? {};
  const prev = ev.data?.previous_attributes ?? {};
  if (ev.type === 'invoice.paid') {
    const isNew = o.billing_reason === 'subscription_create';
    const line = o.lines?.data?.[0];
    const plan = String(line?.price?.nickname ?? line?.price?.lookup_key ?? line?.plan?.nickname ?? line?.description ?? '');
    const facts = [{ label: 'Amount', value: money(o.amount_paid, o.currency) }, ...(plan ? [{ label: 'Plan', value: plan }] : []), { label: 'Period', value: `${ymd(line?.period?.start) ?? '?'} to ${ymd(line?.period?.end) ?? '?'}` }];
    if (isNew) {
      const free = Number(o.amount_paid) === 0;
      return { kind: 'new_subscription', title: free ? 'New subscription · free first invoice' : 'New subscription', tone: 'success', facts: free ? [...facts, { label: 'Note', value: 'No money in yet: the first invoice was $0 (trial or promo code).' }] : facts, account: { status: 'active', ...(plan ? { plan } : {}), ...(ymd(line?.period?.end) ? { renewal_date: ymd(line?.period?.end) } : {}) } };
    }
    if (Number(o.amount_paid) <= 0) return null; // $0 renewals and adjustments: logged, no card
    return CARD_ON_RENEWAL ? { kind: 'paid', title: 'Payment received', tone: 'success', facts, account: { ...(ymd(line?.period?.end) ? { renewal_date: ymd(line?.period?.end) } : {}) } } : null;
  }
  if (ev.type === 'invoice.payment_failed') {
    return { kind: 'payment_failed', title: 'Payment failed', tone: 'danger', facts: [
      { label: 'Amount due', value: money(o.amount_due, o.currency) },
      { label: 'Attempt', value: String(o.attempt_count ?? 1) },
      { label: 'Next retry', value: ymd(o.next_payment_attempt) ?? 'none scheduled' },
      ...(o.hosted_invoice_url ? [{ label: 'Invoice', value: `[open in Stripe's hosted page](${o.hosted_invoice_url})` }] : []),
    ], account: { status: 'at_risk' } };
  }
  if (ev.type === 'customer.subscription.updated') {
    if (o.cancel_at_period_end === true && prev.cancel_at_period_end === false) {
      return { kind: 'cancel_scheduled', title: 'Cancellation scheduled', tone: 'warning', facts: [{ label: 'Plan', value: planOf(o) }, { label: 'Ends on', value: ymd(o.cancel_at ?? o.current_period_end) ?? '?' }, ...(o.cancellation_details?.feedback ? [{ label: 'Reason given', value: String(o.cancellation_details.feedback) }] : [])], account: { status: 'at_risk' } };
    }
    if (o.cancel_at_period_end === false && prev.cancel_at_period_end === true) {
      return { kind: 'cancel_reverted', title: 'Cancellation withdrawn', tone: 'success', facts: [{ label: 'Plan', value: planOf(o) }], account: { status: 'active' } };
    }
    if (prev.items || prev.plan) {
      const before = planOf(prev.items ? { items: prev.items } : { plan: prev.plan });
      const after = planOf(o);
      if (before === after) return null;
      return { kind: 'plan_changed', title: 'Plan changed', tone: 'info', facts: [{ label: 'From', value: before || '?' }, { label: 'To', value: after || '?' }, { label: 'Monthly value', value: money(monthlyCents(o), o.currency) }], account: { plan: after, value: Math.round(monthlyCents(o)) / 100 } };
    }
    return null;
  }
  if (ev.type === 'customer.subscription.deleted') {
    return { kind: 'ended', title: 'Subscription ended', tone: 'danger', facts: [{ label: 'Plan', value: planOf(o) }, { label: 'Ended', value: ymd(o.ended_at ?? ev.created) ?? '?' }], account: { status: 'churned' } };
  }
  return null;
}

/** The customer's email and name: on the invoice itself, else from Stripe (read-only), else from what we learned before. */
async function customerOf(ev: any, known: Record<string, { email: string; name: string }>) {
  const o = ev.data?.object ?? {};
  const id = String(o.customer ?? '');
  if (o.customer_email) return { id, email: lc(o.customer_email), name: String(o.customer_name ?? '') };
  if (known[id]) return { id, ...known[id] };
  if (STRIPE_CONNECTION && id) {
    const r = await tool(STRIPE_CONNECTION, STRIPE_CUSTOMER_TOOL, { customer: id, id });
    const c = r?.data?.response_data ?? r?.data ?? {};
    if (c.email) return { id, email: lc(c.email), name: String(c.name ?? '') };
  }
  return { id, email: '', name: '' };
}

const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();

if (ctx.trigger?.kind !== 'webhook') throw new Error('webhook trigger required');
const trig: any = ctx.trigger;
if (trig.verification?.profile !== 'stripe' || trig.verification?.verified !== true) throw new Error('Stripe signature not verified: turn on the Stripe check on this webhook');
const ev: any = trig.bodyTruncated ? await trig.body.json() : trig.bodyJson;
if (!ev || ev.object !== 'event' || !/^evt_\w+$/.test(String(ev.id ?? ''))) throw new Error('not a Stripe event');
if (!EVENTS.has(ev.type)) { console.log('ignored', ev.type); process.exit(0); }

const saved: any = (await state.get({ view: 'latest' }))?.state ?? {};
const known: Record<string, { email: string; name: string }> = saved.customers ?? {};
const posted: Record<string, string> = Object.fromEntries(Object.entries(saved.posted ?? {}).filter(([, at]) => Date.parse(String(at)) > Date.now() - 30 * DAY)) as Record<string, string>;

const cust = await customerOf(ev, known);
if (!cust.email) {
  // Nothing to match on. Say so once in the Room rather than drop a billing event.
  await workspace('POST', `/rooms/${CRM_ROOM}/messages`, { text: `Stripe ${ev.type} (${ev.id}) for customer ${cust.id} could not be matched: no email on the event and none learned yet. Someone needs to look at it in Stripe.` });
  process.exit(1);
}
if (isTeam(cust.email)) { console.log('internal customer, skipped', ev.id); process.exit(0); }
known[cust.id] = { email: cust.email, name: cust.name };

/** The account an existing person belongs to, through their company. The intake matches accounts by name and company,
 *  so a payment must use the existing account's name, or it opens a second account named after the payer. */
async function accountOfPerson(email: string): Promise<{ id: string; name: string } | null> {
  const p = await findPerson(email);
  const co = relId(p?.data?.company_id);
  if (!co) return null;
  const b = await crm('GET', '/api/accounts', undefined, { filters: JSON.stringify([{ field_id: 'company_id', operator: 'eq', value: co }]), limit: '2' });
  if ((b?.records ?? []).length > 1) console.log('several accounts on this company: using the first; link the Stripe customer by hand if wrong');
  const a = b?.records?.[0];
  return a ? { id: a.record_id, name: String(a.data?.name ?? '') } : null;
}
const existing = await accountOfPerson(cust.email);
// Per account: when billing last changed it, and why billing marked it at risk (so only a recovered payment clears a
// payment-failed flag, never a scheduled cancellation).
const lastAt: Record<string, number> = saved.last_at ?? {};
const risk: Record<string, string> = saved.risk ?? {};
let card = readEvent(ev);
const o = ev.data?.object ?? {};
// Checked before any renewal card: a paid invoice after a failed payment always clears the flag, card on renewal or not.
if ((!card || card.kind === 'paid') && ev.type === 'invoice.paid' && Number(o.amount_paid) > 0 && existing && risk[existing.id] === 'payment_failed') {
  card = { kind: 'payment_recovered', title: 'Payment recovered', tone: 'success', facts: [{ label: 'Amount paid', value: money(o.amount_paid, o.currency) }], account: { status: 'active' } };
}
// Stripe does not promise delivery order: an event older than the last one applied to this account is logged only.
const stale = Boolean(existing && card && Number(ev.created) < (lastAt[existing.id] ?? 0));
if (stale) console.log('older than the last billing change on this account: logged, no card, no field change', ev.id);
const company = workDomain(cust.email);
const intake = await crm('POST', '/api/intake', {
  source: SOURCE,
  source_ref: ev.id,
  person: { email: cust.email, ...(cust.name ? { name: cust.name } : {}) },
  ...(company ? { company: { domain: company } } : {}),
  account: { name: existing?.name || cust.name || company || cust.email },
  activity: { kind: 'other', subject: `${card?.title ?? ev.type} (Stripe)`, occurred_at: new Date(Number(ev.created) * 1000).toISOString(), summary: (card?.facts ?? []).map((f) => `${f.label}: ${f.value.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')}`).join('\n') || ev.type },
});
const accountId: string | null = intake?.account?.id ?? (DRY_RUN ? existing?.id ?? null : null);
if (!DRY_RUN && !accountId) throw new Error('intake returned no account');

if (card && !stale && !posted[ev.id]) {
  // Mark it first: a POST is never retried, so a failed card is reported once in the run log, not posted twice.
  posted[ev.id] = new Date().toISOString();
  if (accountId) {
    lastAt[accountId] = Number(ev.created);
    if (card.kind === 'payment_failed' || card.kind === 'cancel_scheduled') risk[accountId] = card.kind;
    else if (card.account.status) delete risk[accountId];
  }
  await saveState({ customers: known, posted, last_at: lastAt, risk });
  // Billing is the source of truth for these fields, so they are written directly rather than proposed in Review.
  if (Object.keys(card.account).length && accountId) await crm('PATCH', `/api/accounts/${accountId}`, { data: card.account });
  const acc = accountId ? await crm('GET', `/api/accounts/${accountId}`) : null;
  const am = relId(acc?.data?.account_manager) || FALLBACK_OWNER;
  const name = String(acc?.data?.name ?? cust.name ?? cust.email);
  const blocks: any[] = [
    { type: 'item', media: { type: 'icon', name: card.tone === 'danger' ? 'alert-triangle' : 'credit-card' }, title: `${card.title}: ${name}`, status: { label: card.kind.replace(/_/g, ' '), tone: card.tone === 'info' ? 'info' : card.tone } },
    { type: 'key_values', items: [{ label: 'Customer', value: `${cust.name ? cust.name + ' · ' : ''}${cust.email}` }, ...card.facts] },
  ];
  const fallback = [`${card.title}: ${name}`, ...card.facts.map((f) => `${f.label}: ${f.value.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')}`)].join('\n');
  const root = accountId ? await postInRecordThread('accounts', accountId, `@${am} ${card.title} for ${name}. Details in the card below.`, [am]) : null;
  if (DRY_RUN) console.log('[dry-run] card', JSON.stringify(blocks));
  else {
    if (!root) throw new Error('record thread root missing');
    const c = await workspace('POST', `/rooms/${CRM_ROOM}/messages/ui`, { fallback_text: fallback, blocks, parent_id: root });
    if (!(c?.message?.id ?? c?.id)) throw new Error('card receipt missing');
  }
}
await saveState({ customers: known, posted, last_at: lastAt, risk });
console.log(JSON.stringify({ event: ev.type, card: stale ? 'stale' : card?.kind ?? 'none', duplicate: Boolean(intake?.activity?.duplicate) }));
