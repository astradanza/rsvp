import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/gl/splitter.js';
const S = globalThis.RSVPSplitter;

const P = (id, pct, extra = {}) => ({ id, role: 'organizer', status: 'accepted', pct_bp: pct * 100, fixed: 0, ...extra });
const sum = (c) => c.shares.reduce((a, s) => a + s.total, 0);
const base = { price: 2500, currency: 'eur', event_date: '2026-12-20' };

test('percentages must total exactly 100%', () => {
  assert.equal(S.validate([P(1, 40), P(2, 40), P(3, 20)]).ok, true);
  assert.equal(S.validate([P(1, 40), P(2, 40), P(3, 19)]).ok, false);
  assert.equal(S.validate([P(1, 60), P(2, 50)]).ok, false);
  assert.equal(S.validate([]).ok, false);
  // a declined partner is out of the split
  assert.equal(S.validate([P(1, 50), P(2, 50), P(3, 20, { status: 'declined' })]).ok, true);
});

test('demo: 300 tickets at 25 €, 40/40/20, default parameters', () => {
  const c = S.compute({ ...base, sold: 300, partners: [P(1, 40, { principal: true }), P(2, 40), P(3, 20)] });
  assert.equal(c.gross, 750000);              // 7 500 €
  assert.equal(c.fees, 300 * (38 + 25));      // 1.5% of 25 € = 0.375 → 0.38 €, + 0.25 € per ticket
  assert.equal(c.commission, 37500);          // 5%
  assert.equal(c.reserve, 75000);             // 10%
  assert.equal(c.net, 750000 - 18900 - 37500 - 75000);
  assert.equal(sum(c), c.net + c.reserve);    // every cent goes to someone
  assert.equal(c.payout_date, '2026-12-27');
  assert.equal(c.reserve_date, '2027-01-19');
});

test('rounding: shares floored, the remainder goes to the principal', () => {
  const c = S.compute({ price: 1000, sold: 1, params: { fee_pct: 0, fee_fixed: 0, commission_pct: 0, reserve_pct: 0 }, partners: [P(1, 33.33), P(2, 33.33), P(3, 33.34, { principal: true })] });
  assert.equal(c.net, 1000);
  const by = Object.fromEntries(c.shares.map((s) => [s.id, s.total]));
  assert.equal(by[1], 333); assert.equal(by[2], 333); assert.equal(by[3], 334);
  assert.equal(sum(c), 1000);
  // odd amounts many times: never a lost or extra cent
  for (let n = 0; n < 200; n++) {
    const price = 100 + Math.floor(Math.random() * 9000), sold = Math.floor(Math.random() * 500);
    const a = Math.floor(Math.random() * 9000) + 1, b = Math.floor(Math.random() * (10000 - a)), cc = 10000 - a - b;
    const r = S.compute({ price, sold, partners: [{ id: 1, status: 'accepted', pct_bp: a, role: 'organizer' }, { id: 2, status: 'accepted', pct_bp: b, role: 'dj' }, { id: 3, status: 'accepted', pct_bp: cc, role: 'venue' }] });
    assert.equal(sum(r), r.net + r.reserve);
    r.shares.forEach((s) => assert.ok(Number.isInteger(s.total) && s.total >= 0));
  }
});

test('fixed amount is paid first, the rest by percentages', () => {
  const partners = [P(1, 50, { principal: true }), P(2, 50), P(3, 0, { role: 'dj', fixed: 50000 })];
  const c = S.compute({ ...base, sold: 300, partners });
  const dj = c.shares.find((s) => s.id === 3);
  assert.equal(dj.total, 50000);
  assert.equal(c.shortfall, 0);
  assert.equal(sum(c), c.net + c.reserve);
});

test('fixed amount above the net: the guarantee takes it all, the shortfall is shown', () => {
  const partners = [P(1, 100, { principal: true }), P(2, 0, { role: 'dj', fixed: 1000000 })];
  const c = S.compute({ ...base, sold: 10, partners });
  const dj = c.shares.find((s) => s.id === 2), org = c.shares.find((s) => s.id === 1);
  assert.equal(dj.total, c.net + c.reserve);
  assert.equal(org.total, 0);
  assert.equal(c.shortfall, 1000000 - (c.net + c.reserve));
});

test('zero tickets sold: everything is zero, no crash', () => {
  const c = S.compute({ ...base, sold: 0, partners: [P(1, 40), P(2, 40), P(3, 20)] });
  assert.equal(c.gross, 0); assert.equal(c.net, 0); assert.equal(sum(c), 0);
  const f = S.compute({ ...base, sold: 0, partners: [P(1, 100), P(2, 0, { fixed: 30000 })] });
  assert.equal(sum(f), 0); assert.equal(f.shortfall, 30000);
});

test('net never below zero when fees exceed the price', () => {
  const c = S.compute({ price: 10, sold: 100, partners: [P(1, 100)] });
  assert.equal(c.net, 0);
});

test('cancelled event: full refunds, nothing paid', () => {
  const c = S.compute({ ...base, sold: 300, cancelled: true, partners: [P(1, 40), P(2, 40), P(3, 20, { fixed: 10000 })] });
  assert.equal(c.refunds, 750000);
  assert.equal(c.fees_lost, 18900);
  assert.equal(c.net, 0); assert.equal(c.reserve, 0);
  assert.equal(sum(c), 0);
});
