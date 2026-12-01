// Revenue Splitter — SIMULATION. No money moves: no Stripe call anywhere in this file.
// Pools (one per co-organized event), partners (invited by handle or email, with a role), a split (percentages,
// optional fixed amount paid first) that every partner approves, and a sales simulator.
// Ready for Stripe Connect later: each partner has a connected_account_id (empty for now).
// The calculation itself lives in public/gl/splitter.js (pure, tested, shared with the browser).
import '../public/gl/splitter.js';
const S = globalThis.RSVPSplitter;

const ROLES = ['organizer', 'venue', 'dj', 'other'];
const CURRENCIES = ['eur', 'mxn', 'usd', 'gbp'];

let ready = false;
async function ensure(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sim_pools (
      id TEXT PRIMARY KEY, org_id INTEGER NOT NULL, event_id TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
      event_date TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'eur', capacity INTEGER NOT NULL DEFAULT 0,
      sold INTEGER NOT NULL DEFAULT 0, cancelled INTEGER NOT NULL DEFAULT 0, params TEXT NOT NULL DEFAULT '{}',
      locked_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sim_partners (
      id INTEGER PRIMARY KEY AUTOINCREMENT, pool_id TEXT NOT NULL, org_id INTEGER, handle TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'other', status TEXT NOT NULL DEFAULT 'invited',
      pct_bp INTEGER NOT NULL DEFAULT 0, fixed INTEGER NOT NULL DEFAULT 0, principal INTEGER NOT NULL DEFAULT 0,
      approved_at TEXT, responded_at TEXT, token TEXT NOT NULL UNIQUE, connected_account_id TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sim_partners_pool ON sim_partners (pool_id)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS sim_pools_org ON sim_pools (org_id)')
  ]);
  ready = true;
}

// Feature flag: REVENUE_SPLITTER=on, for the admin accounts and the handles in SPLITTER_TEAM (comma-separated)
// One-off demo data: a link-only test event for a host and a ready pool (3 invited partners, 40/40/20, 300 × 25 €)
export async function seedSplitDemo(env, org) {
  await ensure(env);
  const evId = org.handle.replace(/[^a-z0-9]/g, '') + 'test';
  if (!(await env.DB.prepare('SELECT 1 FROM gl_events WHERE id = ?').bind(evId).first())) {
    await env.DB.prepare(`INSERT INTO gl_events (id, org_id, title, starts_at, ends_at, venue, city, details, plus_max, auto_confirm, open, listed, slug, photos, guest_invites, meta_title)
      VALUES (?, ?, 'Test · Revenue Splitter', '2026-12-20T22:00', '2026-12-21T05:00', 'Test venue', 'Paris', 'Test event for the Revenue Splitter simulation. Not a real event.', 0, 0, 0, 0, 'test-revenue-splitter', '[]', 0, '')`).bind(evId, org.id).run();
  }
  if (await env.DB.prepare('SELECT 1 FROM sim_pools WHERE event_id = ?').bind(evId).first()) return;
  const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
  const id = 'sp' + rnd().slice(0, 10);
  await env.DB.prepare(`INSERT INTO sim_pools (id, org_id, event_id, name, event_date, price, currency, capacity, sold, params) VALUES (?, ?, ?, 'Demo · Saturday night', '2026-12-20', 2500, 'eur', 400, 300, ?)`)
    .bind(id, org.id, evId, JSON.stringify(S.params({}))).run();
  const ps = [['Luna Collective', 'luna@example.com', 'organizer', 4000, 1], ['Le Hangar (venue)', 'venue@example.com', 'venue', 4000, 0], ['DJ Nova', 'nova@example.com', 'dj', 2000, 0]];
  let pos = 1;
  for (const [name, email, role, bp, pr] of ps) {
    await env.DB.prepare(`INSERT INTO sim_partners (pool_id, email, name, role, pct_bp, principal, token, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, email, name, role, bp, pr, rnd(), pos++).run();
  }
}

export function splitterOn(env, org, admins) {
  if (!org || String(env.REVENUE_SPLITTER || '').toLowerCase() !== 'on') return false;
  const team = String(env.SPLITTER_TEAM || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return admins.has(org.handle) || team.includes(org.handle);
}

const parseParams = (t) => { try { return S.params(JSON.parse(t || '{}')); } catch { return S.params({}); } };
const partnerShape = (p, owner) => ({
  id: p.id, handle: p.handle, email: owner ? p.email : '', name: p.name || (p.handle ? '@' + p.handle : p.email), role: p.role, status: p.status,
  pct_bp: p.pct_bp, fixed: p.fixed, principal: !!p.principal, approved: !!p.approved_at, approved_at: p.approved_at, responded_at: p.responded_at,
  connected_account_id: owner ? p.connected_account_id : undefined, token: owner ? p.token : undefined
});
function calcInput(pool, partners) {
  return { price: pool.price, sold: pool.sold, currency: pool.currency, event_date: pool.event_date, cancelled: !!pool.cancelled, params: parseParams(pool.params),
    partners: partners.map((p) => ({ id: p.id, role: p.role, status: p.status, pct_bp: p.pct_bp, fixed: p.fixed, principal: !!p.principal })) };
}
// Locked once every partner taking part (not declined) has accepted and approved a valid split
function lockState(partners) {
  const act = partners.filter((p) => p.status !== 'declined');
  const v = S.validate(act);
  const accepted = act.filter((p) => p.status === 'accepted').length, approved = act.filter((p) => p.status === 'accepted' && p.approved_at).length;
  return { valid: v.ok, errors: v.errors, total_bp: v.total_bp, accepted, approved, count: act.length, all: v.ok && act.length > 0 && approved === act.length };
}

export async function splitApi({ request, env, url, method, path, seg, org, admins, h }) {
  const { json, fail, body, str, code } = h;
  if (seg[0] !== 'sim') return null;
  await ensure(env);
  const all = (sql, ...v) => env.DB.prepare(sql).bind(...v).all().then((r) => r.results);
  const one = (sql, ...v) => env.DB.prepare(sql).bind(...v).first();
  const partnersOf = (id) => all('SELECT * FROM sim_partners WHERE pool_id = ? ORDER BY position, id', id);
  async function relock(pool) {
    const ps = await partnersOf(pool.id), st = lockState(ps);
    const lockedAt = st.all ? (pool.locked_at || new Date().toISOString()) : null;
    if ((lockedAt || null) !== (pool.locked_at || null)) await env.DB.prepare('UPDATE sim_pools SET locked_at = ? WHERE id = ?').bind(lockedAt, pool.id).run();
    return lockedAt;
  }
  // Any change to the split or to who takes part resets every approval
  const resetApprovals = (poolId) => env.DB.batch([
    env.DB.prepare('UPDATE sim_partners SET approved_at = NULL WHERE pool_id = ?').bind(poolId),
    env.DB.prepare(`UPDATE sim_pools SET locked_at = NULL, updated_at = datetime('now') WHERE id = ?`).bind(poolId)
  ]);
  async function full(poolId, owner, me) {
    const pool = await one('SELECT * FROM sim_pools WHERE id = ?', poolId);
    const ps = await partnersOf(poolId);
    const st = lockState(ps);
    const ev = pool.event_id ? await one('SELECT id, title, slug, starts_at FROM gl_events WHERE id = ?', pool.event_id) : null;
    const host = await one('SELECT name, handle FROM gl_orgs WHERE id = ?', pool.org_id);
    return {
      simulation: true,
      pool: { id: pool.id, name: pool.name, event_date: pool.event_date, price: pool.price, currency: pool.currency, capacity: pool.capacity, sold: pool.sold,
        cancelled: !!pool.cancelled, params: parseParams(pool.params), locked: !!pool.locked_at, locked_at: pool.locked_at, updated_at: pool.updated_at,
        event: ev ? { id: ev.id, title: ev.title } : null, host: host ? { name: host.name, handle: host.handle } : null },
      partners: ps.map((p) => partnerShape(p, owner)),
      state: st,
      calc: S.compute(calcInput(pool, ps)),
      me: me ? partnerShape(me, false) : undefined,
      defaults: S.DEFAULTS
    };
  }
  const intIn = (v, max) => { const n = Math.round(Number(v)); return isFinite(n) && n >= 0 ? Math.min(n, max) : 0; };
  const centsIn = (v) => intIn(Math.round(Number(String(v).replace(',', '.')) * 100), 1e11);

  // ---- partner side: the private link, no account needed ----
  if (seg[1] === 'p' && seg[2]) {
    const me = await one('SELECT * FROM sim_partners WHERE token = ?', seg[2]);
    if (!me) fail(404, 'This partner link is not valid.');
    if (seg[3] === 'statement.csv' && method === 'GET') return statementCsv(me.pool_id, me.id);
    if (!seg[3] && method === 'GET') return json(await full(me.pool_id, false, me));
    if (!seg[3] && method === 'POST') {
      const b = await body(request);
      await act(me.pool_id, me, b.action);
      return json(await full(me.pool_id, false, await one('SELECT * FROM sim_partners WHERE id = ?', me.id)));
    }
    fail(404, 'Not found.');
  }

  async function act(poolId, p, action) {
    if (action === 'accept' || action === 'decline') {
      const status = action === 'accept' ? 'accepted' : 'declined';
      if (p.status !== status) {
        await env.DB.prepare(`UPDATE sim_partners SET status = ?, responded_at = datetime('now') WHERE id = ?`).bind(status, p.id).run();
        // Invited partners already count in the split; only a decline (or coming back from one) changes who takes part
        if (status === 'declined' || p.status === 'declined') await resetApprovals(poolId);
      }
    } else if (action === 'approve') {
      if (p.status !== 'accepted') fail(409, 'Accept the invitation first.');
      const st = lockState(await partnersOf(poolId));
      if (!st.valid) fail(409, st.errors[0] || 'The split is not valid yet.');
      await env.DB.prepare(`UPDATE sim_partners SET approved_at = datetime('now') WHERE id = ?`).bind(p.id).run();
    } else if (action === 'unapprove') {
      await env.DB.prepare('UPDATE sim_partners SET approved_at = NULL WHERE id = ?').bind(p.id).run();
    } else fail(400, 'Unknown action.');
    await relock(await one('SELECT * FROM sim_pools WHERE id = ?', poolId));
  }

  async function statementCsv(poolId, partnerId) {
    const pool = await one('SELECT * FROM sim_pools WHERE id = ?', poolId);
    const ps = await partnersOf(poolId);
    const p = ps.find((x) => x.id === partnerId);
    if (!p) fail(404, 'Not found.');
    const c = S.compute(calcInput(pool, ps)), s = c.shares.find((x) => x.id === p.id) || { net_share: 0, reserve_share: 0, total: 0, fixed: 0, fixed_paid: 0, pct_of_net: 0 };
    const cur = pool.currency.toUpperCase(), m = (v) => (v / 100).toFixed(2);
    const rows = [
      ['SIMULATION - no real money moves'],
      ['Pool', pool.name], ['Event date', pool.event_date], ['Partner', p.name || p.handle || p.email], ['Role', p.role], ['Currency', cur],
      ['Tickets sold', c.sold], ['Ticket price', m(c.price)], [], ['Line', 'Amount'],
      ['Gross sales', m(c.gross)], ['Payment fees (estimate)', '-' + m(c.fees)], ['rsvp.fm commission', '-' + m(c.commission)], ['Reserve (paid later)', '-' + m(c.reserve)],
      ['Net to split', m(c.net)], [],
      ['Your fixed amount', m(s.fixed || 0)], ['Your percentage', (p.pct_bp / 100).toFixed(2) + '%'],
      ['Your share of the net', m(s.net_share)], ['Payout date (estimate)', c.payout_date],
      ['Your share of the reserve', m(s.reserve_share)], ['Reserve release (estimate)', c.reserve_date],
      ['Your total', m(s.total)]
    ];
    if (c.cancelled) rows.push([], ['Event cancelled', 'Buyers refunded ' + m(c.refunds) + '; nothing is paid out']);
    const csv = rows.map((r) => r.map((x) => { const t = String(x ?? ''); return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\n');
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="statement-${pool.id}-${(p.handle || 'partner' + p.id).replace(/[^a-z0-9_-]/gi, '')}.csv"` } });
  }

  // ---- host side: admin and the Astradanza team only ----
  if (!org) fail(401, 'Log in first.');
  if (!splitterOn(env, org, admins)) fail(404, 'Not found.');

  if (path === '/api/sim/pools' && method === 'GET') {
    const ev = url.searchParams.get('event') || '';
    const rows = await all(`SELECT p.*, (SELECT COUNT(*) FROM sim_partners x WHERE x.pool_id = p.id AND x.status != 'declined') AS partners FROM sim_pools p
      WHERE p.org_id = ? ${ev ? 'AND p.event_id = ?' : ''} ORDER BY p.created_at DESC`, ...(ev ? [org.id, ev] : [org.id]));
    return json({ pools: rows.map((p) => ({ id: p.id, name: p.name, event_id: p.event_id, event_date: p.event_date, price: p.price, currency: p.currency, capacity: p.capacity, sold: p.sold, locked: !!p.locked_at, cancelled: !!p.cancelled, partners: p.partners })) });
  }
  if (path === '/api/sim/pools' && method === 'POST') {
    const b = await body(request);
    const name = str(b.name, 100); if (!name) fail(400, 'Give the pool a name.');
    let ev = null;
    if (b.event_id) { ev = await one('SELECT * FROM gl_events WHERE id = ? AND org_id = ?', str(b.event_id, 40), org.id); if (!ev) fail(404, 'That event is not yours.'); }
    const date = /^\d{4}-\d{2}-\d{2}/.test(String(b.event_date || '')) ? String(b.event_date).slice(0, 10) : ev && ev.starts_at ? String(ev.starts_at).slice(0, 10) : '';
    const id = 'sp' + code(10).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    await env.DB.prepare(`INSERT INTO sim_pools (id, org_id, event_id, name, event_date, price, currency, capacity, params) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, org.id, ev ? ev.id : '', name, date, centsIn(b.price), CURRENCIES.includes(b.currency) ? b.currency : 'eur', intIn(b.capacity, 100000), JSON.stringify(S.params({}))).run();
    // The host is the first partner (organizer, accepted, principal), unless they only run the pool
    if (b.with_me !== false) await env.DB.prepare(`INSERT INTO sim_partners (pool_id, org_id, handle, email, name, role, status, principal, token, responded_at) VALUES (?, ?, ?, ?, ?, 'organizer', 'accepted', 1, ?, datetime('now'))`)
      .bind(id, org.id, org.handle, org.email || '', org.name, code(24)).run();
    return json(await full(id, true));
  }

  if (seg[1] !== 'pools' || !seg[2]) return null;
  const pool = await one('SELECT * FROM sim_pools WHERE id = ? AND org_id = ?', seg[2], org.id);
  if (!pool) fail(404, 'That pool does not exist.');

  if (!seg[3] && method === 'GET') return json(await full(pool.id, true));
  if (!seg[3] && method === 'PATCH') {
    // Simulation inputs (tickets sold, cancelled) never touch approvals; the pool's terms do
    const b = await body(request);
    const sets = [], vals = []; let terms = false;
    if (b.sold !== undefined) { sets.push('sold = ?'); vals.push(intIn(b.sold, pool.capacity || 100000)); }
    if (b.cancelled !== undefined) { sets.push('cancelled = ?'); vals.push(b.cancelled ? 1 : 0); }
    if (b.name !== undefined) { const n = str(b.name, 100); if (n) { sets.push('name = ?'); vals.push(n); } }
    if (b.event_date !== undefined && /^\d{4}-\d{2}-\d{2}/.test(String(b.event_date))) { sets.push('event_date = ?'); vals.push(String(b.event_date).slice(0, 10)); }
    if (b.price !== undefined) { sets.push('price = ?'); vals.push(centsIn(b.price)); terms = true; }
    if (b.currency !== undefined && CURRENCIES.includes(b.currency)) { sets.push('currency = ?'); vals.push(b.currency); terms = true; }
    if (b.capacity !== undefined) { sets.push('capacity = ?'); vals.push(intIn(b.capacity, 100000)); }
    if (b.params && typeof b.params === 'object') { sets.push('params = ?'); vals.push(JSON.stringify(S.params({ ...parseParams(pool.params), ...b.params }))); terms = true; }
    if (sets.length) await env.DB.prepare(`UPDATE sim_pools SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`).bind(...vals, pool.id).run();
    if (terms) await resetApprovals(pool.id);
    await relock(await one('SELECT * FROM sim_pools WHERE id = ?', pool.id));
    return json(await full(pool.id, true));
  }
  if (!seg[3] && method === 'DELETE') {
    await env.DB.batch([env.DB.prepare('DELETE FROM sim_partners WHERE pool_id = ?').bind(pool.id), env.DB.prepare('DELETE FROM sim_pools WHERE id = ?').bind(pool.id)]);
    return json({ ok: true });
  }
  if (seg[3] === 'partners' && !seg[4] && method === 'POST') {
    const b = await body(request);
    const who = str(b.who, 160).replace(/^@/, '').toLowerCase();
    const role = ROLES.includes(b.role) ? b.role : 'other';
    if (!who) fail(400, 'A handle or an email.');
    let handle = '', email = '', name = str(b.name, 80), orgId = null;
    if (who.includes('@')) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who)) fail(400, 'That email does not look right.');
      email = who;
    } else {
      const o = await one('SELECT id, handle, name, email FROM gl_orgs WHERE handle = ?', who);
      if (!o) fail(404, 'No rsvp.fm account with that handle.');
      handle = o.handle; orgId = o.id; name = name || o.name;
    }
    const dup = await one('SELECT id FROM sim_partners WHERE pool_id = ? AND ((handle != \'\' AND handle = ?) OR (email != \'\' AND email = ?))', pool.id, handle || '-', email || '-');
    if (dup) fail(409, 'Already a partner of this pool.');
    const pos = (await one('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM sim_partners WHERE pool_id = ?', pool.id)).n;
    await env.DB.prepare(`INSERT INTO sim_partners (pool_id, org_id, handle, email, name, role, token, position) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(pool.id, orgId, handle, email, name, role, code(24), pos).run();
    await resetApprovals(pool.id);
    return json(await full(pool.id, true));
  }
  // Save the whole split at once: [{id, pct_bp, fixed (cents)}], principal id
  if (seg[3] === 'split' && method === 'PUT') {
    const b = await body(request);
    const ps = await partnersOf(pool.id);
    const items = Array.isArray(b.partners) ? b.partners : [];
    const stmts = [];
    for (const it of items) {
      const p = ps.find((x) => x.id === Number(it.id)); if (!p) continue;
      const role = ROLES.includes(it.role) ? it.role : p.role;
      stmts.push(env.DB.prepare('UPDATE sim_partners SET pct_bp = ?, fixed = ?, role = ?, principal = ? WHERE id = ?')
        .bind(intIn(it.pct_bp, 10000), intIn(it.fixed, 1e11), role, Number(b.principal) === p.id ? 1 : 0, p.id));
    }
    if (stmts.length) await env.DB.batch(stmts);
    await resetApprovals(pool.id);
    await relock(await one('SELECT * FROM sim_pools WHERE id = ?', pool.id));
    return json(await full(pool.id, true));
  }
  if (seg[3] === 'partners' && seg[4]) {
    const p = await one('SELECT * FROM sim_partners WHERE id = ? AND pool_id = ?', Number(seg[4]), pool.id);
    if (!p) fail(404, 'That partner is gone.');
    if (seg[5] === 'statement.csv' && method === 'GET') return statementCsv(pool.id, p.id);
    // Demo: act as this partner (accept, decline, approve)
    if (seg[5] === 'act' && method === 'POST') { const b = await body(request); await act(pool.id, p, b.action); return json(await full(pool.id, true)); }
    if (!seg[5] && method === 'DELETE') {
      if (p.principal) fail(409, 'Choose another principal partner first.');
      await env.DB.prepare('DELETE FROM sim_partners WHERE id = ?').bind(p.id).run();
      await resetApprovals(pool.id);
      await relock(await one('SELECT * FROM sim_pools WHERE id = ?', pool.id));
      return json(await full(pool.id, true));
    }
  }
  fail(404, 'Not found.');
}
