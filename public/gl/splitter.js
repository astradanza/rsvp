/* rsvp.fm — Revenue Splitter: pure calculation (no database, no network, no Stripe).
   One file shared by the Worker (import), the browser (script tag) and the tests (node --test).
   Money is in integer cents. Percentages of partners are in basis points (10000 = 100%).

   Order of the calculation:
     gross       = tickets sold × ticket price
     fees        = per ticket: round(price × fee_pct) + fee_fixed       (payment processing, estimate)
     commission  = round(gross × commission_pct)                        (rsvp.fm)
     reserve     = round(gross × reserve_pct)                           (held, paid later)
     net         = gross − fees − commission − reserve (never below 0)  → paid at event date + payout_days
   Split of the net: fixed amounts first (in partner order), then the rest by percentages.
   Split of the reserve: first any fixed amount the net could not cover, then by percentages → paid at event date + reserve_days.
   Rounding: each share is floored to the cent; what is left goes to the principal partner.
   Cancelled event: buyers are refunded in full; nothing is paid to partners. */
(function (root) {
  'use strict';
  var DEFAULTS = { fee_pct: 1.5, fee_fixed: 25, commission_pct: 5, reserve_pct: 10, payout_days: 7, reserve_days: 30 };
  var ROLES = ['organizer', 'venue', 'dj', 'other'];

  function int(v) { v = Math.round(Number(v) || 0); return v < 0 ? 0 : v; }
  function params(p) {
    var o = {}; p = p || {};
    Object.keys(DEFAULTS).forEach(function (k) { var v = Number(p[k]); o[k] = isFinite(v) && v >= 0 ? v : DEFAULTS[k]; });
    o.fee_fixed = int(o.fee_fixed); o.payout_days = int(o.payout_days); o.reserve_days = int(o.reserve_days);
    return o;
  }
  // Partners that take part in the split: everyone not declined
  function active(partners) { return (partners || []).filter(function (p) { return p.status !== 'declined'; }); }
  function principalOf(list) {
    var p = list.filter(function (x) { return x.principal; })[0] || list.filter(function (x) { return x.role === 'organizer'; })[0] || list[0];
    return p ? p.id : null;
  }

  // Is the split valid? Percentages of active partners must total exactly 100%.
  function validate(partners) {
    var list = active(partners), errors = [];
    var total = list.reduce(function (a, p) { return a + int(p.pct_bp); }, 0);
    if (!list.length) errors.push('Add at least one partner.');
    else if (total !== 10000) errors.push('Percentages must total exactly 100% (now ' + (total / 100) + '%).');
    list.forEach(function (p) { if (int(p.pct_bp) > 10000) errors.push('A share cannot be above 100%.'); });
    return { ok: !errors.length, total_bp: total, errors: errors };
  }

  // Share an amount: fixed amounts first (up to what is owed), then the rest by percentages, remainder to the principal
  function allocate(amount, list, owedFixed) {
    var out = {}, left = int(amount);
    list.forEach(function (p) { out[p.id] = { fixed: 0, pct: 0 }; });
    list.forEach(function (p) {
      var f = Math.min(owedFixed[p.id] || 0, left);
      out[p.id].fixed = f; left -= f; owedFixed[p.id] = (owedFixed[p.id] || 0) - f;
    });
    var rest = left, given = 0;
    list.forEach(function (p) { var s = Math.floor(rest * int(p.pct_bp) / 10000); out[p.id].pct = s; given += s; });
    var dust = rest - given, pr = principalOf(list);
    if (dust && pr !== null) out[pr].pct += dust;
    return { shares: out, dust: dust };
  }

  function addDays(dateStr, n) {
    if (!dateStr) return '';
    var d = new Date(String(dateStr).slice(0, 10) + 'T12:00:00Z');
    if (isNaN(d)) return '';
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }

  // The whole picture for a number of tickets sold
  function compute(input) {
    input = input || {};
    var P = params(input.params), price = int(input.price), sold = int(input.sold);
    var list = active(input.partners), v = validate(input.partners);
    var gross = sold * price;
    var fees = sold * (Math.round(price * P.fee_pct / 100) + P.fee_fixed);
    var commission = Math.round(gross * P.commission_pct / 100);
    var reserve = Math.round(gross * P.reserve_pct / 100);
    var net = Math.max(0, gross - fees - commission - reserve);
    var res = {
      currency: input.currency || 'eur', sold: sold, price: price, params: P, valid: v.ok, errors: v.errors, total_bp: v.total_bp,
      gross: gross, fees: fees, commission: commission, reserve: reserve, net: net,
      payout_date: addDays(input.event_date, P.payout_days), reserve_date: addDays(input.event_date, P.reserve_days),
      cancelled: !!input.cancelled, refunds: 0, fees_lost: 0, shortfall: 0, dust: 0, principal_id: principalOf(list), shares: []
    };
    if (input.cancelled) {
      // Cancelled: every buyer gets the full price back; payment fees are not recoverable; no payout
      res.refunds = gross; res.fees_lost = fees; res.commission = 0; res.reserve = 0; res.net = 0;
      res.shares = list.map(function (p) { return { id: p.id, fixed: 0, net_share: 0, reserve_share: 0, total: 0, pct_of_net: 0 }; });
      return res;
    }
    var owed = {}; list.forEach(function (p) { owed[p.id] = int(p.fixed); });
    var fixedTotal = list.reduce(function (a, p) { return a + int(p.fixed); }, 0);
    var a1 = allocate(net, list, owed);
    var a2 = allocate(reserve, list, owed);
    res.shortfall = Object.keys(owed).reduce(function (a, k) { return a + owed[k]; }, 0);
    res.fixed_total = fixedTotal;
    res.dust = a1.dust + a2.dust;
    res.shares = list.map(function (p) {
      var n = a1.shares[p.id].fixed + a1.shares[p.id].pct, r = a2.shares[p.id].fixed + a2.shares[p.id].pct;
      return { id: p.id, fixed: int(p.fixed), fixed_paid: a1.shares[p.id].fixed + a2.shares[p.id].fixed, net_share: n, reserve_share: r, total: n + r,
        pct_of_net: net + reserve ? (n + r) / (net + reserve) * 100 : 0 };
    });
    return res;
  }

  // A plain statement for one partner (rows of [label, amount in cents or text])
  function statement(input, partnerId) {
    var c = compute(input), s = c.shares.filter(function (x) { return x.id === partnerId; })[0] || { net_share: 0, reserve_share: 0, total: 0, fixed: 0, fixed_paid: 0, pct_of_net: 0 };
    return { calc: c, share: s };
  }

  var api = { DEFAULTS: DEFAULTS, ROLES: ROLES, params: params, validate: validate, compute: compute, statement: statement, addDays: addDays };
  root.RSVPSplitter = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
