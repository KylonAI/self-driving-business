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

// Pre-call reminder: shortly before each customer meeting, the host gets one brief in the guest's record thread.
// Schedule: {"kind":"cron","expr":"*/10 * * * *"}. Each run looks at meetings starting 5 to 35 minutes from now,
// so every meeting is caught once, about 25 to 35 minutes before it starts.
// Guide: references/pre-call-reminder.md. Prompt: prompts/pre-call-brief.md. Flow: diagrams/workflow.md.
// Reads only what is already in the CRM (written by booking-sync, the mail syncs and the recap check) plus the
// host's own calendar. It never researches again, never emails the guest and never writes to the CRM.

// Hosts, by workspace user id. calendarConnection: the host's own Google Calendar Connection id (from that host's
// `connection list`), or '' when the team does not want the calendar check for that host. timeZone: IANA name.
const HOSTS: Record<string, { firstName: string; timeZone: string; calendarConnection: string }> = __HOSTS__;
const CALENDAR_LIST_TOOL = 'GOOGLECALENDAR_EVENTS_LIST'; // confirm with `connection tool search --toolkit googlecalendar --query "list events"`
const BRIEF_PROMPT = `__PASTE_prompts/pre-call-brief.md__`; // the prompt text from the line after "---"; '' skips the questions
const SKIP_SUBJECTS = '__SKIP_SUBJECT_PATTERN__'; // event titles that are not sales calls, e.g. 'webinar|office hours|interview'; '' skips none
const WINDOW_MIN = 35;
const WINDOW_FLOOR_MIN = 5;
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const RESCHEDULE_WORDS = /\b(reschedul\w*|postpon\w*|push (it|this|the call) back|move (it|the call|our call)|cancel(l?ed|l?ing)?( the| our)?( call| meeting)?|can't make it|cannot make it)\b(?! policy)/i;

type Meeting = { id: string; subject: string; startsAt: string; personId: string; companyId: string | null; hostId: string; bookingRef: string; answers: string };
type CalendarCheck = { state: 'ok' | 'cancelled' | 'declined' | 'moved' | 'no_access' | 'not_found' | 'error'; note?: string };

const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();
const clip = (v: unknown, n: number) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const when = (iso: string, tz: string) => new Date(iso).toLocaleString('en-US', { timeZone: tz || 'UTC', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
const day = (iso: string) => String(iso ?? '').slice(0, 10);

/** Meetings starting in the window. Cancelled and rescheduled bookings are marked in the summary by booking-sync. */
async function upcoming(now: number): Promise<Meeting[]> {
  const lo = now + WINDOW_FLOOR_MIN * MIN;
  const hi = now + WINDOW_MIN * MIN;
  // The CRM compares date filters as text, and a stored time reads "2026-12-01 09:30:00+00" (space, not "T"), so a
  // full ISO bound misses meetings on the same day. Filter by whole days here and by the exact window in code.
  // The text is in the database's own time zone, so the lower bound starts a day early.
  const rows = await listAll('/api/activities', [
    { field_id: 'kind', operator: 'eq', value: 'meeting' },
    { field_id: 'occurred_at', operator: 'gte', value: new Date(lo - DAY).toISOString().slice(0, 10) },
    { field_id: 'occurred_at', operator: 'lt', value: new Date(hi + DAY).toISOString().slice(0, 10) },
  ]);
  const out: Meeting[] = [];
  for (const r of rows) {
    const d = r.data ?? {};
    const t = Date.parse(String(d.occurred_at ?? ''));
    if (!(t >= lo && t <= hi)) continue;
    const summary = String(d.summary ?? '');
    if (/^\[(Cancelled|Rescheduled|No-show)\]/.test(summary)) continue;
    if (SKIP_SUBJECTS && new RegExp(SKIP_SUBJECTS, 'i').test(String(d.subject ?? ''))) continue; // group sessions, interviews
    const personId = relId(d.person_id);
    const hostId = relId(d.recorded_by);
    if (!personId || !hostId || !HOSTS[hostId]) continue;
    out.push({ id: r.record_id, subject: String(d.subject ?? 'Meeting'), startsAt: String(d.occurred_at), personId, companyId: relId(d.company_id), hostId, bookingRef: String(d.source_ref ?? ''), answers: summary });
  }
  return out;
}

/** The scheduler's booking id from source_ref "booking:<id>:<email>". Calendly ids are URLs, so take what is between
 *  the first "booking:" and the last ":", then its last path segment (the uid the scheduler writes into the event). */
function bookingUid(ref: string): string {
  if (!ref.startsWith('booking:') || ref.lastIndexOf(':') <= 8) return '';
  const id = ref.slice(8, ref.lastIndexOf(':'));
  return id.split('/').filter(Boolean).pop() ?? '';
}

/** The host's own calendar: is the meeting still on at this time? Never blocks the reminder on a read failure.
 *  Only an event tied to this booking (its uid in the description) can make it "cancelled" or "moved"; an event that
 *  merely shares the guest is a note on the card, never a reason to skip it. */
async function hostCalendar(m: Meeting, guestEmail: string): Promise<CalendarCheck> {
  const conn = HOSTS[m.hostId]?.calendarConnection;
  if (!conn) return { state: 'no_access' };
  const uid = bookingUid(m.bookingRef);
  const tied = (e: any) => uid.length >= 6 && String(e.description ?? '').includes(uid);
  try {
    const t0 = Date.parse(m.startsAt);
    const r = await tool(conn, CALENDAR_LIST_TOOL, { calendarId: 'primary', showDeleted: true, singleEvents: true, timeMin: new Date(t0 - MIN).toISOString(), timeMax: new Date(t0 + MIN).toISOString(), maxResults: 50 });
    const items: any[] = r?.data?.items ?? r?.data?.response_data?.items ?? [];
    const hasGuest = (e: any) => (e.attendees ?? []).some((a: any) => lc(a.email) === guestEmail);
    const startsAt = (e: any) => Date.parse(e.start?.dateTime ?? e.start?.date ?? '') === t0;
    // Google may return only the id and status for a deleted event, so a tied cancelled event counts without a start.
    if (items.some((e) => tied(e) && e.status === 'cancelled')) return { state: 'cancelled' };
    const ev = items.find((e) => tied(e) && startsAt(e)) ?? items.find((e) => startsAt(e) && hasGuest(e) && e.status !== 'cancelled');
    if (!ev) {
      // The host may have moved the event before the scheduler's reschedule reached the CRM. Look 30 days ahead.
      const r2 = await tool(conn, CALENDAR_LIST_TOOL, { calendarId: 'primary', showDeleted: true, singleEvents: true, q: guestEmail, timeMin: new Date(Date.now() - 60 * MIN).toISOString(), timeMax: new Date(Date.now() + 30 * DAY).toISOString(), maxResults: 50 });
      const later: any[] = r2?.data?.items ?? r2?.data?.response_data?.items ?? [];
      const mine = later.filter(tied);
      if (mine.some((e) => e.status === 'cancelled')) return { state: 'cancelled' };
      const moved = mine.find((e) => e.status !== 'cancelled' && !startsAt(e));
      if (moved) return { state: 'moved', note: String(moved.start?.dateTime ?? moved.start?.date ?? '') };
      const other = later.find((e) => hasGuest(e) && e.status !== 'cancelled' && !startsAt(e));
      return { state: 'not_found', ...(other ? { note: `guest has another event on ${String(other.start?.dateTime ?? other.start?.date ?? '').slice(0, 10)}` } : {}) };
    }
    const g = (ev.attendees ?? []).find((a: any) => lc(a.email) === guestEmail);
    if (g?.responseStatus === 'declined') return { state: 'declined' };
    return { state: 'ok' };
  } catch (e) {
    return { state: 'error', note: String(e).slice(0, 120) };
  }
}

/** Everything the CRM already knows about this guest, newest first. */
async function history(m: Meeting, now: number) {
  const acts = (await listAll('/api/activities', [{ field_id: 'person_id', operator: 'eq', value: m.personId }]))
    .filter((a) => a.record_id !== m.id)
    .map((a) => ({ kind: String(a.data?.kind ?? ''), at: String(a.data?.occurred_at ?? ''), subject: String(a.data?.subject ?? ''), summary: String(a.data?.summary ?? ''), direction: String(a.data?.direction ?? '') }))
    .sort((a, b) => b.at.localeCompare(a.at));
  const meetings = acts.filter((a) => a.kind === 'meeting' && Date.parse(a.at) < now && !/^\[(Cancelled|Rescheduled)\]/.test(a.summary));
  const emails = acts.filter((a) => a.kind === 'email');
  // Only what the guest wrote: our own "feel free to reschedule" must not raise the flag.
  const flag = emails.find((a) => a.direction === 'in' && Date.parse(a.at) > now - 3 * DAY && RESCHEDULE_WORDS.test(`${a.subject} ${a.summary}`)) ?? null;
  return { meetings, emails, forms: acts.filter((a) => a.kind === 'form'), flag };
}

function buildCard(m: Meeting, person: any, company: any, h: Awaited<ReturnType<typeof history>>, cal: CalendarCheck, brief: any | null) {
  const host = HOSTS[m.hostId];
  const p = person?.data ?? {};
  const c = company?.data ?? {};
  const guest = String(p.name ?? p.email ?? 'Guest');
  const who = `${guest}${c.name ? ' · ' + c.name : ''}`;
  const facts: any[] = [];
  if (p.title || p.linkedin_url) facts.push({ label: 'Guest', value: [p.linkedin_url ? `[${guest}](${p.linkedin_url})` : guest, p.title].filter(Boolean).join(' · ') });
  if (c.name || c.website) facts.push({ label: 'Company', value: [c.website ? `[${c.name || c.website}](${c.website})` : c.name, clip(c.description, 160)].filter(Boolean).join(' · ') });
  facts.push({ label: 'Earlier meetings', value: h.meetings.length ? `${h.meetings.length}, last ${day(h.meetings[0].at)}: ${clip(h.meetings[0].subject, 80)}` : 'none' });
  facts.push({ label: 'Earlier emails', value: h.emails.length ? `${h.emails.length}, newest ${day(h.emails[0].at)} ${h.emails[0].direction === 'in' ? 'from them' : 'from us'}: ${clip(h.emails[0].summary || h.emails[0].subject, 100)}` : 'none in the CRM' });
  if (h.flag) facts.push({ label: 'Reschedule?', tone: 'warning', value: `An email on ${day(h.flag.at)} mentions moving or cancelling. Confirm the call is still on.` });
  if (cal.state === 'no_access') facts.push({ label: 'Calendar', tone: 'warning', value: 'not checked: no calendar connection for this host' });
  if (cal.state === 'not_found') facts.push({ label: 'Calendar', tone: 'warning', value: `not found on the host's calendar at this time${cal.note ? ` (${cal.note})` : ''}` });
  if (cal.state === 'error') facts.push({ label: 'Calendar', tone: 'warning', value: 'calendar unavailable this run' });
  const blocks: any[] = [
    { type: 'item', media: { type: 'icon', name: 'calendar-clock' }, title: `Pre-call: ${who}`, subtitle: `${when(m.startsAt, host.timeZone)} · ${clip(m.subject, 60)}` },
    { type: 'key_values', items: facts },
  ];
  if (m.answers.trim()) blocks.push({ type: 'markdown', content: `**They wrote when booking**\n${clip(m.answers, 700)}` });
  if (brief?.questions?.length) blocks.push({ type: 'markdown', content: `**Worth asking**\n${brief.questions.slice(0, 3).map((q: string, i: number) => `${i + 1}. ${clip(q, 200)}`).join('\n')}` });
  if (brief?.watch_out) blocks.push({ type: 'markdown', content: `**Keep in mind** ${clip(brief.watch_out, 240)}` });
  const fallback = [`Pre-call reminder: ${who} at ${when(m.startsAt, host.timeZone)}`, ...facts.map((f) => `${f.label}: ${String(f.value).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')}`)].join('\n');
  return { blocks, fallback, ping: `${who} at ${when(m.startsAt, host.timeZone)}. The brief is in the card below.` };
}

/** Post the ping (with the host's mention) in the guest's record thread, then the card under it. */
async function post(m: Meeting, card: { blocks: any[]; fallback: string; ping: string }) {
  const root = await postInRecordThread('people', m.personId, `@${m.hostId} ${card.ping}`, [m.hostId]);
  if (DRY_RUN) {
    console.log('[dry-run] card', JSON.stringify(card.blocks).slice(0, 3000));
    return;
  }
  if (!root) throw new Error('record thread root missing');
  const c = await workspace('POST', `/rooms/${CRM_ROOM}/messages/ui`, { fallback_text: card.fallback, blocks: card.blocks, parent_id: root });
  if (!(c?.message?.id ?? c?.id)) throw new Error('card receipt missing');
}

const saved: any = (await state.get({ view: 'latest' }))?.state ?? {};
const now = Date.now();
const reminded: Record<string, string> = Object.fromEntries(Object.entries(saved.reminded ?? {}).filter(([, at]) => Date.parse(String(at)) > now - 2 * DAY)) as Record<string, string>;
const out: Record<string, number> = {};
const count = (k: string) => { out[k] = (out[k] ?? 0) + 1; };

for (const m of await upcoming(now)) {
  if (reminded[m.id] === m.startsAt) { count('already reminded'); continue; } // a new time gets a new reminder
  try {
    const person = await crm('GET', `/api/people/${m.personId}`);
    const guestEmail = lc(person?.data?.email);
    if (!guestEmail || isTeam(guestEmail)) { count('internal'); continue; }
    const cal = await hostCalendar(m, guestEmail);
    // Cancelled, declined or moved: no reminder now. Not marked, so a re-accepted invite is reminded on a later run.
    if (cal.state === 'cancelled' || cal.state === 'declined' || cal.state === 'moved') { count(`skipped: ${cal.state}`); continue; }
    const company = m.companyId ? await crm('GET', `/api/companies/${m.companyId}`) : null;
    const h = await history(m, now);
    const brief = BRIEF_PROMPT
      ? await modelJson(BRIEF_PROMPT, {
          meeting: { subject: m.subject, starts_at: m.startsAt, booking_answers: clip(m.answers, 1500) },
          guest: { name: person?.data?.name ?? null, title: person?.data?.title ?? null },
          company: company ? { name: company.data?.name ?? null, description: clip(company.data?.description, 600), industry: company.data?.industry ?? null } : null,
          earlier_meetings: h.meetings.slice(0, 3).map((a) => ({ at: day(a.at), subject: a.subject, summary: clip(a.summary, 600) })),
          earlier_emails: h.emails.slice(0, 5).map((a) => ({ at: day(a.at), direction: a.direction, subject: a.subject, summary: clip(a.summary, 300) })),
        }, 600)
      : null;
    if (BRIEF_PROMPT && !Array.isArray(brief?.questions)) console.error(m.id, 'brief: no valid JSON, card posts without questions');
    const card = buildCard(m, person, company, h, cal, brief);
    // Mark it reminded before posting: a POST is never retried, so a failed or half-done post is reported once in the
    // run log instead of mentioning the host again on the next two runs.
    reminded[m.id] = m.startsAt;
    await saveState({ reminded });
    await post(m, card);
    count('reminded');
  } catch (e) {
    count('failed');
    console.error(m.id, String(e).slice(0, 200));
  }
}
await saveState({ reminded });
console.log(JSON.stringify(out));
if (out.failed) process.exit(1);
