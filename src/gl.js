// rsvp.fm guestlist — a second, separate product served on its own subdomain (list.rsvp.fm).
// Organizers (promoters, labels, artists) have a themed page (list.rsvp.fm/handle), public or private,
// and create events with a guestlist. Guests RSVP with their full name, email and an optional +1/+2/+3,
// can opt in to the organizer's next invitations and keep a guest account to receive them here.
// Own tables (gl_*), own sessions, own static app (public/gl/).

import { mailEnabled, mailRsvp, mailConfirmed, mailMessage, mailReset, mailAdmin, adminRecap, mailTickets, mailPass, sendDigests, prefsFor, mailBetaApproved } from './gl-mail.js';
import { migrateV1 } from './gl-migrate.js';
import { splitApi, splitterOn, seedSplitDemo } from './gl-split.js';
import { vapidKeys, validSubscription, pushTo } from './gl-push.js';

const SESSION_DAYS = 60;
const KINDS = ['promoter', 'label', 'artist', 'club'];
const THEMES = ['minimal', 'terminal', 'phosphor', 'amber', 'graphite', 'solarized', 'nocturne'];
const DEFAULT_THEME = 'minimal';
// Fonts allowed in a custom theme (the app loads them from Google Fonts)
const FONTS = ['Helvetica', 'Share Tech Mono', 'JetBrains Mono', 'IBM Plex Mono', 'Space Mono', 'Fira Code', 'Source Code Pro', 'DM Mono', 'Instrument Serif', 'Cormorant Garamond',
  'EB Garamond', 'Playfair Display', 'Fraunces', 'Bodoni Moda', 'Libre Caslon Text', 'Inter', 'Jost', 'Space Grotesk', 'Syne', 'Archivo'];
const HEX_RE = /^#[0-9a-f]{6}$/i;
function customOf(o) {
  try {
    const c = JSON.parse(o.custom_theme || o.org_custom_theme || 'null');
    if (c && HEX_RE.test(c.paper) && HEX_RE.test(c.ink) && HEX_RE.test(c.accent) && FONTS.includes(c.display) && FONTS.includes(c.text)) return c;
  } catch { /* none */ }
  return null;
}
function themeOf(theme, custom) { return theme === 'custom' && custom ? 'custom' : THEMES.includes(theme) ? theme : DEFAULT_THEME; }
const RESERVED = new Set(['api', 'e', 'i', 'new', 'login', 'signup', 'logout', 'account', 'community', 'me', 'img', 'app', 'style', 'favicon', 'prefs',
  'admin', 'settings', 'help', 'about', 'terms', 'privacy', 'www', 'list', 'rsvp', 'events', 'event', 'invite', 'join', 'guest', 'guests', 'forgot', 'reset', 'password', 'news', 'feed', 'tickets', 'scan', 't', 'pass']);
const ADMINS = new Set(['astradanza']);
// Beta features (paid tickets…): the rsvp.fm team's own account, and hosts approved after asking
const BETA_Q = { events: ['1–3', '4–10', '11–25', '25+'], guests: ['Under 100', '100–300', '300–1000', '1000+'],
  interests: { tickets: 'Paid tickets', scanner: 'Door scanner', invites: 'Invitation links', referrals: 'Referral links' } };
const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'CH']);
const isBeta = (o) => !!o && (ADMINS.has(o.handle) || Number(o.beta) === 1);
const HANDLE_RE = /^[a-z0-9][a-z0-9_-]{1,29}$/;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new HttpError(status, message); };
// headers: a value can be a list (several set-cookie)
const json = (data, status = 200, headers = {}) => {
  const h = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  for (const [k, v] of Object.entries(headers)) { if (Array.isArray(v)) v.forEach((x) => h.append(k, x)); else h.set(k, v); }
  return new Response(JSON.stringify(data), { status, headers: h });
};
async function body(request) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) fail(415, 'Send JSON.');
  try { return await request.json(); } catch { fail(400, 'Invalid JSON.'); }
}
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function code(len) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (x) => alphabet[x % alphabet.length]).join('');
}
function token() {
  const a = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, '');

// ---------- passwords (PBKDF2-SHA256) ----------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$100000$${b64(salt)}$${b64(await pbkdf2(password, salt, 100000))}`;
}
async function verifyPassword(password, stored) {
  const [scheme, it, salt, hash] = String(stored).split('$');
  if (scheme !== 'pbkdf2') return false;
  const got = new Uint8Array(await pbkdf2(password, unb64(salt), Number(it)));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

// ---------- schema ----------
let ready = false;
async function addColumns(env, table, cols) {
  const have = new Set((await env.DB.prepare(`PRAGMA table_info(${table})`).all()).results.map((c) => c.name));
  for (const [name, def] of cols) if (!have.has(name)) await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`).run();
}
async function ensureSchema(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_orgs (id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'promoter',
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_api_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '',
      hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_used_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_sessions (token TEXT PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES gl_orgs(id) ON DELETE CASCADE, expires_at TEXT NOT NULL)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_events (id TEXT PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES gl_orgs(id) ON DELETE CASCADE,
      title TEXT NOT NULL, starts_at TEXT NOT NULL DEFAULT '', ends_at TEXT NOT NULL DEFAULT '',
      venue TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', details TEXT NOT NULL DEFAULT '',
      plus_max INTEGER NOT NULL DEFAULT 0, auto_confirm INTEGER NOT NULL DEFAULT 0, open INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_events_org ON gl_events(org_id, created_at)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_guests (id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT NOT NULL REFERENCES gl_events(id) ON DELETE CASCADE,
      name TEXT NOT NULL, email TEXT NOT NULL, plus INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'requested', token TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (event_id, email))`),
    // An organizer's community: everyone who RSVP'd, asked for an invitation or asked to be kept posted.
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT,
      org_id INTEGER NOT NULL REFERENCES gl_orgs(id) ON DELETE CASCADE,
      email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'member',
      consent INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (org_id, email))`),
    // Guest accounts: a password to receive the next invitations here
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_people (id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_psessions (token TEXT PRIMARY KEY,
      person_id INTEGER NOT NULL REFERENCES gl_people(id) ON DELETE CASCADE, expires_at TEXT NOT NULL)`),
    // Emails sent (and failed), used to never send the same invitation twice
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_mail_log (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, email TEXT NOT NULL,
      event_id TEXT, org_id INTEGER, status TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_mail_log_email ON gl_mail_log(email, event_id, kind)'),
    // Email preferences per address: daily, weekly or never; the token signs the unsubscribe link
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_prefs (email TEXT PRIMARY KEY, token TEXT NOT NULL, digest TEXT NOT NULL DEFAULT 'daily',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE TABLE IF NOT EXISTS gl_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
    // Unique links: "you've been invited to register N names on the guestlist", one use each
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_invites (code TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES gl_events(id) ON DELETE CASCADE,
      slots INTEGER NOT NULL DEFAULT 1, label TEXT NOT NULL DEFAULT '', guest_id INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_invites_event ON gl_invites(event_id)'),
    // Push subscriptions (one per device), by email
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_push (endpoint TEXT PRIMARY KEY, email TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_push_email ON gl_push(email)'),
    // Tickets (beta): types per event, orders paid through Stripe Checkout, one QR code per ticket
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_ticket_types (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL REFERENCES gl_events(id) ON DELETE CASCADE,
      name TEXT NOT NULL, price INTEGER NOT NULL, currency TEXT NOT NULL, capacity INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, event_id TEXT NOT NULL, type_id INTEGER NOT NULL,
      qty INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, amount INTEGER NOT NULL, currency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      stripe_session TEXT, paid_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_orders_event ON gl_orders(event_id, status)'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_orders_session ON gl_orders(stripe_session)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, order_id INTEGER NOT NULL, event_id TEXT NOT NULL,
      type_id INTEGER NOT NULL, holder TEXT NOT NULL DEFAULT '', checked_in_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_tickets_order ON gl_tickets(order_id)'),
    // Referral links (rsvp.fm/<handle>/<event>?ref=<code>): who brought visits, RSVPs and ticket sales
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_refs (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL REFERENCES gl_events(id) ON DELETE CASCADE,
      code TEXT NOT NULL, label TEXT NOT NULL, visits INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (event_id, code))`),
    // Page visits per event, per day (the visitor's day) and per country; the host's own visits are not counted
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_views (event_id TEXT NOT NULL, day TEXT NOT NULL, country TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (event_id, day, country))`),
    // Wrong door codes (rsvp.fm/scan), to slow down guessing
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_door_fails (ip TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now')))`),
    // Magic links (forgotten password): one use, one hour
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_resets (token TEXT PRIMARY KEY, kind TEXT NOT NULL, account_id INTEGER NOT NULL, email TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0, expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    // News hosts post on their page, for their community; comments only when the host allows them. No likes, no counts.
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, org_id INTEGER NOT NULL REFERENCES gl_orgs(id) ON DELETE CASCADE,
      text TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '', comments INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_posts_org ON gl_posts(org_id, id)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL REFERENCES gl_posts(id) ON DELETE CASCADE,
      person_id INTEGER, org_id INTEGER, name TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_comments_post ON gl_comments(post_id, id)'),
    // Updates organizers post on an event page (optionally emailed to the guests)
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_updates (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL REFERENCES gl_events(id) ON DELETE CASCADE,
      text TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '', guests_only INTEGER NOT NULL DEFAULT 0, emailed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS gl_updates_event ON gl_updates(event_id)'),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gl_images (id TEXT PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES gl_orgs(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')))`)
  ]);
  await addColumns(env, 'gl_orgs', [
    ['handle', 'TEXT'], ['bio', "TEXT NOT NULL DEFAULT ''"], ['logo', "TEXT NOT NULL DEFAULT ''"],
    ['theme', "TEXT NOT NULL DEFAULT 'creme'"], ['visibility', "TEXT NOT NULL DEFAULT 'public'"], ['join_mode', "TEXT NOT NULL DEFAULT 'open'"], ['invite_token', 'TEXT'],
    ['custom_theme', "TEXT NOT NULL DEFAULT ''"], ['v1_user_id', 'INTEGER'],
    ['beta', 'INTEGER NOT NULL DEFAULT 0'], ['beta_req', "TEXT NOT NULL DEFAULT ''"], ['beta_req_at', "TEXT NOT NULL DEFAULT ''"], ['beta_token', "TEXT NOT NULL DEFAULT ''"]
  ]);
  await addColumns(env, 'gl_guests', [['consent', 'INTEGER NOT NULL DEFAULT 0'], ['names', "TEXT NOT NULL DEFAULT ''"], ['invite_code', 'TEXT'], ['msg_at', "TEXT NOT NULL DEFAULT ''"], ['via', 'INTEGER'], ['ref', "TEXT NOT NULL DEFAULT ''"], ['emails', "TEXT NOT NULL DEFAULT ''"], ['pass_sent', "TEXT NOT NULL DEFAULT ''"]]);
  await addColumns(env, 'gl_tickets', [['email', "TEXT NOT NULL DEFAULT ''"], ['guest_id', 'INTEGER']]);
  await addColumns(env, 'gl_orders', [['ref', "TEXT NOT NULL DEFAULT ''"], ['optin', 'INTEGER NOT NULL DEFAULT 0']]);
  await addColumns(env, 'gl_events', [['listed', 'INTEGER NOT NULL DEFAULT 1'], ['slug', 'TEXT'], ['photos', "TEXT NOT NULL DEFAULT '[]'"],
    ['msg_subject', "TEXT NOT NULL DEFAULT ''"], ['msg_text', "TEXT NOT NULL DEFAULT ''"], ['msg_at', "TEXT NOT NULL DEFAULT ''"], ['msg_auto', 'INTEGER NOT NULL DEFAULT 0'], ['msg_photo', "TEXT NOT NULL DEFAULT ''"], ['guest_invites', 'INTEGER NOT NULL DEFAULT 1'], ['tix_releases', 'INTEGER NOT NULL DEFAULT 0'], ['meta_title', "TEXT NOT NULL DEFAULT ''"], ['door_code', "TEXT NOT NULL DEFAULT ''"], ['show_left', 'INTEGER NOT NULL DEFAULT 1']]);
  await addColumns(env, 'gl_ticket_types', [['sale_ends', "TEXT NOT NULL DEFAULT ''"], ['access_code', "TEXT NOT NULL DEFAULT ''"]]);
  await addColumns(env, 'gl_events', [['alias', "TEXT NOT NULL DEFAULT ''"]]);
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS gl_orgs_handle ON gl_orgs(handle)').run();
  // guests who RSVP'd before communities existed join their organizer's community (no email consent)
  if (!(await env.DB.prepare('SELECT 1 FROM gl_contacts LIMIT 1').first())) {
    await env.DB.prepare(`INSERT OR IGNORE INTO gl_contacts (org_id, email, name, status, consent, source)
      SELECT e.org_id, g.email, g.name, 'member', 0, 'rsvp · ' || substr(e.title, 1, 60) FROM gl_guests g JOIN gl_events e ON e.id = g.event_id`).run();
  }
  // give older accounts a handle and an invitation link
  const missing = (await env.DB.prepare('SELECT id, name FROM gl_orgs WHERE handle IS NULL OR invite_token IS NULL').all()).results;
  for (const o of missing) {
    await env.DB.prepare('UPDATE gl_orgs SET handle = COALESCE(handle, ?), invite_token = COALESCE(invite_token, ?) WHERE id = ?')
      .bind(await freeHandle(env, o.name), code(12), o.id).run();
  }
  // accounts, events and lists of the first rsvp.fm, once
  await migrateV1(env, { freeHandle, code, token, reserved: RESERVED, handleRe: HANDLE_RE });
  // every event gets a readable address: rsvp.fm/<handle>/<slug>
  const noSlug = (await env.DB.prepare('SELECT id, org_id, title FROM gl_events WHERE slug IS NULL').all()).results;
  for (const e of noSlug) await env.DB.prepare('UPDATE gl_events SET slug = ? WHERE id = ?').bind(await freeSlug(env, e.org_id, e.title, e.id), e.id).run();
  await env.DB.prepare("UPDATE OR IGNORE gl_events SET slug = rtrim(slug, '-') WHERE slug LIKE '%-'").run();
  await env.DB.prepare('CREATE UNIQUE INDEX IF NOT EXISTS gl_events_slug ON gl_events(org_id, slug)').run();
  try { await seedOnce(env); } catch (e) { console.error('seed', e); }
  ready = true;
}
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;
async function freeSlug(env, orgId, title, selfId) {
  let base = slugify(title) || 'event';
  let s = base;
  for (let i = 2; await env.DB.prepare('SELECT 1 FROM gl_events WHERE org_id = ? AND slug = ? AND id != ?').bind(orgId, s, selfId || '').first(); i++) s = base + '-' + i;
  return s;
}
// the slug the organizer typed, or one made from the title
async function eventSlug(env, orgId, b, title, selfId) {
  const want = str(b.slug, 60).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  if (!want) return freeSlug(env, orgId, title, selfId);
  if (!SLUG_RE.test(want)) fail(400, 'The link uses lowercase letters, digits and dashes.');
  if (await env.DB.prepare('SELECT 1 FROM gl_events WHERE org_id = ? AND slug = ? AND id != ?').bind(orgId, want, selfId || '').first()) fail(409, 'You already use this link for another event.');
  return want;
}
async function freeHandle(env, name) {
  let base = slugify(name);
  if (base.length < 2 || RESERVED.has(base)) base = 'page';
  let h = base;
  for (let i = 2; await env.DB.prepare('SELECT 1 FROM gl_orgs WHERE handle = ?').bind(h).first(); i++) h = base + '-' + i;
  return h;
}

// ---------- sessions ----------
function cookie(request, name) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
const makeCookie = (name, t, url, maxAge) => `${name}=${t}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === 'https:' ? '; Secure' : ''}`;
const sha256 = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
// An assistant (WhatsApp agent…) acts for a host with an API token: Authorization: Bearer rsvp_…
async function tokenOrg(request, env) {
  const m = /^Bearer\s+(rsvp_[A-Za-z0-9]{20,})$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  const row = await env.DB.prepare('SELECT o.*, t.id AS api_token_id FROM gl_api_tokens t JOIN gl_orgs o ON o.id = t.org_id WHERE t.hash = ?').bind(await sha256(m[1])).first();
  if (!row) fail(401, 'This API token is not valid (revoked?).');
  await env.DB.prepare(`UPDATE gl_api_tokens SET last_used_at = datetime('now') WHERE id = ?`).bind(row.api_token_id).run();
  return { ...row, _api: true };
}
// What a token may do: read events, guests and sales; send invitations and messages; adjust a ticket's stock or sale. Never refunds, payments, account or tokens.
const API_ALLOWED = [
  ['GET', /^\/api\/session$/], ['GET', /^\/api\/events$/], ['GET', /^\/api\/events\/[a-z0-9]+$/],
  ['GET', /^\/api\/events\/[a-z0-9]+\/tickets(\/recap)?$/], ['GET', /^\/api\/events\/[a-z0-9]+\/views$/], ['GET', /^\/api\/events\/[a-z0-9]+\/report$/],
  ['POST', /^\/api\/events\/[a-z0-9]+\/invite$/], ['POST', /^\/api\/events\/[a-z0-9]+\/message$/],
  ['PATCH', /^\/api\/events\/[a-z0-9]+\/tickets\/\d+$/]
];
async function currentOrg(request, env) {
  if (request.headers.get('authorization')) return tokenOrg(request, env);
  const t = cookie(request, 'gsid');
  if (!t) return null;
  return env.DB.prepare(`SELECT o.* FROM gl_sessions s JOIN gl_orgs o ON o.id = s.org_id WHERE s.token = ? AND s.expires_at > datetime('now')`).bind(t).first();
}
async function currentPerson(request, env) {
  const t = cookie(request, 'psid');
  if (!t) return null;
  return env.DB.prepare(`SELECT p.* FROM gl_psessions s JOIN gl_people p ON p.id = s.person_id WHERE s.token = ? AND s.expires_at > datetime('now')`).bind(t).first();
}
// Several organizer accounts can be signed in on one device: gsids keeps them all, gsid is the one in use.
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
function orgTokens(request) {
  const list = (cookie(request, 'gsids') || '').split('.').filter((t) => TOKEN_RE.test(t));
  const cur = cookie(request, 'gsid');
  if (cur && TOKEN_RE.test(cur) && !list.includes(cur)) list.push(cur);
  return list.slice(-8);
}
const tokensCookie = (list, url) => makeCookie('gsids', list.join('.'), url, list.length ? SESSION_DAYS * 86400 : 0);
async function startSession(env, orgId, url, request) {
  const t = token();
  await env.DB.prepare(`INSERT INTO gl_sessions (token, org_id, expires_at) VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`).bind(t, orgId).run();
  const prev = request ? orgTokens(request) : [];
  // the same organizer logging in again replaces their older session in the list
  const same = prev.length ? (await env.DB.prepare(`SELECT token FROM gl_sessions WHERE org_id = ? AND token IN (${prev.map(() => '?').join(',')})`).bind(orgId, ...prev).all()).results.map((r) => r.token) : [];
  const list = prev.filter((x) => !same.includes(x)).concat(t);
  return [makeCookie('gsid', t, url, SESSION_DAYS * 86400), tokensCookie(list, url)];
}
async function startPersonSession(env, personId, url) {
  const t = token();
  await env.DB.prepare(`INSERT INTO gl_psessions (token, person_id, expires_at) VALUES (?, ?, datetime('now', '+365 days'))`).bind(t, personId).run();
  return makeCookie('psid', t, url, 365 * 86400);
}

// ---------- shapes ----------
const orgShape = (o) => ({
  name: o.name, kind: o.kind, email: o.email, handle: o.handle, bio: o.bio || '', logo: o.logo || '',
  theme: themeOf(o.theme, customOf(o)), custom: customOf(o), visibility: o.visibility || 'public', join: o.join_mode === 'approval' ? 'approval' : 'open', beta: isBeta(o), beta_requested: !!o.beta_req_at, invite_token: o.invite_token
});
const publicOrg = (o) => ({ name: o.name, kind: o.kind, handle: o.handle, bio: o.bio || '', logo: o.logo || '', theme: themeOf(o.theme, customOf(o)), custom: customOf(o), visibility: o.visibility || 'public', join: o.join_mode === 'approval' ? 'approval' : 'open' });
const personShape = (p) => ({ name: p.name, email: p.email });

function eventFields(b) {
  const title = str(b.title, 120);
  if (!title) fail(400, 'Give the event a name.');
  const starts = str(b.starts_at, 16);
  if (starts && !DT_RE.test(starts)) fail(400, 'Pick a valid date and time.');
  const ends = str(b.ends_at, 16);
  if (ends && !DT_RE.test(ends)) fail(400, 'Pick a valid end time.');
  if (ends && !starts) fail(400, 'Add a start before the end.');
  if (ends && ends <= starts) fail(400, 'The end must be after the start.');
  return {
    title, starts_at: starts, ends_at: ends,
    venue: str(b.venue, 120), city: str(b.city, 80),
    details: (typeof b.details === 'string' ? b.details : '').replace(/\r\n/g, '\n').trim().slice(0, 4000),
    plus_max: Math.max(0, Math.min(3, Math.round(Number(b.plus_max) || 0))),
    auto_confirm: b.auto_confirm ? 1 : 0,
    open: b.open === false || b.open === 0 || b.open === '0' ? 0 : 1,
    listed: b.listed === false || b.listed === 0 || b.listed === '0' ? 0 : 1,
    guest_invites: b.guest_invites === false || b.guest_invites === 0 || b.guest_invites === '0' ? 0 : 1,
    // The title in link previews and the browser tab, when it should differ from the one on the page
    meta_title: str(b.meta_title, 120),
    // The code door staff type on rsvp.fm/scan to check tickets for this event, without an account
    door_code: str(b.door_code, 40).toLowerCase().replace(/[^a-z0-9-]/g, '')
  };
}
const eventShape = (e) => ({
  id: e.id, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, venue: e.venue, city: e.city, details: e.details,
  slug: e.slug || '', photos: photosOf(e), plus_max: e.plus_max, auto_confirm: !!e.auto_confirm, open: !!e.open, listed: e.listed == null ? true : !!e.listed, guest_invites: e.guest_invites == null ? true : !!e.guest_invites, meta_title: e.meta_title || '', door_code: e.door_code || '', created_at: e.created_at
});
const updateShape = (u) => ({ id: u.id, text: u.text, photo: u.photo || '', guests_only: !!u.guests_only, emailed: !!u.emailed, created_at: u.created_at });
const msgShape = (e) => ({ subject: e.msg_subject || '', text: e.msg_text || '', at: e.msg_at || '', auto: !!e.msg_auto });
// A guest's share code (?via=…): who brought whom. Not secret: it only says who shared the link.
const guestRef = (g) => (g && g.id ? Number(g.id).toString(36) : '');
const guestShape = (g) => ({ id: g.id, name: g.name, email: g.email, plus: g.plus, names: namesOf(g), invite_code: g.invite_code || '', status: g.status, consent: !!g.consent, via: g.via || null, ref: guestRef(g), source_ref: g.ref || '', created_at: g.created_at, updated_at: g.updated_at });
// Event photos: a JSON list of /api/img/<id>, the first one is the cover
const photosOf = (e) => { try { const a = JSON.parse(e.photos || '[]'); return Array.isArray(a) ? a.filter((x) => /^\/api\/img\/[a-z0-9]+$/.test(x)) : []; } catch { return []; } };
// Keep only photos this organizer uploaded, at most 12
async function ownPhotos(env, org, raw) {
  let list = raw;
  if (typeof list === 'string') { try { list = JSON.parse(list); } catch { list = []; } }
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const u of list.slice(0, 12)) {
    const m = /^\/api\/img\/([a-z0-9]+)$/.exec(String(u));
    if (m && !out.includes(u) && await env.DB.prepare('SELECT 1 FROM gl_images WHERE id = ? AND org_id = ?').bind(m[1], org.id).first()) out.push(u);
  }
  return out;
}
async function dropPhotos(env, org, urls) {
  for (const u of urls) await env.DB.prepare('DELETE FROM gl_images WHERE id = ? AND org_id = ?').bind(String(u).split('/').pop(), org.id).run();
}
// Extra names registered through a unique link (one per line)
const namesOf = (g) => String(g.names || '').split('\n').map((x) => x.trim()).filter(Boolean);
const UPCOMING = `(e.starts_at = '' OR e.starts_at >= strftime('%Y-%m-%dT%H:%M', 'now', '-1 day'))`;

// "You're on the list": by email and on their devices
async function notifyConfirmed(env, event, org, guest) {
  await mailConfirmed(env, { event, org, guest });
  await followUp(env, event, org, guest);
  const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(event.starts_at || '');
  await pushTo(env, guest.email, { title: "You're on the list", body: event.title + (m ? ` · ${+m[2]}/${+m[1]} ${m[3]}` : ''), url: (event.slug && org.handle ? '/' + org.handle + '/' + event.slug : '/' + event.id) + '?t=' + encodeURIComponent(guest.token), tag: 'confirm-' + event.id });
}

// The organizer's last message, sent on its own to whoever is confirmed after it went out
async function followUp(env, event, org, guest) {
  if (!event.msg_auto || !event.msg_text || !event.msg_at || !guest || !guest.id || !guest.email) return;
  const g = await env.DB.prepare('SELECT * FROM gl_guests WHERE id = ?').bind(guest.id).first();
  if (!g || g.status !== 'confirmed' || g.msg_at === event.msg_at) return;
  const r = await env.DB.prepare(`UPDATE gl_guests SET msg_at = ? WHERE id = ? AND msg_at != ?`).bind(event.msg_at, g.id, event.msg_at).run();
  if (!r.meta.changes) return;
  if ((await memberOf(env, event.org_id, g.email)) === 'left') return;
  await mailMessage(env, { event, org, guest: g, subject: event.msg_subject, text: event.msg_text, photo: event.msg_photo || '' });
  await pushTo(env, g.email, { title: event.msg_subject, body: event.msg_text.slice(0, 140), url: (event.slug && org.handle ? '/' + org.handle + '/' + event.slug : '/' + event.id) + '?t=' + encodeURIComponent(g.token), tag: 'msg-' + event.id });
}

async function ownEvent(env, org, id) {
  const e = await env.DB.prepare('SELECT * FROM gl_events WHERE id = ?').bind(String(id)).first();
  if (!e || e.org_id !== org.id) fail(404, 'That event does not exist.');
  return e;
}
// Add someone to an organizer's community. A member stays a member; consent only goes up unless they say no.
// A host can ask to confirm everyone who joins (join_mode 'approval'): joining then makes a request, except through the host's own invitation links (invited).
async function upsertContact(env, orgId, { email, name, status, consent, source, note, invited, rejoin }) {
  if (status === 'member' && !invited) {
    const o = await env.DB.prepare('SELECT join_mode FROM gl_orgs WHERE id = ?').bind(orgId).first();
    if (o && o.join_mode === 'approval') status = 'requested';
  }
  const prev = await env.DB.prepare('SELECT * FROM gl_contacts WHERE org_id = ? AND email = ?').bind(orgId, email).first();
  if (!prev) {
    await env.DB.prepare('INSERT INTO gl_contacts (org_id, email, name, status, consent, source, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(orgId, email, name || '', status, consent ? 1 : 0, source || '', note || '').run();
    return status;
  }
  // Someone who left the community stays out (an RSVP does not bring them back), unless they join again themselves
  if (prev.status === 'left' && !rejoin) return 'left';
  const next = prev.status === 'member' ? 'member' : status === 'member' ? 'member' : prev.status === 'declined' && status === 'requested' ? 'declined' : status;
  await env.DB.prepare(`UPDATE gl_contacts SET name = COALESCE(NULLIF(?, ''), name), status = ?, consent = ?, note = CASE WHEN ? != '' THEN ? ELSE note END, updated_at = datetime('now') WHERE id = ?`)
    .bind(name || '', next, consent === undefined ? prev.consent : consent ? 1 : 0, note || '', note || '', prev.id).run();
  return next;
}
// News: posts with their comments, for one viewer (a person, or the host)
async function postsWith(env, posts, { person, org }) {
  if (!posts.length) return [];
  const ids = posts.map((p) => p.id);
  const cs = (await env.DB.prepare(`SELECT * FROM gl_comments WHERE post_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).bind(...ids).all()).results;
  return posts.map((p) => ({
    id: p.id, text: p.text, photo: p.photo || '', comments_on: !!p.comments, created_at: p.created_at,
    host: p.org_handle ? { name: p.org_name, handle: p.org_handle, logo: p.org_logo || '' } : undefined,
    is_host: !!org && org.id === p.org_id,
    comments: cs.filter((c) => c.post_id === p.id).map((c) => ({
      id: c.id, name: c.name, text: c.text, created_at: c.created_at, by_host: !!c.org_id,
      can_delete: (!!org && (org.id === p.org_id || org.id === c.org_id)) || (!!person && person.id === c.person_id)
    }))
  }));
}
async function memberOf(env, orgId, email) {
  if (!email) return null;
  const c = await env.DB.prepare('SELECT status FROM gl_contacts WHERE org_id = ? AND email = ?').bind(orgId, email).first();
  return c ? c.status : null;
}

// ---------- API ----------
// ---------- tickets (beta, Astradanza only): Stripe Checkout (Apple Pay, cards), QR codes, door check-in ----------
const TIX_CURRENCIES = ['mxn', 'eur', 'usd', 'gbp'];
const tixBeta = isBeta;
const money = (cents, cur) => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur.toUpperCase() }).format(cents / 100); } catch { return (cents / 100).toFixed(2) + ' ' + cur.toUpperCase(); }
};
const stripeMode = (env) => (env.STRIPE_SECRET_KEY ? (/_live_/.test(env.STRIPE_SECRET_KEY) ? 'live' : 'test') : '');
// Stripe's API takes form-encoded bodies; nested objects as a[b][c]=v
function formEncode(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') formEncode(v, key, out);
    else out.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(v)));
  }
  return out.join('&');
}
async function stripe(env, method, path, params) {
  if (!env.STRIPE_SECRET_KEY) fail(503, 'Payments are not connected yet.');
  const r = await fetch((env.STRIPE_API_BASE || 'https://api.stripe.com') + '/v1' + path, {
    method, headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'content-type': 'application/x-www-form-urlencoded', 'stripe-version': '2024-06-20' },
    body: method === 'GET' ? undefined : formEncode(params || {})
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('stripe', path, r.status, JSON.stringify(j.error || j)); fail(502, (j.error && j.error.message) || 'Payment service error.'); }
  return j;
}
// A referral code sent with an RSVP or an order, kept only if the event has it
const REF_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
async function refOf(env, eventId, code) {
  const c = String(code || '').toLowerCase();
  if (!REF_RE.test(c)) return '';
  return (await env.DB.prepare('SELECT 1 FROM gl_refs WHERE event_id = ? AND code = ?').bind(eventId, c).first()) ? c : '';
}
async function metaGet(env, key) { const r = await env.DB.prepare('SELECT value FROM gl_meta WHERE key = ?').bind(key).first(); return r ? r.value : ''; }
async function metaSet(env, key, value) { await env.DB.prepare('INSERT INTO gl_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, value).run(); }
const tixCode = () => code(10).toUpperCase();
// sale_ends: an ISO time (UTC) after which this ticket is no longer sold, '' for none
const typeShape = (t, sold) => ({ id: t.id, name: t.name, price: t.price, currency: t.currency, capacity: t.capacity, active: !!t.active, sold: sold || 0,
  left: t.capacity ? Math.max(0, t.capacity - (sold || 0)) : null, label: money(t.price, t.currency),
  sale_ends: t.sale_ends || '', ended: !!t.sale_ends && Date.parse(t.sale_ends) <= Date.now(), special: !!t.access_code, access_code: t.access_code || '' });
// Sold = paid tickets, plus orders still being paid (30 minutes) so the last tickets are not sold twice
async function soldByType(env, eventId) {
  const rows = (await env.DB.prepare(`SELECT type_id, SUM(qty) AS n FROM gl_orders WHERE event_id = ? AND (status = 'paid' OR (status = 'pending' AND created_at > datetime('now', '-35 minutes'))) GROUP BY type_id`).bind(eventId).all()).results;
  const m = {}; rows.forEach((r) => { m[r.type_id] = r.n; }); return m;
}
// key: the word of a secret link (rsvp.fm/<handle>/<event>/<key>); tickets with an access code only show with it (all = the host's view)
async function eventTickets(env, e, key, all) {
  const types = (await env.DB.prepare('SELECT * FROM gl_ticket_types WHERE event_id = ? ORDER BY id').bind(e.id).all()).results
    .filter((t) => all || !t.access_code || t.access_code === String(key || '').toLowerCase());
  if (!types.length) return [];
  const sold = await soldByType(env, e.id);
  const list = types.map((t) => typeShape(t, sold[t.id]));
  const open = list.filter((t) => !t.special);
  // Releases (first release, second, third…): one on sale at a time, the next opens when the one before sells out or is stopped
  if (e.tix_releases) {
    const cur = open.find((t) => t.active && t.left !== 0 && !t.ended);
    let seen = false;
    open.forEach((t) => { t.release = t === cur ? 'current' : seen ? 'next' : 'past'; if (t === cur) seen = true; });
  }
  // The host can hide how many tickets are left (sold out still shows)
  if (!all && Number(e.show_left) === 0) list.forEach((t) => { if (t.left) t.left = null; });
  return list;
}
// Paid: make the tickets (once), put the buyer on the guestlist, email the QR link
async function fulfillOrder(env, order, later) {
  const r = await env.DB.prepare(`UPDATE gl_orders SET status = 'paid', paid_at = datetime('now') WHERE id = ? AND status = 'pending'`).bind(order.id).run();
  if (!r.meta.changes) return false;
  const e = await env.DB.prepare('SELECT * FROM gl_events WHERE id = ?').bind(order.event_id).first();
  const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE id = ?').bind(e.org_id).first();
  const t = await env.DB.prepare('SELECT * FROM gl_ticket_types WHERE id = ?').bind(order.type_id).first();
  const stmts = [];
  for (let i = 0; i < order.qty; i++) stmts.push(env.DB.prepare('INSERT INTO gl_tickets (code, order_id, event_id, type_id, holder) VALUES (?, ?, ?, ?, ?)').bind(tixCode(), order.id, e.id, order.type_id, order.name));
  await env.DB.batch(stmts);
  const prev = await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND email = ?').bind(e.id, order.email).first();
  if (prev) await env.DB.prepare(`UPDATE gl_guests SET status = 'confirmed', plus = MAX(plus, ?), updated_at = datetime('now') WHERE id = ?`).bind(Math.min(order.qty - 1, 9), prev.id).run();
  else await env.DB.prepare(`INSERT INTO gl_guests (event_id, name, email, plus, status, token, ref) VALUES (?, ?, ?, ?, 'confirmed', ?, ?)`).bind(e.id, order.name, order.email, Math.min(order.qty - 1, 9), token(), order.ref || '').run();
  // Ticket holders join the host's community (no marketing email without their consent; someone who left stays out)
  await upsertContact(env, e.org_id, { email: order.email, name: order.name, status: 'member', consent: order.optin ? true : undefined, source: 'tickets · ' + String(e.title).slice(0, 60), invited: true }).catch(() => {});
  const p = mailTickets(env, { event: e, org: o, order, count: order.qty, typeName: t ? t.name : 'Ticket', amount: money(order.amount, order.currency) })
    .then(() => mailAdmin(env, `Ticket sale: ${order.qty} × ${t ? t.name : 'ticket'} · ${e.title}`, `${order.name} (${order.email}) bought ${order.qty} × ${t ? t.name : 'ticket'} for ${e.title}: ${money(order.amount, order.currency)}.`));
  if (later) await later(p); else await p;
  return true;
}
async function verifyStripeSignature(secret, payload, header) {
  const parts = Object.fromEntries(String(header || '').split(',').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.trim(), v.trim()]));
  const sigs = String(header || '').split(',').filter((x) => x.trim().startsWith('v1=')).map((x) => x.trim().slice(3));
  if (!parts.t || !sigs.length || Math.abs(Date.now() / 1000 - Number(parts.t)) > 600) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(parts.t + '.' + payload)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => s.length === hex.length && [...s].reduce((a, c, i) => a | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}
const orderShape = (o) => ({ id: o.id, name: o.name, email: o.email, qty: o.qty, amount: money(o.amount, o.currency), status: o.status, type_id: o.type_id, created_at: o.created_at, paid_at: o.paid_at });

// At the door: a scanned code (or the URL inside the QR), checked in once
async function checkIn(env, e, code) {
  const c = String(code || '').trim().replace(/^.*\/(t|pass)\//, '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
  const tk = c ? await env.DB.prepare('SELECT k.*, t.name AS type FROM gl_tickets k LEFT JOIN gl_ticket_types t ON t.id = k.type_id WHERE k.code = ?').bind(c).first() : null;
  if (!tk) return { result: 'unknown', message: 'Unknown code.' };
  if (tk.event_id !== e.id) return { result: 'other', message: 'This ticket is for another event.' };
  if (tk.checked_in_at) return { result: 'used', message: 'Already scanned', holder: tk.holder, type: tk.type || 'Guestlist', at: tk.checked_in_at };
  await env.DB.prepare(`UPDATE gl_tickets SET checked_in_at = datetime('now') WHERE id = ? AND checked_in_at IS NULL`).bind(tk.id).run();
  return { result: 'ok', message: 'Welcome', holder: tk.holder, type: tk.type || 'Guestlist' };
}
const doorStats = async (env, e) => env.DB.prepare('SELECT COUNT(*) AS total, SUM(checked_in_at IS NOT NULL) AS inside FROM gl_tickets WHERE event_id = ?').bind(e.id).first();
// rsvp.fm/scan: door staff, no account, a code per event (newest event with that code)
async function doorEvent(env, request, code) {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM gl_door_fails WHERE ip = ? AND at > datetime('now', '-10 minutes')`).bind(ip).first();
  if (n >= 15) fail(429, 'Too many wrong codes. Wait 10 minutes.');
  const c = String(code || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  const e = c ? await env.DB.prepare(`SELECT * FROM gl_events WHERE door_code = ? ORDER BY starts_at DESC LIMIT 1`).bind(c).first() : null;
  if (!e) { await env.DB.prepare('INSERT INTO gl_door_fails (ip) VALUES (?)').bind(ip).run(); fail(404, 'Wrong door code.'); }
  return e;
}

async function ticketsApi({ request, env, url, method, path, seg, org, person, later }) {
  if (path === '/api/door' && method === 'POST') {
    const e = await doorEvent(env, request, (await body(request)).door);
    const st = await doorStats(env, e);
    return json({ event: { title: e.title, starts_at: e.starts_at, venue: e.venue, city: e.city }, total: st.total || 0, inside: st.inside || 0 });
  }
  if (path === '/api/door/checkin' && method === 'POST') {
    const b = await body(request);
    const e = await doorEvent(env, request, b.door);
    const r = await checkIn(env, e, b.code);
    const st = await doorStats(env, e);
    return json({ ...r, total: st.total || 0, inside: st.inside || 0 });
  }
  // Stripe tells us a payment went through
  if (path === '/api/stripe/webhook' && method === 'POST') {
    const payload = await request.text();
    const secret = env.STRIPE_WEBHOOK_SECRET || await metaGet(env, 'stripe_wh_secret_' + stripeMode(env));
    if (!secret || !(await verifyStripeSignature(secret, payload, request.headers.get('stripe-signature')))) return json({ error: 'bad signature' }, 400);
    const ev = JSON.parse(payload);
    if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') {
      const s = ev.data.object;
      const o = await env.DB.prepare('SELECT * FROM gl_orders WHERE stripe_session = ?').bind(s.id).first();
      if (o && s.payment_status === 'paid') await fulfillOrder(env, o, later);
    }
    if (ev.type === 'checkout.session.expired') await env.DB.prepare(`UPDATE gl_orders SET status = 'expired' WHERE stripe_session = ? AND status = 'pending'`).bind(ev.data.object.id).run();
    return json({ received: true });
  }
  // One guest's QR code (sent the day of the event to guests of an invitation link)
  if (seg[0] === 'pass' && seg[1] && method === 'GET') {
    const k = await env.DB.prepare('SELECT * FROM gl_tickets WHERE code = ?').bind(String(seg[1]).toUpperCase()).first();
    if (!k) fail(404, 'This QR code does not exist.');
    const e = await env.DB.prepare('SELECT e.*, g.name AS org_name, g.handle AS org_handle FROM gl_events e JOIN gl_orgs g ON g.id = e.org_id WHERE e.id = ?').bind(k.event_id).first();
    return json({ pass: { code: k.code, holder: k.holder, checked_in_at: k.checked_in_at }, event: { ...eventShape(e), auto_confirm: undefined, host: { name: e.org_name, handle: e.org_handle } } });
  }
  // The buyer's tickets (the link in their email and the page they land on after paying)
  if (seg[0] === 'orders' && seg[1] && method === 'GET') {
    let o = await env.DB.prepare('SELECT * FROM gl_orders WHERE token = ?').bind(seg[1]).first();
    if (!o) fail(404, 'These tickets do not exist.');
    if (o.status === 'pending' && o.stripe_session && env.STRIPE_SECRET_KEY) {
      // Back from Stripe before the webhook: ask Stripe directly
      const s = await stripe(env, 'GET', '/checkout/sessions/' + encodeURIComponent(o.stripe_session));
      if (s.payment_status === 'paid') { await fulfillOrder(env, o, later); o = await env.DB.prepare('SELECT * FROM gl_orders WHERE id = ?').bind(o.id).first(); }
    }
    const e = await env.DB.prepare('SELECT e.*, g.name AS org_name, g.handle AS org_handle FROM gl_events e JOIN gl_orgs g ON g.id = e.org_id WHERE e.id = ?').bind(o.event_id).first();
    const t = await env.DB.prepare('SELECT * FROM gl_ticket_types WHERE id = ?').bind(o.type_id).first();
    const tickets = (await env.DB.prepare('SELECT code, holder, checked_in_at FROM gl_tickets WHERE order_id = ? ORDER BY id').bind(o.id).all()).results;
    return json({ order: { ...orderShape(o), email: undefined, type: t ? t.name : 'Ticket' }, event: { ...eventShape(e), auto_confirm: undefined, host: { name: e.org_name, handle: e.org_handle } }, tickets });
  }
  // Checkout: one ticket type, a quantity; Stripe's page takes Apple Pay, Google Pay and cards
  if (seg[0] === 'p' && seg[1] && seg[2] === 'checkout' && method === 'POST') {
    const e = await env.DB.prepare('SELECT e.*, o.handle AS org_handle, o.name AS org_name, o.beta AS org_beta FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id WHERE e.id = ?').bind(seg[1]).first();
    if (!e || !isBeta({ handle: e.org_handle, beta: e.org_beta })) fail(404, 'That event does not exist.');
    const b = await body(request);
    const name = str(b.name, 80), email = str(b.email, 160).toLowerCase(), qty = Math.max(1, Math.min(10, parseInt(b.qty, 10) || 1));
    if (!name) fail(400, 'Enter your name.');
    if (!EMAIL_RE.test(email)) fail(400, 'Enter a valid email address: your tickets go there.');
    const t = await env.DB.prepare('SELECT * FROM gl_ticket_types WHERE id = ? AND event_id = ? AND active = 1').bind(Number(b.type_id), e.id).first();
    if (!t || (t.access_code && t.access_code !== String(b.k || '').toLowerCase())) fail(404, 'This ticket is not on sale.');
    if (t.sale_ends && Date.parse(t.sale_ends) <= Date.now()) fail(409, 'Sales for this ticket have ended.');
    // Releases: any release not sold out or closed can be bought (the current one is only the default)
    if (e.tix_releases && !t.access_code) { const me = (await eventTickets(env, e)).find((x) => x.id === t.id); if (!me || me.release === 'past') fail(409, 'This ticket is sold out. Reload the page.'); }
    if (t.capacity) { const sold = (await soldByType(env, e.id))[t.id] || 0; if (sold + qty > t.capacity) fail(409, t.capacity - sold > 0 ? `Only ${t.capacity - sold} left.` : 'Sold out.'); }
    const tk = token();
    const o = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency, status, ref, optin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?) RETURNING *`)
      .bind(tk, e.id, t.id, qty, name, email, t.price * qty, t.currency, await refOf(env, e.id, b.ref), b.optin ? 1 : 0).first();
    const evUrl = url.origin + (e.slug ? `/${e.org_handle}/${e.slug}` : `/${e.id}`);
    const s = await stripe(env, 'POST', '/checkout/sessions', {
      mode: 'payment', customer_email: email, client_reference_id: String(o.id),
      success_url: `${url.origin}/tickets/${tk}`, cancel_url: evUrl,
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      line_items: { 0: { quantity: qty, price_data: { currency: t.currency, unit_amount: t.price, product_data: { name: `${e.title} · ${t.name}` } } } },
      payment_intent_data: { description: `${e.title} · ${t.name} × ${qty}`, metadata: { order: String(o.id), event: e.id } },
      metadata: { order: String(o.id), event: e.id }
    });
    await env.DB.prepare('UPDATE gl_orders SET stripe_session = ? WHERE id = ?').bind(s.id, o.id).run();
    return json({ url: s.url });
  }
  if (seg[0] !== 'events' || !seg[1] || !['tickets', 'orders', 'checkin', 'invite'].includes(seg[2])) {
    if (path === '/api/tix/status' && method === 'GET') {
      if (!tixBeta(org)) fail(404, 'Not found.');
      return json({ connected: !!env.STRIPE_SECRET_KEY, mode: stripeMode(env), webhook: !!(env.STRIPE_WEBHOOK_SECRET || await metaGet(env, 'stripe_wh_secret_' + stripeMode(env))) });
    }
    // Create the Stripe webhook for this site (once per mode); its secret stays in the database
    if (path === '/api/tix/connect' && method === 'POST') {
      if (!tixBeta(org)) fail(404, 'Not found.');
      const mode = stripeMode(env);
      if (!mode) fail(503, 'Add the Stripe secret key to the Worker first.');
      if (!(await metaGet(env, 'stripe_wh_secret_' + mode))) {
        const w = await stripe(env, 'POST', '/webhook_endpoints', { url: `${url.origin}/api/stripe/webhook`, enabled_events: { 0: 'checkout.session.completed', 1: 'checkout.session.async_payment_succeeded', 2: 'checkout.session.expired' }, description: 'rsvp.fm tickets' });
        await metaSet(env, 'stripe_wh_secret_' + mode, w.secret);
        await metaSet(env, 'stripe_wh_id_' + mode, w.id);
      }
      return json({ connected: true, mode, webhook: true });
    }
    return null;
  }
  // --- host side (beta) ---
  if (!org) fail(401, 'Log in first.');
  // The door scanner works for every host (QR codes of invitation links); the rest is the tickets beta
  if (!tixBeta(org) && seg[2] !== 'checkin') fail(404, 'Not found.');
  const e = await ownEvent(env, org, seg[1]);
  if (seg[2] === 'tickets' && !seg[3] && method === 'GET') {
    const orders = (await env.DB.prepare(`SELECT * FROM gl_orders WHERE event_id = ? AND status = 'paid' ORDER BY id DESC`).bind(e.id).all()).results;
    const { n, inn } = await env.DB.prepare('SELECT COUNT(*) AS n, SUM(checked_in_at IS NOT NULL) AS inn FROM gl_tickets WHERE event_id = ?').bind(e.id).first();
    const totals = {}; orders.forEach((o) => { totals[o.currency] = (totals[o.currency] || 0) + o.amount; });
    return json({ releases: !!e.tix_releases, show_left: Number(e.show_left) !== 0, types: await eventTickets(env, e, '', true), orders: orders.map(orderShape), tickets: n || 0, checked_in: inn || 0,
      revenue: Object.entries(totals).map(([c, v]) => money(v, c)).join(' + '), stripe: { connected: !!env.STRIPE_SECRET_KEY, mode: stripeMode(env) } });
  }
  // Free invitations from the host: a hidden 0-price ticket type, QR codes by email (from <handle>@rsvp.fm)
  if (seg[2] === 'invite' && method === 'POST') {
    const b = await body(request);
    const email = str(b.email, 160).toLowerCase(), name = str(b.name, 80), qty = Math.max(1, Math.min(10, parseInt(b.qty, 10) || 1));
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'A valid email is needed.');
    if (!name) fail(400, 'A name is needed.');
    let t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = ? AND access_code = 'host-free'").bind(e.id).first();
    if (!t) t = await env.DB.prepare("INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity, active, access_code) VALUES (?, 'Guest (free)', 0, 'mxn', 0, 0, 'host-free') RETURNING *").bind(e.id).first();
    const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency, ref) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?) RETURNING *`)
      .bind(token(), e.id, t.id, qty, name, email, t.currency, '').first();
    await fulfillOrder(env, order);
    return json({ ok: true, order: orderShape(order), sent_to: email, qty });
  }
  // Recap by category: tickets sold, revenue and scans per ticket type (paid orders only)
  if (seg[2] === 'tickets' && seg[3] === 'recap' && method === 'GET') {
    const types = await eventTickets(env, e, '', true);
    const money1 = (await env.DB.prepare(`SELECT type_id, COUNT(*) AS orders, SUM(qty) AS sold, SUM(amount) AS amount FROM gl_orders WHERE event_id = ? AND status = 'paid' GROUP BY type_id`).bind(e.id).all()).results;
    const scans = (await env.DB.prepare('SELECT type_id, COUNT(*) AS n, SUM(checked_in_at IS NOT NULL) AS inn FROM gl_tickets WHERE event_id = ? GROUP BY type_id').bind(e.id).all()).results;
    const refunded = (await env.DB.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(qty), 0) AS qty, COALESCE(SUM(amount), 0) AS amount, MAX(currency) AS currency FROM gl_orders WHERE event_id = ? AND status IN ('refunded', 'cancelled')`).bind(e.id).first());
    const rows = types.map((t) => {
      const m = money1.find((x) => x.type_id === t.id) || {}, k = scans.find((x) => x.type_id === t.id) || {};
      return { id: t.id, name: t.name, price: t.label, currency: t.currency, special: t.special, active: t.active, capacity: t.capacity || 0,
        orders: m.orders || 0, sold: m.sold || 0, amount: m.amount || 0, revenue: money(m.amount || 0, t.currency), scanned: k.inn || 0, release: t.release || '' };
    });
    const totals = {}; rows.forEach((r) => { totals[r.currency] = (totals[r.currency] || 0) + r.amount; });
    return json({ event: { id: e.id, title: e.title, starts_at: e.starts_at }, rows,
      total: { amounts: totals, sold: rows.reduce((a, r) => a + r.sold, 0), orders: rows.reduce((a, r) => a + r.orders, 0), scanned: rows.reduce((a, r) => a + r.scanned, 0), revenue: Object.entries(totals).map(([c, v]) => money(v, c)).join(' + ') || '0' },
      refunded: { orders: refunded.orders || 0, qty: refunded.qty || 0, amount: refunded.orders ? money(refunded.amount, refunded.currency || 'mxn') : '' } });
  }
  // Refund (paid by Stripe) or cancel (free) one order: the money goes back to the card, its QR codes stop working
  if (seg[2] === 'orders' && seg[3] && seg[4] === 'refund' && method === 'POST') {
    const o = await env.DB.prepare(`SELECT * FROM gl_orders WHERE id = ? AND event_id = ?`).bind(Number(seg[3]), e.id).first();
    if (!o) fail(404, 'That order is gone.');
    if (o.status !== 'paid') fail(409, 'This order is not a paid order (' + o.status + ').');
    let refund = null;
    if (o.amount > 0) {
      if (!o.stripe_session) fail(409, 'No Stripe payment found for this order.');
      const sess = await stripe(env, 'GET', '/checkout/sessions/' + encodeURIComponent(o.stripe_session));
      if (!sess.payment_intent) fail(409, 'No Stripe payment found for this order.');
      refund = await stripe(env, 'POST', '/refunds', { payment_intent: sess.payment_intent, reason: 'requested_by_customer', metadata: { order: String(o.id), event: e.id } });
    }
    const status = o.amount > 0 ? 'refunded' : 'cancelled';
    const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM gl_tickets WHERE order_id = ? AND checked_in_at IS NOT NULL').bind(o.id).first();
    await env.DB.batch([
      env.DB.prepare('UPDATE gl_orders SET status = ? WHERE id = ?').bind(status, o.id),
      env.DB.prepare('DELETE FROM gl_tickets WHERE order_id = ?').bind(o.id)
    ]);
    await later(mailAdmin(env, `${status === 'refunded' ? 'Refund' : 'Cancelled'}: ${o.qty} ticket${o.qty > 1 ? 's' : ''} · ${e.title}`,
      `${o.name} (${o.email}): ${o.qty} ticket${o.qty > 1 ? 's' : ''}, ${money(o.amount, o.currency)}${status === 'refunded' ? ' refunded to the card' : ' (free) cancelled'}. Their QR codes no longer work.`));
    return json({ ok: true, status, amount: money(o.amount, o.currency), refund: refund ? refund.status : null, used: used.n || 0 });
  }
  if (seg[2] === 'tickets' && seg[3] === 'showleft' && method === 'PATCH') {
    const b = await body(request);
    await env.DB.prepare('UPDATE gl_events SET show_left = ? WHERE id = ?').bind(b.on ? 1 : 0, e.id).run();
    return json({ ok: true });
  }
  if (seg[2] === 'tickets' && seg[3] === 'releases' && method === 'PATCH') {
    const b = await body(request);
    await env.DB.prepare('UPDATE gl_events SET tix_releases = ? WHERE id = ?').bind(b.on ? 1 : 0, e.id).run();
    return json({ ok: true });
  }
  if (seg[2] === 'tickets' && !seg[3] && method === 'POST') {
    const b = await body(request);
    const name = str(b.name, 60) || 'Ticket';
    const price = Math.round(Number(String(b.price || '').replace(',', '.')) * 100);
    const currency = TIX_CURRENCIES.includes(String(b.currency).toLowerCase()) ? String(b.currency).toLowerCase() : 'mxn';
    if (!Number.isFinite(price) || price < 1000 && currency === 'mxn' || price < 50) fail(400, currency === 'mxn' ? 'Set a price of at least 10 MXN.' : 'Set a price of at least 0.50.');
    const capacity = Math.max(0, Math.min(100000, parseInt(b.capacity, 10) || 0));
    const access = String(b.access_code || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
    const t = await env.DB.prepare('INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity, access_code) VALUES (?, ?, ?, ?, ?, ?) RETURNING *').bind(e.id, name, price, currency, capacity, access).first();
    return json({ type: typeShape(t, 0) });
  }
  if (seg[2] === 'tickets' && seg[3]) {
    const t = await env.DB.prepare('SELECT * FROM gl_ticket_types WHERE id = ? AND event_id = ?').bind(Number(seg[3]), e.id).first();
    if (!t) fail(404, 'That ticket type is gone.');
    if (method === 'PATCH') {
      const b = await body(request);
      if ('capacity' in b) await env.DB.prepare('UPDATE gl_ticket_types SET capacity = ? WHERE id = ?').bind(Math.max(0, Math.min(100000, parseInt(b.capacity, 10) || 0)), t.id).run();
      if ('active' in b) await env.DB.prepare('UPDATE gl_ticket_types SET active = ? WHERE id = ?').bind(b.active ? 1 : 0, t.id).run();
      if ('sale_ends' in b) { const d = b.sale_ends ? new Date(b.sale_ends) : null; await env.DB.prepare('UPDATE gl_ticket_types SET sale_ends = ? WHERE id = ?').bind(d && !isNaN(d) ? d.toISOString() : '', t.id).run(); }
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      if (await env.DB.prepare(`SELECT 1 FROM gl_orders WHERE type_id = ? AND status = 'paid' LIMIT 1`).bind(t.id).first()) fail(409, 'Tickets of this type were sold: stop the sale instead.');
      await env.DB.prepare('DELETE FROM gl_ticket_types WHERE id = ?').bind(t.id).run();
      return json({ ok: true });
    }
  }
  // At the door: a scanned code (or the URL inside the QR), checked in once
  if (seg[2] === 'checkin' && method === 'POST') return json(await checkIn(env, e, (await body(request)).code));
  fail(404, 'Not found.');
}

// One-off: events Daniel asked for while the site had no other way in. Each runs once (gl_meta), never again even if the event is deleted.
// Hacienda Astradanza · La Ventilla, Sat 13 March 2027 (save the date): flyer, 3 releases in MXN, tickets left hidden
async function createLaVentilla(env) {
  const steps = [];
  try {
    const o = await env.DB.prepare("SELECT * FROM gl_orgs WHERE handle = 'astradanza'").first();
    if (!o) return { error: 'no astradanza account' };
    const id = 'astradanza130327';
    const has = await env.DB.prepare('SELECT id, slug, org_id FROM gl_events WHERE id = ?').bind(id).first();
    if (has) return { exists: true, event: has };
    // an older event that already has the address /laventilla keeps a dated one
    const old = await env.DB.prepare("SELECT id, starts_at FROM gl_events WHERE org_id = ? AND (slug = 'laventilla' OR alias = 'laventilla')").bind(o.id).first();
    if (old) { await env.DB.prepare("UPDATE gl_events SET slug = ?, alias = CASE WHEN alias = 'laventilla' THEN '' ELSE alias END WHERE id = ?").bind('laventilla-' + (String(old.starts_at || '').slice(0, 4) || old.id), old.id).run(); steps.push('moved older ' + old.id); }
    let photos = '[]';
    try {
      const r = await env.ASSETS.fetch(new Request('https://rsvp.fm/gl/flyers/laventilla-2027-v2.jpg'));
      steps.push('flyer ' + r.status);
      if (r.ok) { const img = code(16); await env.DB.prepare('INSERT INTO gl_images (id, org_id, mime, data) VALUES (?, ?, ?, ?)').bind(img, o.id, 'image/jpeg', new Uint8Array(await r.arrayBuffer())).run(); photos = JSON.stringify(['/api/img/' + img]); }
    } catch (e) { steps.push('flyer error ' + e.message); }
    await env.DB.prepare(`INSERT INTO gl_events (id, org_id, title, starts_at, ends_at, venue, city, details, plus_max, auto_confirm, open, listed, slug, photos, guest_invites, meta_title, tix_releases, show_left)
      VALUES (?, ?, 'Hacienda Astradanza', '2027-03-13T14:00', '', 'La Ventilla', 'San Luis Potosí, Mexico', ?, 0, 1, 1, 1, 'laventilla', ?, 0, 'March 13th - Hacienda Astradanza - La Ventilla, San Luis Potosí', 1, 0)`)
      .bind(id, o.id, 'The Wizards are back in La Ventilla for an extra long Astradanza... more information to come soon, save the date!', photos).run();
    steps.push('event');
    for (const [name, price] of [['First Release', 60000], ['Second Release', 80000], ['Third Release', 100000]])
      await env.DB.prepare("INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity) VALUES (?, ?, ?, 'mxn', 0)").bind(id, name, price).run();
    steps.push('tickets');
    return { created: true, id, steps };
  } catch (e) { return { error: String(e && e.stack || e), steps }; }
}

async function seedOnce(env) {
  if (!(await metaGet(env, 'seed_phantas_miami_boat_msg'))) {
    await metaSet(env, 'seed_phantas_miami_boat_msg', new Date().toISOString());
    // Dec 3: message to every RSVP of Phantasmagoria Miami (also sent to anyone who RSVPs afterwards)
    try {
      const evs = (await env.DB.prepare(`SELECT e.* FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id
        WHERE (e.title LIKE '%hantasmagoria%' OR o.handle LIKE '%phantas%' OR o.name LIKE '%hantasmagoria%') AND (e.title LIKE '%iami%' OR e.city LIKE '%iami%' OR e.venue LIKE '%iami%')
        AND e.starts_at >= '2026-12-01' AND e.starts_at < '2026-12-06'`).all()).results;
      if (evs.length !== 1) {
        await mailAdmin(env, 'Phantasmagoria Miami message NOT sent', `Found ${evs.length} matching events: ` + evs.map((x) => x.id + ' ' + x.title + ' ' + x.starts_at).join(' | '));
      } else {
        const e = evs[0];
        const org = await env.DB.prepare('SELECT * FROM gl_orgs WHERE id = ?').bind(e.org_id).first();
        const subject = 'Today: our boat ride · gathering from 6:00 PM';
        const text = `Dear Community,

We are happy to see you today, December 3rd, for our boat ride!

Please note: travel time to the boat can be longer due to heavy traffic.

Gathering from 6:00 PM
Exuma - Island Garden Marina
password at the gate : Phantasmagoria
We leave at 7:00 PM sharp — no excuses

We will be back in the city around 2:00 AM or after.

See you there, with love.
Phantasmagoria`;
        const guests = (await env.DB.prepare(`SELECT * FROM gl_guests WHERE event_id = ? AND status != 'declined' AND email NOT IN (SELECT email FROM gl_contacts WHERE org_id = ? AND status = 'left')`).bind(e.id, e.org_id).all()).results;
        const at = new Date().toISOString();
        await env.DB.prepare('UPDATE gl_events SET msg_subject = ?, msg_text = ?, msg_at = ?, msg_auto = 1 WHERE id = ?').bind(subject, text, at, e.id).run();
        if (guests.length) await env.DB.batch(guests.map((g) => env.DB.prepare('UPDATE gl_guests SET msg_at = ? WHERE id = ?').bind(at, g.id)));
        let sent = 0;
        for (const g of guests) {
          try { await mailMessage(env, { event: e, org, guest: g, subject, text }); sent++; } catch {}
          await pushTo(env, g.email, { title: subject, body: text.slice(0, 140), url: (e.slug ? '/' + org.handle + '/' + e.slug : '/' + e.id) + '?t=' + encodeURIComponent(g.token), tag: 'msg-' + e.id }).catch(() => {});
        }
        await mailAdmin(env, `Phantasmagoria Miami: message sent to ${sent} guests`, `Event ${e.id} · ${e.title}. Sent ${sent} of ${guests.length} (all RSVPs except declined). New RSVPs today get it automatically. From ${org.handle}@rsvp.fm.`);
      }
    } catch (err) { await mailAdmin(env, 'Phantasmagoria Miami message failed', String(err && err.stack || err)).catch(() => {}); }
  }
  if (!(await metaGet(env, 'seed_laventilla_flyer_v2'))) {
    await metaSet(env, 'seed_laventilla_flyer_v2', new Date().toISOString());
    // La Ventilla: the flyer with the right year (2027)
    try {
      const e = await env.DB.prepare("SELECT * FROM gl_events WHERE id = 'astradanza130327'").first();
      const r = e ? await env.ASSETS.fetch(new Request('https://rsvp.fm/gl/flyers/laventilla-2027-v2.jpg')) : null;
      if (e && r && r.ok) {
        const img = code(16);
        await env.DB.prepare('INSERT INTO gl_images (id, org_id, mime, data) VALUES (?, ?, ?, ?)').bind(img, e.org_id, 'image/jpeg', new Uint8Array(await r.arrayBuffer())).run();
        const old = photosOf(e);
        await env.DB.prepare('UPDATE gl_events SET photos = ? WHERE id = ?').bind(JSON.stringify(['/api/img/' + img].concat(old.slice(1))), e.id).run();
        if (old[0]) await env.DB.prepare('DELETE FROM gl_images WHERE id = ?').bind(String(old[0]).split('/').pop()).run();
      }
    } catch (err) { await mailAdmin(env, 'La Ventilla flyer update failed', String(err && err.stack || err)).catch(() => {}); }
  }
  if (!(await metaGet(env, 'seed_buyers_to_community'))) {
    await metaSet(env, 'seed_buyers_to_community', new Date().toISOString());
    // Everyone who already holds tickets joins the host's community (same rule as new orders)
    const rows = (await env.DB.prepare(`SELECT o.email, MAX(o.name) AS name, e.org_id, MAX(e.title) AS title FROM gl_orders o JOIN gl_events e ON e.id = o.event_id WHERE o.status = 'paid' GROUP BY o.email, e.org_id`).all()).results;
    for (const r of rows) await upsertContact(env, r.org_id, { email: String(r.email).toLowerCase(), name: r.name, status: 'member', source: 'tickets · ' + String(r.title).slice(0, 60), invited: true }).catch(() => {});
  }
  if (!(await metaGet(env, 'seed_laventilla_2027c'))) {
    await metaSet(env, 'seed_laventilla_2027c', new Date().toISOString());
    const r = await createLaVentilla(env);
    if (r.error) await mailAdmin(env, 'Seed La Ventilla failed', r.error).catch(() => {});
  }
  if (!(await metaGet(env, 'seed_split_demo_astradanza'))) {
    await metaSet(env, 'seed_split_demo_astradanza', new Date().toISOString());
    // Revenue Splitter simulation: a link-only test event for Astradanza with a ready demo pool
    const o = await env.DB.prepare("SELECT * FROM gl_orgs WHERE handle = 'astradanza'").first();
    if (o) await seedSplitDemo(env, o);
  }
  if (!(await metaGet(env, 'seed_recap_beach2811_mail'))) {
    await metaSet(env, 'seed_recap_beach2811_mail', new Date().toISOString());
    // One-off: email the Nov 28 sales recap to the rsvp.fm admin (daniel@astradanza.com)
    const e = await env.DB.prepare("SELECT * FROM gl_events WHERE id = 'beach2811'").first();
    if (e) {
      const rows = (await env.DB.prepare(`SELECT t.id, t.name, t.price, t.currency, t.capacity, t.access_code,
          (SELECT COALESCE(SUM(qty),0) FROM gl_orders o WHERE o.type_id = t.id AND o.status = 'paid') AS sold,
          (SELECT COALESCE(SUM(amount),0) FROM gl_orders o WHERE o.type_id = t.id AND o.status = 'paid') AS amount,
          (SELECT COUNT(*) FROM gl_orders o WHERE o.type_id = t.id AND o.status = 'paid') AS orders,
          (SELECT COUNT(*) FROM gl_tickets k WHERE k.type_id = t.id AND k.checked_in_at IS NOT NULL) AS scanned
        FROM gl_ticket_types t WHERE t.event_id = 'beach2811' ORDER BY t.id`).all()).results;
      const ref = await env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(qty),0) AS q, COALESCE(SUM(amount),0) AS a FROM gl_orders WHERE event_id = 'beach2811' AND status IN ('refunded','cancelled')`).first();
      const guests = await env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(1 + plus),0) AS people FROM gl_guests WHERE event_id = 'beach2811' AND status = 'confirmed'`).first().catch(() => null);
      const gross = rows.reduce((x, r) => x + r.amount, 0), fees = Math.round(gross * 0.1), iva = Math.round(gross * 16 / 116);
      const m = (v) => money(v, 'mxn');
      const lines = rows.filter((r) => r.sold || r.orders).map((r) => `• ${r.name} (${money(r.price, r.currency)}): ${r.sold}${r.capacity ? ' / ' + r.capacity : ''} tickets, ${r.orders} orders, ${m(r.amount)}, ${r.scanned} scanned`);
      const text = [
        `Sales recap · ${e.title}`, '',
        `Tickets: ${rows.reduce((x, r) => x + r.sold, 0)} (paid ${rows.filter((r) => r.price > 0).reduce((x, r) => x + r.sold, 0)}, free invitations ${rows.filter((r) => !r.price).reduce((x, r) => x + r.sold, 0)})`,
        `Scanned at the door: ${rows.reduce((x, r) => x + r.scanned, 0)}`, '',
        'By category:', ...lines, '',
        `Total revenue (VAT included): ${m(gross)}`,
        `− Commission & payment fees (10%): ${m(fees)}`,
        `− Mexican VAT (IVA 16%, included in prices): ${m(iva)}`,
        `= Net: ${m(gross - fees - iva)}`, '',
        ref && ref.n ? `Refunded or cancelled (not counted): ${ref.n} orders, ${ref.q} tickets, ${m(ref.a)}` : 'No refunds.',
        guests ? `Guestlist (RSVP): ${guests.n} confirmed, ${guests.people} people` : '',
        '', 'Estimate: VAT = total × 16/116; fees = 10% of the total. Actual Stripe fees are in your Stripe dashboard.'
      ].filter((x) => x !== null).join('\n');
      await mailAdmin(env, `Recap · ${e.title}`, text);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_jorgecorral'))) {
    await metaSet(env, 'seed_beach_invite_jorgecorral', new Date().toISOString());
    // Nov 28: 1 free ticket for jorgecorral92@icloud.com, QR code by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 1, 'Jorge Corral', 'jorgecorral92@icloud.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_adam_shaffer'))) {
    await metaSet(env, 'seed_beach_invite_adam_shaffer', new Date().toISOString());
    // Nov 28: 4 free invitations for Adam Shaffer, QR codes by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 4, 'Adam Shaffer', 'adamshaffer@me.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_holzverduzco'))) {
    await metaSet(env, 'seed_beach_invite_holzverduzco', new Date().toISOString());
    // Nov 28: 1 free ticket for holzverduzco@gmail.com, QR code by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 1, 'Holz Verduzco', 'holzverduzco@gmail.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_jestrada'))) {
    await metaSet(env, 'seed_beach_invite_jestrada', new Date().toISOString());
    // Nov 28: 4 free tickets for jestrada@sirbaja.com, QR codes by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 4, 'J. Estrada', 'jestrada@sirbaja.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_ricardo_inigo_jorge'))) {
    await metaSet(env, 'seed_beach_invite_ricardo_inigo_jorge', new Date().toISOString());
    // Nov 28: one free invitation each, QR code by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) for (const [name, email] of [['Ricardo Bernal', 'ricardo.bernal.e@gmail.com'], ['Iñigo del Villar', 'ivz1810@gmail.com'], ['Jorge Chaves', 'lanrebphoto@gmail.com']]) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 1, ?, ?, 0, 'mxn') RETURNING *`).bind(token(), t.id, name, email).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_magicmax'))) {
    await metaSet(env, 'seed_beach_invite_magicmax', new Date().toISOString());
    // Nov 28: 2 free tickets for magicmax144@proton.me, QR codes by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 2, 'Max', 'magicmax144@proton.me', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_micha'))) {
    await metaSet(env, 'seed_beach_invite_micha', new Date().toISOString());
    // Nov 28: 1 free invitation for Micha Capozzi, QR code by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 1, 'Micha Capozzi', 'michacapozzi@yahoo.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_brittany_sarah'))) {
    await metaSet(env, 'seed_beach_invite_brittany_sarah', new Date().toISOString());
    // Nov 28: one free invitation each, QR code by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) for (const [name, email] of [['Brittany Richards', 'brittanyrichards073@gmail.com'], ['Sarah Siemens', 'sarah.siemens@alumni.usc.edu']]) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 1, ?, ?, 0, 'mxn') RETURNING *`).bind(token(), t.id, name, email).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invite_jacky'))) {
    await metaSet(env, 'seed_beach_invite_jacky', new Date().toISOString());
    // Nov 28: 3 free invitations for Jacky, QR codes by email from astradanza@rsvp.fm
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 3, 'Jacky', 'jackelynr01@gmail.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_invites_1128'))) {
    await metaSet(env, 'seed_beach_invites_1128', new Date().toISOString());
    // Nov 28: one free invitation each, QR code by email from astradanza@rsvp.fm (hidden 0 MXN type)
    const t = await env.DB.prepare("SELECT * FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'host-free'").first();
    if (t) for (const [name, email] of [['Beatriz Etzold', 'beatriceetzold@gmail.com'], ['Denise Rensen', 'denisarensen@gmail.com'], ['El Pérez Alejandro', 'elperezmusic@gmail.com']]) {
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 1, ?, ?, 0, 'mxn') RETURNING *`).bind(token(), t.id, name, email).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_10_free_daniel'))) {
    await metaSet(env, 'seed_beach_10_free_daniel', new Date().toISOString());
    // Nov 28: 10 free tickets issued by the host, QR codes emailed to daniel@astradanza.com (a hidden 0 MXN type, not on sale)
    if (await env.DB.prepare("SELECT 1 FROM gl_events WHERE id = 'beach2811'").first()) {
      const t = await env.DB.prepare("INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity, active, access_code) VALUES ('beach2811', 'Guest (free)', 0, 'mxn', 10, 0, 'host-free') RETURNING *").first();
      const order = await env.DB.prepare(`INSERT INTO gl_orders (token, event_id, type_id, qty, name, email, amount, currency) VALUES (?, 'beach2811', ?, 10, 'Astradanza Guest', 'daniel@astradanza.com', 0, 'mxn') RETURNING *`).bind(token(), t.id).first();
      await fulfillOrder(env, order);
    }
  }
  if (!(await metaGet(env, 'seed_beach_close_friends'))) {
    await metaSet(env, 'seed_beach_close_friends', new Date().toISOString());
    // Nov 28: a second secret-link ticket, same as Friends & Family, its own link to follow it (rsvp.fm/astradanza/nov28/friends)
    if (await env.DB.prepare("SELECT 1 FROM gl_events WHERE id = 'beach2811'").first() && !(await env.DB.prepare("SELECT 1 FROM gl_ticket_types WHERE event_id = 'beach2811' AND access_code = 'friends'").first()))
      await env.DB.prepare("INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity, access_code) VALUES ('beach2811', 'Close Friends', 20000, 'mxn', 39, 'friends')").run();
  }
  if (!(await metaGet(env, 'seed_beach_prices_300_350_400'))) {
    await metaSet(env, 'seed_beach_prices_300_350_400', new Date().toISOString());
    // Nov 28 releases: 300 / 400 / 500 MXN → 300 / 350 / 400 MXN (Friends & Family unchanged)
    await env.DB.prepare("UPDATE gl_ticket_types SET price = 35000 WHERE event_id = 'beach2811' AND price = 40000 AND COALESCE(access_code, '') = ''").run().catch(() => {});
    await env.DB.prepare("UPDATE gl_ticket_types SET price = 40000 WHERE event_id = 'beach2811' AND price = 50000 AND COALESCE(access_code, '') = ''").run().catch(() => {});
  }
  if (!(await metaGet(env, 'seed_door_astra28'))) {
    await metaSet(env, 'seed_door_astra28', new Date().toISOString());
    await env.DB.prepare("UPDATE gl_events SET door_code = 'astra28' WHERE id = 'beach2811' AND door_code = ''").run().catch(() => {});
  }
  if (!(await metaGet(env, 'seed_beach_family'))) {
    await metaSet(env, 'seed_beach_family', new Date().toISOString());
    if (await env.DB.prepare("SELECT 1 FROM gl_events WHERE id = 'beach2811'").first()) {
      await env.DB.prepare("UPDATE gl_events SET alias = 'nov28' WHERE id = 'beach2811'").run();
      await env.DB.prepare("INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity, access_code) VALUES ('beach2811', 'Friends & Family', 20000, 'mxn', 24, 'family')").run();
    }
  }
  if (await metaGet(env, 'seed_beach_2026_11_28')) return;
  await metaSet(env, 'seed_beach_2026_11_28', new Date().toISOString());
  const o = await env.DB.prepare("SELECT id FROM gl_orgs WHERE handle = 'astradanza'").first();
  if (!o) return;
  const id = 'beach2811';
  await env.DB.prepare(`INSERT OR IGNORE INTO gl_events (id, org_id, title, starts_at, ends_at, venue, city, details, plus_max, auto_confirm, open, listed, slug, photos, guest_invites, tix_releases)
    VALUES (?, ?, 'Astradanza on the Beach', '2026-11-28T14:00', '2026-11-29T02:00', 'Veleros Beach Club', 'San José del Cabo, BCS, Mexico', '', 0, 1, 1, 1, 'astradanza-on-the-beach', '[]', 1, 1)`).bind(id, o.id).run();
  if (await env.DB.prepare('SELECT 1 FROM gl_ticket_types WHERE event_id = ?').bind(id).first()) return;
  await env.DB.batch([['First Release (early birds)', 30000], ['Second Release', 40000], ['Third Release', 50000]]
    .map(([n, p]) => env.DB.prepare("INSERT INTO gl_ticket_types (event_id, name, price, currency, capacity) VALUES (?, ?, ?, 'mxn', 0)").bind(id, n, p)));
}

async function api(request, env, url, ctx) {
  // run work after the response when possible (emails)
  const later = (p) => { if (ctx && ctx.waitUntil) ctx.waitUntil(p.catch((e) => console.error(e))); else return p; };
  const path = url.pathname;
  const method = request.method;
  const seg = path.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  if (method !== 'GET' && method !== 'HEAD') {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) fail(403, 'Cross-site request refused.');
  }
  const org = await currentOrg(request, env);
  if (org && org._api && !API_ALLOWED.some(([m, re]) => m === method && re.test(path))) fail(403, 'Not allowed with an API token: do this in the rsvp.fm back office.');
  const person = org && org._api ? null : await currentPerson(request, env);
  const need = () => { if (!org) fail(401, 'Log in first.'); return org; };

  if (path === '/api/session' && method === 'GET') return json({ org: org ? { ...orgShape(org), splitter: splitterOn(env, org, ADMINS) } : null, person: person ? personShape(person) : null, mail: mailEnabled(env) });
  // Revenue Splitter (simulation, behind a flag)
  const sp = await splitApi({ request, env, url, method, path, seg, org: org && !org._api ? org : null, admins: ADMINS, h: { json, fail, body, str, code } }); if (sp) return sp;
  const tx = await ticketsApi({ request, env, url, method, path, seg, org, person, later }); if (tx) return tx;

  // --- push notifications ---
  if (path === '/api/push/key' && method === 'GET') return json({ key: (await vapidKeys(env)).publicKey });
  if (path === '/api/push/subscribe' && method === 'POST') {
    const b = await body(request);
    const sub = b.subscription || {};
    if (!validSubscription(sub)) fail(400, 'This browser sent an unusable subscription.');
    // whose device: the guest account, or the guest of an RSVP (event + token)
    let email = person ? person.email : '';
    if (!email && b.event && b.t) {
      const g = await env.DB.prepare('SELECT email FROM gl_guests WHERE event_id = ? AND token = ?').bind(String(b.event), String(b.t)).first();
      if (g) email = g.email;
    }
    if (!email) fail(401, 'Log in first.');
    await env.DB.prepare(`INSERT INTO gl_push (endpoint, email, p256dh, auth) VALUES (?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET email = excluded.email, p256dh = excluded.p256dh, auth = excluded.auth`).bind(sub.endpoint, email, sub.keys.p256dh, sub.keys.auth).run();
    await later(pushTo(env, email, { title: 'Notifications on', body: 'New invitations from the pages you joined will show up here.', url: '/me', tag: 'welcome' }));
    return json({ ok: true });
  }
  if (path === '/api/push/unsubscribe' && method === 'POST') {
    const b = await body(request);
    await env.DB.prepare('DELETE FROM gl_push WHERE endpoint = ?').bind(String(b.endpoint || '')).run();
    return json({ ok: true });
  }

  // --- email preferences (link in every invitation email, or the guest's own session) ---
  if (path === '/api/prefs') {
    let email = person ? person.email : '';
    const e = str(url.searchParams.get('e'), 160).toLowerCase(), k = url.searchParams.get('k') || '';
    if (e && k) {
      const p = await env.DB.prepare('SELECT * FROM gl_prefs WHERE email = ? AND token = ?').bind(e, k).first();
      if (!p) fail(403, 'This link is not valid anymore.');
      email = p.email;
    }
    if (!email) fail(401, 'Log in first.');
    const p = await prefsFor(env, email);
    if (method === 'POST') {
      const b = await body(request);
      const digest = ['daily', 'weekly', 'never'].includes(b.digest) ? b.digest : p.digest;
      await env.DB.prepare("UPDATE gl_prefs SET digest = ?, updated_at = datetime('now') WHERE email = ?").bind(digest, email).run();
      return json({ email, digest });
    }
    return json({ email, digest: p.digest });
  }

  // --- organizer accounts ---
  if (path === '/api/signup' && method === 'POST') {
    const b = await body(request);
    const name = str(b.name, 80);
    const email = str(b.email, 160).toLowerCase();
    const password = String(b.password || '');
    if (!name) fail(400, 'Enter the name guests will see.');
    if (!EMAIL_RE.test(email)) fail(400, 'Enter a valid email address.');
    if (password.length < 8) fail(400, 'Use at least 8 characters for your password.');
    if (await env.DB.prepare('SELECT 1 FROM gl_orgs WHERE email = ?').bind(email).first()) fail(409, 'An account already uses this email. Log in instead.');
    const o = await env.DB.prepare('INSERT INTO gl_orgs (email, password_hash, name, kind, handle, invite_token) VALUES (?, ?, ?, ?, ?, ?) RETURNING *')
      .bind(email, await hashPassword(password), name, KINDS.includes(b.kind) ? b.kind : 'promoter', await freeHandle(env, name), code(12)).first();
    await later(mailAdmin(env, `New host: ${o.name} (@${o.handle})`, `${o.name} created a host account on rsvp.fm.\n\nHandle: @${o.handle}\nEmail: ${o.email}\nPage: ${url.origin}/${o.handle}`));
    return json({ org: orgShape(o) }, 201, { 'set-cookie': await startSession(env, o.id, url, request) });
  }
  // One login for everyone: an organizer (email or handle) first, then a guest account.
  if (path === '/api/login' && method === 'POST') {
    const b = await body(request);
    const id = str(b.email || b.login, 160).toLowerCase().replace(/^@/, '');
    const password = String(b.password || '');
    const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE email = ? OR handle = ?').bind(id, id).first();
    if (o && await verifyPassword(password, o.password_hash)) return json({ org: orgShape(o) }, 200, { 'set-cookie': await startSession(env, o.id, url, request) });
    const p = await env.DB.prepare('SELECT * FROM gl_people WHERE email = ?').bind(id).first();
    if (p && await verifyPassword(password, p.password_hash)) return json({ person: personShape(p) }, 200, { 'set-cookie': [await startPersonSession(env, p.id, url), makeCookie('gsid', '', url, 0), tokensCookie(orgTokens(request), url)] });
    fail(401, 'Wrong email or password.');
  }
  // Forgotten password: a handle or an email; a magic link goes to the account's email. Same answer whether or not it exists.
  if (path === '/api/forgot' && method === 'POST') {
    const b = await body(request);
    const id = str(b.login || b.email, 160).toLowerCase().replace(/^@/, '');
    if (!id) fail(400, 'Enter your handle or your email.');
    if (!mailEnabled(env)) fail(503, 'Emails are not available right now.');
    const accounts = [];
    const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE email = ? OR handle = ?').bind(id, id).first();
    if (o) accounts.push({ kind: 'org', id: o.id, email: o.email, name: o.name });
    const p = EMAIL_RE.test(id) ? await env.DB.prepare('SELECT * FROM gl_people WHERE email = ?').bind(id).first() : null;
    if (p) accounts.push({ kind: 'guest', id: p.id, email: p.email, name: p.name });
    for (const a of accounts) {
      const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM gl_resets WHERE email = ? AND created_at > datetime('now', '-15 minutes')`).bind(a.email).first();
      if (n >= 3) continue;
      const t = token();
      await env.DB.prepare(`INSERT INTO gl_resets (token, kind, account_id, email, expires_at) VALUES (?, ?, ?, ?, datetime('now', '+1 hour'))`).bind(t, a.kind, a.id, a.email).run();
      await later(mailReset(env, { to: a.email, name: a.name, kind: a.kind, link: `${url.origin}/reset?k=${encodeURIComponent(t)}` }));
    }
    return json({ ok: true });
  }
  // Opening the magic link logs in, then lets them choose a new password
  if (path === '/api/magic' && method === 'POST') {
    const b = await body(request);
    const t = String(b.k || '');
    const r = TOKEN_RE.test(t) ? await env.DB.prepare(`SELECT * FROM gl_resets WHERE token = ? AND used = 0 AND expires_at > datetime('now')`).bind(t).first() : null;
    if (!r) fail(410, 'This link has expired or was already used. Ask for a new one.');
    await env.DB.prepare('UPDATE gl_resets SET used = 1 WHERE token = ?').bind(t).run();
    if (r.kind === 'org') {
      const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE id = ?').bind(r.account_id).first();
      if (!o) fail(404, 'This account does not exist anymore.');
      return json({ org: orgShape(o), person: person ? personShape(person) : null }, 200, { 'set-cookie': await startSession(env, o.id, url, request) });
    }
    const p = await env.DB.prepare('SELECT * FROM gl_people WHERE id = ?').bind(r.account_id).first();
    if (!p) fail(404, 'This account does not exist anymore.');
    return json({ org: null, person: personShape(p) }, 200, { 'set-cookie': [await startPersonSession(env, p.id, url), makeCookie('gsid', '', url, 0), tokensCookie(orgTokens(request), url)] });
  }
  // A new password for the account in use (the organizer account, or the guest profile)
  if (path === '/api/password' && method === 'POST') {
    const b = await body(request);
    const password = String(b.password || '');
    if (password.length < 8) fail(400, 'Use at least 8 characters.');
    if (b.as === 'guest' ? !person : !org) fail(401, 'Log in first.');
    if (b.as === 'guest') await env.DB.prepare('UPDATE gl_people SET password_hash = ? WHERE id = ?').bind(await hashPassword(password), person.id).run();
    else await env.DB.prepare('UPDATE gl_orgs SET password_hash = ? WHERE id = ?').bind(await hashPassword(password), org.id).run();
    return json({ ok: true });
  }
  // Old personal invite links (rsvp.fm/i/code) lead to the page of whoever sent them
  if (seg[0] === 'invite' && seg[1] && method === 'GET') {
    const r = await env.DB.prepare(`SELECT o.handle FROM users u JOIN gl_orgs o ON o.v1_user_id = u.id WHERE u.invite_link = ?`).bind(String(seg[1]).toLowerCase()).first().catch(() => null);
    return json({ handle: r ? r.handle : null });
  }
  // Log out of the account in use; the other accounts on this device stay signed in
  if (path === '/api/logout' && method === 'POST') {
    const t = cookie(request, 'gsid');
    if (t) await env.DB.prepare('DELETE FROM gl_sessions WHERE token = ?').bind(t).run();
    return json({ ok: true }, 200, { 'set-cookie': [makeCookie('gsid', '', url, 0), tokensCookie(orgTokens(request).filter((x) => x !== t), url)] });
  }
  // Every account signed in on this device: organizer accounts, and the guest profile
  // Admin: every host account as CSV (only for the rsvp.fm team's own account)
  // Beta features: a host asks (a few questions), the rsvp.fm team gets an email and decides by hand
  if (path === '/api/beta/request' && method === 'POST') {
    if (!org) fail(401, 'Log in first.');
    if (isBeta(org)) return json({ org: orgShape(org) });
    const b = await body(request);
    const pick = (v, list) => (list.includes(String(v)) ? String(v) : '');
    const a = {
      events: pick(b.events, BETA_Q.events), guests: pick(b.guests, BETA_Q.guests), sells: pick(b.sells, ['no', 'yes']),
      sells_with: str(b.sells_with, 120), link: str(b.link, 200),
      interests: (Array.isArray(b.interests) ? b.interests : []).map(String).filter((x) => Object.keys(BETA_Q.interests).includes(x))
    };
    if (!a.events || !a.guests || !a.sells) fail(400, 'Answer the first three questions.');
    if (a.link.length < 3) fail(400, 'Add your Instagram or website.');
    const token = code(24);
    const row = await env.DB.prepare(`UPDATE gl_orgs SET beta_req = ?, beta_req_at = datetime('now'), beta_token = ? WHERE id = ? RETURNING *`).bind(JSON.stringify(a), token, org.id).first();
    const base = url.origin;
    const decide = (d) => `${base}/account/beta/decide?o=${org.id}&k=${token}&d=${d}`;
    const link = /^https?:\/\//.test(a.link) ? a.link : /^@?[\w.]+$/.test(a.link) ? 'https://instagram.com/' + a.link.replace(/^@/, '') : a.link;
    const text = [
      `${org.name} (@${org.handle}) asks for the beta features.`, '',
      `Events per year: ${a.events}`,
      `Guests per event: ${a.guests}`,
      `Sells tickets today: ${a.sells === 'yes' ? 'yes' + (a.sells_with ? ', with ' + a.sells_with : '') : 'no, free guestlist'}`,
      `Interested in: ${a.interests.length ? a.interests.map((x) => BETA_Q.interests[x]).join(', ') : '—'}`,
      `Instagram / website: ${link}`, '',
      `Their page: ${base}/${org.handle}`,
      `Account email: ${org.email}`, '',
      `Approve: ${decide('approve')}`,
      `Decline: ${decide('decline')}`, '',
      `Reply to this email to write to them.`
    ].join('\n');
    await later(mailAdmin(env, `Beta request · ${org.name} (@${org.handle})`, text, org.email));
    return json({ org: orgShape(row) });
  }
  if (path === '/api/beta/decide') {
    const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE id = ?').bind(Number(url.searchParams.get('o'))).first();
    const k = url.searchParams.get('k') || '';
    if (!o || !o.beta_token || k.length < 20 || o.beta_token !== k) fail(404, 'This link is not valid anymore.');
    let a = {}; try { a = JSON.parse(o.beta_req || '{}'); } catch {}
    if (method === 'POST') {
      const b = await body(request);
      const ok = b.decision === 'approve';
      await env.DB.prepare('UPDATE gl_orgs SET beta = ? WHERE id = ?').bind(ok ? 1 : -1, o.id).run();
      if (ok && Number(o.beta) !== 1) await later(mailBetaApproved(env, o));
      return json({ beta: ok ? 1 : -1 });
    }
    return json({ name: o.name, handle: o.handle, email: o.email, beta: Number(o.beta) || 0, requested_at: o.beta_req_at, answers: a, interests: BETA_Q.interests });
  }
  // Admin: create (or check) the La Ventilla 2027 event and say what happened
  if (path === '/api/admin/laventilla' && method === 'GET') {
    if (!org || !ADMINS.has(org.handle)) fail(404, 'Not found.');
    return json(await createLaVentilla(env));
  }
  if (path === '/api/admin/hosts.csv' && method === 'GET') {
    if (!org || !ADMINS.has(org.handle)) fail(404, 'Not found.');
    const rows = (await env.DB.prepare(`SELECT o.id, o.name, o.handle, o.email, o.visibility, o.created_at,
      (SELECT COUNT(*) FROM gl_events e WHERE e.org_id = o.id) AS events,
      (SELECT COUNT(*) FROM gl_guests g JOIN gl_events e ON e.id = g.event_id WHERE e.org_id = o.id) AS rsvps,
      (SELECT COALESCE(SUM(1 + g.plus), 0) FROM gl_guests g JOIN gl_events e ON e.id = g.event_id WHERE e.org_id = o.id AND g.status = 'confirmed') AS people_confirmed,
      (SELECT COUNT(*) FROM gl_contacts c WHERE c.org_id = o.id AND c.status = 'member') AS community,
      (SELECT MAX(e.starts_at) FROM gl_events e WHERE e.org_id = o.id) AS last_event
      FROM gl_orgs o ORDER BY o.created_at`).all()).results;
    const cols = ['id', 'name', 'handle', 'email', 'visibility', 'created_at', 'events', 'rsvps', 'people_confirmed', 'community', 'last_event'];
    const cell = (v) => { const t = v == null ? '' : String(v); return /[",\n;]/.test(t) || /^[=+\-@]/.test(t) ? '"' + (/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""') + '"' : t; };
    const csv = '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\r\n') + '\r\n';
    return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="rsvp-fm-hosts-${new Date().toISOString().slice(0, 10)}.csv"`, 'cache-control': 'no-store' } });
  }
  if (path === '/api/accounts' && method === 'GET') {
    const list = orgTokens(request);
    const rows = list.length ? (await env.DB.prepare(`SELECT s.token, o.id, o.name, o.handle, o.logo FROM gl_sessions s JOIN gl_orgs o ON o.id = s.org_id
      WHERE s.expires_at > datetime('now') AND s.token IN (${list.map(() => '?').join(',')})`).bind(...list).all()).results : [];
    const seen = new Set(), accounts = [];
    for (const r of rows) if (!seen.has(r.id)) { seen.add(r.id); accounts.push({ type: 'org', handle: r.handle, name: r.name, logo: r.logo || '', active: !!org && org.id === r.id }); }
    if (person) accounts.push({ type: 'guest', name: person.name, email: person.email, active: !org });
    return json({ accounts });
  }
  if (path === '/api/switch' && method === 'POST') {
    const b = await body(request);
    const list = orgTokens(request);
    if (b.guest) {
      if (!person) fail(400, 'No guest profile on this device.');
      return json({ org: null, person: personShape(person) }, 200, { 'set-cookie': [makeCookie('gsid', '', url, 0), tokensCookie(list, url)] });
    }
    const handle = str(b.handle, 40).toLowerCase();
    const r = list.length ? await env.DB.prepare(`SELECT s.token, o.* FROM gl_sessions s JOIN gl_orgs o ON o.id = s.org_id
      WHERE s.expires_at > datetime('now') AND o.handle = ? AND s.token IN (${list.map(() => '?').join(',')})`).bind(handle, ...list).first() : null;
    if (!r) fail(404, 'That account is not signed in on this device. Log in to it.');
    return json({ org: orgShape(r), person: person ? personShape(person) : null }, 200, { 'set-cookie': [makeCookie('gsid', r.token, url, SESSION_DAYS * 86400), tokensCookie(list, url)] });
  }
  if (path === '/api/me' && method === 'PATCH') {
    need();
    const b = await body(request);
    const name = str(b.name, 80) || org.name;
    const kind = KINDS.includes(b.kind) ? b.kind : org.kind;
    const bio = typeof b.bio === 'string' ? b.bio.replace(/\r\n/g, '\n').trim().slice(0, 600) : org.bio;
    let custom = org.custom_theme || '';
    if (b.custom && typeof b.custom === 'object') {
      const c = { paper: String(b.custom.paper || ''), ink: String(b.custom.ink || ''), accent: String(b.custom.accent || ''), display: String(b.custom.display || ''), text: String(b.custom.text || '') };
      if (!HEX_RE.test(c.paper) || !HEX_RE.test(c.ink) || !HEX_RE.test(c.accent)) fail(400, 'Pick valid colors.');
      if (!FONTS.includes(c.display) || !FONTS.includes(c.text)) fail(400, 'Pick fonts from the list.');
      custom = JSON.stringify(c);
    }
    const theme = b.theme === 'custom' && custom ? 'custom' : THEMES.includes(b.theme) ? b.theme : themeOf(org.theme, customOf(org));
    const visibility = b.visibility === 'private' ? 'private' : b.visibility === 'public' ? 'public' : org.visibility;
    const joinMode = b.join === 'approval' ? 'approval' : b.join === 'open' ? 'open' : org.join_mode || 'open';
    let handle = org.handle;
    if (typeof b.handle === 'string' && b.handle.trim().toLowerCase().replace(/^@/, '') !== org.handle) {
      handle = b.handle.trim().toLowerCase().replace(/^@/, '');
      if (!HANDLE_RE.test(handle)) fail(400, 'Your address uses 2 to 30 lowercase letters, digits, - or _.');
      if (RESERVED.has(handle)) fail(400, 'That address is reserved. Pick another one.');
      if (await env.DB.prepare('SELECT 1 FROM gl_orgs WHERE handle = ? AND id != ?').bind(handle, org.id).first()) fail(409, 'That address is taken.');
      if (await env.DB.prepare('SELECT 1 FROM gl_events WHERE id = ?').bind(handle).first()) fail(409, 'That address is taken.');
    }
    await env.DB.prepare('UPDATE gl_orgs SET name = ?, kind = ?, bio = ?, theme = ?, visibility = ?, join_mode = ?, handle = ?, custom_theme = ? WHERE id = ?')
      .bind(name, kind, bio, theme, visibility, joinMode, handle, custom, org.id).run();
    return json({ org: orgShape({ ...org, name, kind, bio, theme, visibility, join_mode: joinMode, handle, custom_theme: custom }) });
  }
  if (path === '/api/me/logo' && method === 'POST') {
    need();
    const b = await body(request);
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
    if (!m) fail(400, 'Upload a PNG, JPEG or WebP image.');
    const bytes = unb64(m[2]);
    if (bytes.length > 900000) fail(413, 'This image is too large. Try a smaller one.');
    const id = code(16);
    await env.DB.prepare('INSERT INTO gl_images (id, org_id, mime, data) VALUES (?, ?, ?, ?)').bind(id, org.id, m[1], bytes).run();
    if (org.logo) await env.DB.prepare('DELETE FROM gl_images WHERE id = ? AND org_id = ?').bind(org.logo.split('/').pop(), org.id).run();
    const logo = '/api/img/' + id;
    await env.DB.prepare('UPDATE gl_orgs SET logo = ? WHERE id = ?').bind(logo, org.id).run();
    return json({ logo });
  }
  // A photo for an event (resized in the browser)
  if (path === '/api/images' && method === 'POST') {
    need();
    const b = await body(request);
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || ''));
    if (!m) fail(400, 'Upload a PNG, JPEG or WebP image.');
    const bytes = unb64(m[2]);
    if (bytes.length > 950000) fail(413, 'This photo is too large. Try a smaller one.');
    const id = code(16);
    await env.DB.prepare('INSERT INTO gl_images (id, org_id, mime, data) VALUES (?, ?, ?, ?)').bind(id, org.id, m[1], bytes).run();
    return json({ url: '/api/img/' + id }, 201);
  }
  if (path === '/api/me/logo' && method === 'DELETE') {
    need();
    if (org.logo) await env.DB.prepare('DELETE FROM gl_images WHERE id = ? AND org_id = ?').bind(org.logo.split('/').pop(), org.id).run();
    await env.DB.prepare("UPDATE gl_orgs SET logo = '' WHERE id = ?").bind(org.id).run();
    return json({ logo: '' });
  }
  if (path === '/api/me/invite-link' && method === 'POST') {
    need();
    const t = code(12);
    await env.DB.prepare('UPDATE gl_orgs SET invite_token = ? WHERE id = ?').bind(t, org.id).run();
    return json({ invite_token: t });
  }
  if (seg[0] === 'img' && seg[1] && method === 'GET') {
    const img = await env.DB.prepare('SELECT mime, data FROM gl_images WHERE id = ?').bind(seg[1]).first();
    if (!img) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(img.data), { headers: { 'content-type': img.mime, 'cache-control': 'public, max-age=31536000, immutable' } });
  }

  // --- organizer: community ---
  if (path === '/api/community' && method === 'GET') {
    need();
    const rows = (await env.DB.prepare(
      `SELECT c.*, EXISTS(SELECT 1 FROM gl_people p WHERE p.email = c.email) AS has_account FROM gl_contacts c WHERE c.org_id = ?
       ORDER BY CASE c.status WHEN 'requested' THEN 0 ELSE 1 END, c.created_at DESC`
    ).bind(org.id).all()).results;
    return json({ contacts: rows.map((c) => ({ id: c.id, email: c.email, name: c.name, status: c.status, consent: !!c.consent, source: c.source, note: c.note, has_account: !!c.has_account, created_at: c.created_at })) });
  }
  if (seg[0] === 'community' && seg[1] && method === 'PATCH') {
    need();
    const b = await body(request);
    const status = ['member', 'declined', 'requested'].includes(b.status) ? b.status : null;
    if (!status) fail(400, 'Unknown status.');
    const r = await env.DB.prepare(`UPDATE gl_contacts SET status = ?, updated_at = datetime('now') WHERE id = ? AND org_id = ?`).bind(status, Number(seg[1]), org.id).run();
    if (!r.meta.changes) fail(404, 'That person is gone.');
    return json({ status });
  }

  // --- organizer: events ---
  // API tokens (back office only): created once, shown once, stored as a hash
  if (path === '/api/tokens' && method === 'GET') {
    need();
    const rows = (await env.DB.prepare('SELECT id, name, created_at, last_used_at FROM gl_api_tokens WHERE org_id = ? ORDER BY id DESC').bind(org.id).all()).results;
    return json({ tokens: rows });
  }
  if (path === '/api/tokens' && method === 'POST') {
    need();
    const b = await body(request);
    const t = 'rsvp_' + code(32).replace(/[^A-Za-z0-9]/g, 'x');
    const row = await env.DB.prepare('INSERT INTO gl_api_tokens (org_id, name, hash) VALUES (?, ?, ?) RETURNING id, name, created_at').bind(org.id, str(b.name, 60) || 'Assistant', await sha256(t)).first();
    return json({ token: t, info: row });
  }
  if (seg[0] === 'tokens' && seg[1] && method === 'DELETE') {
    need();
    await env.DB.prepare('DELETE FROM gl_api_tokens WHERE id = ? AND org_id = ?').bind(Number(seg[1]), org.id).run();
    return json({ ok: true });
  }
  if (path === '/api/events' && method === 'GET') {
    need();
    const rows = (await env.DB.prepare(
      `SELECT e.*,
         (SELECT COUNT(*) FROM gl_guests g WHERE g.event_id = e.id AND g.status != 'declined') AS requests,
         (SELECT COUNT(*) FROM gl_guests g WHERE g.event_id = e.id AND g.status = 'confirmed') AS confirmed,
         (SELECT COALESCE(SUM(1 + g.plus), 0) FROM gl_guests g WHERE g.event_id = e.id AND g.status != 'declined') AS people
       FROM gl_events e WHERE e.org_id = ?
       ORDER BY CASE WHEN ${UPCOMING} THEN 0 ELSE 1 END, e.starts_at, e.created_at DESC`
    ).bind(org.id).all()).results;
    return json({ events: rows.map((e) => ({ ...eventShape(e), requests: e.requests, confirmed: e.confirmed, people: e.people })) });
  }
  if (path === '/api/events' && method === 'POST') {
    need();
    const b = await body(request);
    const f = eventFields(b);
    // Event id: the host's handle + the date, DDMMYY (astradanza281126); a letter added if taken (…281126b)
    const dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(f.starts_at || '') || /^(\d{4})-(\d{2})-(\d{2})/.exec(new Date().toISOString());
    const base = org.handle.replace(/[^a-z0-9]/g, '').slice(0, 23) + dm[3] + dm[2] + dm[1].slice(2);
    let id = base;
    for (let i = 0; i < 26 && (await env.DB.prepare('SELECT 1 FROM gl_events WHERE id = ?').bind(id).first() || await env.DB.prepare('SELECT 1 FROM gl_orgs WHERE handle = ?').bind(id).first()); i++) id = base + 'bcdefghijklmnopqrstuvwxyza'[i];
    if (await env.DB.prepare('SELECT 1 FROM gl_events WHERE id = ?').bind(id).first()) id = code(8);
    const slug = await eventSlug(env, org.id, b, f.title, id);
    const photos = await ownPhotos(env, org, b.photos);
    await env.DB.prepare(
      `INSERT INTO gl_events (id, org_id, title, starts_at, ends_at, venue, city, details, plus_max, auto_confirm, open, listed, slug, photos, guest_invites, meta_title)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(id, org.id, f.title, f.starts_at, f.ends_at, f.venue, f.city, f.details, f.plus_max, f.auto_confirm, f.open, f.listed, slug, JSON.stringify(photos), f.guest_invites, f.meta_title).run();
    return json({ id, slug }, 201);
  }
  if (seg[0] === 'events' && seg[1]) {
    need();
    const e = await ownEvent(env, org, seg[1]);
    if (seg.length === 2 && method === 'GET') {
      const guests = (await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? ORDER BY created_at, id').bind(e.id).all()).results;
      const invites = (await env.DB.prepare(`SELECT i.*, g.name AS guest_name, g.names AS guest_names FROM gl_invites i LEFT JOIN gl_guests g ON g.id = i.guest_id
        WHERE i.event_id = ? ORDER BY i.created_at DESC`).bind(e.id).all()).results;
      const updates = (await env.DB.prepare('SELECT * FROM gl_updates WHERE event_id = ? ORDER BY id DESC').bind(e.id).all()).results;
      return json({ event: { ...eventShape(e), msg: msgShape(e), updates: updates.map(updateShape) }, guests: guests.map(guestShape),
        invites: invites.map((i) => ({ code: i.code, slots: i.slots, label: i.label, used: !!i.guest_id, guest_name: i.guest_name || '', names: namesOf({ names: i.guest_names }), created_at: i.created_at })) });
    }
    if (seg.length === 2 && method === 'PATCH') {
      const b = await body(request);
      const f = eventFields(b);
      const slug = b.slug === undefined ? e.slug : await eventSlug(env, org.id, b, f.title, e.id);
      const before = photosOf(e);
      const photos = b.photos === undefined ? before : await ownPhotos(env, org, b.photos);
      if (f.door_code && await env.DB.prepare('SELECT 1 FROM gl_events WHERE door_code = ? AND id != ?').bind(f.door_code, e.id).first()) fail(409, 'This door code is taken. Choose another one.');
      await env.DB.prepare(
        `UPDATE gl_events SET title = ?, starts_at = ?, ends_at = ?, venue = ?, city = ?, details = ?, plus_max = ?, auto_confirm = ?, open = ?, listed = ?, slug = ?, photos = ?, guest_invites = ?, meta_title = ?, door_code = ? WHERE id = ?`
      ).bind(f.title, f.starts_at, f.ends_at, f.venue, f.city, f.details, f.plus_max, f.auto_confirm, f.open, f.listed, slug, JSON.stringify(photos), f.guest_invites, f.meta_title, f.door_code, e.id).run();
      await dropPhotos(env, org, before.filter((u) => !photos.includes(u)));
      return json({ id: e.id });
    }
    if (seg.length === 2 && method === 'DELETE') {
      await env.DB.prepare('DELETE FROM gl_events WHERE id = ?').bind(e.id).run();
      await dropPhotos(env, org, photosOf(e));
      return json({ ok: true });
    }
    if (seg[2] === 'open' && method === 'POST') {
      const b = await body(request);
      await env.DB.prepare('UPDATE gl_events SET open = ? WHERE id = ?').bind(b.open ? 1 : 0, e.id).run();
      return json({ open: !!b.open });
    }
    if (seg[2] === 'invites' && !seg[3] && method === 'POST') {
      const b = await body(request);
      const slots = Math.max(1, Math.min(20, Math.round(Number(b.slots) || 1)));
      const c = code(10);
      await env.DB.prepare('INSERT INTO gl_invites (code, event_id, slots, label) VALUES (?, ?, ?, ?)').bind(c, e.id, slots, str(b.label, 80)).run();
      return json({ code: c, slots }, 201);
    }
    if (seg[2] === 'invites' && seg[3] && method === 'DELETE') {
      const r = await env.DB.prepare('DELETE FROM gl_invites WHERE code = ? AND event_id = ? AND guest_id IS NULL').bind(seg[3], e.id).run();
      if (!r.meta.changes) fail(409, 'This link has already been used: remove the guest from the list instead.');
      return json({ ok: true });
    }
    // Updates: posted on the event page; emailed (and pushed) to the guests only when asked
    // Visits: per day and per country
    // Event report: everything that happened, for the page shown once the event is over (sales may go on)
    if (seg[2] === 'report' && method === 'GET') {
      const all = (sql, ...v) => env.DB.prepare(sql).bind(...v).all().then((r) => r.results);
      const types = await all(`SELECT id, name, price, currency, capacity, access_code FROM gl_ticket_types WHERE event_id = ? ORDER BY id`, e.id);
      const orders = await all(`SELECT type_id, qty, amount, currency, ref, COALESCE(paid_at, created_at) AS at FROM gl_orders WHERE event_id = ? AND status = 'paid' ORDER BY at`, e.id);
      const refunded = await env.DB.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(qty), 0) AS qty, COALESCE(SUM(amount), 0) AS amount FROM gl_orders WHERE event_id = ? AND status IN ('refunded', 'cancelled')`).bind(e.id).first();
      const tickets = await all(`SELECT type_id, checked_in_at FROM gl_tickets WHERE event_id = ?`, e.id);
      const guests = await all(`SELECT status, plus, ref, created_at FROM gl_guests WHERE event_id = ?`, e.id);
      const days = await all('SELECT day, SUM(n) AS n FROM gl_views WHERE event_id = ? GROUP BY day ORDER BY day', e.id);
      const countries = await all('SELECT country, SUM(n) AS n FROM gl_views WHERE event_id = ? GROUP BY country ORDER BY n DESC', e.id);
      const refs = await all('SELECT code, label, visits FROM gl_refs WHERE event_id = ? ORDER BY id', e.id);
      const photo = photosOf(e)[0] || '';
      return json({
        event: { id: e.id, title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, venue: e.venue, city: e.city, photo, link: url.origin + '/' + org.handle + '/' + (e.slug || e.id) },
        org: { name: org.name, handle: org.handle },
        types: types.map((t) => ({ id: t.id, name: t.access_code === 'host-free' ? 'Invitations (free)' : t.name, price: t.price, currency: t.currency, label: money(t.price, t.currency), capacity: t.capacity || 0, secret: !!t.access_code && t.access_code !== 'host-free', free: t.access_code === 'host-free' || !t.price })),
        orders: orders.map((o) => [o.at, o.type_id, o.qty, o.amount, o.ref || '']),
        scans: tickets.filter((t) => t.checked_in_at).map((t) => [t.checked_in_at, t.type_id]),
        issued: tickets.reduce((m, t) => { m[t.type_id] = (m[t.type_id] || 0) + 1; return m; }, {}),
        refunded: { orders: refunded.orders || 0, qty: refunded.qty || 0, amount: refunded.orders ? money(refunded.amount, (types[0] || {}).currency || 'mxn') : '' },
        guests: { total: guests.length, confirmed: guests.filter((g) => g.status === 'confirmed').length, people: guests.filter((g) => g.status === 'confirmed').reduce((a, g) => a + 1 + (g.plus || 0), 0), pending: guests.filter((g) => g.status === 'pending').length, declined: guests.filter((g) => g.status === 'declined').length, at: guests.map((g) => g.created_at) },
        views: { total: days.reduce((a, d) => a + d.n, 0), days, countries },
        refs
      });
    }
    if (seg[2] === 'views' && method === 'GET') {
      const days = (await env.DB.prepare('SELECT day, SUM(n) AS n FROM gl_views WHERE event_id = ? GROUP BY day ORDER BY day').bind(e.id).all()).results;
      const countries = (await env.DB.prepare('SELECT country, SUM(n) AS n FROM gl_views WHERE event_id = ? GROUP BY country ORDER BY n DESC').bind(e.id).all()).results;
      return json({ total: days.reduce((a, d) => a + d.n, 0), days, countries });
    }
    // Referral links: create, list with what each one brought, delete
    if (seg[2] === 'refs' && !seg[3] && method === 'GET') {
      const refs = (await env.DB.prepare('SELECT * FROM gl_refs WHERE event_id = ? ORDER BY id').bind(e.id).all()).results;
      const g = (await env.DB.prepare(`SELECT ref, COUNT(*) AS rsvps, SUM(CASE WHEN status = 'confirmed' THEN 1 + plus ELSE 0 END) AS people FROM gl_guests WHERE event_id = ? AND ref != '' GROUP BY ref`).bind(e.id).all()).results;
      const o = (await env.DB.prepare(`SELECT ref, currency, SUM(qty) AS tickets, SUM(amount) AS amount FROM gl_orders WHERE event_id = ? AND status = 'paid' AND ref != '' GROUP BY ref, currency`).bind(e.id).all()).results;
      return json({ refs: refs.map((r) => {
        const gg = g.find((x) => x.ref === r.code) || {}, oo = o.filter((x) => x.ref === r.code);
        return { id: r.id, code: r.code, label: r.label, visits: r.visits, rsvps: gg.rsvps || 0, people: gg.people || 0,
          tickets: oo.reduce((a, x) => a + x.tickets, 0), revenue: oo.map((x) => money(x.amount, x.currency)).join(' + '), created_at: r.created_at };
      }) });
    }
    if (seg[2] === 'refs' && !seg[3] && method === 'POST') {
      const b = await body(request);
      const label = str(b.label, 60);
      if (!label) fail(400, 'Name the link: who or where it goes to.');
      const code = (str(b.code, 40) || slugify(label)).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
      if (!REF_RE.test(code)) fail(400, 'Use letters and numbers for the link.');
      const r = await env.DB.prepare('INSERT OR IGNORE INTO gl_refs (event_id, code, label) VALUES (?, ?, ?) RETURNING *').bind(e.id, code, label).first();
      if (!r) fail(409, 'This link already exists for this event.');
      return json({ ref: { id: r.id, code: r.code, label: r.label, visits: 0, rsvps: 0, people: 0, tickets: 0, revenue: '' } });
    }
    if (seg[2] === 'refs' && seg[3] && method === 'DELETE') {
      await env.DB.prepare('DELETE FROM gl_refs WHERE id = ? AND event_id = ?').bind(Number(seg[3]), e.id).run();
      return json({ ok: true });
    }
    if (seg[2] === 'updates' && !seg[3] && method === 'POST') {
      const b = await body(request);
      const text = (typeof b.text === 'string' ? b.text : '').replace(/\r\n/g, '\n').trim().slice(0, 5000);
      const photo = b.photo ? (await ownPhotos(env, org, [b.photo]))[0] || '' : '';
      if (!text && !photo) fail(400, 'Write something or add a photo.');
      const subject = str(b.subject, 140) || 'Update · ' + e.title;
      if (b.email && !mailEnabled(env)) fail(503, 'Emails are not switched on yet.');
      if (b.test_to) {
        const to = String(b.test_to).trim().toLowerCase();
        if (!EMAIL_RE.test(to)) fail(400, 'That test address does not look right.');
        await mailMessage(env, { event: e, org, guest: { email: to, token: '' }, subject: '[Test] ' + subject, text, photo });
        return json({ test: to });
      }
      const u = await env.DB.prepare('INSERT INTO gl_updates (event_id, text, photo, guests_only, emailed) VALUES (?, ?, ?, ?, ?) RETURNING *')
        .bind(e.id, text, photo, b.guests_only ? 1 : 0, b.email ? 1 : 0).first();
      let sent = 0;
      if (b.email) {
        const guests = (await env.DB.prepare(`SELECT * FROM gl_guests WHERE event_id = ? AND status = 'confirmed' AND email NOT IN (SELECT email FROM gl_contacts WHERE org_id = ? AND status = 'left')`).bind(e.id, e.org_id).all()).results;
        const at = new Date().toISOString();
        await env.DB.prepare('UPDATE gl_events SET msg_subject = ?, msg_text = ?, msg_photo = ?, msg_at = ?, msg_auto = ? WHERE id = ?').bind(subject, text, photo, at, b.auto ? 1 : 0, e.id).run();
        if (guests.length) await env.DB.batch(guests.map((g) => env.DB.prepare('UPDATE gl_guests SET msg_at = ? WHERE id = ?').bind(at, g.id)));
        sent = guests.length;
        await later((async () => {
          for (const g of guests) {
            await mailMessage(env, { event: e, org, guest: g, subject, text, photo });
            await pushTo(env, g.email, { title: subject, body: text.slice(0, 140) || 'New photo', url: (e.slug ? '/' + org.handle + '/' + e.slug : '/' + e.id) + '?t=' + encodeURIComponent(g.token), tag: 'msg-' + e.id });
          }
        })());
      }
      return json({ update: updateShape(u), sent });
    }
    if (seg[2] === 'updates' && seg[3] && method === 'DELETE') {
      const u = await env.DB.prepare('SELECT * FROM gl_updates WHERE id = ? AND event_id = ?').bind(Number(seg[3]), e.id).first();
      if (!u) fail(404, 'That update is gone.');
      await env.DB.prepare('DELETE FROM gl_updates WHERE id = ?').bind(u.id).run();
      if (u.photo && u.photo !== e.msg_photo && !photosOf(e).includes(u.photo)) await dropPhotos(env, org, [u.photo]);
      return json({ ok: true });
    }
    // Email (and push) a message to the guests: confirmed only, or everyone on the list
    if (seg[2] === 'message' && method === 'POST') {
      const b = await body(request);
      const subject = str(b.subject, 140);
      const text = (typeof b.text === 'string' ? b.text : '').replace(/\r\n/g, '\n').trim().slice(0, 5000);
      if (!subject || !text) fail(400, 'Write a subject and a message.');
      if (!mailEnabled(env)) fail(503, 'Emails are not switched on yet. Turn on Email Sending for rsvp.fm in Cloudflare first.');
      // Stop (or restart) sending the last message to new guests
      if (b.auto_only) {
        await env.DB.prepare('UPDATE gl_events SET msg_auto = ? WHERE id = ?').bind(b.auto ? 1 : 0, e.id).run();
        return json({ auto: !!b.auto });
      }
      if (b.test_to) {
        const to = String(b.test_to).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length > 200) fail(400, 'That test address does not look right.');
        await mailMessage(env, { event: e, org, guest: { email: to, token: '' }, subject: '[Test] ' + subject, text });
        return json({ test: to });
      }
      const guests = (await env.DB.prepare(`SELECT * FROM gl_guests WHERE event_id = ? AND status ${b.audience === 'all' ? "!= 'declined'" : "= 'confirmed'"} AND email NOT IN (SELECT email FROM gl_contacts WHERE org_id = ? AND status = 'left')`).bind(e.id, e.org_id).all()).results;
      if (!guests.length) fail(400, 'No one to write to yet.');
      const at = new Date().toISOString();
      await env.DB.prepare('UPDATE gl_events SET msg_subject = ?, msg_text = ?, msg_at = ?, msg_auto = ? WHERE id = ?').bind(subject, text, at, b.auto ? 1 : 0, e.id).run();
      // Those already written to (b.already: the message went out before it was kept) are marked so they do not get it twice
      await env.DB.batch(guests.map((g) => env.DB.prepare('UPDATE gl_guests SET msg_at = ? WHERE id = ?').bind(at, g.id)));
      if (b.already) return json({ sent: 0, kept: guests.length, auto: !!b.auto });
      await later((async () => {
        for (const g of guests) {
          await mailMessage(env, { event: e, org, guest: g, subject, text });
          await pushTo(env, g.email, { title: subject, body: text.slice(0, 140), url: (e.slug ? '/' + org.handle + '/' + e.slug : '/' + e.id) + '?t=' + encodeURIComponent(g.token), tag: 'msg-' + e.id });
        }
      })());
      return json({ sent: guests.length });
    }
    if (seg[2] === 'confirm-all' && method === 'POST') {
      const waiting = (await env.DB.prepare(`SELECT * FROM gl_guests WHERE event_id = ? AND status = 'requested'`).bind(e.id).all()).results;
      const r = await env.DB.prepare(`UPDATE gl_guests SET status = 'confirmed', updated_at = datetime('now') WHERE event_id = ? AND status = 'requested'`).bind(e.id).run();
      if (waiting.length) await later((async () => { for (const g of waiting) await notifyConfirmed(env, e, org, g); })());
      return json({ confirmed: r.meta.changes || 0, emailed: mailEnabled(env) });
    }
    if (seg[2] === 'guests' && seg[3]) {
      const g = await env.DB.prepare('SELECT * FROM gl_guests WHERE id = ? AND event_id = ?').bind(Number(seg[3]), e.id).first();
      if (!g) fail(404, 'That guest is gone.');
      if (method === 'PATCH') {
        const b = await body(request);
        const status = ['requested', 'confirmed', 'declined'].includes(b.status) ? b.status : g.status;
        await env.DB.prepare(`UPDATE gl_guests SET status = ?, updated_at = datetime('now') WHERE id = ?`).bind(status, g.id).run();
        if (status === 'confirmed' && g.status !== 'confirmed') await later(notifyConfirmed(env, e, org, g));
        return json({ status });
      }
      if (method === 'DELETE') {
        await env.DB.prepare('DELETE FROM gl_guests WHERE id = ?').bind(g.id).run();
        return json({ ok: true });
      }
    }
  }

  // --- guest accounts ---
  if (path === '/api/people/signup' && method === 'POST') {
    // From an RSVP (event + guest token) or an invitation request: the email is the one they gave.
    const b = await body(request);
    const password = String(b.password || '');
    if (password.length < 8) fail(400, 'Use at least 8 characters for your password.');
    let email = str(b.email, 160).toLowerCase(), name = str(b.name, 100);
    if (b.event && b.t) {
      const g = await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND token = ?').bind(String(b.event), String(b.t)).first();
      if (!g) fail(403, 'This link is not valid anymore.');
      email = g.email; name = g.name;
      const ev = await env.DB.prepare('SELECT org_id FROM gl_events WHERE id = ?').bind(g.event_id).first();
      await upsertContact(env, ev.org_id, { email, name, status: 'member', consent: true, source: 'account' });
    }
    if (!EMAIL_RE.test(email)) fail(400, 'Enter a valid email address.');
    if (name.length < 2) fail(400, 'Enter your full name.');
    if (await env.DB.prepare('SELECT 1 FROM gl_people WHERE email = ?').bind(email).first()) fail(409, 'You already have a password for ' + email + '. Log in instead.');
    const p = await env.DB.prepare('INSERT INTO gl_people (email, name, password_hash) VALUES (?, ?, ?) RETURNING *').bind(email, name, await hashPassword(password)).first();
    await later(newGuestNote(env, p, 'signed up'));
    return json({ person: personShape(p) }, 201, { 'set-cookie': await startPersonSession(env, p.id, url) });
  }
  if (path === '/api/people/login' && method === 'POST') {
    const b = await body(request);
    const p = await env.DB.prepare('SELECT * FROM gl_people WHERE email = ?').bind(str(b.email, 160).toLowerCase()).first();
    if (!p || !(await verifyPassword(String(b.password || ''), p.password_hash))) fail(401, 'Wrong email or password.');
    return json({ person: personShape(p) }, 200, { 'set-cookie': await startPersonSession(env, p.id, url) });
  }
  if (path === '/api/people/logout' && method === 'POST') {
    const t = cookie(request, 'psid');
    if (t) await env.DB.prepare('DELETE FROM gl_psessions WHERE token = ?').bind(t).run();
    return json({ ok: true }, 200, { 'set-cookie': makeCookie('psid', '', url, 0) });
  }
  // --- news ---
  if (path === '/api/posts' && method === 'GET') {
    if (!org) fail(401, 'Log in first.');
    const posts = (await env.DB.prepare('SELECT * FROM gl_posts WHERE org_id = ? ORDER BY id DESC LIMIT 100').bind(org.id).all()).results;
    return json({ posts: await postsWith(env, posts, { person, org }) });
  }
  if (path === '/api/posts' && method === 'POST') {
    if (!org) fail(401, 'Log in first.');
    const b = await body(request);
    const text = (typeof b.text === 'string' ? b.text : '').replace(/\r\n/g, '\n').trim().slice(0, 5000);
    const photo = b.photo ? (await ownPhotos(env, org, [b.photo]))[0] || '' : '';
    if (!text && !photo) fail(400, 'Write something or add a photo.');
    const p = await env.DB.prepare('INSERT INTO gl_posts (org_id, text, photo, comments) VALUES (?, ?, ?, ?) RETURNING *').bind(org.id, text, photo, b.comments === false ? 0 : 1).first();
    return json({ post: (await postsWith(env, [p], { person, org }))[0] });
  }
  if (seg[0] === 'posts' && seg[1] && !seg[2]) {
    if (!org) fail(401, 'Log in first.');
    const p = await env.DB.prepare('SELECT * FROM gl_posts WHERE id = ? AND org_id = ?').bind(Number(seg[1]), org.id).first();
    if (!p) fail(404, 'That post is gone.');
    if (method === 'PATCH') {
      const b = await body(request);
      await env.DB.prepare('UPDATE gl_posts SET comments = ? WHERE id = ?').bind(b.comments ? 1 : 0, p.id).run();
      return json({ ok: true, comments_on: !!b.comments });
    }
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM gl_comments WHERE post_id = ?').bind(p.id).run();
      await env.DB.prepare('DELETE FROM gl_posts WHERE id = ?').bind(p.id).run();
      if (p.photo) await dropPhotos(env, org, [p.photo]);
      return json({ ok: true });
    }
  }
  // Comments: members of the host's community (logged in), and the host
  if (seg[0] === 'posts' && seg[1] && seg[2] === 'comments' && method === 'POST') {
    const p = await env.DB.prepare('SELECT * FROM gl_posts WHERE id = ?').bind(Number(seg[1])).first();
    if (!p) fail(404, 'That post is gone.');
    const b = await body(request);
    const text = (typeof b.text === 'string' ? b.text : '').replace(/\r\n/g, '\n').trim().slice(0, 1000);
    if (!text) fail(400, 'Write a comment.');
    let row;
    if (org && org.id === p.org_id) {
      row = await env.DB.prepare('INSERT INTO gl_comments (post_id, org_id, name, text) VALUES (?, ?, ?, ?) RETURNING *').bind(p.id, org.id, org.name, text).first();
    } else {
      if (!person) fail(401, 'Log in to comment.');
      if (!p.comments) fail(403, 'Comments are off for this post.');
      if ((await memberOf(env, p.org_id, person.email)) !== 'member') fail(403, 'Join this page to comment.');
      const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM gl_comments WHERE person_id = ? AND created_at > datetime('now', '-1 minute')`).bind(person.id).first();
      if (n >= 5) fail(429, 'Slow down a little. Try again in a minute.');
      row = await env.DB.prepare('INSERT INTO gl_comments (post_id, person_id, name, text) VALUES (?, ?, ?, ?) RETURNING *').bind(p.id, person.id, person.name, text).first();
    }
    return json({ comment: { id: row.id, name: row.name, text: row.text, created_at: row.created_at, by_host: !!row.org_id, can_delete: true } });
  }
  if (seg[0] === 'comments' && seg[1] && method === 'DELETE') {
    const c = await env.DB.prepare('SELECT c.*, p.org_id AS post_org FROM gl_comments c JOIN gl_posts p ON p.id = c.post_id WHERE c.id = ?').bind(Number(seg[1])).first();
    if (!c) fail(404, 'That comment is gone.');
    const ok = (org && (org.id === c.post_org || org.id === c.org_id)) || (person && person.id === c.person_id);
    if (!ok) fail(403, 'You cannot delete this comment.');
    await env.DB.prepare('DELETE FROM gl_comments WHERE id = ?').bind(c.id).run();
    return json({ ok: true });
  }
  // The newsfeed: news from every page the guest is a member of
  if (path === '/api/people/feed' && method === 'GET') {
    if (!person) fail(401, 'Log in first.');
    const posts = (await env.DB.prepare(`SELECT p.*, o.name AS org_name, o.handle AS org_handle, o.logo AS org_logo FROM gl_posts p JOIN gl_orgs o ON o.id = p.org_id
      WHERE p.org_id IN (SELECT org_id FROM gl_contacts WHERE email = ? AND status = 'member') ORDER BY p.id DESC LIMIT 60`).bind(person.email).all()).results;
    return json({ posts: await postsWith(env, posts, { person, org: null }) });
  }
  if (path === '/api/people/me' && method === 'GET') {
    if (!person) fail(401, 'Log in first.');
    // Upcoming events of the pages they belong to, and their own RSVPs
    const events = (await env.DB.prepare(
      `SELECT e.*, o.name AS org_name, o.handle AS org_handle, o.logo AS org_logo, g.status AS my_status, g.plus AS my_plus
       FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id
       LEFT JOIN gl_guests g ON g.event_id = e.id AND g.email = ?1
       WHERE ${UPCOMING} AND (g.id IS NOT NULL OR (e.open = 1 AND e.listed = 1 AND e.org_id IN (SELECT org_id FROM gl_contacts WHERE email = ?1 AND status = 'member')))
       ORDER BY CASE WHEN e.starts_at = '' THEN 1 ELSE 0 END, e.starts_at LIMIT 60`
    ).bind(person.email).all()).results;
    const pages = (await env.DB.prepare(
      `SELECT o.*, c.status AS my_status FROM gl_contacts c JOIN gl_orgs o ON o.id = c.org_id WHERE c.email = ? AND c.status NOT IN ('declined', 'left') ORDER BY o.name`
    ).bind(person.email).all()).results;
    // News from their pages, and the public listing: upcoming public events of public pages they are not already invited to
    const posts = (await env.DB.prepare(`SELECT p.*, o.name AS org_name, o.handle AS org_handle, o.logo AS org_logo FROM gl_posts p JOIN gl_orgs o ON o.id = p.org_id
      WHERE p.org_id IN (SELECT org_id FROM gl_contacts WHERE email = ? AND status = 'member') ORDER BY p.id DESC LIMIT 30`).bind(person.email).all()).results;
    const seen = events.map((e) => e.id);
    const listing = (await env.DB.prepare(
      `SELECT e.*, o.name AS org_name, o.handle AS org_handle, o.logo AS org_logo FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id
       WHERE ${UPCOMING} AND e.listed = 1 AND e.open = 1 AND o.visibility = 'public' ${seen.length ? `AND e.id NOT IN (${seen.map(() => '?').join(',')})` : ''}
       ORDER BY CASE WHEN e.starts_at = '' THEN 1 ELSE 0 END, e.starts_at LIMIT 40`
    ).bind(...seen).all()).results;
    const hostOf = (e) => ({ name: e.org_name, handle: e.org_handle, logo: e.org_logo || '' });
    return json({
      person: personShape(person),
      events: events.map((e) => ({ ...eventShape(e), auto_confirm: undefined, host: hostOf(e), my_status: e.my_status || '', my_plus: e.my_plus || 0 })),
      posts: await postsWith(env, posts, { person, org: null }),
      listing: listing.map((e) => ({ ...eventShape(e), auto_confirm: undefined, host: hostOf(e) })),
      pages: pages.map((o) => ({ ...publicOrg(o), my_status: o.my_status }))
    });
  }

  // --- public: an organizer's page ---
  if (seg[0] === 'o' && seg[1]) {
    const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE handle = ?').bind(String(seg[1]).toLowerCase()).first();
    if (!o) fail(404, 'This page does not exist.');
    if (seg.length === 2 && method === 'GET') {
      const inviteOk = !!url.searchParams.get('i') && url.searchParams.get('i') === o.invite_token;
      let mine = person ? await memberOf(env, o.id, person.email) : null;
      if (inviteOk && person && mine !== 'member' && mine !== 'left') { await upsertContact(env, o.id, { email: person.email, name: person.name, status: 'member', consent: true, source: 'invitation link', invited: true }); mine = 'member'; }
      const isOwner = !!org && org.id === o.id;
      const access = o.visibility === 'public' || inviteOk || isOwner || mine === 'member';
      const events = access ? (await env.DB.prepare(`SELECT * FROM gl_events e WHERE e.org_id = ? AND (e.listed = 1 OR ${isOwner ? 1 : 0}) AND ${UPCOMING} ORDER BY CASE WHEN e.starts_at = '' THEN 1 ELSE 0 END, e.starts_at`).bind(o.id).all()).results.map(eventShape) : [];
      const insider = isOwner || mine === 'member';
      const posts = insider ? await postsWith(env, (await env.DB.prepare('SELECT * FROM gl_posts WHERE org_id = ? ORDER BY id DESC LIMIT 30').bind(o.id).all()).results, { person, org }) : [];
      return json({ org: publicOrg(o), access, invited: inviteOk, is_owner: isOwner, my_status: mine, events, posts, has_news: !insider && !!(await env.DB.prepare('SELECT 1 FROM gl_posts WHERE org_id = ? LIMIT 1').bind(o.id).first()) });
    }
    // Leave the community: no more invitations, news or messages from this page (signed in, or with the link of an email)
    if (seg[2] === 'leave' && method === 'POST') {
      const b = await body(request);
      let email = person ? person.email : '';
      if (b.e && b.k) {
        const p = await env.DB.prepare('SELECT * FROM gl_prefs WHERE email = ? AND token = ?').bind(str(b.e, 160).toLowerCase(), String(b.k)).first();
        if (!p) fail(403, 'This link is not valid anymore.');
        email = p.email;
      }
      if (!email) fail(401, 'Log in first.');
      const c = await env.DB.prepare('SELECT id FROM gl_contacts WHERE org_id = ? AND email = ?').bind(o.id, email).first();
      if (c) await env.DB.prepare(`UPDATE gl_contacts SET status = 'left', consent = 0, updated_at = datetime('now') WHERE id = ?`).bind(c.id).run();
      else await env.DB.prepare(`INSERT INTO gl_contacts (org_id, email, status, consent, source) VALUES (?, ?, 'left', 0, 'left')`).bind(o.id, email).run();
      await env.DB.prepare(`UPDATE gl_guests SET consent = 0 WHERE email = ? AND event_id IN (SELECT id FROM gl_events WHERE org_id = ?)`).bind(email, o.id).run();
      return json({ ok: true, org: publicOrg(o) });
    }
    // Keep me posted (public page or invitation link) / Request an invitation (private page)
    if (seg[2] === 'join' && method === 'POST') {
      const b = await body(request);
      const inviteOk = !!b.i && b.i === o.invite_token;
      const email = person ? person.email : str(b.email, 160).toLowerCase();
      const name = person ? person.name : str(b.name, 100);
      if (name.length < 2) fail(400, 'Enter your full name.');
      if (!EMAIL_RE.test(email)) fail(400, 'Enter a valid email address.');
      const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM gl_contacts WHERE org_id = ? AND created_at > datetime('now', '-1 minute')`).bind(o.id).first();
      if (n > 60) fail(429, 'Too many requests right now. Try again in a minute.');
      const open = o.visibility === 'public' || inviteOk;
      const status = await upsertContact(env, o.id, {
        email, name, status: open ? 'member' : 'requested', consent: true,
        source: open ? (inviteOk ? 'invitation link' : 'page') : 'request', note: str(b.note, 300), invited: inviteOk, rejoin: true
      });
      const headers = {};
      let created = null;
      if (!person && b.password) {
        if (String(b.password).length < 8) fail(400, 'Use at least 8 characters for your password.');
        if (!(await env.DB.prepare('SELECT 1 FROM gl_people WHERE email = ?').bind(email).first())) {
          created = await env.DB.prepare('INSERT INTO gl_people (email, name, password_hash) VALUES (?, ?, ?) RETURNING *').bind(email, name, await hashPassword(String(b.password))).first();
          await later(newGuestNote(env, created, 'joined ' + o.name));
          headers['set-cookie'] = await startPersonSession(env, created.id, url);
        }
      }
      return json({ status, person: created ? personShape(created) : null }, 200, headers);
    }
  }

  // --- public: an event page ---
  if (seg[0] === 'p' && seg[1]) {
    const e = await env.DB.prepare('SELECT e.*, o.name AS org_name, o.kind AS org_kind, o.handle AS org_handle, o.logo AS org_logo, o.theme AS org_theme, o.custom_theme AS org_custom_theme, o.visibility AS org_visibility, o.join_mode AS org_join, o.beta AS org_beta FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id WHERE e.id = ?').bind(String(seg[1])).first();
    if (!e) fail(404, 'This guestlist does not exist.');
    const shape = { ...eventShape(e), host: { name: e.org_name, kind: e.org_kind, handle: e.org_handle, logo: e.org_logo || '', theme: themeOf(e.org_theme, customOf(e)), custom: customOf(e), visibility: e.org_visibility, join: e.org_join === 'approval' ? 'approval' : 'open' } };
    delete shape.auto_confirm;
    // A visit of the event page (sent once per browser session)
    if (seg[2] === 'view' && method === 'POST') {
      if (org && org.id === e.org_id) return json({ ok: false });
      const b = await body(request);
      const now = Date.now(), d = /^\d{4}-\d{2}-\d{2}$/.test(String(b.day)) && Math.abs(Date.parse(b.day + 'T12:00:00Z') - now) < 2 * 86400000 ? b.day : new Date(now).toISOString().slice(0, 10);
      const country = /^[A-Z]{2}$/.test(String(request.cf && request.cf.country)) ? request.cf.country : 'XX';
      await env.DB.prepare('INSERT INTO gl_views (event_id, day, country, n) VALUES (?, ?, ?, 1) ON CONFLICT(event_id, day, country) DO UPDATE SET n = n + 1').bind(e.id, d, country).run();
      return json({ ok: true });
    }
    // A visit through a referral link (the page sends it once per browser session)
    if (seg[2] === 'visit' && method === 'POST') {
      const b = await body(request);
      const c = await refOf(env, e.id, b.ref);
      if (c) await env.DB.prepare('UPDATE gl_refs SET visits = visits + 1 WHERE event_id = ? AND code = ?').bind(e.id, c).run();
      return json({ ok: !!c });
    }
    if (seg.length === 2 && method === 'GET') {
      const t = url.searchParams.get('t');
      let mine = t ? await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND token = ?').bind(e.id, t).first() : null;
      if (!mine && person) mine = await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND email = ?').bind(e.id, person.email).first();
      // A unique link: how many names it may register, and whether it was used (by this browser or someone else)
      let invite = null;
      const ic = url.searchParams.get('inv');
      if (ic) {
        const iv = await env.DB.prepare('SELECT * FROM gl_invites WHERE code = ? AND event_id = ?').bind(ic, e.id).first();
        if (!iv) fail(404, 'This invitation link does not exist anymore.');
        const owner = iv.guest_id ? await env.DB.prepare('SELECT * FROM gl_guests WHERE id = ?').bind(iv.guest_id).first() : null;
        if (owner && (!mine || mine.id !== owner.id) && t && owner.token === t) mine = owner;
        invite = { code: iv.code, slots: iv.slots, used: !!iv.guest_id, mine: !!owner && !!mine && owner.id === mine.id };
      }
      const insider = (mine && mine.status === 'confirmed') || (org && org.id === e.org_id);
      const updates = (await env.DB.prepare(`SELECT * FROM gl_updates WHERE event_id = ? ${insider ? '' : 'AND guests_only = 0'} ORDER BY id DESC LIMIT 50`).bind(e.id).all()).results;
      const tickets = isBeta({ handle: e.org_handle, beta: e.org_beta }) ? (await eventTickets(env, e, url.searchParams.get('k'))).filter((t) => t.active || e.tix_releases).map((t) => ({ ...t, sold: undefined, capacity: undefined, access_code: undefined })) : [];
      return json({
        // EU visitors: the "keep me posted" box at checkout starts unticked (GDPR); elsewhere it starts ticked
        event: { ...shape, updates: updates.map(updateShape), tickets, optin_default: !EU.has(String(request.cf && request.cf.country || '')) }, invite,
        mine: mine ? { name: mine.name, email: mine.email, plus: mine.plus, names: namesOf(mine), emails: String(mine.emails || '').split('\n').map((x) => x.trim()),
          slots: mine.invite_code ? ((await env.DB.prepare('SELECT slots FROM gl_invites WHERE code = ?').bind(mine.invite_code).first()) || {}).slots || namesOf(mine).length + 1 : 0,
          locked: !!mine.pass_sent, invite_code: mine.invite_code || '', status: mine.status, consent: !!mine.consent, ref: e.guest_invites ? guestRef(mine) : '', has_account: !!person || !!(await env.DB.prepare('SELECT 1 FROM gl_people WHERE email = ?').bind(mine.email).first()) } : null,
        person: person ? personShape(person) : null
      });
    }
    // After the RSVP: join the organizer's page (their next invitations by email), optionally with a password.
    if (seg[2] === 'keep' && method === 'POST') {
      const b = await body(request);
      let g = b.t ? await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND token = ?').bind(e.id, String(b.t)).first() : null;
      if (!g && person) g = await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND email = ?').bind(e.id, person.email).first();
      if (!g) fail(403, 'RSVP first.');
      await env.DB.prepare('UPDATE gl_guests SET consent = 1 WHERE id = ?').bind(g.id).run();
      const joined = await upsertContact(env, e.org_id, { email: g.email, name: g.name, status: 'member', consent: true, source: 'rsvp · ' + e.title.slice(0, 60), rejoin: true });
      const headers = {};
      let created = null;
      if (!person && b.password) {
        if (String(b.password).length < 8) fail(400, 'Use at least 8 characters for your password.');
        if (await env.DB.prepare('SELECT 1 FROM gl_people WHERE email = ?').bind(g.email).first()) fail(409, 'You already have a password for ' + g.email + '. Log in instead.');
        created = await env.DB.prepare('INSERT INTO gl_people (email, name, password_hash) VALUES (?, ?, ?) RETURNING *').bind(g.email, g.name, await hashPassword(String(b.password))).first();
        await later(newGuestNote(env, created, 'after RSVP to ' + e.title));
        headers['set-cookie'] = await startPersonSession(env, created.id, url);
      }
      return json({ ok: true, status: joined, person: created ? personShape(created) : null }, 200, headers);
    }
    if (seg[2] === 'rsvp' && method === 'POST') {
      const b = await body(request);
      // Through a unique link: N names, confirmed right away, even when the public list is closed.
      if (b.inv) {
        const iv = await env.DB.prepare('SELECT * FROM gl_invites WHERE code = ? AND event_id = ?').bind(String(b.inv), e.id).first();
        if (!iv) fail(404, 'This invitation link does not exist anymore.');
        const name = str(b.name, 100);
        const email = str(b.email, 160).toLowerCase();
        if (name.length < 2) fail(400, 'Enter your full name.');
        if (!EMAIL_RE.test(email)) fail(400, 'Enter a valid email address.');
        // The other guests: each one a full name and an email (both, or the row is left out)
        const others = (Array.isArray(b.guests) ? b.guests : []).map((x) => ({ name: str(x && x.name, 100), email: str(x && x.email, 160).toLowerCase() }))
          .filter((x) => x.name || x.email).slice(0, iv.slots - 1);
        for (const x of others) {
          if (x.name.length < 2) fail(400, 'Enter the full name of each guest.');
          if (!EMAIL_RE.test(x.email)) fail(400, 'Enter a valid email for ' + x.name + '.');
        }
        const all = [email, ...others.map((x) => x.email)];
        if (new Set(all).size !== all.length) fail(400, 'Each guest needs their own email.');
        const names = others.map((x) => x.name), emails = others.map((x) => x.email);
        let g = iv.guest_id ? await env.DB.prepare('SELECT * FROM gl_guests WHERE id = ?').bind(iv.guest_id).first() : null;
        if (g && !(b.t && b.t === g.token) && !(person && person.email === g.email)) fail(409, 'This invitation link has already been used.');
        if (g && g.pass_sent) fail(409, 'The QR codes have been sent: the guests can no longer be changed.');
        if (g && g.email !== email && await env.DB.prepare('SELECT 1 FROM gl_guests WHERE event_id = ? AND email = ? AND id != ?').bind(e.id, email, g.id).first()) fail(409, 'That email is already on the list.');
        if (!g) g = await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND email = ?').bind(e.id, email).first();
        await upsertContact(env, e.org_id, { email, name, status: 'member', source: 'invitation · ' + e.title.slice(0, 60), invited: true });
        let t;
        if (g) {
          t = g.token;
          await env.DB.prepare(`UPDATE gl_guests SET name = ?, email = ?, plus = ?, names = ?, emails = ?, invite_code = ?, status = 'confirmed', updated_at = datetime('now') WHERE id = ?`)
            .bind(name, email, names.length, names.join('\n'), emails.join('\n'), iv.code, g.id).run();
        } else {
          t = token();
          g = await env.DB.prepare(`INSERT INTO gl_guests (event_id, name, email, plus, names, emails, invite_code, status, token) VALUES (?, ?, ?, ?, ?, ?, ?, 'confirmed', ?) RETURNING *`)
            .bind(e.id, name, email, names.length, names.join('\n'), emails.join('\n'), iv.code, t).first();
          await later(mailRsvp(env, { event: e, org: { id: e.org_id, name: e.org_name, handle: e.org_handle }, guest: { name, email, plus: names.length, status: 'confirmed', token: t } }));
        }
        await later(followUp(env, e, { id: e.org_id, name: e.org_name, handle: e.org_handle }, g));
        await env.DB.prepare('UPDATE gl_invites SET guest_id = ? WHERE code = ?').bind(g.id, iv.code).run();
        return json({ status: 'confirmed', token: t });
      }
      if (!e.open) fail(403, 'This guestlist is closed.');
      const name = str(b.name, 100);
      const email = str(b.email, 160).toLowerCase();
      if (name.length < 2) fail(400, 'Enter your full name.');
      if (!EMAIL_RE.test(email)) fail(400, 'Enter a valid email address.');
      const plus = Math.max(0, Math.min(e.plus_max, Math.round(Number(b.plus) || 0)));
      const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM gl_guests WHERE event_id = ? AND created_at > datetime('now', '-1 minute')`).bind(e.id).first();
      if (n > 60) fail(429, 'Too many requests right now. Try again in a minute.');
      const prev = await env.DB.prepare('SELECT * FROM gl_guests WHERE event_id = ? AND email = ?').bind(e.id, email).first();
      const fresh = e.auto_confirm ? 'confirmed' : 'requested';
      // Whoever RSVPs through the event link joins the organizer's community. Emails only once they choose to join the page, after the RSVP.
      await upsertContact(env, e.org_id, { email, name, status: 'member', source: 'rsvp · ' + e.title.slice(0, 60) });
      if (prev) {
        const status = prev.status === 'declined' ? prev.status : prev.status === 'confirmed' && plus <= prev.plus ? 'confirmed' : fresh;
        await env.DB.prepare(`UPDATE gl_guests SET name = ?, plus = ?, status = ?, updated_at = datetime('now') WHERE id = ?`).bind(name, plus, status, prev.id).run();
        if (status === 'confirmed') await later(followUp(env, e, { id: e.org_id, name: e.org_name, handle: e.org_handle }, prev));
        return json({ status, token: prev.token });
      }
      const t = token();
      // Brought by a guest's share link (?via=): kept so the host sees who brought whom
      let via = null;
      if (e.guest_invites && /^[a-z0-9]{1,10}$/.test(String(b.via || ''))) {
        const vg = await env.DB.prepare('SELECT id FROM gl_guests WHERE id = ? AND event_id = ?').bind(parseInt(b.via, 36), e.id).first();
        if (vg) via = vg.id;
      }
      const ng = await env.DB.prepare('INSERT INTO gl_guests (event_id, name, email, plus, status, token, via, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *').bind(e.id, name, email, plus, fresh, t, via, await refOf(env, e.id, b.ref)).first();
      const eo = { id: e.org_id, name: e.org_name, handle: e.org_handle };
      await later((async () => { await mailRsvp(env, { event: e, org: eo, guest: { name, email, plus, status: fresh, token: t } }); await followUp(env, e, eo, ng); })());
      return json({ status: fresh, token: t }, 201);
    }
  }
  // An address: an event id or an organizer's handle
  // rsvp.fm/<handle>/<slug>: the event's readable address
  if (seg[0] === 'resolve' && seg[1] && seg[2] && method === 'GET') {
    const r = await env.DB.prepare("SELECT e.id FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id WHERE o.handle = ?1 AND (e.slug = ?2 OR (e.alias != '' AND e.alias = ?2))").bind(String(seg[1]).toLowerCase(), String(seg[2]).toLowerCase()).first();
    if (!r) fail(404, 'This event does not exist.');
    return json({ type: 'event', id: r.id });
  }
  if (seg[0] === 'resolve' && seg[1] && method === 'GET') {
    const s = String(seg[1]).toLowerCase();
    if (await env.DB.prepare('SELECT 1 FROM gl_events WHERE id = ?').bind(s).first()) return json({ type: 'event' });
    if (await env.DB.prepare('SELECT 1 FROM gl_orgs WHERE handle = ?').bind(s).first()) return json({ type: 'org' });
    fail(404, 'Nothing here.');
  }
  fail(404, 'Not found.');
}

// rsvp.fm and list.rsvp.fm serve the guestlist; old.rsvp.fm keeps the first version readable.
export function isGuestlistHost(hostname) {
  return !/^old\./i.test(hostname);
}

// Daily (cron): email guests their pending invitations
const newGuestNote = (env, p, how) => p ? mailAdmin(env, `New guest account: ${p.name}`, `${p.name} (${p.email}) created a guest account on rsvp.fm, ${how}.`) : null;

async function sendPasses(env) {
  const today = new Date().toISOString().slice(0, 10);
  const rows = (await env.DB.prepare(`SELECT g.*, e.id AS ev_id FROM gl_guests g JOIN gl_events e ON e.id = g.event_id
    WHERE g.status = 'confirmed' AND g.invite_code IS NOT NULL AND g.invite_code != '' AND g.pass_sent = '' AND substr(e.starts_at, 1, 10) = ?`).bind(today).all()).results;
  let sent = 0;
  for (const g of rows) {
    const r = await env.DB.prepare(`UPDATE gl_guests SET pass_sent = datetime('now') WHERE id = ? AND pass_sent = ''`).bind(g.id).run();
    if (!r.meta.changes) continue;
    const e = await env.DB.prepare('SELECT * FROM gl_events WHERE id = ?').bind(g.event_id).first();
    const o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE id = ?').bind(e.org_id).first();
    const names = namesOf(g), emails = String(g.emails || '').split('\n').map((x) => x.trim());
    const people = [{ name: g.name, email: g.email }, ...names.map((n, i) => ({ name: n, email: emails[i] || g.email }))];
    for (const pp of people) {
      const c = tixCode();
      await env.DB.prepare('INSERT INTO gl_tickets (code, order_id, event_id, type_id, holder, email, guest_id) VALUES (?, 0, ?, 0, ?, ?, ?)').bind(c, e.id, pp.name, pp.email, g.id).run();
      await mailPass(env, { event: e, org: o, to: pp.email, name: pp.name, code: c });
      sent++;
    }
  }
  return { passes: sent };
}

export async function guestlistDaily(env) {
  await ensureSchema(env);
  try { console.log('passes', JSON.stringify(await sendPasses(env))); } catch (e) { console.error('passes', e); }
  try { console.log('admin recap', JSON.stringify(await adminRecap(env))); } catch (e) { console.error('admin recap', e); }
  const r = await sendDigests(env);
  console.log('guestlist digest', JSON.stringify(r));
  return r;
}

export async function handleGuestlist(request, env, url, ctx) {
  // One-click unsubscribe from mail apps (List-Unsubscribe-Post)
  if (url.pathname === '/prefs' && request.method === 'POST') {
    await ensureSchema(env);
    const e = String(url.searchParams.get('e') || '').toLowerCase(), k = url.searchParams.get('k') || '';
    const r = await env.DB.prepare("UPDATE gl_prefs SET digest = 'never', updated_at = datetime('now') WHERE email = ? AND token = ?").bind(e, k).run();
    return new Response(r.meta.changes ? 'Unsubscribed.' : 'Link not valid.', { status: r.meta.changes ? 200 : 403 });
  }
  if (url.pathname.startsWith('/api/')) {
    try {
      await ensureSchema(env);
      return await api(request, env, url, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Something went wrong on our side. Try again.' }, 500);
    }
  }
  // Static files live in public/gl/; every other path is the app.
  if (/^\/avatars\/\d+\.webp$/.test(url.pathname)) return env.ASSETS.fetch(request);
  const file = /^\/(app\.js|style\.css|favicon\.svg|favicon\.ico|favicon-32\.png|favicon-48\.png|qrcode\.js|jsqr\.js|splitter\.js|sw\.js|manifest\.webmanifest|icon-192\.png|icon-512\.png|apple-touch-icon\.png|badge-72\.png)$/.exec(url.pathname);
  const target = new URL(file ? '/gl/' + file[1] : '/gl/', url);
  const res = await env.ASSETS.fetch(new Request(target, request));
  if (file) return res;
  let html = await res.text();
  try { html = withPreview(html, await previewFor(env, url)); } catch (e) { console.error(e); }
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
}

// Link previews (WhatsApp, iMessage, Instagram, X…): an event shows its title and photo, or the host's logo; a page shows its name and logo
const DAYS3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function previewDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s || '')); if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${DAYS3[d.getUTCDay()]} ${+m[3]} ${MONTHS3[+m[2] - 1]}` + (m[4] ? ` · ${m[4]}:${m[5]}` : '');
}
async function previewFor(env, url) {
  const seg = url.pathname.split('/').filter(Boolean).map((x) => decodeURIComponent(x).toLowerCase());
  if (seg.length === 3 && !RESERVED.has(seg[0])) seg.pop(); // rsvp.fm/<handle>/<event>/<secret word>: same preview as the event
  if (!seg.length || seg.length > 2) return null;
  await ensureSchema(env);
  const Q = 'SELECT e.*, o.name AS org_name, o.handle AS org_handle, o.logo AS org_logo FROM gl_events e JOIN gl_orgs o ON o.id = e.org_id';
  let e = null, o = null;
  if (seg.length === 2 && seg[0] === 'e') e = await env.DB.prepare(Q + ' WHERE e.id = ?').bind(seg[1]).first();
  else if (seg.length === 2 && seg[0] === 'i') {
    const iv = await env.DB.prepare('SELECT event_id FROM gl_invites WHERE code = ?').bind(seg[1]).first();
    if (iv) e = await env.DB.prepare(Q + ' WHERE e.id = ?').bind(iv.event_id).first();
    else o = await env.DB.prepare("SELECT * FROM gl_orgs WHERE invite_token = ?").bind(seg[1]).first();
  } else if (seg.length === 2) e = await env.DB.prepare(Q + " WHERE o.handle = ?1 AND (e.slug = ?2 OR (e.alias != '' AND e.alias = ?2))").bind(seg[0], seg[1]).first();
  else if (!RESERVED.has(seg[0])) {
    o = await env.DB.prepare('SELECT * FROM gl_orgs WHERE handle = ?').bind(seg[0]).first();
    if (!o) e = await env.DB.prepare(Q + ' WHERE e.id = ?').bind(seg[0]).first();
  }
  const abs = (p) => (p ? (/^https?:/.test(p) ? p : url.origin + p) : '');
  if (e) {
    const photo = photosOf(e)[0];
    const where = [e.venue, e.city].filter(Boolean).join(', ');
    return {
      title: e.meta_title || e.title, image: abs(photo || e.org_logo), large: !!photo,
      description: [previewDate(e.starts_at), where, 'Hosted by ' + e.org_name].filter(Boolean).join(' · '),
      url: url.origin + url.pathname
    };
  }
  if (o) return { title: o.name, image: abs(o.logo), large: false, description: o.bio || `${o.name} on rsvp.fm`, url: `${url.origin}/${o.handle}` };
  return null;
}
function withPreview(html, p) {
  if (!p) return html;
  const a = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tags = [
    `<meta property="og:type" content="website">`, `<meta property="og:site_name" content="rsvp.fm">`,
    `<meta property="og:title" content="${a(p.title)}">`, `<meta property="og:description" content="${a(p.description)}">`,
    `<meta property="og:url" content="${a(p.url)}">`,
    p.image ? `<meta property="og:image" content="${a(p.image)}"><meta name="twitter:image" content="${a(p.image)}">` : '',
    `<meta name="twitter:card" content="${p.image && p.large ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${a(p.title)}"><meta name="twitter:description" content="${a(p.description)}">`
  ].join('');
  return html.replace(/<title>[^<]*<\/title>/, `<title>${a(p.title)} · rsvp.fm</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${a(p.description)}">`)
    .replace('</head>', tags + '</head>');
}
