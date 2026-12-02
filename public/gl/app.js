// rsvp.fm — Guestlist. Organizer pages and event pages for guests; a small back office for organizers.
(function () {
  'use strict';
  var main = document.getElementById('main');
  var hdr = document.getElementById('hdr');
  var org = null, person = null, mailOn = false;
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  // Six themes for organizer pages: colors and type. Fonts load when a theme is shown.
  var THEMES = {
    minimal: { name: 'Minimal', paper: '#000000', ink: '#F2F2F2', accent: '#B6FF5C', d: 'Helvetica', t: 'Share Tech Mono' },
    terminal: { name: 'Terminal', paper: '#0A0A0A', ink: '#E6E6E6', accent: '#3DDC84', d: 'JetBrains Mono', t: 'JetBrains Mono' },
    phosphor: { name: 'Phosphor', paper: '#030803', ink: '#8CFF9E', accent: '#D4FF5C', d: 'IBM Plex Mono', t: 'IBM Plex Mono' },
    amber: { name: 'Amber', paper: '#0D0A04', ink: '#FFB347', accent: '#FFD9A0', d: 'Space Mono', t: 'Space Mono' },
    graphite: { name: 'Graphite', paper: '#16181D', ink: '#D7DAE0', accent: '#61AFEF', d: 'Fira Code', t: 'Fira Code' },
    solarized: { name: 'Solarized', paper: '#002B36', ink: '#EEE8D5', accent: '#B58900', d: 'Source Code Pro', t: 'Source Code Pro' },
    nocturne: { name: 'Nocturne', paper: '#0B0B12', ink: '#E4DFF5', accent: '#A68BFF', d: 'Instrument Serif', t: 'IBM Plex Mono' }
  };
  var DEFAULT_THEME = 'minimal';
  // Fonts for themes and custom themes (loaded from Google Fonts when shown)
  var FONTS = {
    'Helvetica': { system: "'Helvetica Neue',Helvetica,Arial,sans-serif" },
    'Share Tech Mono': { g: 'Share+Tech+Mono', mono: 1 },
    'JetBrains Mono': { g: 'JetBrains+Mono:ital,wght@0,400;0,500;1,400', mono: 1 },
    'IBM Plex Mono': { g: 'IBM+Plex+Mono:ital,wght@0,400;0,500;1,400', mono: 1 },
    'Space Mono': { g: 'Space+Mono:ital,wght@0,400;0,700;1,400', mono: 1 },
    'Fira Code': { g: 'Fira+Code:wght@400;500', mono: 1 },
    'Source Code Pro': { g: 'Source+Code+Pro:ital,wght@0,400;0,500;1,400', mono: 1 },
    'DM Mono': { g: 'DM+Mono:ital,wght@0,400;0,500;1,400', mono: 1 },
    'Instrument Serif': { g: 'Instrument+Serif:ital@0;1', serif: 1 },
    'Cormorant Garamond': { g: 'Cormorant+Garamond:ital,wght@0,400;0,500;1,400', serif: 1 },
    'EB Garamond': { g: 'EB+Garamond:ital,wght@0,400;0,500;1,400', serif: 1 },
    'Playfair Display': { g: 'Playfair+Display:ital,wght@0,400;0,500;1,400', serif: 1 },
    'Fraunces': { g: 'Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;1,9..144,400', serif: 1 },
    'Bodoni Moda': { g: 'Bodoni+Moda:ital,opsz,wght@0,6..96,400;0,6..96,500;1,6..96,400', serif: 1 },
    'Libre Caslon Text': { g: 'Libre+Caslon+Text:ital,wght@0,400;1,400', serif: 1 },
    'Inter': { g: 'Inter:wght@300;400;500' },
    'Jost': { g: 'Jost:wght@300;400;500' },
    'Space Grotesk': { g: 'Space+Grotesk:wght@300;400;500' },
    'Syne': { g: 'Syne:wght@400;500;700' },
    'Archivo': { g: 'Archivo:wght@300;400;500' }
  };
  function fontStack(name) { var f = FONTS[name] || {}; if (f.system) return f.system; return "'" + name + "'," + (f.mono ? 'ui-monospace,Menlo,monospace' : f.serif ? 'Georgia,serif' : 'system-ui,sans-serif'); }
  var loadedFonts = {};
  function loadFont(name) {
    var f = FONTS[name]; if (!f || !f.g || loadedFonts[name]) return;
    loadedFonts[name] = 1;
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + f.g + '&display=swap';
    document.head.appendChild(l);
  }
  function loadFonts(t) { var th = THEMES[t]; if (th) { loadFont(th.d); loadFont(th.t); } }
  // Colors: a custom theme picks paper, ink and accent; the in-between greys are mixed from them.
  function hexRgb(h) { var n = parseInt(String(h).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function mix(a, b, t) { var x = hexRgb(a), y = hexRgb(b); return '#' + [0, 1, 2].map(function (i) { return Math.round(x[i] + (y[i] - x[i]) * t).toString(16).padStart(2, '0'); }).join(''); }
  function lum(h) { return hexRgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce(function (s, v, i) { return s + v * [0.2126, 0.7152, 0.0722][i]; }, 0); }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  var CUSTOM_VARS = ['--paper', '--paper2', '--ink', '--muted', '--faint', '--line', '--accent', '--ok', '--display', '--text'];
  function customVars(c) {
    return { '--paper': c.paper, '--paper2': mix(c.paper, c.ink, 0.06), '--ink': c.ink, '--muted': mix(c.ink, c.paper, 0.4), '--faint': mix(c.ink, c.paper, 0.62),
      '--line': mix(c.ink, c.paper, 0.84), '--accent': c.accent, '--ok': c.accent, '--display': fontStack(c.display), '--text': fontStack(c.text) };
  }
  // theme(name) for guest-facing pages (unknown names fall back to the default); theme('') for the back office.
  // One look everywhere: black, Helvetica bold, LCD mono (the organizer's theme choice is gone)
  function theme() {
    var body = document.body;
    CUSTOM_VARS.forEach(function (v) { body.style.removeProperty(v); });
    body.removeAttribute('data-plain');
    loadFont('Share Tech Mono'); body.setAttribute('data-theme', 'house');
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', '#000000');
  }


  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function api(method, path, data) {
    var opts = { method: method, headers: {}, credentials: 'same-origin' };
    if (data !== undefined) { opts.headers['content-type'] = 'application/json'; opts.body = JSON.stringify(data); }
    return fetch('/api' + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || 'Something went wrong.'); e.status = r.status; throw e; }
        return j;
      });
    });
  }
  function say(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(say.t); say.t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function go(path, replace) { history[replace ? 'replaceState' : 'pushState']({}, '', path); route(); window.scrollTo(0, 0); }
  function formData(f) {
    var d = {};
    Array.prototype.forEach.call(f.elements, function (el) {
      if (!el.name) return;
      if (el.type === 'checkbox') d[el.name] = el.checked;
      else if (el.type === 'radio') { if (el.checked) d[el.name] = el.value; }
      else if (el.type !== 'file') d[el.name] = el.value;
    });
    return d;
  }
  function parse(s) { var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]) : null; }
  function time(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function longDate(s) { var d = parse(s); return d ? DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] : ''; }
  function shortDate(s) { var d = parse(s); return d ? d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) : '—'; }
  function whenLine(e) {
    var s = parse(e.starts_at); if (!s) return '';
    var line = longDate(e.starts_at) + ', ' + time(s);
    var x = parse(e.ends_at);
    if (x) line += (x - s < 86400000 ? ' – ' + time(x) : ' – ' + longDate(e.ends_at) + ', ' + time(x));
    return line;
  }
  function plusLabel(n) { return n ? ' +' + n : ''; }
  function copy(text, done) {
    var ok = function () { say(done || 'Copied.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { window.prompt('Copy', text); });
    else window.prompt('Copy', text);
  }
  // An event's address: rsvp.fm/<handle>/<slug> (the short id still works)
  function eventPath(e, handle) { return e.slug && handle ? '/' + handle + '/' + e.slug : '/' + e.id; }
  function pageUrl(e, handle) { return location.origin + eventPath(e, handle); }
  function logoImg(src, cls) { return src ? '<div class="logo' + (cls ? ' ' + cls : '') + '"><img src="' + esc(src) + '" alt=""></div>' : ''; }
  function csvDownload(rows, filename) {
    var q = function (v) { v = String(v == null ? '' : v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var blob = new Blob(['﻿' + rows.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }
  var fileSafe = function (s) { return String(s).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'list'; };

  // Back office pages use the house look; guest-facing pages wear the organizer's theme.
  var hdrKind = '';
  function header(kind) {
    hdrKind = kind || '';
    var h = '<a class="wordmark" href="/">rsvp<em>.fm</em></a>';
    if (kind === 'guest') h += person ? '<nav class="nav"><a href="/me" data-nav="me">Feed</a></nav>' : '';
    else if (org) h += '<nav class="nav"><a href="/" data-nav="events">Events</a><a href="/community" data-nav="community">Community</a><a href="/account" data-nav="account">Page</a></nav>';
    else if (person) h += '<nav class="nav"><a href="/me" data-nav="me">Feed</a></nav>';
    else h += '<nav class="nav"><a href="/login">Log in</a></nav>';
    // The account in use; tap to switch to another one signed in on this device
    var who = org ? org.name : person ? person.name : '';
    if (who) h = h.replace(/<\/nav>$/, '') + (/<\/nav>$/.test(h) ? '' : '<nav class="nav">') + '<button class="acct-btn" data-act="accounts" aria-label="Switch account" title="' + esc(who) + '">' +
      (org && org.logo ? '<img src="' + esc(org.logo) + '" alt="">' : esc(who.trim().charAt(0).toUpperCase())) + '</button></nav>';
    hdr.innerHTML = h + '<div id="acct-menu" class="acct-menu" hidden></div>';
    theme();
  }
  function accountsMenu() {
    var m = document.getElementById('acct-menu'); if (!m) return;
    if (!m.hidden) { m.hidden = true; return; }
    m.innerHTML = '<p class="quiet small">Loading…</p>'; m.hidden = false;
    api('GET', '/accounts').then(function (j) {
      m.innerHTML = '<span class="sc">Accounts on this device</span>' + j.accounts.map(function (a) {
        var key = a.type === 'guest' ? 'guest' : a.handle;
        return '<button class="acct-row' + (a.active ? ' on' : '') + '" data-act="switchacct" data-id="' + esc(key) + '">' +
          '<span class="acct-av">' + (a.logo ? '<img src="' + esc(a.logo) + '" alt="">' : esc(String(a.name || '?').charAt(0).toUpperCase())) + '</span>' +
          '<span class="acct-t"><b>' + esc(a.name) + '</b><small>' + (a.type === 'guest' ? esc(a.email) : '@' + esc(a.handle)) + '</small></span>' +
          '<span class="switch' + (a.active ? ' on' : '') + '" aria-hidden="true"><i></i></span></button>';
      }).join('') +
        '<div class="acts small"><a class="link small" href="/login?add=1">Add an account</a>' +
        (org ? '<button class="link small" data-act="logout">Log out of ' + esc(org.name) + '</button>' : person ? '<button class="link small" data-act="plogout">Log out</button>' : '') + '</div>';
    }).catch(function (e) { m.innerHTML = '<p class="err small">' + esc(e.message) + '</p>'; });
  }
  function setNav(name) { Array.prototype.forEach.call(hdr.querySelectorAll('[data-nav]'), function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === name); }); }
  // Host side only: a small tagline that ripples at the bottom while a page loads
  var TAGLINE = 'running spontaneous ventures properly';
  function loading() {
    var tag = org && hdrKind !== 'guest' ? '<div class="tagline" aria-hidden="true">' + TAGLINE.split('').map(function (ch, i) {
      return '<span style="animation-delay:' + (i * 45) + 'ms">' + (ch === ' ' ? '&nbsp;' : esc(ch)) + '</span>';
    }).join('') + '</div>' : '';
    main.innerHTML = '<p class="quiet center">Loading…</p>' + tag;
  }
  function showError(e) { main.innerHTML = '<div class="stack center"><p class="when">' + esc(e.message) + '</p><p><a href="/">Back</a></p></div>'; }

  // ---------- welcome, sign up, log in ----------
  function viewWelcome() {
    header();
    main.innerHTML = '<div class="stack lg">' +
      '<h1>The guestlist,<br><em>kept simply.</em></h1>' +
      '<p class="lead">Your page, your events, one link each. Your guests leave their name and RSVP; you confirm the list and take it to the door. They can ask to receive your next invitations.</p>' +
      '<div class="acts"><a class="btn" href="/signup">Create an account</a><a class="btn line" href="/login">Log in</a></div>' +
      '<hr class="rule">' +
      '<div class="stack">' +
      '<div><h2><em>i.</em> Your page</h2><p class="quiet">Your logo and a few words. Public, or private: by invitation only.</p></div>' +
      '<div><h2><em>ii.</em> Your guestlists</h2><p class="quiet">A name, a date, a place. Guests write their full name and email, bring a +1, +2 or +3 if you allow it, and RSVP.</p></div>' +
      '<div><h2><em>iii.</em> Your community</h2><p class="quiet">Everyone who RSVPs can ask to be kept posted. Next time, they hear from you first.</p></div>' +
      '</div></div>';
  }
  function viewSignup() {
    header();
    main.innerHTML = '<div class="stack lg"><div class="stack"><h1>Create an account</h1></div>' +
      '<form id="f-signup">' +
      '<label><span>Name guests will see</span><input name="name" maxlength="80" required placeholder="Your name, or your collective\'s" autocomplete="organization"></label>' +
      '<label><span>Email</span><input name="email" type="email" required autocomplete="email"></label>' +
      '<label><span>Password</span><input name="password" type="password" minlength="8" required autocomplete="new-password"></label>' +
      '<p class="err" id="err" hidden></p><button class="btn wide" type="submit">Create my account</button></form>' +
      '<p class="quiet small center">Already have one? <a href="/login">Log in</a></p></div>';
  }
  function viewLogin() {
    header();
    main.innerHTML = '<div class="stack lg"><div class="stack"><h1>' + (/[?&]add=1/.test(location.search) && (org || person) ? 'Add an account' : 'Log in') + '</h1></div>' +
      '<form id="f-login"><label><span>Email or handle</span><input name="email" required autocomplete="username" autocapitalize="none"></label>' +
      '<label><span>Password</span><input name="password" type="password" required autocomplete="current-password"></label>' +
      '<p class="err" id="err" hidden></p><button class="btn wide" type="submit">Log in</button></form>' +
      '<p class="small center"><a href="/forgot">Forgot your password?</a></p>' +
      '<p class="quiet small center">Your rsvp.fm account works here: same email, same password.</p>' +
      '<p class="quiet small center">No account yet? <a href="/signup">Create one</a></p></div>';
  }

  // ---------- tickets (beta): sold through Stripe Checkout (Apple Pay, Google Pay, cards); one QR code per ticket ----------
  function loadScript(src) {
    return new Promise(function (ok, ko) {
      if (document.querySelector('script[src="' + src + '"]')) return ok();
      var sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = function () { ko(new Error('Could not load ' + src)); }; document.head.appendChild(sc);
    });
  }
  function localInput(iso) {
    if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return '';
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function loadTix() {
    var slot = document.getElementById('tix-slot'); if (!slot) return;
    api('GET', '/events/' + current.event.id + '/tickets').then(function (j) {
      current.tix = j;
      // First time with a Stripe key: create the webhook that confirms payments (once per mode)
      if (j.stripe.connected && !loadTix.linked) { loadTix.linked = true; api('POST', '/tix/connect', {}).catch(function (e) { say(e.message); }); }
      var st = j.stripe.connected ? (j.stripe.mode === 'live' ? '' : '<p class="small"><span class="tag">test mode</span> Payments are simulated: use the card 4242 4242 4242 4242.</p>') :
        '<p class="small"><span class="tag">not connected</span> Add your Stripe secret key to the Worker to sell (see the setup notes).</p>';
      var h = '<div class="box"><span class="sc">Tickets <span class="tag">beta</span></span>' + st +
        '<label class="check"><input type="checkbox" data-act="tixreleases"' + (j.releases ? ' checked' : '') + '><span>Sell in releases<small>One ticket on sale at a time, in this order. The next opens when one sells out or you stop it.</small></span></label>' +
        '<label class="check"><input type="checkbox" data-act="tixshowleft"' + (j.show_left ? ' checked' : '') + '><span>Show how many tickets are left<small>Off: buyers only see when a ticket is sold out.</small></span></label>';
      if (j.types.length) {
        h += '<div class="stats"><div class="stat"><b>' + j.tickets + '</b><span>Sold</span></div><div class="stat"><b>' + j.checked_in + '</b><span>Checked in</span></div><div class="stat"><b style="font-size:20px">' + esc(j.revenue || '0') + '</b><span>Revenue</span></div></div>';
        h += '<div class="list">' + j.types.map(function (t) {
          return '<div class="item"><span class="main"><span class="t">' + esc(t.name) + ' · ' + esc(t.label) + '</span>' +
            (t.access_code ? '<span class="m">Secret link: ' + esc(location.host + eventPath(current.event, org.handle) + '/' + t.access_code) + '</span>' : '') + '<span class="m">' + t.sold + (t.capacity ? ' / ' + t.capacity : '') + ' sold' + (t.active ? '' : ' · sale stopped') + (t.release === 'current' ? ' · on sale now' : t.release === 'next' ? ' · next' : '') + '</span></span>' +
            '<span class="s"><button class="link small" data-act="tixactive" data-id="' + t.id + '" data-on="' + (t.active ? 1 : 0) + '">' + (t.active ? 'Stop sale' : 'Resume sale') + '</button>' +
            (t.sold ? '' : ' <button class="link small" data-act="tixdel" data-id="' + t.id + '">Delete</button>') + '</span></div>' +
            '<form class="tixcap stack" data-id="' + t.id + '" id="f-tixcap-' + t.id + '" style="gap:8px"><div class="row2">' +
            '<label><span>How many</span><input name="capacity" inputmode="numeric" placeholder="No limit" value="' + (t.capacity || '') + '" style="font-size:14px"></label>' +
            '<label><span>Sale ends</span><input name="sale_ends" type="datetime-local" value="' + esc(localInput(t.sale_ends)) + '" style="font-size:14px"></label></div>' +
            '<div class="acts small"><button class="btn small line" type="submit">Save</button>' + (t.ended ? '<span class="quiet small">Sale ended</span>' : '') + '</div></form>';
        }).join('') + '</div>';
        h += '<div class="acts small"><a class="btn small" href="/e/' + esc(current.event.id) + '/scan">Scan tickets at the door</a><a class="btn small line" href="/e/' + esc(current.event.id) + '/recap">Sales recap</a></div>';
      }
      h += '<form id="f-tixtype" class="stack"><span class="sc" style="font-size:13px">' + (j.types.length ? 'Add a ticket' : 'Sell tickets for this event') + '</span>' +
        '<label><span>Name</span><input name="name" maxlength="60" placeholder="Early bird, Regular, Door…" required></label>' +
        '<div class="row2"><label><span>Price</span><input name="price" inputmode="decimal" placeholder="300" required></label>' +
        '<label><span>Currency</span><select name="currency"><option value="mxn">MXN</option><option value="eur">EUR</option><option value="usd">USD</option><option value="gbp">GBP</option></select></label></div>' +
        '<label><span>How many (leave empty for no limit)</span><input name="capacity" inputmode="numeric" placeholder="100"></label>' +
        '<label><span>Secret word (optional)</span><input name="access_code" maxlength="30" placeholder="family" autocapitalize="none"><small class="quiet">Only people with the link ending in /this-word see this ticket.</small></label>' +
        '<p class="err" hidden></p><div class="acts"><button class="btn small" type="submit">Add the ticket</button></div></form>';
      if (j.orders.length) h += '<div class="stack"><span class="sc" style="font-size:13px">Sales</span><div class="list">' + j.orders.map(function (o) {
        var free = /^\D*0([.,]00)?$/.test(String(o.amount).replace(/\s/g, ''));
        return '<div class="item"><span class="main"><span class="t">' + esc(o.name) + ' × ' + o.qty + '</span><span class="m">' + esc(o.email) + ' · ' + esc(o.amount) + ' · ' + esc(ago(o.paid_at || o.created_at)) + '</span></span>' +
          '<span class="s"><button class="link small" data-act="refund" data-id="' + o.id + '" data-amount="' + esc(o.amount) + '" data-free="' + (free ? 1 : 0) + '">' + (free ? 'Cancel' : 'Refund') + '</button></span></div>';
      }).join('') + '</div></div>';
      slot.innerHTML = h + '</div>';
    }).catch(function (e) { slot.innerHTML = '<p class="err small">' + esc(e.message) + '</p>'; });
  }
  function buyBox(e) {
    var rel = e.tickets.some(function (t) { return t.release; });
    var sp = e.tickets.filter(function (t) { return t.special && t.active && t.left !== 0 && !t.ended; });
    // Any ticket not sold out (or closed) can be chosen, at any time; the current release comes first
    var sellable = function (t) { return rel ? t.release === 'current' || t.release === 'next' : t.left !== 0 && !t.ended; };
    var on = sp.concat(e.tickets.filter(function (t) { return !t.special && rel && t.release === 'current'; }), e.tickets.filter(function (t) { return !t.special && sellable(t) && t.release !== 'current'; }));
    var h = '<div class="card" id="buy"><p class="sc">Tickets</p>';
    if (!on.length) return h + '<h2>Sold out.</h2></div>';
    // Secret-link tickets (friends & family): set apart, on top, and chosen first
    h += '<form id="f-buy" data-id="' + esc(e.id) + '" class="stack">' + e.tickets.filter(function (t) { return t.special; }).map(function (t) {
      var off = !t.active || t.left === 0 || t.ended;
      // A ticket stub: the invitation on the left, the price and what's left after the perforation
      return '<label class="tix-special' + (off ? ' off' : '') + '"><input type="radio" name="type_id" value="' + t.id + '"' + (off ? ' disabled' : t === on[0] ? ' checked' : '') + '>' +
        '<span class="ts-main"><span class="ts-kicker">Invitation only</span><b>' + esc(t.name) + '</b>' +
        '<span class="ts-note">You\'ve been invited to access these tickets</span></span>' +
        '<span class="ts-stub"><span class="ts-price">' + esc(t.label.replace(/\.00$/, '')) + '</span>' +
        '<span class="ts-left">' + (off ? 'Sold out' : t.left !== null ? t.left + ' left' : '') + '</span></span></label>';
    }).join('') + e.tickets.filter(function (t) { return !t.special; }).map(function (t, i) {
      var off = !sellable(t);
      var left = t.left !== null && t.left !== 0 ? t.left + ' left' : '';
      var ends = ''; // the end of a sale is not shown to buyers (it still closes the ticket on time)
      var note = rel ? (t.release === 'past' ? 'Sold out' : t.release === 'next' ? left || 'Next' : [left || 'On sale now', ends].filter(Boolean).join(' · ')) :
        t.left === 0 || t.ended ? 'Sold out' : [left, ends].filter(Boolean).join(' · ');
      return '<label class="check tix-opt' + (off ? ' off' : '') + '"><input type="radio" name="type_id" value="' + t.id + '"' + (off ? ' disabled' : t === on[0] ? ' checked' : '') + '>' +
        '<span><span class="tl"><b>' + esc(t.name) + '</b> · ' + esc(t.label) + '</span>' + (note ? '<small>' + note + '</small>' : '') + '</span></label>';
    }).join('') +
      '<div class="qty"><span class="sc">How many</span><div class="stepper"><button type="button" class="step" data-act="qtystep" data-id="-1" aria-label="One less">&minus;</button>' +
      '<input name="qty" value="1" inputmode="numeric" readonly aria-label="Number of tickets"><button type="button" class="step" data-act="qtystep" data-id="1" aria-label="One more">+</button></div></div>' +
      '<label><span>Full name</span><input name="name" required autocomplete="name" value="' + esc(person ? person.name : '') + '"></label>' +
      '<label><span>Email</span><input name="email" type="email" required autocomplete="email" value="' + esc(person ? person.email : '') + '"><small class="quiet">Your QR codes are sent there.</small></label>' +
      '<label class="check"><input type="checkbox" name="optin"' + (e.optin_default === false ? '' : ' checked') + '><span>Keep me posted about ' + esc(e.host ? e.host.name : 'the organizer') + '\'s next events</span></label>' +
      '<div class="buy-total"><span class="bt-calc" id="bt-calc"></span><span class="bt-sum" id="bt-sum"></span></div>' +
      '<p class="err" hidden></p><button class="btn wide" type="submit">Pay · Apple Pay or card</button>' +
      '<p class="quiet small center">Secure payment by Stripe. One QR code per ticket.</p></form></div>';
    return h;
  }
  // "ends in 2d 4h" next to a ticket whose sale has an end; the page reloads the tickets when it is reached
  function tickCountdowns() {
    var els = document.querySelectorAll('.countdown[data-until]'); if (!els.length) return;
    var reload = false;
    els.forEach(function (el) {
      var ms = Date.parse(el.getAttribute('data-until')) - Date.now();
      if (ms <= 0) { el.textContent = 'ended'; reload = true; return; }
      var m = Math.floor(ms / 60000), d = Math.floor(m / 1440), hh = Math.floor((m % 1440) / 60), mm = m % 60, ss = Math.floor(ms / 1000) % 60;
      el.textContent = 'ends in ' + (d ? d + 'd ' + hh + 'h ' + mm + 'm' : hh ? hh + 'h ' + mm + 'm ' + ss + 's' : mm + 'm ' + ss + 's');
    });
    clearTimeout(tickCountdowns.t);
    if (reload && !tickCountdowns.reloaded) { tickCountdowns.reloaded = true; tickCountdowns.t = setTimeout(route, 2500); return; }
    if (reload) return;
    tickCountdowns.t = setTimeout(tickCountdowns, 1000);
  }
  // The quantity (− / +) and the total before paying: tickets × price, in big
  function fmtMoney(cents, cur) {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency: String(cur).toUpperCase(), minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100); } catch (x) { return (cents / 100) + ' ' + String(cur).toUpperCase(); }
  }
  function buyTotal(e) {
    var f = document.getElementById('f-buy'); if (!f || !e) return;
    var sel = f.querySelector('input[name=type_id]:checked'), q = f.elements.namedItem('qty');
    var t = sel && e.tickets.filter(function (x) { return String(x.id) === sel.value; })[0];
    var max = Math.min(10, t && t.left !== null && t.left > 0 ? t.left : 10), n = Math.max(1, Math.min(max, parseInt(q.value, 10) || 1));
    q.value = n;
    f.querySelectorAll('.step').forEach(function (b) { b.disabled = b.getAttribute('data-id') === '-1' ? n <= 1 : n >= max; });
    document.getElementById('bt-calc').textContent = t ? n + ' × ' + t.name + ' · ' + fmtMoney(t.price, t.currency) : '';
    document.getElementById('bt-sum').textContent = t ? fmtMoney(t.price * n, t.currency) : '';
  }
  // One guest's QR code (invitation links, sent the day of the event)
  function viewPass(code) {
    header('guest'); loading();
    api('GET', '/pass/' + encodeURIComponent(code)).then(function (j) {
      var e = j.event, p = j.pass;
      return loadScript('/qrcode.js').then(function () {
        var q = qrcode(0, 'M'); q.addData(p.code); q.make();
        main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">' + esc(e.host.name) + ' · Guestlist</p><h1>' + esc(e.title) + '</h1>' +
          (e.starts_at ? '<p class="when">' + esc(whenLine(e)) + '</p>' : '') + ([e.venue, e.city].filter(Boolean).length ? '<p class="quiet">' + esc([e.venue, e.city].filter(Boolean).join(', ')) + '</p>' : '') + '</div>' +
          '<div class="ticket"><div class="qr">' + q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }) + '</div><p class="sc">' + esc(p.holder) + '</p><p class="code">' + esc(p.code) + '</p>' +
          (p.checked_in_at ? '<p class="small"><span class="tag">checked in</span></p>' : '') + '</div>' +
          '<p class="quiet small center">Show this code at the door. It works once. A screenshot works too.</p></div>';
      });
    }).catch(showError);
  }
  function viewTickets(tk) {
    header('guest'); loading();
    var tries = 0;
    (function load() {
      api('GET', '/orders/' + encodeURIComponent(tk)).then(function (j) {
        var e = j.event, o = j.order;
        if (o.status === 'pending' && tries++ < 15) {
          main.innerHTML = '<div class="stack center"><p class="sc">Tickets</p><h1>Confirming your payment…</h1><p class="quiet">This takes a few seconds.</p></div>';
          return setTimeout(load, 2500);
        }
        if (o.status !== 'paid') {
          main.innerHTML = '<div class="stack center"><h1>No payment yet.</h1><p class="quiet">If you paid, your tickets arrive by email within minutes. Otherwise, <a href="' + esc(eventPath(e, e.host.handle)) + '">go back to the event</a>.</p></div>';
          return;
        }
        loadScript('/qrcode.js').then(function () {
          var h = '<div class="stack lg"><div class="stack"><p class="sc">' + esc(e.host.name) + ' · ' + o.qty + ' ticket' + (o.qty > 1 ? 's' : '') + '</p><h1>' + esc(e.title) + '</h1>' +
            (e.starts_at ? '<p class="when">' + esc(whenLine(e)) + '</p>' : '') + ([e.venue, e.city].filter(Boolean).length ? '<p class="quiet">' + esc([e.venue, e.city].filter(Boolean).join(', ')) + '</p>' : '') + '</div>' +
            '<p class="quiet small">Show a code at the door. Each works once. A screenshot works too.</p>';
          h += j.tickets.map(function (t, i) {
            var q = qrcode(0, 'M'); q.addData(t.code); q.make();
            return '<div class="ticket"><div class="qr">' + q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }) + '</div>' +
              '<p class="sc">' + esc(o.type) + ' · ' + (i + 1) + ' / ' + j.tickets.length + '</p><p class="code">' + esc(t.code) + '</p>' +
              (t.checked_in_at ? '<p class="small"><span class="tag">checked in</span></p>' : '') + '</div>';
          }).join('');
          h += '<p class="quiet small center">' + esc(o.name) + ' · ' + esc(o.amount) + '</p><p class="center"><a href="' + esc(eventPath(e, e.host.handle)) + '">Event page</a></p>';
          main.innerHTML = h + '</div>';
        });
      }).catch(showError);
    })();
  }
  // The door: camera scan (BarcodeDetector where the browser has it, jsQR otherwise) or a typed code
  // Sales recap: tickets sold per category, revenue, scans at the door
  // Revenue breakdown (estimate): ticket prices include Mexican VAT (IVA 16%); rsvp.fm commission and payment fees 10% of the gross
  var FEES = 0.10, IVA = 0.16;
  function breakdown(amounts) {
    var cur = Object.keys(amounts).filter(function (c) { return amounts[c] > 0; });
    if (!cur.length) return '';
    return cur.map(function (c) {
      var fmt = function (cents) { try { return new Intl.NumberFormat('es-MX', { style: 'currency', currency: c.toUpperCase(), maximumFractionDigits: 2 }).format(cents / 100); } catch (x) { return (cents / 100).toFixed(2) + ' ' + c.toUpperCase(); } };
      var gross = amounts[c], fees = Math.round(gross * FEES), iva = Math.round(gross * IVA / (1 + IVA)), net = gross - fees - iva;
      var line = function (k, v, cls) { return '<div class="bd-row' + (cls ? ' ' + cls : '') + '"><span>' + k + '</span><span>' + v + '</span></div>'; };
      return '<div class="box bd"><span class="sc">Revenue breakdown' + (cur.length > 1 ? ' · ' + c.toUpperCase() : '') + '</span>' +
        line('Total revenue (tickets, VAT included)', fmt(gross)) +
        line('Commission & payment fees (10%)', '− ' + fmt(fees)) +
        line('Mexican VAT (IVA 16%, included in prices)', '− ' + fmt(iva)) +
        line('Net', fmt(net), 'bd-net') +
        '<p class="quiet small">Estimate. VAT = total × 16/116, since ticket prices include it. Fees taken as 10% of the total.</p></div>';
    }).join('');
  }
  function viewRecap(id) {
    if (!org) return go('/login?next=' + encodeURIComponent('/e/' + id + '/recap'), true);
    header(); setNav('events'); loading();
    api('GET', '/events/' + id + '/tickets/recap').then(function (j) {
      var d = j.event.starts_at ? new Date(j.event.starts_at) : null;
      var rows = j.rows.filter(function (r) { return r.sold || r.active || r.capacity; });
      var pct = function (r) { return r.capacity ? Math.min(100, Math.round(r.sold * 100 / r.capacity)) : 0; };
      var h = '<div class="stack lg"><div class="stack"><p class="sc"><a href="/e/' + esc(id) + '">← Event</a></p><h1>Sales recap</h1><p class="quiet small">' + esc(j.event.title) + (d && !isNaN(d) ? ' · ' + esc(d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })) : '') + ' · updated ' + esc(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + '</p></div>' +
        '<div class="stats"><div class="stat"><b>' + j.total.sold + '</b><span>Tickets sold</span></div><div class="stat"><b style="font-size:20px">' + esc(j.total.revenue) + '</b><span>Revenue</span></div><div class="stat"><b>' + j.total.scanned + '</b><span>Scanned</span></div></div>' +
        '<div class="recap">' + rows.map(function (r) {
          return '<div class="rc-row"><div class="rc-top"><span class="rc-name">' + esc(r.name) + (r.special ? ' <span class="tag">secret link</span>' : '') + '</span><span class="rc-rev">' + esc(r.revenue) + '</span></div>' +
            '<div class="rc-bar"><i style="width:' + pct(r) + '%"></i></div>' +
            '<div class="rc-meta"><span>' + r.sold + (r.capacity ? ' / ' + r.capacity : '') + ' sold · ' + esc(r.price) + '</span><span>' + r.orders + (r.orders === 1 ? ' order' : ' orders') + ' · ' + r.scanned + ' scanned</span></div></div>';
        }).join('') + '</div>' +
        breakdown(j.total.amounts || {}) +
        (j.refunded.orders ? '<p class="quiet small">Refunded or cancelled: ' + j.refunded.orders + (j.refunded.orders === 1 ? ' order' : ' orders') + ' · ' + j.refunded.qty + ' tickets' + (j.refunded.amount ? ' · ' + esc(j.refunded.amount) : '') + ' (not counted above).</p>' : '') +
        '<div class="acts"><button class="btn small line" data-act="recapreload" data-id="' + esc(id) + '">Refresh</button></div></div>';
      main.innerHTML = h;
    }).catch(showError);
  }
  // Event report: shown once the event is over (sales may still go on). Charts are plain SVG, printable.
  function eventOver(e) {
    var end = e.ends_at ? new Date(e.ends_at) : e.starts_at ? new Date(new Date(e.starts_at).getTime() + 12 * 3600e3) : null;
    return !!end && !isNaN(end) && Date.now() > end.getTime();
  }
  function utc(s) { return new Date(String(s).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); }
  function dayKey(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function barsSvg(items, opts) {
    // items: [{label, v, v2?}] → vertical bars (v2 = lighter stacked part)
    opts = opts || {};
    var W = 640, H = 170, pad = 22, n = items.length || 1, gap = n > 40 ? 1 : 3, bw = Math.max(2, (W - gap * (n - 1)) / n);
    var max = Math.max.apply(null, items.map(function (x) { return (x.v || 0) + (x.v2 || 0); }).concat([1]));
    var every = Math.ceil(n / (opts.labels || 8));
    var g = items.map(function (x, i) {
      var h1 = (x.v || 0) / max * (H - pad - 14), h2 = (x.v2 || 0) / max * (H - pad - 14), X = i * (bw + gap);
      return '<g><title>' + esc(x.title || x.label) + ': ' + (x.v || 0) + (x.v2 ? ' + ' + x.v2 : '') + '</title>' +
        (h2 ? '<rect x="' + X.toFixed(1) + '" y="' + (H - pad - h1 - h2).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + h2.toFixed(1) + '" class="b2"/>' : '') +
        '<rect x="' + X.toFixed(1) + '" y="' + (H - pad - h1).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(h1, x.v ? 1 : 0).toFixed(1) + '" class="b1"/>' +
        (i % every === 0 || i === n - 1 && n < 14 ? '<text x="' + (X + bw / 2).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(x.label) + '</text>' : '') +
        (x.peak ? '<text x="' + (X + bw / 2).toFixed(1) + '" y="' + Math.max(10, H - pad - h1 - h2 - 4).toFixed(1) + '" text-anchor="middle" class="pk">' + ((x.v || 0) + (x.v2 || 0)) + '</text>' : '') + '</g>';
    }).join('');
    return '<svg class="rp-chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(opts.aria || 'chart') + '"><line x1="0" x2="' + W + '" y1="' + (H - pad) + '" y2="' + (H - pad) + '" class="ax"/>' + g + '</svg>';
  }
  function viewReport(id) {
    if (!org) return go('/login?next=' + encodeURIComponent('/e/' + id + '/report'), true);
    header(); setNav('events'); loading();
    api('GET', '/events/' + id + '/report').then(function (j) {
      var e = j.event, T = {}, cur = (j.types[0] || {}).currency || 'mxn';
      j.types.forEach(function (t) { T[t.id] = t; t.sold = 0; t.amount = 0; t.orders = 0; t.scanned = 0; });
      var paidTickets = 0, freeTickets = 0, gross = 0, buyers = 0;
      j.orders.forEach(function (o) { var t = T[o[1]]; if (!t) return; t.sold += o[2]; t.amount += o[3]; t.orders++; if (t.free) freeTickets += o[2]; else { paidTickets += o[2]; gross += o[3]; buyers++; } });
      j.scans.forEach(function (sc) { if (T[sc[1]]) T[sc[1]].scanned++; });
      var guestPasses = 0; Object.keys(j.issued).forEach(function (k) { if (!T[k]) guestPasses += j.issued[k]; });
      var scanned = j.scans.length, issued = Object.keys(j.issued).reduce(function (a, k) { return a + j.issued[k]; }, 0);
      var fees = Math.round(gross * 0.10), iva = Math.round(gross * 16 / 116), net = gross - fees - iva;
      var M = function (c) { return fmtMoney(c, cur); }, M0 = function (c) { return fmtMoney(Math.round(c / 100) * 100, cur).replace(/[.,]00$/, ''); };
      var start = e.starts_at ? new Date(e.starts_at) : null;
      var dateTxt = start && !isNaN(start) ? start.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
      // sales per day (paid tickets dark, invitations light), last 45 days of activity
      var byDay = {}; j.orders.forEach(function (o) { var t = T[o[1]]; if (!t) return; var k = dayKey(utc(o[0])); byDay[k] = byDay[k] || { v: 0, v2: 0 }; if (t.free) byDay[k].v2 += o[2]; else byDay[k].v += o[2]; });
      var keys = Object.keys(byDay).sort(), sales = [];
      if (keys.length) {
        var d0 = new Date(keys[0] + 'T12:00'), d1 = new Date(keys[keys.length - 1] + 'T12:00');
        if (start && start > d1) d1 = new Date(dayKey(start) + 'T12:00');
        if ((d1 - d0) / 864e5 > 45) d0 = new Date(d1.getTime() - 45 * 864e5);
        for (var d = new Date(d0); d <= d1; d = new Date(d.getTime() + 864e5)) { var k = dayKey(d), b = byDay[k] || { v: 0, v2: 0 }; sales.push({ key: k, label: d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), title: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }), v: b.v, v2: b.v2 }); }
      }
      var peak = sales.reduce(function (a, x) { return x.v > (a ? a.v : 0) ? x : a; }, null); if (peak) peak.peak = true;
      var evDay = start ? dayKey(start) : '', onDay = (byDay[evDay] || { v: 0 }).v;
      // door arrivals per hour
      var byHour = {}; j.scans.forEach(function (sc) { var dt = utc(sc[0]); var k = dayKey(dt) + ' ' + ('0' + dt.getHours()).slice(-2); byHour[k] = (byHour[k] || 0) + 1; });
      var hk = Object.keys(byHour).sort(), door = [];
      if (hk.length) { var h0 = new Date(hk[0].replace(' ', 'T') + ':00'), h1 = new Date(hk[hk.length - 1].replace(' ', 'T') + ':00'); for (var h = new Date(h0); h <= h1; h = new Date(h.getTime() + 36e5)) { var kk = dayKey(h) + ' ' + ('0' + h.getHours()).slice(-2); door.push({ label: ('0' + h.getHours()).slice(-2) + 'h', v: byHour[kk] || 0 }); } }
      var dpeak = door.reduce(function (a, x) { return x.v > (a ? a.v : 0) ? x : a; }, null); if (dpeak) dpeak.peak = true;
      var pct = function (a, b) { return b ? Math.round(a * 100 / b) + '%' : '—'; };
      var catRows = j.types.filter(function (t) { return t.sold || t.capacity; });
      var countries = (j.views.countries || []).filter(function (c) { return c.country; }).slice(0, 6), cmax = countries.length ? countries[0].n : 1;
      var refs = (j.refs || []).filter(function (r) { return r.visits; });
      var ins = [];
      if (peak && peak.v) ins.push('Best sales day: <b>' + esc(peak.title) + '</b>, ' + peak.v + ' tickets.');
      if (onDay) ins.push('<b>' + onDay + '</b> tickets sold on the day itself (' + pct(onDay, paidTickets) + ').');
      if (issued) ins.push('<b>' + pct(scanned, issued) + '</b> of the tickets and passes were scanned at the door (' + scanned + ' of ' + issued + ').');
      if (dpeak && dpeak.v) ins.push('Busiest hour at the door: <b>' + dpeak.label + '</b>, ' + dpeak.v + ' arrivals.');
      if (j.views.total && buyers) ins.push('<b>' + (buyers * 100 / j.views.total).toFixed(1) + '%</b> of page visits ended in a purchase (' + buyers + ' orders, ' + j.views.total + ' visits).');
      var h = '<div class="stack lg report">' +
        '<div class="rp-head">' + (e.photo ? '<img src="' + esc(e.photo) + '" alt="">' : '') + '<div class="stack" style="gap:6px"><p class="sc"><a href="/e/' + esc(id) + '" class="noprint">← Event</a><span class="printonly">' + esc(j.org.name) + '</span> · Report</p><h1>' + esc(e.title) + '</h1>' +
        '<p class="quiet">' + esc([dateTxt, [e.venue, e.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ')) + '</p>' +
        '<p class="quiet small">Figures as of ' + esc(new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) + (eventOver(e) ? '' : ' · the event is not over yet') + '</p>' +
        '<div class="acts noprint"><button class="btn small line" data-act="print">Print / PDF</button></div></div></div>' +
        '<div class="rp-kpis">' +
          '<div><b>' + scanned + '</b><span>At the door</span><i>' + (issued ? pct(scanned, issued) + ' show-up' : '') + '</i></div>' +
          '<div><b>' + (paidTickets + freeTickets) + '</b><span>Tickets</span><i>' + paidTickets + ' sold · ' + freeTickets + ' invitations</i></div>' +
          '<div><b>' + esc(M0(gross)) + '</b><span>Revenue</span><i>VAT included</i></div>' +
          '<div><b>' + esc(M0(net)) + '</b><span>Net (estimate)</span><i>after fees and IVA</i></div>' +
        '</div>' +
        (ins.length ? '<div class="rp-insights">' + ins.map(function (x) { return '<p>' + x + '</p>'; }).join('') + '</div>' : '') +
        '<section class="rp-sec"><h2>Tickets by category</h2><div class="recap">' + catRows.map(function (t) {
          var w = t.capacity ? Math.min(100, Math.round(t.sold * 100 / t.capacity)) : 0;
          return '<div class="rc-row"><div class="rc-top"><span class="rc-name">' + esc(t.name) + (t.secret ? ' <span class="tag">secret link</span>' : '') + '</span><span class="rc-rev">' + (t.free ? 'free' : esc(M(t.amount))) + '</span></div>' +
            (t.capacity ? '<div class="rc-bar"><i style="width:' + w + '%"></i></div>' : '') +
            '<div class="rc-meta"><span>' + t.sold + (t.capacity ? ' / ' + t.capacity : '') + (t.free ? ' invited' : ' sold · ' + esc(t.label)) + '</span><span>' + t.scanned + ' at the door' + (t.sold ? ' (' + pct(t.scanned, t.sold) + ')' : '') + '</span></div></div>';
        }).join('') + (guestPasses ? '<div class="rc-row"><div class="rc-top"><span class="rc-name">Guestlist passes</span><span class="rc-rev">free</span></div><div class="rc-meta"><span>' + guestPasses + ' passes</span><span></span></div></div>' : '') + '</div></section>' +
        (gross ? '<section class="rp-sec">' + breakdown((function () { var o = {}; o[cur] = gross; return o; })()) + '</section>' : '') +
        (sales.length ? '<section class="rp-sec"><h2>Sales over time</h2>' + barsSvg(sales, { aria: 'Tickets per day', labels: 8 }) + '<p class="rp-legend"><i class="k1"></i> tickets sold <i class="k2"></i> invitations</p></section>' : '') +
        (door.length ? '<section class="rp-sec"><h2>Arrivals at the door</h2>' + barsSvg(door, { aria: 'Arrivals per hour', labels: 12 }) + '</section>' : '') +
        (j.views.total ? '<section class="rp-sec"><h2>Audience</h2><div class="rp-kpis small' + (j.guests.total ? '' : ' two') + '"><div><b>' + j.views.total + '</b><span>Page visits</span></div><div><b>' + buyers + '</b><span>Orders</span></div>' + (j.guests.total ? '<div><b>' + j.guests.confirmed + '</b><span>RSVPs confirmed</span><i>' + j.guests.people + ' people</i></div>' : '') + '</div>' +
          (countries.length ? '<div class="rp-countries">' + countries.map(function (c) { return '<div><span>' + esc(c.country) + '</span><i style="width:' + Math.max(2, Math.round(c.n * 100 / cmax)) + '%"></i><b>' + c.n + '</b></div>'; }).join('') + '</div>' : '') + '</section>' : '') +
        (refs.length ? '<section class="rp-sec"><h2>Referral links</h2><div class="list">' + refs.map(function (r) {
          var t = 0, a = 0; j.orders.forEach(function (o) { if (o[4] === r.code) { t += o[2]; a += o[3]; } });
          return '<div class="item"><span class="main"><span class="t">' + esc(r.label) + '</span><span class="m">' + r.visits + ' visits · ' + t + ' tickets' + (a ? ' · ' + esc(M(a)) : '') + '</span></span></div>';
        }).join('') + '</div></section>' : '') +
        (j.refunded.orders ? '<p class="quiet small">Refunded or cancelled, not counted above: ' + j.refunded.orders + ' orders, ' + j.refunded.qty + ' tickets' + (j.refunded.amount ? ', ' + esc(j.refunded.amount) : '') + '.</p>' : '') +
        '<p class="quiet small">Net = revenue − 10% commission and payment fees − IVA (16%, included in prices: revenue × 16/116). An estimate: the exact fees are in Stripe.</p>' +
        '</div>';
      main.innerHTML = h;
    }).catch(showError);
  }
  function viewScan(id) {
    if (!org) return go('/login?next=' + encodeURIComponent('/e/' + id + '/scan'), true);
    header(); stopScan();
    main.innerHTML = '<div class="stack lg"><div class="toolbar"><h1>Door</h1><a class="btn small line" href="/e/' + esc(id) + '">Back</a></div>' +
      '<div id="scan-res" class="scan-res idle"><b>Ready</b><span>Point the camera at a ticket.</span></div>' +
      '<div class="scanbox"><video id="scan-v" playsinline muted></video><canvas id="scan-c" hidden></canvas></div>' +
      '<form id="f-scan" class="copyfield"><input name="code" placeholder="Or type the code" autocapitalize="characters" autocomplete="off" style="font-size:16px"><button class="btn small" type="submit">Check</button></form></div>';
    scanState.event = id;
    startCamera(function (txt) { checkTicket(id, txt); });
  }
  function startCamera(onCode) {
    var v = document.getElementById('scan-v'), last = '', lastAt = 0;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { var r0 = document.getElementById('scan-res'); if (r0) r0.innerHTML = '<b>No camera</b><span>Type the codes below.</span>'; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(function (stream) {
      scanState.stream = stream; v.srcObject = stream; v.play();
      var det = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
      var ready = det ? Promise.resolve() : loadScript('/jsqr.js');
      ready.then(function () {
        var c = document.getElementById('scan-c'), ctx2 = c.getContext('2d', { willReadFrequently: true });
        scanState.timer = setInterval(function () {
          if (!v.videoWidth || scanState.busy) return;
          var found = function (txt) { if (!txt) return; var now = Date.now(); if (txt === last && now - lastAt < 4000) return; last = txt; lastAt = now; onCode(txt); };
          if (det) det.detect(v).then(function (r) { if (r[0]) found(r[0].rawValue); }).catch(function () {});
          else { c.width = v.videoWidth; c.height = v.videoHeight; ctx2.drawImage(v, 0, 0); var img = ctx2.getImageData(0, 0, c.width, c.height); var r = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' }); if (r) found(r.data); }
        }, 250);
      });
    }).catch(function () { var r = document.getElementById('scan-res'); if (r) r.innerHTML = '<b>No camera</b><span>Allow the camera, or type the codes.</span>'; });
  }
  var scanState = {};
  function stopScan() {
    if (!scanState) { scanState = {}; return; }
    if (scanState.timer) clearInterval(scanState.timer);
    if (scanState.stream) scanState.stream.getTracks().forEach(function (t) { t.stop(); });
    scanState = {};
  }
  function checkTicket(id, txt) {
    scanState.busy = true;
    (scanState.door ? api('POST', '/door/checkin', { door: scanState.door, code: txt }) : api('POST', '/events/' + id + '/checkin', { code: txt })).then(function (r) {
      if (scanState.door && typeof r.inside === 'number') { var cnt = document.getElementById('door-count'); if (cnt) cnt.textContent = r.inside + ' / ' + r.total + ' in'; }
      var el = document.getElementById('scan-res'); if (!el) return;
      el.className = 'scan-res ' + (r.result === 'ok' ? 'ok' : r.result === 'used' ? 'used' : 'bad');
      el.innerHTML = '<b>' + esc(r.message) + '</b><span>' + esc([r.holder, r.type].filter(Boolean).join(' · ')) + (r.at ? ' · at ' + esc(ago(r.at)) : '') + '</span>';
      if (navigator.vibrate) navigator.vibrate(r.result === 'ok' ? 80 : [60, 60, 60]);
    }).catch(function (e) { say(e.message); }).then(function () { setTimeout(function () { scanState.busy = false; }, 900); });
  }

  // rsvp.fm/scan: the door, for whoever scans (no account): a door code per event, then the camera
  function viewDoor() {
    stopScan(); header('guest');
    var saved = ''; try { saved = localStorage.getItem('door') || ''; } catch (e) {}
    var ask = function (err) {
      main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">Door</p><h1>Scan tickets</h1></div>' +
        '<form id="f-door"><label><span>Door code</span><input name="door" required autocapitalize="none" autocomplete="off" placeholder="The code the organizer gave you" style="font-size:16px"></label>' +
        '<p class="err"' + (err ? '' : ' hidden') + '>' + esc(err || '') + '</p><button class="btn wide" type="submit">Open the scanner</button></form></div>';
    };
    if (!saved) return ask();
    api('POST', '/door', { door: saved }).then(function (j) {
      var e = j.event;
      main.innerHTML = '<div class="stack lg"><div class="toolbar"><div class="stack" style="gap:4px"><p class="sc">Door · ' + esc(saved) + '</p><h1 style="font-size:28px">' + esc(e.title) + '</h1></div>' +
        '<button class="btn small line" data-act="doorout">Change</button></div>' +
        '<p class="when" id="door-count">' + j.inside + ' / ' + j.total + ' in</p>' +
        '<div id="scan-res" class="scan-res idle"><b>Ready</b><span>Point the camera at a QR code.</span></div>' +
        '<div class="scanbox"><video id="scan-v" playsinline muted></video><canvas id="scan-c" hidden></canvas></div>' +
        '<form id="f-scan" class="copyfield"><input name="code" placeholder="Or type the code" autocapitalize="characters" autocomplete="off" style="font-size:16px"><button class="btn small" type="submit">Check</button></form></div>';
      scanState.door = saved; scanState.event = 'door';
      startCamera(function (txt) { checkTicket('door', txt); });
    }).catch(function (e) { try { localStorage.removeItem('door'); } catch (x) {} ask(e.message); });
  }

  // ---------- forgotten password: a magic link by email ----------
  function viewForgot() {
    header();
    main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">Forgot your password</p><h1>Get a login link</h1></div>' +
      '<p class="quiet">Enter your handle or your email. We send a link to the email of the account: it logs you in, then you choose a new password.</p>' +
      '<form id="f-forgot"><label><span>Handle or email</span><input name="login" required autocomplete="username" autocapitalize="none"></label>' +
      '<p class="err" id="err" hidden></p><button class="btn wide" type="submit">Send me a link</button></form>' +
      '<p class="quiet small center"><a href="/login">Back to log in</a></p></div>';
  }
  function viewReset() {
    header(); loading();
    var k = new URLSearchParams(location.search).get('k') || '';
    api('POST', '/magic', { k: k }).then(function (j) {
      org = j.org; person = j.person || person;
      history.replaceState({}, '', '/reset');
      header();
      var as = j.org ? 'org' : 'guest', name = j.org ? j.org.name : j.person.name;
      main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">Logged in as ' + esc(name) + '</p><h1>Choose a new password</h1></div>' +
        '<form id="f-newpass" data-as="' + as + '"><label><span>New password</span><input name="password" type="password" minlength="8" required autocomplete="new-password"></label>' +
        '<p class="err" id="err" hidden></p><button class="btn wide" type="submit">Save the password</button></form>' +
        '<p class="quiet small center"><a href="' + (j.org ? '/' : '/me') + '">Skip for now</a></p></div>';
    }).catch(function (e) {
      main.innerHTML = '<div class="stack center"><p class="when">' + esc(e.message) + '</p><p><a href="/forgot">Get a new link</a></p></div>';
    });
  }

  // ---------- organizer: page settings ----------
  function viewAccount() {
    if (!org) return go('/login', true);
    header(); setNav('account');
    var inv = location.origin + '/' + org.handle + '?i=' + org.invite_token;
    main.innerHTML = '<div class="stack lg"><div class="toolbar"><h1>Your page</h1><a class="btn small line" href="/' + esc(org.handle) + '">View</a></div>' + newsBox() +
      '<div class="stack"><span class="sc">Logo</span><div class="box" style="align-items:center">' + (org.logo ? logoImg(org.logo) : '<p class="quiet small">No logo yet. A square or wide mark on a transparent background looks best.</p>') +
      '<div class="acts"><label class="btn small line" style="flex-direction:row;cursor:pointer">' + (org.logo ? 'Replace' : 'Upload a logo') + '<input type="file" id="up-logo" accept="image/png,image/jpeg,image/webp" hidden></label>' +
      (org.logo ? '<button class="link small" data-act="rmlogo">Remove</button>' : '') + '</div></div></div>' +
      '<form id="f-account">' +
      '<label><span>Address</span><span class="prefix"><em>' + esc(location.host) + '/</em><input name="handle" maxlength="30" required autocapitalize="none" autocomplete="off" value="' + esc(org.handle) + '"></span></label>' +
      '<label><span>Name</span><input name="name" maxlength="80" required value="' + esc(org.name) + '"></label>' +
      '<label><span>Bio</span><textarea name="bio" maxlength="600" placeholder="A few words about you, your nights, your music.">' + esc(org.bio) + '</textarea></label>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">Who can see your events</span><div class="seg">' +
      '<label><input type="radio" name="visibility" value="public"' + (org.visibility !== 'private' ? ' checked' : '') + '><span>Everyone</span></label>' +
      '<label><input type="radio" name="visibility" value="private"' + (org.visibility === 'private' ? ' checked' : '') + '><span>By invitation</span></label></div>' +
      '<p class="quiet small">By invitation: visitors see your name, logo and bio, and can request an invitation. People you accept, people who RSVP\'d to one of your events, and people with your invitation link see your events.</p></div>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">Who can join your community</span><div class="seg">' +
      '<label><input type="radio" name="join" value="open"' + (org.join !== 'approval' ? ' checked' : '') + '><span>Anyone</span></label>' +
      '<label><input type="radio" name="join" value="approval"' + (org.join === 'approval' ? ' checked' : '') + '><span>On request</span></label></div>' +
      '<p class="quiet small">On request: everyone who joins your page or RSVPs asks to join, and you confirm them in Community. People with your invitation links join right away.</p></div>' +
      '<p class="err" id="err" hidden></p><button class="btn" type="submit">Save</button></form>' +
      '<div class="box"><span class="sc">Invitation link to your page</span><span class="linkline">' + esc(inv.replace(/^https?:\/\//, '')) + '</span>' +
      '<p class="quiet small">Whoever opens it can see your events and join your community, even when your page is by invitation.</p>' +
      '<div class="acts"><button class="btn small" data-act="copylink" data-id="' + esc(inv) + '">Copy link</button><button class="link small" data-act="newinvite">Make a new link</button></div></div>' +
      (org.beta ? '<div class="box" id="api-box"><span class="sc">Assistant access</span><p class="quiet small">Lets an assistant (your WhatsApp agent) read your events, guests and sales, send invitations and messages, and adjust ticket stock. Never refunds, payments or your account.</p><div id="api-list" class="small quiet">…</div>' +
        '<div class="acts"><button class="btn small line" data-act="apinew">Create a token</button></div></div>' : '') +
      '<hr class="rule"><p class="quiet small">' + esc(org.email) + ' · <button class="link small" data-act="logout">Log out</button></p></div>';
    loadNews(); if (org.beta) loadTokens();
  }
  function loadTokens(fresh) {
    var el = document.getElementById('api-list'); if (!el) return;
    api('GET', '/tokens').then(function (j) {
      var h = fresh ? '<div class="stack" style="gap:6px;margin:8px 0"><span class="sc" style="font-size:12px">Your new token: copy it now, it is shown only once</span><span class="linkline" style="word-break:break-all">' + esc(fresh) + '</span><div class="acts"><button class="btn small" data-act="copytoken" data-id="' + esc(fresh) + '">Copy token</button></div></div>' : '';
      h += j.tokens.length ? '<div class="list">' + j.tokens.map(function (t) {
        return '<div class="item"><span class="main"><span class="t">' + esc(t.name) + '</span><span class="m">Created ' + esc(ago(t.created_at)) + (t.last_used_at ? ' · used ' + esc(ago(t.last_used_at)) : ' · never used') + '</span></span><span class="s"><button class="link small" data-act="apidel" data-id="' + t.id + '">Revoke</button></span></div>';
      }).join('') + '</div>' : '<p class="quiet small">No token yet.</p>';
      el.innerHTML = h;
    }).catch(function (e) { el.textContent = e.message; });
  }
  // Logos keep their shape and transparency; resized in the browser.
  function prepareLogo(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 640, s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var out = c.toDataURL('image/png');
        if (out.length > 1100000) { out = c.toDataURL('image/webp', 0.9); if (!/^data:image\/webp/.test(out) || out.length > 1100000) out = c.toDataURL('image/jpeg', 0.88); }
        resolve(out);
      };
      img.onerror = function () { reject(new Error('This file could not be read as an image.')); };
      img.src = url;
    });
  }

  // ---------- organizer: community ----------
  function viewCommunity() {
    if (!org) return go('/login', true);
    header(); setNav('community'); loading();
    api('GET', '/community').then(function (j) {
      viewCommunity.list = j.contacts;
      var req = j.contacts.filter(function (c) { return c.status === 'requested'; });
      var mem = j.contacts.filter(function (c) { return c.status === 'member'; });
      var h = '<div class="stack lg"><h1>Community</h1>' +
        '<div class="stats"><div class="stat"><b>' + mem.length + '</b><span>Members</span></div><div class="stat"><b>' + mem.filter(function (c) { return c.consent; }).length + '</b><span>Keep me posted</span></div>' +
        '<div class="stat"><b>' + req.length + '</b><span>Requests</span></div></div>';
      var gone = j.contacts.filter(function (c) { return c.status === 'left'; }).length;
      if (gone) h += '<p class="quiet small">' + gone + (gone === 1 ? ' person' : ' people') + ' left your community: they no longer receive your invitations, news or messages.</p>';
      if (req.length) {
        h += '<div class="stack"><h3>Invitation requests</h3><div class="list">' + req.map(function (c) {
          return '<div class="guest"><span class="n">' + esc(c.name || c.email) + '</span><span class="s"><button class="btn small" data-act="member" data-id="' + c.id + '" data-to="member">Accept</button><button class="link small" data-act="member" data-id="' + c.id + '" data-to="declined">Decline</button></span>' +
            '<span class="e">' + esc(c.email) + (c.note ? ' · ' + esc(c.note) : '') + '</span></div>';
        }).join('') + '</div></div>';
      }
      h += '<div class="stack"><h3>Members</h3>';
      if (!mem.length) h += '<p class="quiet">Everyone who RSVPs to your events, or asks to be kept posted on your page, appears here.</p>';
      else h += '<div class="list">' + mem.map(function (c) {
        return '<div class="guest"><span class="n">' + esc(c.name || c.email) + '</span><span class="s">' + (c.consent ? '<span class="tag confirmed" title="Agreed to receive your next invitations">Keep me posted</span>' : '') + '</span>' +
          '<span class="e">' + esc(c.email) + (c.has_account ? ' · on rsvp.fm' : '') + (c.source ? ' · ' + esc(c.source) : '') + '</span></div>';
      }).join('') + '</div><div class="acts"><button class="btn small line" data-act="commcsv">Export CSV</button></div>';
      main.innerHTML = h + '</div></div>';
    }).catch(showError);
  }

  // ---------- Revenue Splitter (SIMULATION: no real money moves) ----------
  var SPL = window.RSVPSplitter, spState = null;
  var ROLE_LABEL = { organizer: 'Organizer', venue: 'Venue', dj: 'DJ', other: 'Other' };
  function m2(cents, cur) { try { return new Intl.NumberFormat('en', { style: 'currency', currency: String(cur || 'eur').toUpperCase(), minimumFractionDigits: 2, maximumFractionDigits: 2 }).format((cents || 0) / 100); } catch (x) { return ((cents || 0) / 100).toFixed(2) + ' ' + String(cur).toUpperCase(); } }
  function pct2(bp) { return String(Math.round(bp) / 100) + '%'; }
  function simBanner() { return '<div class="sim-banner" role="note">Simulation — no real money moves</div>'; }
  function dateTxt(d) { if (!d) return '—'; var x = new Date(d + 'T12:00'); return isNaN(x) ? d : x.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
  function partnerLink(p) { return location.origin + '/split/p/' + p.token; }
  function statusTag(p) {
    var t = p.status === 'accepted' ? (p.approved ? 'approved' : 'accepted') : p.status;
    return '<span class="tag sp-' + t + '">' + t + '</span>';
  }
  function splitBox(e) {
    if (!org || !org.splitter) return '';
    setTimeout(function () {
      var el = document.getElementById('split-slot'); if (!el) return;
      api('GET', '/sim/pools?event=' + encodeURIComponent(e.id)).then(function (j) {
        el.innerHTML = (j.pools.length ? '<div class="list">' + j.pools.map(function (p) {
          return '<a class="item" href="/split/' + esc(p.id) + '"><span class="main"><span class="t">' + esc(p.name) + '</span><span class="m">' + p.partners + ' partners · ' + m2(p.price, p.currency) + ' · ' + (p.cancelled ? 'cancelled' : p.locked ? 'split locked' : 'split open') + '</span></span><span class="s">→</span></a>';
        }).join('') + '</div>' : '<p class="quiet small">Share this event\'s revenue between partners: organizers, venue, DJs.</p>') +
          '<div class="acts"><a class="btn small line" href="/split/new?event=' + esc(e.id) + '">Create a pool</a></div>';
      }).catch(function (x) { el.textContent = x.message; });
    }, 0);
    return '<div class="box"><span class="sc">Revenue Splitter · Simulation</span><div id="split-slot"><p class="quiet small">…</p></div></div>';
  }
  function viewSplitList() {
    if (!org) return go('/login?next=/split', true);
    header(); setNav('events'); loading();
    api('GET', '/sim/pools').then(function (j) {
      main.innerHTML = simBanner() + '<div class="stack lg"><div class="toolbar"><h1>Revenue Splitter</h1><a class="btn small" href="/split/new">New pool</a></div>' +
        '<p class="quiet">Various partners, one ticket sale: the revenue is shared automatically between organizers, venue and DJs. This is a simulation.</p>' +
        (j.pools.length ? '<div class="list">' + j.pools.map(function (p) {
          return '<a class="item" href="/split/' + esc(p.id) + '"><span class="main"><span class="t">' + esc(p.name) + '</span><span class="m">' + esc(dateTxt(p.event_date)) + ' · ' + p.partners + ' partners · ' + (p.locked ? 'locked' : 'open') + '</span></span><span class="s">→</span></a>';
        }).join('') + '</div>' : '<p class="quiet small">No pool yet.</p>') + '</div>';
    }).catch(showError);
  }
  function viewSplitNew() {
    if (!org) return go('/login?next=/split/new', true);
    header(); setNav('events'); loading();
    var evId = new URLSearchParams(location.search).get('event') || '';
    (evId ? api('GET', '/events/' + evId).then(function (j) { return j.event; }) : Promise.resolve(null)).then(function (e) {
      main.innerHTML = simBanner() + '<div class="stack lg"><div class="stack"><p class="sc">Revenue Splitter</p><h1>New pool</h1>' + (e ? '<p class="quiet">For ' + esc(e.title) + '</p>' : '') + '</div>' +
        '<form id="f-spnew" class="stack">' + (e ? '<input type="hidden" name="event_id" value="' + esc(e.id) + '">' : '') +
        '<label><span>Name</span><input name="name" required maxlength="100" value="' + esc(e ? e.title : '') + '"></label>' +
        '<label><span>Date</span><input name="event_date" type="date" required value="' + esc(e && e.starts_at ? String(e.starts_at).slice(0, 10) : '') + '"></label>' +
        '<div class="row2"><label><span>Ticket price</span><input name="price" inputmode="decimal" required placeholder="25"></label>' +
        '<label><span>Currency</span><select name="currency"><option value="eur">EUR</option><option value="mxn">MXN</option><option value="usd">USD</option><option value="gbp">GBP</option></select></label></div>' +
        '<label><span>Capacity</span><input name="capacity" type="number" min="1" required placeholder="400"></label>' +
        '<label class="check"><input type="checkbox" name="with_me" checked><span>' + esc(org.name) + ' takes part as an organizer (principal partner)</span></label>' +
        '<p class="err" hidden></p><button class="btn" type="submit">Create the pool</button></form></div>';
    }).catch(showError);
  }
  function viewSplit(id) {
    if (!org) return go('/login?next=' + encodeURIComponent('/split/' + id), true);
    header(); setNav('events'); loading();
    api('GET', '/sim/pools/' + id).then(function (d) { spState = d; renderSplit(); }).catch(showError);
  }
  function renderSplit() {
    var d = spState, P = d.pool, st = d.state, cur = P.currency;
    var stateLine = P.locked ? '<span class="tag sp-approved">locked</span> Every partner approved this split.' :
      !st.valid ? '<span class="tag sp-declined">invalid</span> ' + esc(st.errors[0] || '') :
      '<span class="tag">open</span> Approved by ' + st.approved + ' of ' + st.count + ' partners.';
    var h = simBanner() + '<div class="stack lg">' +
      '<div class="stack"><p class="sc"><a href="' + (P.event ? '/e/' + esc(P.event.id) : '/split') + '">← ' + (P.event ? esc(P.event.title) : 'Pools') + '</a> · Revenue Splitter</p><h1>' + esc(P.name) + '</h1>' +
      '<p class="quiet">' + esc(dateTxt(P.event_date)) + ' · ' + m2(P.price, cur) + ' a ticket · ' + P.capacity + ' capacity</p></div>' +
      // partners
      '<section class="stack"><h2 class="sp-h">Partners</h2><div class="list">' + d.partners.map(function (p) {
        var demo = p.status === 'invited' ? '<button class="link small" data-act="spact" data-id="' + p.id + ':accept">Accept</button><button class="link small" data-act="spact" data-id="' + p.id + ':decline">Decline</button>' :
          p.status === 'accepted' ? (p.approved ? '<button class="link small" data-act="spact" data-id="' + p.id + ':unapprove">Withdraw approval</button>' : '<button class="link small" data-act="spact" data-id="' + p.id + ':approve"' + (st.valid ? '' : ' disabled') + '>Approve</button>') :
          '<button class="link small" data-act="spact" data-id="' + p.id + ':accept">Accept</button>';
        return '<div class="item sp-partner"><span class="main"><span class="t">' + esc(p.name) + (p.principal ? ' <span class="tag">principal</span>' : '') + ' ' + statusTag(p) + '</span>' +
          '<span class="m">' + esc(ROLE_LABEL[p.role] || p.role) + (p.handle ? ' · @' + esc(p.handle) : '') + (p.email && !p.handle ? ' · ' + esc(p.email) : '') + '</span>' +
          '<span class="sp-demo"><span class="quiet small">As this partner:</span> ' + demo + '</span></span>' +
          '<span class="s sp-links"><button class="link small" data-act="copytext" data-id="' + esc(partnerLink(p)) + '">Copy link</button><a class="link small" href="/split/p/' + esc(p.token) + '" target="_blank">Open</a>' +
          (p.principal ? '' : '<button class="link small" data-act="spdel" data-id="' + p.id + '">Remove</button>') + '</span></div>';
      }).join('') + '</div>' +
      '<form id="f-spinvite" class="sp-invite"><input name="who" required placeholder="rsvp.fm handle or email" autocapitalize="none"><select name="role"><option value="organizer">Organizer</option><option value="venue">Venue</option><option value="dj">DJ</option><option value="other">Other</option></select><button class="btn small" type="submit">Invite</button><p class="err" hidden></p></form>' +
      '<p class="quiet small">Each partner gets a private link to accept, approve the split and follow sales. In the simulation no email is sent: copy the link, or act as the partner with the buttons above.</p></section>' +
      // split
      '<section class="stack"><h2 class="sp-h">Split</h2><p class="small">' + stateLine + '</p>' +
      '<form id="f-spsplit" class="stack"><div class="sp-table"><div class="sp-tr sp-th"><span>Partner</span><span>Role</span><span>Fixed, paid first</span><span>% of the rest</span><span>Principal</span></div>' +
      d.partners.filter(function (p) { return p.status !== 'declined'; }).map(function (p) {
        return '<div class="sp-tr"><span>' + esc(p.name) + '</span><span><select name="role_' + p.id + '">' + ['organizer', 'venue', 'dj', 'other'].map(function (r) { return '<option value="' + r + '"' + (p.role === r ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>'; }).join('') + '</select></span>' +
          '<span><input name="fixed_' + p.id + '" inputmode="decimal" value="' + (p.fixed ? (p.fixed / 100) : '') + '" placeholder="0"></span>' +
          '<span><input name="pct_' + p.id + '" inputmode="decimal" value="' + (p.pct_bp ? p.pct_bp / 100 : '') + '" placeholder="0" class="sp-pct"></span>' +
          '<span><input type="radio" name="principal" value="' + p.id + '"' + (p.principal ? ' checked' : '') + ' aria-label="Principal"></span></div>';
      }).join('') + '</div><p class="small" id="sp-total"></p>' +
      '<p class="quiet small">Percentages share what is left after the fixed amounts and must total exactly 100%. Rounding remainders go to the principal partner. Saving resets every approval.</p>' +
      '<p class="err" hidden></p><div class="acts"><button class="btn small" type="submit">Save the split</button></div></form></section>' +
      // simulator
      '<section class="stack"><h2 class="sp-h">Simulator</h2>' +
      '<div class="sp-sim"><label><span>Tickets sold</span><input id="sp-sold" type="range" min="0" max="' + Math.max(1, P.capacity) + '" value="' + P.sold + '"></label><input id="sp-soldn" type="number" min="0" max="' + P.capacity + '" value="' + P.sold + '" aria-label="Tickets sold"></div>' +
      '<label class="check"><input type="checkbox" id="sp-cancel"' + (P.cancelled ? ' checked' : '') + '><span>Scenario: the event is cancelled</span></label>' +
      '<div id="sp-results"></div>' +
      '<details class="sp-params"><summary class="small">Parameters</summary><form id="f-spparams" class="stack" style="margin-top:12px"><div class="sp-grid">' +
      [['fee_pct', 'Payment fees %', P.params.fee_pct], ['fee_fixed', 'Payment fees per ticket', P.params.fee_fixed / 100], ['commission_pct', 'rsvp.fm commission %', P.params.commission_pct], ['reserve_pct', 'Reserve %', P.params.reserve_pct], ['payout_days', 'Payout: days after the event', P.params.payout_days], ['reserve_days', 'Reserve release: days after', P.params.reserve_days]].map(function (x) {
        return '<label><span>' + x[1] + '</span><input name="' + x[0] + '" inputmode="decimal" value="' + x[2] + '"></label>';
      }).join('') + '</div><div class="acts"><button class="btn small line" type="submit">Apply</button></div><p class="quiet small">Changing the parameters resets every approval.</p></form></details></section>' +
      '<div class="acts"><button class="link small" data-act="spdelpool">Delete this pool</button></div></div>';
    main.innerHTML = h;
    var sold = document.getElementById('sp-sold'), soldn = document.getElementById('sp-soldn');
    var push = function (v) { v = Math.max(0, Math.min(P.capacity, parseInt(v, 10) || 0)); P.sold = v; sold.value = v; soldn.value = v; renderSim(); clearTimeout(renderSplit.t); renderSplit.t = setTimeout(function () { api('PATCH', '/sim/pools/' + P.id, { sold: v }).catch(function () {}); }, 400); };
    sold.addEventListener('input', function () { push(sold.value); });
    soldn.addEventListener('input', function () { push(soldn.value); });
    document.getElementById('sp-cancel').addEventListener('change', function (ev) { P.cancelled = ev.target.checked; renderSim(); api('PATCH', '/sim/pools/' + P.id, { cancelled: P.cancelled }).catch(function () {}); });
    var form = document.getElementById('f-spsplit');
    var total = function () {
      var t = 0; form.querySelectorAll('.sp-pct').forEach(function (i) { t += Math.round((parseFloat(String(i.value).replace(',', '.')) || 0) * 100); });
      var el = document.getElementById('sp-total'); el.innerHTML = 'Total: <b>' + pct2(t) + '</b>' + (t === 10000 ? ' ✓' : ' — must be exactly 100%'); el.className = 'small ' + (t === 10000 ? '' : 'err');
    };
    form.addEventListener('input', total); total();
    renderSim();
  }
  function simTable(c, partners, cur, focusId) {
    var by = {}; c.shares.forEach(function (s) { by[s.id] = s; });
    var rows = [['Gross sales', c.sold + ' × ' + m2(c.price, cur), c.gross], ['Payment fees (estimate)', c.params.fee_pct + '% + ' + m2(c.params.fee_fixed, cur) + ' a ticket', -c.fees], ['rsvp.fm commission', c.params.commission_pct + '%', -c.commission], ['Reserve, paid later', c.params.reserve_pct + '%', -c.reserve]];
    var h = '';
    if (c.cancelled) {
      h += '<div class="sp-cancelled"><b>Event cancelled.</b> Every buyer is refunded ' + m2(c.price, cur) + ' a ticket: ' + m2(c.refunds, cur) + ' in total. Nothing is paid out to partners. Payment fees that cannot be recovered: ' + m2(c.fees_lost, cur) + '.</div>';
    } else {
      h += '<div class="sp-lines">' + rows.map(function (r) { return '<div class="bd-row"><span>' + r[0] + ' <i class="quiet">' + esc(r[1]) + '</i></span><span>' + (r[2] < 0 ? '− ' + m2(-r[2], cur) : m2(r[2], cur)) + '</span></div>'; }).join('') +
        '<div class="bd-row bd-net"><span>Net to split</span><span>' + m2(c.net, cur) + '</span></div></div>';
    }
    if (!c.valid) h += '<p class="err small">' + esc(c.errors[0] || '') + ' The shares below are indicative.</p>';
    if (c.shortfall) h += '<p class="err small">The fixed amounts are not covered: ' + m2(c.shortfall, cur) + ' missing.</p>';
    h += '<div class="sp-table sp-shares"><div class="sp-tr sp-th"><span>Partner</span><span>Terms</span><span>Paid ' + esc(c.payout_date ? dateTxt(c.payout_date) : 'after the event') + '</span><span>Reserve ' + esc(c.reserve_date ? dateTxt(c.reserve_date) : '') + '</span><span>Total</span></div>' +
      partners.filter(function (p) { return p.status !== 'declined'; }).map(function (p) {
        var s = by[p.id] || { net_share: 0, reserve_share: 0, total: 0, pct_of_net: 0 };
        var terms = [p.fixed ? m2(p.fixed, cur) + ' fixed' : '', p.pct_bp ? pct2(p.pct_bp) : ''].filter(Boolean).join(' + ') || '—';
        return '<div class="sp-tr' + (p.id === focusId ? ' sp-me' : '') + '"><span>' + esc(p.name) + (c.principal_id === p.id ? ' <i class="quiet small">principal</i>' : '') + '</span><span>' + esc(terms) + '</span><span>' + m2(s.net_share, cur) + '</span><span>' + m2(s.reserve_share, cur) + '</span><span><b>' + m2(s.total, cur) + '</b> <i class="quiet small">' + (s.pct_of_net || 0).toFixed(1) + '%</i></span></div>';
      }).join('') + '</div>';
    if (!c.cancelled && c.dust) h += '<p class="quiet small">Rounding: ' + m2(c.dust, cur) + ' went to the principal partner.</p>';
    return h;
  }
  function renderSim() {
    var d = spState, P = d.pool, el = document.getElementById('sp-results'); if (!el) return;
    var c = SPL.compute({ price: P.price, sold: P.sold, currency: P.currency, event_date: P.event_date, cancelled: P.cancelled, params: P.params,
      partners: d.partners.map(function (p) { return { id: p.id, role: p.role, status: p.status, pct_bp: p.pct_bp, fixed: p.fixed, principal: p.principal }; }) });
    el.innerHTML = simTable(c, d.partners, P.currency);
  }
  // Partner view: private link, no account
  function viewSplitPartner(tok) {
    header('guest'); loading();
    var load = function () {
      return api('GET', '/sim/p/' + tok).then(function (d) {
        var P = d.pool, me = d.me, cur = P.currency, c = d.calc, s = c.shares.filter(function (x) { return x.id === me.id; })[0] || { total: 0, net_share: 0, reserve_share: 0, pct_of_net: 0 };
        var st = d.state, invited = me.status === 'invited', declined = me.status === 'declined';
        var h = simBanner() + '<div class="stack lg"><div class="stack"><p class="sc">Revenue Splitter · ' + esc(P.host ? P.host.name : '') + '</p><h1>' + esc(P.name) + '</h1>' +
          '<p class="quiet">' + esc(dateTxt(P.event_date)) + ' · you take part as <b>' + esc(ROLE_LABEL[me.role] || me.role) + '</b></p></div>';
        if (invited) h += '<div class="box"><span class="sc">Invitation</span><p>' + esc(P.host ? P.host.name : 'The organizer') + ' invites you to share the revenue of this event.</p><div class="acts"><button class="btn small" data-act="spme" data-id="' + esc(tok) + ':accept">Accept</button><button class="btn small line" data-act="spme" data-id="' + esc(tok) + ':decline">Decline</button></div></div>';
        if (declined) h += '<div class="box"><p>You declined this invitation.</p><div class="acts"><button class="btn small line" data-act="spme" data-id="' + esc(tok) + ':accept">Accept after all</button></div></div>';
        if (!invited && !declined) {
          h += '<div class="rp-kpis"><div><b>' + m2(s.total, cur) + '</b><span>Your share</span><i>' + (s.pct_of_net || 0).toFixed(1) + '% of what is split</i></div><div><b>' + c.sold + '</b><span>Tickets sold</span><i>of ' + P.capacity + '</i></div>' +
            '<div><b>' + m2(c.gross, cur) + '</b><span>Gross sales</span><i>' + (c.cancelled ? 'refunded' : 'live') + '</i></div><div><b>' + esc(c.payout_date ? dateTxt(c.payout_date) : '—') + '</b><span>Payout (estimate)</span><i>reserve ' + esc(c.reserve_date ? dateTxt(c.reserve_date) : '') + '</i></div></div>';
          h += '<div class="box"><span class="sc">The split</span><p class="small">' + (P.locked ? '<span class="tag sp-approved">locked</span> Every partner approved.' : !st.valid ? '<span class="tag sp-declined">not ready</span> ' + esc(st.errors[0] || '') : 'Approved by ' + st.approved + ' of ' + st.count + ' partners.') + '</p>' +
            (me.approved ? '<p class="small">You approved this split.</p>' : st.valid ? '<div class="acts"><button class="btn small" data-act="spme" data-id="' + esc(tok) + ':approve">Approve the split</button></div>' : '') + '</div>';
          h += simTable(c, d.partners, cur, me.id);
          h += '<div class="acts"><a class="btn small line" href="/api/sim/p/' + esc(tok) + '/statement.csv">Download my statement (CSV)</a></div>';
        }
        h += '<p class="quiet small">Figures update live as tickets sell. In this simulation no money moves; payouts would go to your connected payout account.</p></div>';
        main.innerHTML = h;
      });
    };
    load().catch(showError);
    clearInterval(viewSplitPartner.t);
    viewSplitPartner.t = setInterval(function () { if (/^\/split\/p\//.test(location.pathname) && !document.hidden) load().catch(function () {}); else if (!/^\/split\/p\//.test(location.pathname)) clearInterval(viewSplitPartner.t); }, 10000);
  }

  // ---------- organizer: beta features ----------
  function betaBox() {
    if (org.beta_requested) return '<div class="box"><span class="sc">Beta</span><p class="quiet small">Request sent. We read every one and get back to you by email.</p></div>';
    return '<div class="box"><span class="sc">Beta</span><p class="quiet small">Paid tickets with Apple Pay, QR codes and a door scanner, in beta with a few hosts.</p>' +
      '<div class="acts"><a class="btn small line" href="/account/beta">Request access to the beta features</a></div></div>';
  }
  var BETA = { events: ['1–3', '4–10', '11–25', '25+'], guests: ['Under 100', '100–300', '300–1000', '1000+'],
    interests: [['tickets', 'Paid tickets'], ['scanner', 'Door scanner'], ['invites', 'Invitation links'], ['referrals', 'Referral links']] };
  function segOf(name, list) {
    return '<div class="seg wrap">' + list.map(function (v) { return '<label><input type="radio" name="' + name + '" value="' + esc(v) + '" required><span>' + esc(v) + '</span></label>'; }).join('') + '</div>';
  }
  function viewBeta() {
    if (!org) return go('/login?next=/account/beta', true);
    header(); setNav('events');
    if (org.beta) { main.innerHTML = '<div class="stack lg"><h1>Beta</h1><p class="quiet">The beta features are on for your page. Open an event to add tickets.</p><p><a class="btn" href="/">Your events</a></p></div>'; return; }
    if (org.beta_requested) { main.innerHTML = '<div class="stack lg"><h1>Beta</h1><p class="quiet">Request sent. We read every one and get back to you by email at ' + esc(org.email) + '.</p><p><a class="btn line" href="/">Back to your events</a></p></div>'; return; }
    main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">Beta</p><h1>Request access</h1><p class="quiet">Paid tickets, QR codes and the door scanner are open to a few hosts for now. Tell us about your events: we answer every request by email.</p></div>' +
      '<form id="f-beta" class="stack">' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">How many events do you run per year?</span>' + segOf('events', BETA.events) + '</div>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">Guests per event, roughly</span>' + segOf('guests', BETA.guests) + '</div>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">Do you sell tickets today?</span><div class="seg">' +
      '<label><input type="radio" name="sells" value="no" required><span>No, free guestlist</span></label><label><input type="radio" name="sells" value="yes"><span>Yes</span></label></div>' +
      '<label id="sells-with" hidden><span>With what?</span><input name="sells_with" maxlength="120" placeholder="Eventbrite, RA, DICE, Passline…"></label></div>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">What would you use?</span><div class="checks">' +
      BETA.interests.map(function (x) { return '<label class="check"><input type="checkbox" name="int_' + x[0] + '"><span>' + esc(x[1]) + '</span></label>'; }).join('') + '</div></div>' +
      '<label><span>Instagram or website</span><input name="link" maxlength="200" required autocapitalize="none" placeholder="@yourpage or https://…"></label>' +
      '<p class="err" hidden></p><button class="btn" type="submit">Send my request</button></form></div>';
    var f = document.getElementById('f-beta');
    f.addEventListener('change', function () { var y = f.querySelector('input[name=sells][value=yes]'); document.getElementById('sells-with').hidden = !(y && y.checked); });
  }
  function viewBetaDecide() {
    header(); loading();
    var q = new URLSearchParams(location.search), qs = '?o=' + encodeURIComponent(q.get('o') || '') + '&k=' + encodeURIComponent(q.get('k') || '');
    api('GET', '/beta/decide' + qs).then(function (j) {
      var a = j.answers || {}, names = {}; Object.keys(j.interests || {}).forEach(function (k) { names[k] = j.interests[k]; });
      var row = function (k, v) { return '<div class="guest"><span class="n">' + esc(k) + '</span><span class="e">' + esc(v || '—') + '</span></div>'; };
      var state = j.beta === 1 ? 'Approved' : j.beta === -1 ? 'Declined' : 'Waiting';
      main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">Beta request · ' + esc(state) + '</p><h1>' + esc(j.name) + '</h1><p class="quiet small"><a href="/' + esc(j.handle) + '">@' + esc(j.handle) + '</a> · ' + esc(j.email) + '</p></div>' +
        '<div class="list">' + row('Events per year', a.events) + row('Guests per event', a.guests) + row('Sells tickets today', a.sells === 'yes' ? 'Yes' + (a.sells_with ? ', with ' + a.sells_with : '') : 'No, free guestlist') +
        row('Interested in', (a.interests || []).map(function (x) { return names[x] || x; }).join(', ')) + row('Instagram / website', a.link) + '</div>' +
        '<div class="acts"><button class="btn" data-act="betadecide" data-id="approve"' + (j.beta === 1 ? ' disabled' : '') + '>Approve</button><button class="btn line" data-act="betadecide" data-id="decline"' + (j.beta === -1 ? ' disabled' : '') + '>Decline</button></div>' +
        '<p class="quiet small">Approve turns the beta on for their page and sends them a "You\'re in" email. Decline sends nothing.</p></div>';
      var want = q.get('d'); var wb = want && main.querySelector('[data-act=betadecide][data-id=' + want + ']'); if (wb && !wb.disabled) wb.classList.add('focus');
      viewBetaDecide.qs = qs;
    }).catch(showError);
  }
  function viewLeave(handle) {
    header('guest'); loading();
    var q = new URLSearchParams(location.search);
    api('GET', '/o/' + handle).then(function (j) {
      var o = j.org;
      main.innerHTML = '<div class="stack lg center"><div class="stack center">' + logoImg(o.logo) + '<h1>Leave ' + esc(o.name) + '\'s community?</h1>' +
        '<p class="quiet">' + esc(q.get('e') || '') + (q.get('e') ? ' will' : 'You will') + ' stop receiving ' + esc(o.name) + '\'s invitations, news and messages. Tickets you bought and passes still reach you.</p></div>' +
        '<div class="acts" style="justify-content:center"><button class="btn" data-act="leave" data-id="' + esc(o.handle) + '">Leave community</button><a class="btn line" href="/' + esc(o.handle) + '">Stay</a></div></div>';
    }).catch(function (e) { showError(e); });
  }

  // ---------- organizer: events ----------
  function viewEvents() {
    header(); setNav('events'); loading();
    api('GET', '/events').then(function (j) {
      var h = '<div class="stack lg"><div class="toolbar"><h1>Events</h1><a class="btn small" href="/new">New event</a></div>';
      if (!j.events.length) {
        h += '<div class="stack center" style="padding:30px 0"><p class="ornament">· · ·</p><p class="when">No events yet.</p><p class="quiet">Create one and send its link: the list fills itself.</p><p><a class="btn" href="/new">Create an event</a></p></div>';
      } else {
        h += '<div class="list">' + j.events.map(function (e) {
          return '<a class="item" href="/e/' + esc(e.id) + '"><span class="date">' + esc(shortDate(e.starts_at)) + '</span><span class="main"><span class="t">' + esc(e.title) + '</span>' +
            '<span class="m">' + (e.requests ? e.requests + (e.requests === 1 ? ' request' : ' requests') + ' · ' + e.people + (e.people === 1 ? ' person' : ' people') + ' · ' + e.confirmed + ' confirmed' : 'No one yet') + (e.open ? '' : ' · closed') + '</span></span></a>';
        }).join('') + '</div>';
      }
      h += '<p class="quiet small">Your page: <a href="/' + esc(org.handle) + '">' + esc(location.host + '/' + org.handle) + '</a></p>';
      if (!org.beta) h += betaBox();
      if (org.splitter) h += '<p class="quiet small"><a href="/split">Revenue Splitter (simulation)</a></p>';
      main.innerHTML = h + '</div>';
    }).catch(showError);
  }
  function eventForm(v, id) {
    var pm = v.plus_max || 0;
    return '<form id="f-event"' + (id ? ' data-id="' + esc(id) + '"' : '') + '>' +
      '<label><span>Event</span><input name="title" maxlength="120" required value="' + esc(v.title || '') + '" placeholder="Name of the night"></label>' +
      '<label><span>Title for links and the browser tab</span><input name="meta_title" maxlength="120" value="' + esc(v.meta_title || '') + '" placeholder="Same as the event"><small class="quiet">Shown in WhatsApp, Instagram and iMessage previews and in the tab. Leave empty to use the event name.</small></label>' +
      '<label><span>Door code</span><input name="door_code" maxlength="40" autocapitalize="none" value="' + esc(v.door_code || '') + '" placeholder="astra28"><small class="quiet">Whoever scans at the door opens rsvp.fm/scan and types this code. No account needed.</small></label>' +
      '<label><span>Link</span><span class="prefix"><em>' + esc(location.host + '/' + org.handle + '/') + '</em><input name="slug" maxlength="60" autocapitalize="none" autocomplete="off" value="' + esc(v.slug || '') + '" placeholder="made from the name"></span></label>' +
      '<div class="two"><label><span>Starts</span><input name="starts_at" type="datetime-local" value="' + esc(v.starts_at || '') + '"></label>' +
      '<label><span>Ends (optional)</span><input name="ends_at" type="datetime-local" value="' + esc(v.ends_at || '') + '"></label></div>' +
      '<div class="two"><label><span>Venue</span><input name="venue" maxlength="120" value="' + esc(v.venue || '') + '"></label>' +
      '<label><span>City</span><input name="city" maxlength="80" value="' + esc(v.city || '') + '"></label></div>' +
      '<label><span>Details</span><textarea name="details" maxlength="4000" placeholder="Line-up, address, dress code, door time, anything guests should know.">' + esc(v.details || '') + '</textarea></label>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">Photos</span>' +
      '<input type="hidden" name="photos" value="' + esc(JSON.stringify(v.photos || [])) + '"><div id="photos">' + photosGrid(v.photos || []) + '</div>' +
      '<div class="acts"><label class="btn small line" style="flex-direction:row;cursor:pointer">Add photos<input type="file" id="up-photos" accept="image/*" multiple hidden></label>' +
      '<span class="quiet small">The first one is the cover. Up to 12.</span></div></div>' +
      '<label><span>Guests may bring</span><select name="plus_max">' +
      ['No one', 'A +1', 'Up to +2', 'Up to +3'].map(function (t, i) { return '<option value="' + i + '"' + (pm === i ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
      '<label class="check"><input type="checkbox" name="auto_confirm"' + (v.auto_confirm ? ' checked' : '') + '><span>Confirm requests automatically<small>Otherwise every RSVP waits for your confirmation.</small></span></label>' +
      '<label class="check"><input type="checkbox" name="open"' + (v.open === false ? '' : ' checked') + '><span>Guestlist open<small>Close it when you are full: the page stays, the form goes.</small></span></label>' +
      '<div class="stack" style="gap:8px"><span class="sc" style="font-size:13px">Who can find it</span><div class="seg">' +
      '<label><input type="radio" name="listed" value="1"' + (v.listed === false ? '' : ' checked') + '><span>Public</span></label>' +
      '<label><input type="radio" name="listed" value="0"' + (v.listed === false ? ' checked' : '') + '><span>Link only</span></label></div>' +
      '<p class="quiet small">Public: on your page and in the rsvp.fm feed. Link only: no one finds it unless you send them the link.</p></div>' +
      '<p class="err" id="err" hidden></p><div class="acts"><button class="btn" type="submit">' + (id ? 'Save' : 'Create the guestlist') + '</button>' +
      (id ? '<a class="link" href="/e/' + esc(id) + '">Cancel</a>' : '') + '</div></form>';
  }
  // Event photos in the form: thumbnails, tap ★ to make one the cover, × to remove
  function photosGrid(list) {
    if (!list.length) return '';
    return '<div class="photos">' + list.map(function (u, i) {
      return '<div class="ph"><img src="' + esc(u) + '" alt="">' + (i === 0 ? '<span class="ph-cover">Cover</span>' : '<button type="button" class="ph-btn ph-star" data-act="coverphoto" data-id="' + esc(u) + '" aria-label="Make it the cover">★</button>') +
        '<button type="button" class="ph-btn ph-x" data-act="rmphoto" data-id="' + esc(u) + '" aria-label="Remove">×</button></div>';
    }).join('') + '</div>';
  }
  function formPhotos() { var el = document.querySelector('#f-event input[name=photos]'); try { return el ? JSON.parse(el.value || '[]') : []; } catch (e) { return []; } }
  function setFormPhotos(list) {
    var el = document.querySelector('#f-event input[name=photos]'); if (!el) return;
    el.value = JSON.stringify(list); document.getElementById('photos').innerHTML = photosGrid(list);
  }
  // Photos are resized in the browser: 1600px, JPEG
  function preparePhoto(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var out = '', sizes = [1600, 1280, 1024];
        for (var i = 0; i < sizes.length; i++) {
          var s = Math.min(1, sizes[i] / Math.max(img.width, img.height));
          var c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          out = c.toDataURL('image/jpeg', 0.84);
          if (out.length < 1200000) break;
        }
        URL.revokeObjectURL(url); resolve(out);
      };
      img.onerror = function () { reject(new Error('This file could not be read as an image.')); };
      img.src = url;
    });
  }

  function viewNew() {
    if (!org) return go('/login', true);
    header(); setNav('events');
    main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">New event</p><h1>Create a guestlist</h1></div>' + eventForm({}, null) + '</div>';
  }
  function viewEdit(id) {
    if (!org) return go('/login', true);
    header(); setNav('events'); loading();
    api('GET', '/events/' + id).then(function (j) {
      main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">Edit</p><h1>' + esc(j.event.title) + '</h1></div>' + eventForm(j.event, id) +
        '<hr class="rule"><p><button class="link" data-act="delevent" data-id="' + esc(id) + '">Delete this event and its list</button></p></div>';
    }).catch(showError);
  }

  // Back office: who RSVP'd, confirm, sort, copy, export.
  var current = null, buyEv = null;
  function viewManage(id) {
    if (!org) return go('/login?next=' + encodeURIComponent('/e/' + id), true);
    header(); setNav('events'); loading();
    api('GET', '/events/' + id).then(function (j) {
      current = { event: j.event, guests: j.guests, invites: j.invites || [], slots: (current && current.slots) || 1, sort: (current && current.sort) || 'arrival' };
      renderManage();
    }).catch(function (e) { if (e.status === 404) { history.replaceState({}, '', '/' + id); viewGuest(id); } else showError(e); });
  }
  function counts(gs) {
    var live = gs.filter(function (g) { return g.status !== 'declined'; });
    return {
      requests: live.length,
      people: live.reduce(function (n, g) { return n + 1 + g.plus; }, 0),
      confirmed: gs.filter(function (g) { return g.status === 'confirmed'; }).reduce(function (n, g) { return n + 1 + g.plus; }, 0),
      waiting: gs.filter(function (g) { return g.status === 'requested'; }).length
    };
  }
  function sorted() {
    var gs = current.guests.slice();
    if (current.sort === 'az') gs.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }); });
    return gs;
  }
  function renderManage() {
    var e = current.event, c = counts(current.guests), url = pageUrl(e, org.handle);
    var h = '<div class="stack lg">' +
      '<div class="stack"><p class="sc">' + (e.open ? 'Guestlist open' : 'Guestlist closed') + '</p><h1>' + esc(e.title) + '</h1>' +
      (e.starts_at ? '<p class="when">' + esc(whenLine(e)) + '</p>' : '') +
      ([e.venue, e.city].filter(Boolean).length ? '<p class="quiet">' + esc([e.venue, e.city].filter(Boolean).join(', ')) + '</p>' : '') + '</div>' +
      (eventOver(e) ? '<a class="rp-banner" href="/e/' + esc(e.id) + '/report"><span class="sc">The event is over</span><b>See the report →</b><span class="quiet small">Attendance, sales by category, revenue, arrivals at the door, audience.</span></a>' : '') +
      splitBox(e) +
      '<div class="box"><span class="sc">Link for your guests</span><span class="linkline">' + esc(url.replace(/^https?:\/\//, '')) + '</span>' +
      '<div class="acts"><button class="btn small" data-act="copylink" data-id="' + esc(url) + '">Copy link</button>' +
      (navigator.share ? '<button class="btn small line" data-act="sharelink" data-id="' + esc(url) + '">Share…</button>' : '') +
      '<a class="btn small line" href="' + esc(eventPath(e, org.handle)) + '" target="_blank" rel="noopener">View page</a></div></div>' +
      '<div id="views-slot"></div>' + (org.beta ? '<div id="tix-slot"></div>' : '') + invitesBox() + '<div id="refs-slot"></div>' + messageBox() +
      '<div class="stats"><div class="stat"><b>' + c.requests + '</b><span>Requests</span></div><div class="stat"><b>' + c.people + '</b><span>People</span></div>' +
      '<div class="stat"><b>' + c.confirmed + '</b><span>Confirmed</span></div></div>' +
      '<div class="toolbar"><div class="seg" style="min-width:200px"><label><input type="radio" name="sort" value="arrival"' + (current.sort === 'arrival' ? ' checked' : '') + ' data-act="sort"><span>By arrival</span></label>' +
      '<label><input type="radio" name="sort" value="az"' + (current.sort === 'az' ? ' checked' : '') + ' data-act="sort"><span>A – Z</span></label></div>' +
      (c.waiting ? '<button class="btn small" data-act="confirmall">Confirm everyone (' + c.waiting + ')</button>' : '') + '</div>';
    if (!current.guests.length) h += '<div class="stack center" style="padding:20px 0"><p class="ornament">· · ·</p><p class="quiet">No one yet. Send the link.</p></div>';
    else {
      var byId = {}; current.guests.forEach(function (x) { byId[x.id] = x; });
      h += '<div class="list">' + sorted().map(function (g) {
        return '<div class="guest ' + g.status + '"><span class="n">' + esc(g.name) + '<span class="plus">' + plusLabel(g.plus) + '</span>' +
          (g.names && g.names.length ? '<span class="e" style="display:block;font-size:14px">with ' + esc(g.names.join(', ')) + '</span>' : '') +
          (g.via && byId[g.via] ? '<span class="e" style="display:block;font-size:12px">via ' + esc(byId[g.via].name) + '</span>' : '') + '</span>' +
          '<span class="s">' + (g.status === 'confirmed' ? '<button class="tag confirmed" data-act="status" data-id="' + g.id + '" data-to="requested" title="Tap to undo">Confirmed</button>'
            : g.status === 'declined' ? '<button class="tag declined" data-act="status" data-id="' + g.id + '" data-to="requested" title="Tap to undo">Declined</button>'
            : '<button class="btn small" data-act="status" data-id="' + g.id + '" data-to="confirmed">Confirm</button><button class="link small" data-act="status" data-id="' + g.id + '" data-to="declined">Decline</button>') + '</span>' +
          '<span class="e">' + esc(g.email) + '</span></div>';
      }).join('') + '</div>';
      h += '<div class="acts"><button class="btn small line" data-act="copytext">Copy as text</button><button class="btn small line" data-act="csv">Export CSV</button></div>';
    }
    h += '<p class="quiet small">' + (mailOn ? 'Guests get an email when they RSVP and when you confirm them.' : 'Emails are not switched on yet: guests see their status on the event page.') + '</p>';
    h += '<hr class="rule"><div class="acts"><a class="link" href="/e/' + esc(e.id) + '/edit">Edit event</a><button class="link" data-act="toggleopen">' + (e.open ? 'Close the guestlist' : 'Reopen the guestlist') + '</button></div></div>';
    main.innerHTML = h;
    if (org.beta) loadTix();
    loadRefs(); loadViews();
  }
  // Unique links: "you've been invited to register N names on the guestlist"
  function inviteUrl(code) { return pageUrl(current.event, org.handle) + '?inv=' + code; }
  // Write to the guests: the address, the door time… by email (and notification)
  // Links in what organizers write: bare https:// addresses, and [text](https://…)
  var LINK_RE = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)/g;
  function linkify(t) {
    return esc(t).replace(LINK_RE, function (all, label, href, bare) {
      if (href) return '<a href="' + href + '" target="_blank" rel="noopener">' + label + '</a>';
      var m = /^(.*?)([.,;:!?)]*)$/.exec(bare);
      return '<a href="' + m[1] + '" target="_blank" rel="noopener">' + m[1] + '</a>' + m[2];
    });
  }
  function ago(s) {
    var d = new Date(String(s).replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(s) ? '' : 'Z')); if (isNaN(d)) return '';
    return d.getDate() + ' ' + MONTHS[d.getMonth()].slice(0, 3) + ', ' + time(d);
  }
  function updatesList(list, owner) {
    if (!list || !list.length) return '';
    return '<div class="updates">' + list.map(function (u) {
      return '<div class="update"><p class="date">' + esc(ago(u.created_at)) + (owner ? (u.guests_only ? ' · Guests only' : ' · Public') + (u.emailed ? ' · Emailed' : '') : '') + '</p>' +
        (u.text ? '<p class="details">' + linkify(u.text) + '</p>' : '') +
        (u.photo ? '<a href="' + esc(u.photo) + '" target="_blank" rel="noopener"><img class="upd-photo" src="' + esc(u.photo) + '" alt="" loading="lazy"></a>' : '') +
        (owner ? '<div><button class="link small" data-act="delupdate" data-id="' + u.id + '">Delete</button></div>' : '') + '</div>';
    }).join('') + '</div>';
  }
  // Updates: posted on the event page; emailed to confirmed guests only when the box is ticked
  function messageBox() {
    var e = current.event, nConf = current.guests.filter(function (g) { return g.status === 'confirmed'; }).length;
    var m = e.msg || {}, auto = mailOn && m.auto && m.text ? '<p class="small">Emailed on its own to every new confirmed guest: <b>' + esc(m.subject) + '</b> · <button class="link small" data-act="stopauto">Stop</button></p>' : '';
    return '<div class="box"><span class="sc">Updates</span>' + auto +
      '<form id="f-update" data-confirm="0">' +
      '<label><span>New update</span><textarea name="text" maxlength="5000" placeholder="News, the address, the door time… Links work as they are, or write [text](https://…)."></textarea></label>' +
      '<input type="hidden" name="photo" value=""><div id="upd-photo"></div>' +
      '<div class="acts small"><label class="btn small line" style="flex-direction:row;cursor:pointer">Add a photo<input type="file" id="up-upd" accept="image/*" hidden></label></div>' +
      '<label class="check"><input type="checkbox" name="guests_only"><span>Only guests on the list see it<small>Otherwise everyone who opens the event page sees it.</small></span></label>' +
      (mailOn ? '<label class="check"><input type="checkbox" name="email"><span>Also email it to confirmed guests (' + nConf + ')<small>Sent from ' + esc(org.handle) + '@rsvp.fm, as a plain email.</small></span></label>' +
        '<div id="upd-mail" class="stack" hidden>' +
        '<label><span>Email subject</span><input name="subject" maxlength="140" value="' + esc('Update · ' + e.title) + '"></label>' +
        '<label class="check"><input type="checkbox" name="auto" checked><span>Also email it to everyone confirmed later</span></label>' +
        '<div class="acts small"><input name="test_to" type="email" value="' + esc(org.email || '') + '" placeholder="you@example.com" style="flex:1;min-width:160px;font-size:16px"><button class="btn small line" type="button" data-act="testmsg">Send a test</button></div></div>' : '') +
      '<p class="err" hidden></p><div class="acts"><button class="btn small" type="submit">Post the update</button></div></form>' +
      updatesList(e.updates, true) + '</div>';
  }
  // Visits of the event page: a bar per day, then by country
  function loadViews() {
    var slot = document.getElementById('views-slot'); if (!slot || !current) return;
    api('GET', '/events/' + current.event.id + '/views').then(function (j) {
      var h = '<div class="box"><span class="sc">Visits</span><div class="stats"><div class="stat"><b>' + j.total + '</b><span>Visits</span></div>';
      var today = j.days.length ? j.days[j.days.length - 1] : null;
      h += '<div class="stat"><b>' + (today ? today.n : 0) + '</b><span>' + (today ? esc(dayLabel(today.day)) : 'Today') + '</span></div></div>';
      if (!j.total) { slot.innerHTML = h + '<p class="quiet small">Counted once per person and per day they open the page. Your own visits are not counted.</p></div>'; return; }
      // fill the days without visits, last 30 days at most
      var list = [], start = new Date(j.days[0].day + 'T12:00:00'), end = new Date(j.days[j.days.length - 1].day + 'T12:00:00'), map = {};
      j.days.forEach(function (d) { map[d.day] = d.n; });
      if ((end - start) / 86400000 > 29) start = new Date(end.getTime() - 29 * 86400000);
      for (var t = start; t <= end; t = new Date(t.getTime() + 86400000)) { var k = t.toISOString().slice(0, 10); list.push({ day: k, n: map[k] || 0 }); }
      var max = Math.max.apply(null, list.map(function (d) { return d.n; })) || 1;
      h += '<div class="vbars">' + list.map(function (d) {
        return '<div class="vbar" title="' + esc(dayLabel(d.day) + ': ' + d.n) + '"><span class="vn">' + (d.n || '') + '</span><i style="height:' + Math.max(2, Math.round(d.n / max * 100)) + '%"></i><span class="vd">' + esc(d.day.slice(8)) + '</span></div>';
      }).join('') + '</div>';
      var names; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { names = null; }
      h += '<div class="list">' + j.countries.map(function (c) {
        var label = c.country === 'XX' ? 'Unknown' : (names ? names.of(c.country) : c.country);
        var pct = Math.round(c.n / j.total * 100);
        return '<div class="item"><span class="main"><span class="t" style="font-size:16px">' + esc(flag(c.country) + ' ' + label) + '</span><span class="m"><span class="vline" style="width:' + pct + '%"></span></span></span><span class="s">' + c.n + ' · ' + pct + '%</span></div>';
      }).join('') + '</div><p class="quiet small">Once per person and per day they open the page. Your own visits are not counted.</p></div>';
      slot.innerHTML = h;
    }).catch(function () { slot.innerHTML = ''; });
  }
  function flag(cc) { return /^[A-Z]{2}$/.test(cc) && cc !== 'XX' ? String.fromCodePoint(127397 + cc.charCodeAt(0), 127397 + cc.charCodeAt(1)) : '·'; }
  function dayLabel(d) { var t = new Date(d + 'T12:00:00'); return isNaN(t) ? d : DAYS[t.getDay()].slice(0, 3) + ' ' + t.getDate() + ' ' + MONTHS[t.getMonth()].slice(0, 3); }
  // Referral links: one per promoter, ambassador or place you post it; what each one brought
  function loadRefs() {
    var slot = document.getElementById('refs-slot'); if (!slot || !current) return;
    api('GET', '/events/' + current.event.id + '/refs').then(function (j) {
      var base = location.origin + eventPath(current.event, org.handle) + '?ref=';
      current.refs = j.refs;
      var h = '<div class="box"><span class="sc">Referral links</span>' +
        '<p class="quiet small">One link per promoter, friend or place you post it. You see the visits, RSVPs and tickets each one brings.</p>';
      if (j.refs.length) h += '<div class="list">' + j.refs.map(function (r) {
        var st = [r.visits + ' visit' + (r.visits === 1 ? '' : 's'), r.rsvps + ' RSVP' + (r.rsvps === 1 ? '' : 's'), r.people + ' confirmed']
          .concat(r.tickets ? [r.tickets + ' ticket' + (r.tickets === 1 ? '' : 's'), r.revenue] : []).join(' · ');
        return '<div class="item"><span class="main"><span class="t">' + esc(r.label) + '</span><span class="m">' + esc(st) + '</span>' +
          '<span class="m" style="word-break:break-all">' + esc((base + r.code).replace(/^https?:\/\//, '')) + '</span></span>' +
          '<span class="s"><button class="btn small line" data-act="copylink" data-id="' + esc(base + r.code) + '">Copy</button> <button class="link small" data-act="delref" data-id="' + r.id + '">Delete</button></span></div>';
      }).join('') + '</div>';
      h += '<form id="f-ref" class="copyfield"><input name="label" maxlength="60" placeholder="Juan, Instagram story, Veleros…" required style="font-size:16px"><button class="btn small" type="submit">Make a link</button></form><p class="err" hidden></p></div>';
      slot.innerHTML = h;
    }).catch(function (e) { slot.innerHTML = '<p class="err small">' + esc(e.message) + '</p>'; });
  }
  function invitesBox() {
    var h = '<div class="box"><span class="sc">Unique invitation links</span>' +
      '<p class="quiet small">One link for one guest, who registers up to the number of guests you choose, each with a name and an email. Confirmed right away. Each guest gets their own QR code by email on the day of the event; <a href="/e/' + esc(current.event.id) + '/scan">scan them at the door</a>.</p>' +
      '<div class="toolbar" style="justify-content:flex-start;gap:14px"><div class="stepper"><button type="button" data-act="slots" data-id="-1" aria-label="Fewer names">−</button>' +
      '<span><b>' + current.slots + '</b> ' + (current.slots === 1 ? 'name' : 'names') + '</span><button type="button" data-act="slots" data-id="1" aria-label="More names">+</button></div>' +
      '<input id="inv-label" maxlength="80" placeholder="For whom (optional)" style="flex:1;min-width:140px;font-size:16px"></div>' +
      '<div><button class="btn small" data-act="newinv">Create the link</button></div>';
    if (current.invites.length) {
      h += '<div class="list">' + current.invites.map(function (i) {
        var url = inviteUrl(i.code);
        return '<div class="guest"><span class="n" style="font-size:16px">' + (i.label ? esc(i.label) + ' · ' : '') + i.slots + (i.slots === 1 ? ' name' : ' names') + '</span>' +
          '<span class="s">' + (i.used ? '<span class="tag confirmed">Used</span>' : '<button class="btn small line" data-act="copylink" data-id="' + esc(url) + '">Copy</button>' +
            (navigator.share ? '<button class="link small" data-act="shareinv" data-id="' + esc(url) + '" data-slots="' + i.slots + '">Share</button>' : '') +
            '<button class="link small" data-act="delinv" data-id="' + esc(i.code) + '">Delete</button>') + '</span>' +
          '<span class="e">' + (i.used ? esc(i.guest_name) + (i.names.length ? ' with ' + esc(i.names.join(', ')) : '') : esc(url.replace(/^https?:\/\//, ''))) + '</span></div>';
      }).join('') + '</div>';
    }
    return h + '</div>';
  }
  function listText() {
    var e = current.event, gs = sorted().filter(function (g) { return g.status !== 'declined'; });
    var head = e.title + (e.starts_at ? ' — ' + longDate(e.starts_at) : '');
    var lines = gs.map(function (g) { return g.name + plusLabel(g.plus) + (g.names && g.names.length ? ' — ' + g.names.join(', ') : '') + (g.status === 'confirmed' ? '' : ' (pending)'); });
    var c = counts(current.guests);
    return head + '\n\n' + lines.join('\n') + '\n\n' + c.people + (c.people === 1 ? ' person' : ' people') + ' · ' + c.confirmed + ' confirmed';
  }

  // ---------- news: hosts post on their page; their community reads (and comments, when allowed) ----------
  function postHtml(p, ctx) {
    var canComment = p.comments_on && (ctx.host || ctx.member);
    var h = '<div class="post" data-id="' + p.id + '">';
    if (ctx.feed && p.host) h += '<a class="post-host" href="/' + esc(p.host.handle) + '"><span class="acct-av">' + (p.host.logo ? '<img src="' + esc(p.host.logo) + '" alt="">' : esc(p.host.name.charAt(0).toUpperCase())) + '</span><b>' + esc(p.host.name) + '</b></a>';
    h += '<p class="date">' + esc(ago(p.created_at)) + '</p>';
    if (p.text) h += '<p class="details">' + linkify(p.text) + '</p>';
    if (p.photo) h += '<a href="' + esc(p.photo) + '" target="_blank" rel="noopener"><img class="upd-photo" src="' + esc(p.photo) + '" alt="" loading="lazy"></a>';
    if (ctx.host) h += '<div class="acts small"><button class="link small" data-act="postcomments" data-id="' + p.id + '" data-on="' + (p.comments_on ? 1 : 0) + '"><span class="switch' + (p.comments_on ? ' on' : '') + '" style="display:inline-block;vertical-align:middle;margin-right:8px"><i></i></span>Comments ' + (p.comments_on ? 'on' : 'off') + '</button>' +
      '<button class="link small" data-act="delpost" data-id="' + p.id + '">Delete</button></div>';
    if (p.comments.length && (p.comments_on || ctx.host)) h += '<div class="comments">' + p.comments.map(function (c) {
      return '<div class="comment"><p><b>' + esc(c.name) + '</b>' + (c.by_host ? ' <span class="tag">host</span>' : '') + ' <span class="quiet small">' + esc(ago(c.created_at)) + '</span>' +
        (c.can_delete ? ' <button class="link small" data-act="delcomment" data-id="' + c.id + '">Delete</button>' : '') + '</p><p class="details">' + linkify(c.text) + '</p></div>';
    }).join('') + '</div>';
    if (canComment) h += '<form id="f-comment-' + p.id + '" class="f-comment" data-id="' + p.id + '"><input name="text" maxlength="1000" placeholder="Write a comment" autocomplete="off" style="font-size:16px"><button class="btn small line" type="submit">Send</button><p class="err" hidden></p></form>';
    return h + '</div>';
  }
  function postsHtml(list, ctx) { return '<div class="posts">' + list.map(function (p) { return postHtml(p, ctx); }).join('') + '</div>'; }
  function viewFeed() {
    if (!person) return go('/login?as=guest', true);
    header(); setNav('news'); loading();
    api('GET', '/people/feed').then(function (j) {
      var h = '<div class="stack lg"><h1>News</h1>';
      h += j.posts.length ? postsHtml(j.posts, { feed: true, member: true }) : '<p class="quiet">Nothing yet. News from the pages you joined will show here.</p>';
      main.innerHTML = h + '</div>';
    }).catch(showError);
  }
  function newsBox() {
    return '<div class="box" id="news-box"><span class="sc">News</span><p class="quiet small">Your community sees your news on your page and in their newsfeed.</p>' +
      '<form id="f-post"><label><span>New post</span><textarea name="text" maxlength="5000" placeholder="Links work as they are, or write [text](https://…)."></textarea></label>' +
      '<input type="hidden" name="photo" value=""><div id="post-photo"></div>' +
      '<div class="acts small"><label class="btn small line" style="flex-direction:row;cursor:pointer">Add a photo<input type="file" id="up-post" accept="image/*" hidden></label></div>' +
      '<label class="check"><input type="checkbox" name="comments" checked><span>Allow comments</span></label>' +
      '<p class="err" hidden></p><div class="acts"><button class="btn small" type="submit">Publish</button></div></form><div id="news-list"><p class="quiet small">Loading…</p></div></div>';
  }
  // Reload what shows the news, keeping the scroll
  function refreshNews() {
    if (document.getElementById('news-list')) return loadNews();
    var y = window.scrollY; Promise.resolve(route()).then(function () { setTimeout(function () { window.scrollTo(0, y); }, 700); });
  }
  function loadNews() {
    api('GET', '/posts').then(function (j) {
      var el = document.getElementById('news-list'); if (el) el.innerHTML = j.posts.length ? postsHtml(j.posts, { host: true }) : '';
    }).catch(function () {});
  }

  // ---------- guests: an organizer's page ----------
  function joinForm(o, mode, inviteToken) {
    // mode: 'post' (keep me posted), 'ask' (ask to join, the host confirms) or 'request' (request an invitation)
    var p = person;
    return '<form id="f-join" data-handle="' + esc(o.handle) + '" data-i="' + esc(inviteToken || '') + '">' +
      (p ? '<p class="quiet center">As ' + esc(p.name) + ' · ' + esc(p.email) + '</p>' :
        '<label><span>Full name</span><input name="name" maxlength="100" required autocomplete="name"></label>' +
        '<label><span>Email</span><input name="email" type="email" required autocomplete="email"></label>') +
      (mode === 'request' ? '<label><span>A word for ' + esc(o.name) + ' (optional)</span><input name="note" maxlength="300" placeholder="Who you know, where we met…"></label>' : '') +
      (p ? '' : '<label><span>Password (optional)</span><input name="password" type="password" minlength="8" autocomplete="new-password" placeholder="To receive invitations here on rsvp.fm"></label>') +
      '<p class="err" id="err" hidden></p><button class="btn wide" type="submit">' + (mode === 'request' ? 'Request an invitation' : mode === 'ask' ? 'Ask to join ' + esc(o.name) : 'Join ' + esc(o.name)) + '</button>' +
      '<p class="quiet small center">By joining, you agree that ' + esc(o.name) + ' emails you their next invitations.</p></form>';
  }
  function viewOrg(handle) {
    loading();
    var i = new URLSearchParams(location.search).get('i') || '';
    api('GET', '/o/' + handle + (i ? '?i=' + encodeURIComponent(i) : '')).then(function (j) {
      var o = j.org;
      header('guest'); theme(o.theme, o.custom);
      document.title = o.name + ' — rsvp.fm';
      var h = '<div class="stack lg">';
      if (j.is_owner) h += '<p class="quiet small center">This is your page · <a href="/account">Edit</a></p>';
      h += '<div class="stack center">' + logoImg(o.logo) + '<h1>' + esc(o.name) + '</h1>' + (o.bio ? '<p class="bio">' + esc(o.bio) + '</p>' : '') + '</div>';
      h += '<p class="ornament">· · ·</p>';
      if (j.access) {
        h += '<div class="stack"><h3>Upcoming</h3>';
        // Upcoming events as a grid of thumbnails: 2 columns on phones, more on wider screens
        if (j.events.length) h += '<div class="egrid">' + j.events.map(function (e) {
          var where = [e.venue, e.city].filter(Boolean).join(', ');
          return '<a class="ecard" href="' + esc(eventPath(e, o.handle)) + '"><span class="thumb">' +
            (e.photos && e.photos[0] ? '<img src="' + esc(e.photos[0]) + '" alt="" loading="lazy">' : '<span class="ph-date">' + esc(parse(e.starts_at) ? shortDate(e.starts_at) : '·') + '</span>') + '</span>' +
            '<span class="date">' + esc(parse(e.starts_at) ? shortDate(e.starts_at) + ' · ' + time(parse(e.starts_at)) : 'Date to come') + '</span>' +
            '<span class="t">' + esc(e.title) + '</span>' + (where || !e.open ? '<span class="m">' + esc(where) + (e.open ? '' : (where ? ' · ' : '') + 'list closed') + '</span>' : '') + '</a>';
        }).join('') + '</div>';
        else h += '<p class="quiet">No upcoming events yet.</p>';
        h += '</div>';
        if (j.posts && j.posts.length) h += '<div class="stack"><h3>News</h3>' + postsHtml(j.posts, { host: j.is_owner && !!org, member: !!person && j.my_status === 'member' }) + '</div>';
        else if (j.has_news && j.my_status !== 'member') h += '<p class="quiet small center">' + esc(o.name) + ' shares news with their community.</p>';
        if (j.my_status === 'member') h += '<div class="card"><p class="sc">Community</p><h2>You\'re in.</h2><p class="quiet small">' + esc(o.name) + '\'s next invitations land in <a href="/me">My invitations</a>.</p><div class="acts"><button class="link small" data-act="leave" data-id="' + esc(o.handle) + '">Leave community</button></div></div>' + pushBox({});
        else if (j.my_status === 'requested') h += '<div class="card"><p class="sc">Community</p><h2>Your request is in.</h2><p class="quiet small">' + esc(o.name) + ' confirms who joins. Once you\'re in, their next invitations land in <a href="/me">My invitations</a>.</p></div>';
        else if (!j.is_owner) h += '<div class="stack"><h3>Keep me posted</h3><p class="quiet small">Be the first to hear about ' + esc(o.name) + '\'s next events.' + (o.join === 'approval' && !j.invited ? ' ' + esc(o.name) + ' confirms who joins.' : '') + '</p>' + joinForm(o, o.join === 'approval' && !j.invited ? 'ask' : 'post', i) + '</div>';
      } else if (j.my_status === 'requested') {
        h += '<div class="card"><p class="sc">By invitation</p><h2>Your request is in.</h2><p class="quiet small">' + esc(o.name) + ' will let you in. You\'ll find their events in <a href="/me">My invitations</a>.</p></div>';
      } else {
        h += '<div class="stack center"><h2><em>By invitation.</em></h2><p class="quiet">' + esc(o.name) + '\'s events are shared with their community. Request an invitation, or wait for an invitation link.</p></div>' +
          '<div class="stack"><h3>Request an invitation</h3>' + joinForm(o, 'request', '') + '</div>';
      }
      main.innerHTML = h + '</div>';
    }).catch(function (e) { header('guest'); showError(e); });
  }

  // ---------- guests: the event page ----------
  function tokenFor(id) { var t = new URLSearchParams(location.search).get('t'); if (t) return t; try { return localStorage.getItem('gl:' + id) || ''; } catch (e) { return ''; } }
  function inviteFor(id) { var q = new URLSearchParams(location.search).get('inv'); if (q) { try { sessionStorage.setItem('inv:' + id, q); } catch (e) {} return q; } try { return sessionStorage.getItem('inv:' + id) || ''; } catch (e) { return ''; } }
  function viewGuest(id) {
    loading();
    var t = tokenFor(id), inv = inviteFor(id);
    var via0 = new URLSearchParams(location.search).get('via'); if (via0) { try { sessionStorage.setItem('via:' + id, via0); } catch (e) {} }
    var ref0 = (new URLSearchParams(location.search).get('ref') || '').toLowerCase();
    // Count the visit once per browser and per day (the visitor's own day)
    try {
      var dd = new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; }, dk = dd.getFullYear() + '-' + p2(dd.getMonth() + 1) + '-' + p2(dd.getDate());
      if (localStorage.getItem('view:' + id) !== dk) {
        localStorage.setItem('view:' + id, dk);
        api('POST', '/p/' + id + '/view', { day: dk }).catch(function () {});
      }
    } catch (e) {}
    if (ref0) {
      try {
        sessionStorage.setItem('ref:' + id, ref0);
        if (!sessionStorage.getItem('refv:' + id + ':' + ref0)) { sessionStorage.setItem('refv:' + id + ':' + ref0, '1'); api('POST', '/p/' + id + '/visit', { ref: ref0 }).catch(function () {}); }
      } catch (e) {}
    }
    var key = ''; try { key = sessionStorage.getItem('k:' + id) || ''; } catch (e) {}
    var qs = [t ? 't=' + encodeURIComponent(t) : '', inv ? 'inv=' + encodeURIComponent(inv) : '', key ? 'k=' + encodeURIComponent(key) : ''].filter(Boolean).join('&');
    api('GET', '/p/' + id + (qs ? '?' + qs : '')).then(function (j) {
      var e = j.event, host = e.host, h = '<div class="stack lg">';
      header('guest'); theme(host.theme, host.custom);
      document.title = e.meta_title || (e.title + ' — ' + host.name);
      var ph = e.photos || [];
      if (ph[0]) h += '<img class="cover" src="' + esc(ph[0]) + '" alt="">';
      h += '<div class="stack center">' + (host.logo ? '<a href="/' + esc(host.handle) + '" style="text-decoration:none">' + logoImg(host.logo, 'mark') + '</a>' : '') +
        '<p class="sc"><a href="/' + esc(host.handle) + '" style="text-decoration:none">' + esc(host.name) + '</a> invites you</p><h1>' + esc(e.title) + '</h1>' +
        (e.starts_at ? '<p class="when">' + esc(whenLine(e)) + '</p>' : '') +
        ([e.venue, e.city].filter(Boolean).length ? '<p class="quiet">' + esc([e.venue, e.city].filter(Boolean).join(', ')) + '</p>' : '') + '</div>';
      h += '<p class="ornament">· · ·</p>';
      if (e.updates && e.updates.length) h += '<div class="stack"><h3>Updates</h3>' + updatesList(e.updates, false) + '</div><hr class="rule">';
      if (e.details) h += '<p class="details">' + linkify(e.details) + '</p>';
      if (ph.length > 1) h += '<div class="gallery">' + ph.slice(1).map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener"><img src="' + esc(u) + '" alt="" loading="lazy"></a>'; }).join('') + '</div>';
      if (e.details || ph.length > 1) h += '<hr class="rule">';
      if (e.tickets && e.tickets.length) { h += buyBox(e); setTimeout(tickCountdowns, 0); setTimeout(function () { buyTotal(e); }, 0); buyEv = e; }
      if (j.invite && !j.invite.mine && j.invite.used) h += '<div class="card"><p class="sc">Invitation</p><h2>This link has already been used.</h2><p class="quiet small">Ask ' + esc(host.name) + ' for a new one.</p></div>';
      else if (j.invite && !(j.mine && j.mine.invite_code === j.invite.code)) h += inviteForm(e, j.invite, person || j.mine || {});
      else if (j.mine) h += statusCard(e, j.mine, id) + afterRsvp(e, j.mine, id);
      else if (e.tickets && e.tickets.length) { /* a ticketed event: the tickets are the way in */ }
      else if (!e.open) h += '<div class="card"><h2>The guestlist is closed.</h2><p class="quiet">Thank you for your interest.</p></div>';
      else h += rsvpForm(e, person || {});
      main.innerHTML = h + '</div>';
    }).catch(function (e) { header('guest'); showError(e); });
  }
  // A unique link: the guest registers up to N names (theirs first)
  function inviteForm(e, inv, v) {
    var n = inv.slots, others = v.names || [], mails = v.emails || [], rows = '';
    // Each other guest: a full name and an email (their own QR code goes there)
    for (var i = 1; i < n; i++) rows += '<div class="guestrow"><span class="sc">Guest ' + (i + 1) + (i === 1 && n === 2 ? ' (optional)' : '') + '</span>' +
      '<label><span>Full name</span><input name="n' + i + '" maxlength="100" autocomplete="off" value="' + esc(others[i - 1] || '') + '"></label>' +
      '<label><span>Email</span><input name="m' + i + '" type="email" maxlength="160" autocomplete="off" value="' + esc(mails[i - 1] || '') + '"></label></div>';
    var editing = !!v.invite_code;
    return '<div class="stack"><div class="card"><p class="sc">Invitation</p><h2>You\'ve been invited to register ' + n + (n === 1 ? ' guest' : ' guests') + ' on the guestlist.</h2>' +
      '<p class="quiet small">From ' + esc(e.host.name) + '. Confirmed as soon as you send it.</p></div>' +
      '<form id="f-rsvp" data-id="' + esc(e.id) + '" data-inv="' + esc(inv.code) + '" data-slots="' + n + '">' +
      '<div class="guestrow"><span class="sc">You</span>' +
      '<label><span>Full name</span><input name="name" maxlength="100" required autocomplete="name" value="' + esc(v.name || '') + '"></label>' +
      '<label><span>Email</span><input name="email" type="email" required autocomplete="email" value="' + esc(v.email || '') + '"></label></div>' + rows +
      '<p class="quiet small">Each guest receives their own QR code by email on the day of the event. You can save and edit your guests until then.</p>' +
      '<p class="err" hidden></p><button class="btn wide" type="submit">' + (editing ? 'Save changes' : 'RSVP') + '</button></form>' +
      '<p class="quiet small center">Names and emails go to ' + esc(e.host.name) + ' only.</p></div>';
  }
  function rsvpForm(e, v) {
    var opts = '';
    for (var i = 0; i <= e.plus_max; i++) opts += '<option value="' + i + '"' + ((v.plus || 0) === i ? ' selected' : '') + '>' + (i === 0 ? 'Just me' : 'Me +' + i) + '</option>';
    return '<div class="stack"><h3>Request a spot on the guestlist</h3>' +
      '<form id="f-rsvp" data-id="' + esc(e.id) + '">' +
      '<label><span>Full name</span><input name="name" maxlength="100" required autocomplete="name" value="' + esc(v.name || '') + '"></label>' +
      '<label><span>Email</span><input name="email" type="email" required autocomplete="email" value="' + esc(v.email || '') + '"></label>' +
      (e.plus_max ? '<label><span>Coming</span><select name="plus">' + opts + '</select></label>' : '') +
      '<p class="err" id="err" hidden></p><button class="btn wide" type="submit">RSVP</button></form>' +
      '<p class="quiet small center">Your name and email go to ' + esc(e.host.name) + ' only.</p></div>';
  }
  function statusCard(e, m, id) {
    if (m.invite_code && m.status === 'confirmed') {
      var ppl = [m.name + ' · ' + m.email].concat((m.names || []).map(function (n, i) { return n + ((m.emails || [])[i] ? ' · ' + m.emails[i] : ''); }));
      return '<div class="card"><p class="sc">Confirmed</p><h2>You\'re on the list.</h2>' +
        '<div class="stack" style="gap:4px">' + ppl.map(function (x) { return '<p class="quiet" style="margin:0">' + esc(x) + '</p>'; }).join('') + '</div>' +
        '<p class="quiet small">' + (m.locked ? 'The QR codes have been sent by email, one to each guest.' : 'Each guest receives their own QR code by email on the day of the event. You can edit your guests until then.') + '</p>' +
        (m.locked ? '' : '<p><button class="link small" data-act="editrsvp" data-id="' + esc(id) + '">Edit my guests</button></p>') + '</div>';
    }
    var ok = m.status === 'confirmed', no = m.status === 'declined';
    return '<div class="card"><p class="sc">' + (ok ? 'Confirmed' : no ? 'Guestlist' : 'Request sent') + '</p>' +
      '<h2>' + (ok ? 'You\'re on the list.' : no ? 'The list is full.' : 'Your request is in.') + '</h2>' +
      '<p class="quiet">' + esc(m.name) + plusLabel(m.plus) + '</p>' +
      '<p class="quiet small">' + (ok ? 'See you there.' : no ? esc(e.host.name) + ' could not add you this time.' : esc(e.host.name) + ' will confirm. Come back to this page or check your email to see your status update.') + '</p>' +
      (!no && e.open ? '<p><button class="link small" data-act="editrsvp" data-id="' + esc(id) + '">Change my RSVP</button></p>' : '') + '</div>';
  }
  // After the RSVP: receive the next invitations here, with a password.
  // After the RSVP: join the organizer's page to get their next invitations, and keep them here with a password.
  // Guests share the event with friends (when the host allows it): their link carries ?via= so the host sees who brought whom
  function inviteFriends(e, m) {
    if (!m.ref || m.status === 'declined' || !e.open) return '';
    var url = location.origin + eventPath(e, e.host.handle) + '?via=' + m.ref;
    var msg = 'Join me at ' + e.title + (parse(e.starts_at) ? ' (' + shortDate(e.starts_at) + ')' : '') + '. RSVP here: ' + url;
    return '<div class="box"><span class="sc">Invite friends</span><p class="quiet small">Send them your link. They RSVP on the guestlist' + (e.host ? ', and ' + esc(e.host.name) + ' sees they came through you' : '') + '.</p>' +
      '<div class="copyfield"><input readonly value="' + esc(url) + '" onclick="this.select()" style="font-size:14px"><button class="btn small" data-act="copylink" data-id="' + esc(url) + '">Copy</button></div>' +
      '<div class="acts small">' + (navigator.share ? '<button class="btn small line" data-act="sharefriends" data-id="' + esc(url) + '" data-text="' + esc(msg) + '">Share…</button>' : '') +
      '<a class="btn small line" href="https://wa.me/?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener">WhatsApp</a>' +
      '<a class="btn small line" href="sms:?&body=' + encodeURIComponent(msg) + '">Message</a>' +
      '<a class="btn small line" href="mailto:?subject=' + encodeURIComponent(e.title) + '&body=' + encodeURIComponent(msg) + '">Email</a></div></div>';
  }
  function afterRsvp(e, m, id) {
    var host = esc(e.host.name), ask = e.host.join === 'approval';
    if (m.consent && ask) return '<p class="quiet small center">You asked to join ' + host + '\'s community. Once they confirm, their next invitations reach you.</p>' + (person ? pushBox({}) : '');
    if (m.consent) {
      if (person) return '<p class="quiet small center">You\'re in ' + host + '\'s community. Their next invitations land in <a href="/me">My invitations</a>.</p>' + pushBox({});
      if (m.has_account) return '<p class="quiet small center">You\'re in ' + host + '\'s community. <a href="/login?as=guest&amp;next=' + encodeURIComponent('/' + id) + '">Log in</a> to see all your invitations.</p>';
      return '<div class="box"><span class="sc">You\'re in ' + host + '\'s community</span>' +
        '<p class="quiet small">Choose a password to find their next invitations here on rsvp.fm, one tap to RSVP.</p>' +
        '<form id="f-person" data-id="' + esc(id) + '"><label><span>Password for ' + esc(m.email) + '</span><input name="password" type="password" minlength="8" required autocomplete="new-password"></label>' +
        '<p class="err" hidden></p><button class="btn" type="submit">Create my account</button></form></div>' + pushBox({ event: id, t: tokenFor(id) });
    }
    var withPassword = !person && !m.has_account;
    return '<div class="box"><span class="sc">Next time</span><h2 style="font-size:24px">Join ' + host + '\'s page</h2>' +
      '<p class="quiet small">Be the first to receive their next invitations.</p>' +
      '<form id="f-keep" data-id="' + esc(id) + '">' +
      (withPassword ? '<label><span>Password (optional)</span><input name="password" type="password" minlength="8" autocomplete="new-password" placeholder="To find them here on rsvp.fm"></label>' : '') +
      '<p class="err" hidden></p><button class="btn" type="submit">' + (ask ? 'Ask to join ' : 'Join ') + host + '</button>' +
      '<p class="quiet small">By joining, you agree that ' + host + ' emails you their next invitations.</p></form></div>';
  }

  // ---------- push notifications (no app: the browser, or rsvp.fm on the iPhone home screen) ----------
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  var pushSupported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  var swReady = pushSupported ? navigator.serviceWorker.register('/sw.js').then(function () { return navigator.serviceWorker.ready; }).catch(function () { return null; }) : Promise.resolve(null);
  function b64ToBytes(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; }
  // A box that explains, offers or confirms push. ctx: { event, t } when coming from an RSVP without an account.
  function pushBox(ctx) {
    var id = 'push-' + Math.random().toString(36).slice(2, 8);
    setTimeout(function () { renderPush(id, ctx || {}); }, 0);
    return '<div class="box" id="' + id + '" hidden></div>';
  }
  function renderPush(id, ctx) {
    var el = document.getElementById(id); if (!el) return;
    var show = function (h) { el.innerHTML = '<span class="sc">Notifications</span>' + h; el.hidden = false; };
    if (isIOS && !standalone) {
      return show('<p class="small">Get your invitations as notifications on your iPhone, no app to download:</p>' +
        '<ol class="small" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">' +
        '<li>Tap <b>Share</b> <svg width="14" height="16" viewBox="0 0 14 18" fill="none" stroke="currentColor" stroke-width="1.6" style="vertical-align:-2px"><path d="M7 1v11M3 5l4-4 4 4"/><path d="M4 8H1v9h12V8h-3"/></svg> at the bottom of Safari</li>' +
        '<li>Choose <b>Add to Home Screen</b></li><li>Open rsvp.fm from your home screen, log in, and turn notifications on</li></ol>' +
        (person ? '' : '<p class="quiet small">You will need a password to log in there: create it above.</p>'));
    }
    if (!pushSupported) return;
    if (Notification.permission === 'denied') return show('<p class="quiet small">Notifications are blocked for rsvp.fm in your settings.</p>');
    swReady.then(function (reg) {
      if (!reg) return;
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub) return show('<p class="small">On this device. New invitations show up as notifications.</p><p><button class="link small" data-act="pushoff" data-id="' + id + '">Turn off</button></p>');
        if (!person && !(ctx.event && ctx.t)) return;
        show('<p class="small">Be told the moment a new invitation arrives, right on this ' + (isIOS ? 'iPhone' : 'device') + '.</p>' +
          '<div><button class="btn small" data-act="pushon" data-id="' + id + '" data-event="' + esc(ctx.event || '') + '" data-t="' + esc(ctx.t || '') + '">Turn on notifications</button></div>');
      });
    });
  }
  function pushOn(b) {
    var id = b.getAttribute('data-id');
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('Notifications were not allowed.');
      return Promise.all([swReady, api('GET', '/push/key')]);
    }).then(function (r) {
      return r[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(r[1].key) });
    }).then(function (sub) {
      return api('POST', '/push/subscribe', { subscription: sub.toJSON(), event: b.getAttribute('data-event') || undefined, t: b.getAttribute('data-t') || undefined });
    }).then(function () { say('Notifications on.'); renderPush(id, {}); });
  }
  function pushOff(b) {
    var id = b.getAttribute('data-id');
    return swReady.then(function (reg) { return reg && reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return;
      return api('POST', '/push/unsubscribe', { endpoint: sub.endpoint }).then(function () { return sub.unsubscribe(); });
    }).then(function () { say('Notifications off.'); renderPush(id, {}); });
  }

  // ---------- guests: email settings ----------
  function prefsWidget(digest, q) {
    return '<div class="stack" style="gap:8px"><h3>Invitation emails</h3><div class="seg" id="prefs" data-q="' + esc(q || '') + '">' +
      [['daily', 'As they come'], ['weekly', 'Weekly'], ['never', 'Never']].map(function (o) {
        return '<label><input type="radio" name="digest" value="' + o[0] + '"' + (digest === o[0] ? ' checked' : '') + ' data-act="digest"><span>' + o[1] + '</span></label>';
      }).join('') + '</div><p class="quiet small">From the pages you joined: new invitations, and one reminder when an event is close and you haven\'t answered.</p></div>';
  }
  function viewPrefs() {
    header(); loading();
    var q = location.search;
    api('GET', '/prefs' + q).then(function (j) {
      main.innerHTML = '<div class="stack lg"><div class="stack"><p class="sc">' + esc(j.email) + '</p><h1>Email settings</h1></div>' + prefsWidget(j.digest, q) + '</div>';
    }).catch(showError);
  }

  // ---------- guests: my invitations ----------
  // The guest's feed: pending invitations, then the guestlists they are on, then news from their pages, then the public listing
  function inviteItem(e) {
    var st = e.my_status === 'confirmed' ? 'On the list' + plusLabel(e.my_plus) : e.my_status === 'requested' ? 'Requested' + plusLabel(e.my_plus) : 'Invitation';
    return '<a class="item" href="' + esc(eventPath(e, e.host.handle)) + '"><span class="date">' + esc(shortDate(e.starts_at)) + '</span><span class="main"><span class="t">' + esc(e.title) + '</span>' +
      '<span class="m">' + esc(e.host.name) + ' · ' + esc(st) + '</span></span></a>';
  }
  function listingCard(e) {
    var where = [e.venue, e.city].filter(Boolean).join(', ');
    return '<a class="lcard" href="' + esc(eventPath(e, e.host.handle)) + '">' + (e.photos && e.photos[0] ? '<img src="' + esc(e.photos[0]) + '" alt="" loading="lazy">' : '') +
      '<span class="post-host"><span class="acct-av">' + (e.host.logo ? '<img src="' + esc(e.host.logo) + '" alt="">' : esc(e.host.name.charAt(0).toUpperCase())) + '</span><b>' + esc(e.host.name) + '</b></span>' +
      '<span class="date">' + esc(parse(e.starts_at) ? longDate(e.starts_at) : 'Date to come') + '</span><span class="t">' + esc(e.title) + '</span>' + (where ? '<span class="m">' + esc(where) + '</span>' : '') + '</a>';
  }
  function viewMe() {
    if (!person) return go('/login?as=guest', true);
    header(); setNav('me'); loading();
    api('GET', '/people/me').then(function (j) {
      var pending = j.events.filter(function (e) { return e.my_status === '' || e.my_status === 'requested'; });
      var onList = j.events.filter(function (e) { return e.my_status === 'confirmed'; });
      var h = '<div class="stack lg"><div class="stack"><p class="sc">' + esc(j.person.name) + '</p><h1>Feed</h1></div>';
      if (pending.length) h += '<div class="stack"><h3>Pending</h3><div class="list">' + pending.map(inviteItem).join('') + '</div></div>';
      if (onList.length) h += '<div class="stack"><h3>On the list</h3><div class="list">' + onList.map(inviteItem).join('') + '</div></div>';
      if (!pending.length && !onList.length) h += '<p class="quiet">No invitations right now. They show up here as soon as the pages you follow open a guestlist.</p>';
      if (j.posts && j.posts.length) h += '<div class="stack"><h3>News</h3>' + postsHtml(j.posts, { feed: true, member: true }) + '</div>';
      if (j.listing && j.listing.length) h += '<div class="stack"><h3>Happening</h3><div class="lfeed">' + j.listing.map(listingCard).join('') + '</div></div>';
      if (j.pages.length) h += '<div class="stack"><h3>Pages you follow</h3><div class="list">' + j.pages.map(function (o) {
        return '<a class="item" href="/' + esc(o.handle) + '"><span class="main"><span class="t">' + esc(o.name) + '</span><span class="m">' + (o.my_status === 'requested' ? 'Request sent' : '') + '</span></span></a>';
      }).join('') + '</div></div>';
      h += pushBox({});
      h += '<div id="prefs-slot"></div>';
      h += '<hr class="rule"><p class="quiet small">' + esc(j.person.email) + ' · <button class="link small" data-act="plogout">Log out</button></p>';
      main.innerHTML = h + '</div>';
      api('GET', '/prefs').then(function (p) { var sl = document.getElementById('prefs-slot'); if (sl) sl.innerHTML = prefsWidget(p.digest, ''); }).catch(function () {});
    }).catch(showError);
  }

  // ---------- events ----------
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest('a[href]');
    if (a && a.origin === location.origin && !a.target && !ev.metaKey && !ev.ctrlKey && !a.hasAttribute('download')) { ev.preventDefault(); go(a.pathname + a.search); return; }
    var am = document.getElementById('acct-menu');
    if (am && !am.hidden && !ev.target.closest('#acct-menu') && !ev.target.closest('.acct-btn')) am.hidden = true;
    var b = ev.target.closest('[data-act]'); if (!b) return;
    var act = b.getAttribute('data-act'), id = b.getAttribute('data-id');
    if (act === 'sort') { current.sort = b.value; renderManage(); return; }
    if (act === 'digest') {
      var q = (document.getElementById('prefs') || {}).getAttribute ? document.getElementById('prefs').getAttribute('data-q') : '';
      api('POST', '/prefs' + (q || ''), { digest: b.value }).then(function (r) { say(r.digest === 'never' ? 'No more invitation emails.' : r.digest === 'weekly' ? 'One email a week, at most.' : 'Saved.'); }).catch(function (e) { say(e.message); });
      return;
    }
    if (act === 'stopauto' || act === 'startauto') {
      var on = act === 'startauto';
      api('POST', '/events/' + current.event.id + '/message', { auto_only: true, auto: on }).then(function () {
        current.event.msg.auto = on; say(on ? 'New guests will get it too.' : 'Stopped. New guests will not get it.'); renderManage();
      }).catch(function (e) { say(e.message); });
      return;
    }
    if (act === 'testmsg') {
      var td = formData(document.getElementById('f-update'));
      if ((!td.text && !td.photo) || !td.test_to) { say('Write the update and a test address.'); return; }
      b.disabled = true;
      api('POST', '/events/' + current.event.id + '/updates', { subject: td.subject, text: td.text, photo: td.photo, test_to: td.test_to }).then(function (r) { b.disabled = false; say('Test sent to ' + r.test + '.'); }).catch(function (e) { b.disabled = false; say(e.message); });
      return;
    }
    if (act === 'delupdate') {
      api('DELETE', '/events/' + current.event.id + '/updates/' + id).then(function () {
        current.event.updates = current.event.updates.filter(function (u) { return String(u.id) !== String(id); }); say('Deleted.'); renderManage();
      }).catch(function (e) { say(e.message); });
      return;
    }
    if (act === 'rmupdphoto') { var fu = document.getElementById('f-update'); fu.elements.namedItem('photo').value = ''; document.getElementById('upd-photo').innerHTML = ''; return; }
    if (act === 'loginas') { go('/login' + (id === 'guest' ? '?as=guest' : ''), true); return; }
    if (act === 'copylink') return copy(id, 'Link copied.');
    if (act === 'copytoken') return copy(id, 'Token copied.');
    if (act === 'sharefriends') { navigator.share({ title: document.title, text: b.getAttribute('data-text'), url: id }).catch(function () {}); return; }
    if (act === 'sharelink') { navigator.share({ title: current.event.title, url: id }).catch(function () {}); return; }
    if (act === 'copytext') return copy(listText(), 'List copied.');
    if (act === 'slots') { current.slots = Math.max(1, Math.min(20, current.slots + Number(id))); var lb = document.getElementById('inv-label'); var keep = lb ? lb.value : ''; renderManage(); var lb2 = document.getElementById('inv-label'); if (lb2) lb2.value = keep; return; }
    if (act === 'shareinv') {
      var n = Number(b.getAttribute('data-slots'));
      navigator.share({ title: current.event.title, text: 'You\'ve been invited to register ' + n + (n === 1 ? ' name' : ' names') + ' on the guestlist of ' + current.event.title + '.', url: id }).catch(function () {});
      return;
    }
    if (act === 'csv') {
      var byIdC = {}; current.guests.forEach(function (x) { byIdC[x.id] = x; });
      return csvDownload([['Name', 'Email', 'Plus ones', 'People', 'Other names', 'Status', 'Keep me posted', 'Invited by', 'Referral link', 'Requested at']].concat(sorted().map(function (g) {
        return [g.name, g.email, g.plus, 1 + g.plus, (g.names || []).join('; '), g.status, g.consent ? 'yes' : 'no', g.via && byIdC[g.via] ? byIdC[g.via].name : '', g.source_ref ? ((current.refs || []).filter(function (r) { return r.code === g.source_ref; })[0] || { label: g.source_ref }).label : '', g.created_at];
      })), fileSafe(current.event.title) + '-guestlist.csv');
    }
    if (act === 'commcsv') {
      return csvDownload([['Name', 'Email', 'Status', 'Keep me posted', 'On rsvp.fm', 'Source', 'Since']].concat((viewCommunity.list || []).map(function (c) {
        return [c.name, c.email, c.status, c.consent ? 'yes' : 'no', c.has_account ? 'yes' : 'no', c.source, c.created_at];
      })), fileSafe(org.name) + '-community.csv');
    }
    if (act === 'editrsvp') {
      api('GET', '/p/' + id + '?t=' + encodeURIComponent(tokenFor(id))).then(function (j) {
        var card = main.querySelector('.card');
        if (card) card.outerHTML = j.mine && j.mine.invite_code ? inviteForm(j.event, { code: j.mine.invite_code, slots: (j.invite && j.invite.slots) || j.mine.slots || (j.mine.names.length + 1) }, j.mine) : rsvpForm(j.event, j.mine || {});
        var box = main.querySelector('#f-person'); if (box) box.closest('.box').remove();
      });
      return;
    }
    if (act === 'pushon' || act === 'pushoff') {
      b.disabled = true;
      (act === 'pushon' ? pushOn(b) : pushOff(b)).catch(function (e) { say(e.message || 'Could not change notifications.'); b.disabled = false; });
      return;
    }
    if (act === 'rmphoto') { setFormPhotos(formPhotos().filter(function (u) { return u !== id; })); return; }
    if (act === 'coverphoto') { var pl = formPhotos().filter(function (u) { return u !== id; }); pl.unshift(id); setFormPhotos(pl); return; }
    if (act === 'accounts') { accountsMenu(); return; }
    if (act === 'recapreload') { viewRecap(id); return; }
    if (act === 'copytext') return copy(id, 'Link copied.');
    if (act === 'spact') { var pa = id.split(':'); b.disabled = true; api('POST', '/sim/pools/' + spState.pool.id + '/partners/' + pa[0] + '/act', { action: pa[1] }).then(function (d) { spState = d; renderSplit(); }).catch(function (x) { b.disabled = false; say(x.message); }); return; }
    if (act === 'spdel') { if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to remove'; return; } api('DELETE', '/sim/pools/' + spState.pool.id + '/partners/' + id).then(function (d) { spState = d; renderSplit(); }).catch(function (x) { say(x.message); }); return; }
    if (act === 'spdelpool') { if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to delete this pool'; return; } var back = spState.pool.event ? '/e/' + spState.pool.event.id : '/split'; api('DELETE', '/sim/pools/' + spState.pool.id).then(function () { go(back); }).catch(function (x) { say(x.message); }); return; }
    if (act === 'spme') { var pm = id.split(':'); b.disabled = true; api('POST', '/sim/p/' + pm[0], { action: pm[1] }).then(function () { viewSplitPartner(pm[0]); }).catch(function (x) { b.disabled = false; say(x.message); }); return; }
    if (act === 'print') { window.print(); return; }
    if (act === 'apinew') { b.disabled = true; api('POST', '/tokens', { name: 'WhatsApp assistant' }).then(function (r) { b.disabled = false; loadTokens(r.token); }).catch(function (e) { b.disabled = false; say(e.message); }); return; }
    if (act === 'apidel') {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to revoke'; return; }
      api('DELETE', '/tokens/' + id).then(function () { say('Token revoked.'); loadTokens(); }).catch(function (e) { say(e.message); }); return;
    }
    if (act === 'refund') {
      var isFree = b.getAttribute('data-free') === '1', amt = b.getAttribute('data-amount');
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = isFree ? 'Tap again to cancel' : 'Tap again to refund ' + amt; return; }
      b.disabled = true; b.textContent = isFree ? 'Cancelling…' : 'Refunding…';
      api('POST', '/events/' + current.event.id + '/orders/' + id + '/refund', {}).then(function (r) {
        say(r.status === 'refunded' ? 'Refunded ' + r.amount + ' to the card. The QR codes no longer work.' : 'Order cancelled. The QR codes no longer work.'); loadTix();
      }).catch(function (e) { b.disabled = false; b.removeAttribute('data-sure'); b.textContent = isFree ? 'Cancel' : 'Refund'; say(e.message); });
      return;
    }
    if (act === 'leave') {
      if (b.getAttribute('data-sure') !== '1' && !/^\/prefs\/leave\//.test(location.pathname)) { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to leave'; return; }
      var lq = new URLSearchParams(location.search); b.disabled = true;
      api('POST', '/o/' + id + '/leave', { e: lq.get('e') || '', k: lq.get('k') || '' }).then(function (r) {
        if (/^\/prefs\/leave\//.test(location.pathname)) main.innerHTML = '<div class="stack lg center"><h1>Done.</h1><p class="quiet">You left ' + esc(r.org.name) + '\'s community. You can join again any time from <a href="/' + esc(r.org.handle) + '">their page</a>.</p></div>';
        else { say('You left the community.'); route(); }
      }).catch(function (e) { b.disabled = false; say(e.message); });
      return;
    }
    if (act === 'betadecide') {
      b.disabled = true;
      api('POST', '/beta/decide' + (viewBetaDecide.qs || ''), { decision: id }).then(function (r) { say(r.beta === 1 ? 'Approved. They got the "You\'re in" email.' : 'Declined.'); viewBetaDecide(); }).catch(function (e) { b.disabled = false; say(e.message); });
      return;
    }
    if (act === 'doorout') { try { localStorage.removeItem('door'); } catch (e) {} viewDoor(); return; }
    if (act === 'delref') {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to delete'; return; }
      api('DELETE', '/events/' + current.event.id + '/refs/' + id).then(loadRefs).catch(function (e) { say(e.message); }); return;
    }
    if (act === 'qtystep') { var qf = document.getElementById('f-buy'), qi = qf.elements.namedItem('qty'); qi.value = (parseInt(qi.value, 10) || 1) + parseInt(id, 10); buyTotal(buyEv); return; }
    if (act === 'tixshowleft') { api('PATCH', '/events/' + current.event.id + '/tickets/showleft', { on: b.checked }).then(loadTix).catch(function (e) { say(e.message); }); return; }
    if (act === 'tixreleases') { api('PATCH', '/events/' + current.event.id + '/tickets/releases', { on: b.checked }).then(loadTix).catch(function (e) { say(e.message); }); return; }
    if (act === 'tixactive') { api('PATCH', '/events/' + current.event.id + '/tickets/' + id, { active: b.getAttribute('data-on') !== '1' }).then(loadTix).catch(function (e) { say(e.message); }); return; }
    if (act === 'tixdel') { api('DELETE', '/events/' + current.event.id + '/tickets/' + id).then(loadTix).catch(function (e) { say(e.message); }); return; }
    if (act === 'postcomments') {
      var on = b.getAttribute('data-on') !== '1';
      api('PATCH', '/posts/' + id, { comments: on }).then(function () { say(on ? 'Comments on.' : 'Comments off.'); refreshNews(); }).catch(function (e) { say(e.message); });
      return;
    }
    if (act === 'delpost') {
      if (b.getAttribute('data-sure') !== '1') { b.setAttribute('data-sure', '1'); b.textContent = 'Tap again to delete'; return; }
      api('DELETE', '/posts/' + id).then(function () { say('Deleted.'); refreshNews(); }).catch(function (e) { say(e.message); });
      return;
    }
    if (act === 'delcomment') { api('DELETE', '/comments/' + id).then(function () { say('Comment deleted.'); refreshNews(); }).catch(function (e) { say(e.message); }); return; }
    if (act === 'rmpostphoto') { var fp = document.getElementById('f-post'); fp.elements.namedItem('photo').value = ''; document.getElementById('post-photo').innerHTML = ''; return; }
    if (act === 'switchacct') {
      api('POST', '/switch', id === 'guest' ? { guest: true } : { handle: id }).then(function (j) {
        org = j.org; person = j.person || person; say('Now using ' + (org ? org.name : person.name) + '.'); go(org ? '/' : '/me', true);
      }).catch(function (e) { say(e.message); });
      return;
    }
    if (act === 'logout') { api('POST', '/logout').then(function () { org = null; go('/', true); }); return; }
    if (act === 'plogout') { api('POST', '/people/logout').then(function () { person = null; go('/', true); }); return; }
    b.disabled = true;
    var done = function () { b.disabled = false; };
    if (act === 'status') {
      var to = b.getAttribute('data-to');
      api('PATCH', '/events/' + current.event.id + '/guests/' + id, { status: to }).then(function () {
        current.guests.forEach(function (g) { if (String(g.id) === id) g.status = to; });
        renderManage();
      }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'member') {
      api('PATCH', '/community/' + id, { status: b.getAttribute('data-to') }).then(function (r) { say(r.status === 'member' ? 'Accepted.' : 'Declined.'); viewCommunity(); }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'newinv') {
      var lab = (document.getElementById('inv-label') || {}).value || '';
      api('POST', '/events/' + current.event.id + '/invites', { slots: current.slots, label: lab }).then(function (r) {
        current.invites.unshift({ code: r.code, slots: r.slots, label: lab, used: false, names: [] });
        renderManage(); copy(inviteUrl(r.code), 'Link created and copied.');
      }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'delinv') {
      api('DELETE', '/events/' + current.event.id + '/invites/' + id).then(function () {
        current.invites = current.invites.filter(function (i) { return i.code !== id; }); renderManage(); say('Link deleted.');
      }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'confirmall') {
      api('POST', '/events/' + current.event.id + '/confirm-all').then(function (r) {
        current.guests.forEach(function (g) { if (g.status === 'requested') g.status = 'confirmed'; });
        renderManage(); say(r.confirmed + ' confirmed' + (r.emailed ? ', emails on their way.' : '.'));
      }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'toggleopen') {
      var open = !current.event.open;
      api('POST', '/events/' + current.event.id + '/open', { open: open }).then(function () {
        current.event.open = open; renderManage(); say(open ? 'Guestlist reopened.' : 'Guestlist closed.');
      }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'rmlogo') {
      api('DELETE', '/me/logo').then(function () { org.logo = ''; viewAccount(); }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'newinvite') {
      api('POST', '/me/invite-link').then(function (r) { org.invite_token = r.invite_token; say('New link. The old one no longer works.'); viewAccount(); }).catch(function (e) { say(e.message); done(); });
    } else if (act === 'delevent') {
      if (b.getAttribute('data-confirm') !== '1') { b.setAttribute('data-confirm', '1'); b.textContent = 'Tap again to delete it for good'; return done(); }
      api('DELETE', '/events/' + id).then(function () { say('Deleted.'); go('/', true); }).catch(function (e) { say(e.message); done(); });
    }
  });
  document.addEventListener('change', function (ev) {
    if (ev.target.name === 'type_id' && ev.target.closest('#f-buy')) { buyTotal(buyEv); return; }
    if (ev.target.name === 'email' && ev.target.closest('#f-update')) {
      var um = document.getElementById('upd-mail'); if (um) um.hidden = !ev.target.checked;
      var fu0 = document.getElementById('f-update'); fu0.setAttribute('data-confirm', '0'); fu0.querySelector('[type=submit]').textContent = 'Post the update';
      return;
    }
    if (ev.target.id === 'up-post' && ev.target.files.length) {
      var fpp = document.getElementById('f-post'), sbp = fpp.querySelector('[type=submit]');
      sbp.disabled = true; say('Uploading the photo…');
      preparePhoto(ev.target.files[0]).then(function (data) { return api('POST', '/images', { data: data }); }).then(function (r) {
        fpp.elements.namedItem('photo').value = r.url;
        document.getElementById('post-photo').innerHTML = '<img class="upd-photo" src="' + esc(r.url) + '" alt=""><div><button type="button" class="link small" data-act="rmpostphoto">Remove the photo</button></div>';
        sbp.disabled = false;
      }).catch(function (e) { sbp.disabled = false; say(e.message); });
      ev.target.value = '';
      return;
    }
    if (ev.target.id === 'up-upd' && ev.target.files.length) {
      var fu = document.getElementById('f-update'), sb = fu.querySelector('[type=submit]');
      sb.disabled = true; say('Uploading the photo…');
      preparePhoto(ev.target.files[0]).then(function (data) { return api('POST', '/images', { data: data }); }).then(function (r) {
        fu.elements.namedItem('photo').value = r.url;
        document.getElementById('upd-photo').innerHTML = '<img class="upd-photo" src="' + esc(r.url) + '" alt=""><div><button type="button" class="link small" data-act="rmupdphoto">Remove the photo</button></div>';
        sb.disabled = false;
      }).catch(function (e) { sb.disabled = false; say(e.message); });
      ev.target.value = '';
      return;
    }
    if (ev.target.id === 'up-photos' && ev.target.files.length) {
      var files = Array.prototype.slice.call(ev.target.files, 0, 12), list = formPhotos(), btn = document.querySelector('#f-event [type=submit]');
      if (btn) btn.disabled = true;
      say('Uploading ' + files.length + (files.length === 1 ? ' photo…' : ' photos…'));
      files.reduce(function (p, f) {
        return p.then(function () {
          if (list.length >= 12) return;
          return preparePhoto(f).then(function (data) { return api('POST', '/images', { data: data }); }).then(function (r) { list.push(r.url); setFormPhotos(list); });
        });
      }, Promise.resolve()).then(function () { say('Photos added. Save to publish them.'); }).catch(function (e) { say(e.message); })
        .then(function () { if (btn) btn.disabled = false; ev.target.value = ''; });
      return;
    }
    if (ev.target.id !== 'up-logo' || !ev.target.files[0]) return;
    say('Uploading…');
    prepareLogo(ev.target.files[0]).then(function (data) { return api('POST', '/me/logo', { data: data }); })
      .then(function (r) { org.logo = r.logo; say('Logo updated.'); viewAccount(); })
      .catch(function (e) { say(e.message); });
  });
  document.addEventListener('submit', function (ev) {
    var f = ev.target; ev.preventDefault();
    var err = f.querySelector('.err'), btn = f.querySelector('[type=submit]');
    var fail = function (e) { if (err) { err.textContent = e.message; err.hidden = false; } else say(e.message); if (btn) btn.disabled = false; };
    if (err) err.hidden = true;
    if (btn) btn.disabled = true;
    var d = formData(f);
    var next = new URLSearchParams(location.search).get('next');
    var safeNext = next && /^\/[^/]/.test(next) ? next : '';
    if (f.id === 'f-signup') {
      api('POST', '/signup', d).then(function (j) { org = j.org; go('/account', true); say('Welcome. Set up your page.'); }).catch(fail);
    } else if (f.id === 'f-login') {
      api('POST', '/login', d).then(function (j) {
        if (j.org) org = j.org; else { person = j.person; org = null; }
        go(safeNext || (j.org ? '/' : '/me'), true);
      }).catch(fail);
    } else if (f.id === 'f-spnew') {
      api('POST', '/sim/pools', d).then(function (j) { go('/split/' + j.pool.id); }).catch(fail);
    } else if (f.id === 'f-spinvite') {
      api('POST', '/sim/pools/' + spState.pool.id + '/partners', d).then(function (j) { spState = j; renderSplit(); say('Invited. Copy their link, or act as them below.'); }).catch(fail);
    } else if (f.id === 'f-spsplit') {
      var items = spState.partners.filter(function (p) { return p.status !== 'declined'; }).map(function (p) {
        return { id: p.id, role: d['role_' + p.id], pct_bp: Math.round((parseFloat(String(d['pct_' + p.id] || '0').replace(',', '.')) || 0) * 100), fixed: Math.round((parseFloat(String(d['fixed_' + p.id] || '0').replace(',', '.')) || 0) * 100) };
      });
      api('PUT', '/sim/pools/' + spState.pool.id + '/split', { partners: items, principal: Number(d.principal) }).then(function (j) { spState = j; renderSplit(); say(j.state.valid ? 'Split saved. Every partner must approve it again.' : 'Saved as a draft: ' + j.state.errors[0]); }).catch(fail);
    } else if (f.id === 'f-spparams') {
      var pr = {}; ['fee_pct', 'commission_pct', 'reserve_pct', 'payout_days', 'reserve_days'].forEach(function (k) { pr[k] = parseFloat(String(d[k]).replace(',', '.')); });
      pr.fee_fixed = Math.round((parseFloat(String(d.fee_fixed).replace(',', '.')) || 0) * 100);
      api('PATCH', '/sim/pools/' + spState.pool.id, { params: pr }).then(function (j) { spState = j; renderSplit(); say('Parameters applied. Approvals were reset.'); }).catch(fail);
    } else if (f.id === 'f-beta') {
      d.interests = BETA.interests.map(function (x) { return x[0]; }).filter(function (k) { return d['int_' + k]; });
      api('POST', '/beta/request', d).then(function (j) { org = j.org; say('Request sent.'); viewBeta(); window.scrollTo(0, 0); }).catch(fail);
    } else if (f.id === 'f-account') {
      api('PATCH', '/me', d).then(function (j) { org = j.org; say('Saved.'); viewAccount(); }).catch(fail);
    } else if (f.id === 'f-event') {
      var eid = f.getAttribute('data-id');
      d.plus_max = Number(d.plus_max);
      api(eid ? 'PATCH' : 'POST', eid ? '/events/' + eid : '/events', d).then(function (j) { say(eid ? 'Saved.' : 'Your guestlist is ready.'); go('/e/' + j.id, true); }).catch(fail);
    } else if (f.id === 'f-rsvp') {
      var gid = f.getAttribute('data-id');
      d.plus = Number(d.plus || 0);
      if (f.getAttribute('data-inv')) {
        d.inv = f.getAttribute('data-inv'); d.t = tokenFor(gid) || undefined; d.guests = [];
        for (var k = 1; k < Number(f.getAttribute('data-slots')); k++) if (d['n' + k] || d['m' + k]) d.guests.push({ name: d['n' + k] || '', email: d['m' + k] || '' });
      }
      try { d.via = sessionStorage.getItem('via:' + gid) || undefined; d.ref = sessionStorage.getItem('ref:' + gid) || undefined; } catch (e) {}
      api('POST', '/p/' + gid + '/rsvp', d).then(function (r) {
        try { localStorage.setItem('gl:' + gid, r.token); } catch (e) {}
        history.replaceState({}, '', location.pathname + '?t=' + encodeURIComponent(r.token));
        viewGuest(gid);
      }).catch(fail);
    } else if (f.id === 'f-person') {
      var pid = f.getAttribute('data-id');
      api('POST', '/people/signup', { event: pid, t: tokenFor(pid), password: d.password }).then(function (j) {
        person = j.person; say('Done. Your next invitations will be waiting here.'); viewGuest(pid);
      }).catch(fail);
    } else if (/^f-tixcap-/.test(f.id)) {
      api('PATCH', '/events/' + current.event.id + '/tickets/' + f.getAttribute('data-id'), { capacity: d.capacity || 0, sale_ends: d.sale_ends ? new Date(d.sale_ends).toISOString() : '' }).then(function () { say('Saved.'); loadTix(); }).catch(fail);
    } else if (f.id === 'f-ref') {
      api('POST', '/events/' + current.event.id + '/refs', d).then(function () { say('Link ready. Copy it and send it.'); loadRefs(); }).catch(fail);
    } else if (f.id === 'f-tixtype') {
      api('POST', '/events/' + current.event.id + '/tickets', d).then(function () { say('Ticket added. It is on sale on your event page.'); loadTix(); }).catch(fail);
    } else if (f.id === 'f-buy') {
      try { d.k = sessionStorage.getItem('k:' + f.getAttribute('data-id')) || undefined; d.ref = sessionStorage.getItem('ref:' + f.getAttribute('data-id')) || undefined; } catch (e) {}
      api('POST', '/p/' + f.getAttribute('data-id') + '/checkout', d).then(function (r) { location.href = r.url; }).catch(fail);
    } else if (f.id === 'f-door') {
      try { localStorage.setItem('door', String(d.door).trim().toLowerCase()); } catch (e) {}
      viewDoor();
    } else if (f.id === 'f-scan') {
      if (d.code) checkTicket(scanState.event, d.code); f.reset(); btn.disabled = false;
    } else if (f.id === 'f-post') {
      if (!d.text && !d.photo) { fail(new Error('Write something or add a photo.')); return; }
      api('POST', '/posts', { text: d.text, photo: d.photo, comments: !!d.comments }).then(function () {
        say('Published.'); f.reset(); f.elements.namedItem('photo').value = ''; document.getElementById('post-photo').innerHTML = ''; btn.disabled = false; loadNews();
      }).catch(fail);
    } else if (/^f-comment-/.test(f.id)) {
      if (!d.text) { btn.disabled = false; return; }
      api('POST', '/posts/' + f.getAttribute('data-id') + '/comments', { text: d.text }).then(function () { refreshNews(); }).catch(fail);
    } else if (f.id === 'f-forgot') {
      api('POST', '/forgot', d).then(function () {
        main.innerHTML = '<div class="stack lg center"><h1>Check your email</h1><p class="quiet">If an account matches <b>' + esc(d.login) + '</b>, a login link is on its way. It works once, for one hour.</p><p class="small"><a href="/login">Back to log in</a></p></div>';
      }).catch(fail);
    } else if (f.id === 'f-newpass') {
      var asg = f.getAttribute('data-as');
      api('POST', '/password', { password: d.password, as: asg }).then(function () { say('Password saved.'); go(asg === 'org' ? '/' : '/me', true); }).catch(fail);
    } else if (f.id === 'f-update') {
      if (!d.text && !d.photo) { fail(new Error('Write something or add a photo.')); return; }
      var n = current.guests.filter(function (g) { return g.status === 'confirmed'; }).length;
      if (d.email && f.getAttribute('data-confirm') !== '1') {
        f.setAttribute('data-confirm', '1'); btn.disabled = false; btn.textContent = 'Tap again to post and email ' + n + (n === 1 ? ' person' : ' people'); return;
      }
      api('POST', '/events/' + current.event.id + '/updates', { text: d.text, photo: d.photo, guests_only: !!d.guests_only, email: !!d.email, subject: d.subject, auto: !!d.auto }).then(function (r) {
        say('Posted' + (d.email ? ' and emailed to ' + r.sent + (r.sent === 1 ? ' guest.' : ' guests.') : '.'));
        current.event.updates = [r.update].concat(current.event.updates || []);
        if (d.email) current.event.msg = { subject: d.subject, text: d.text, auto: !!d.auto };
        renderManage();
      }).catch(fail);
    } else if (f.id === 'f-keep') {
      var kid = f.getAttribute('data-id');
      api('POST', '/p/' + kid + '/keep', { t: tokenFor(kid), password: d.password || '' }).then(function (r) {
        if (r.person) person = r.person;
        say(r.status === 'requested' ? 'Request sent. They confirm who joins.' : 'You joined. Their next invitations will reach you.'); viewGuest(kid);
      }).catch(fail);
    } else if (f.id === 'f-join') {
      d.i = f.getAttribute('data-i');
      api('POST', '/o/' + f.getAttribute('data-handle') + '/join', d).then(function (r) {
        if (r.person) person = r.person;
        say(r.status === 'member' ? 'You\'re in.' : 'Request sent.'); route();
      }).catch(fail);
    }
  });

  // ---------- routing ----------
  function route() {
    stopScan();
    var p = location.pathname.replace(/\/+$/, '') || '/', m;
    if (p === '/') return org ? viewEvents() : person ? viewMe() : standalone ? viewLogin() : viewWelcome();
    if (p === '/login') return viewLogin();
    if (p === '/forgot') return viewForgot();
    if (p === '/reset') return viewReset();
    if (p === '/signup') return org ? go('/', true) : viewSignup();
    if (p === '/split') return viewSplitList();
    if (p === '/split/new') return viewSplitNew();
    if ((m = /^\/split\/p\/([a-z0-9]{10,40})$/.exec(p))) return viewSplitPartner(m[1]);
    if ((m = /^\/split\/(sp[a-z0-9]{6,20})$/.exec(p))) return viewSplit(m[1]);
    if (p === '/account') return viewAccount();
    if (p === '/account/beta') return viewBeta();
    if (p === '/account/beta/decide') return viewBetaDecide();
    if ((m = /^\/prefs\/leave\/([a-z0-9][a-z0-9_-]{1,29})$/i.exec(p))) return viewLeave(m[1].toLowerCase());
    if (p === '/community') return viewCommunity();
    if (p === '/me') return viewMe();
    if (p === '/news') return go('/me', true);
    if (p === '/prefs') return viewPrefs();
    if (p === '/new') return viewNew();
    if ((m = /^\/e\/([a-z0-9]{4,40})$/.exec(p))) return org ? viewManage(m[1]) : (history.replaceState({}, '', '/' + m[1]), viewGuest(m[1]));
    if ((m = /^\/i\/([a-z0-9]{4,16})$/i.exec(p))) {
      return api('GET', '/invite/' + m[1].toLowerCase()).then(function (r) { go(r.handle ? '/' + r.handle : '/', true); }).catch(function () { go('/', true); });
    }
    if ((m = /^\/e\/([a-z0-9]{4,40})\/edit$/.exec(p))) return viewEdit(m[1]);
    if ((m = /^\/e\/([a-z0-9]{4,40})\/scan$/.exec(p))) return viewScan(m[1]);
    if ((m = /^\/e\/([a-z0-9]{4,40})\/recap$/.exec(p))) return viewRecap(m[1]);
    if ((m = /^\/e\/([a-z0-9]{4,40})\/report$/.exec(p))) return viewReport(m[1]);
    if ((m = /^\/tickets\/([A-Za-z0-9_-]{20,64})$/.exec(p))) return viewTickets(m[1]);
    if ((m = /^\/pass\/([A-Za-z0-9]{6,20})$/.exec(p))) return viewPass(m[1]);
    if (p === '/scan') return viewDoor();
    if ((m = /^\/([a-z0-9][a-z0-9_-]{1,29})\/([a-z0-9][a-z0-9-]{0,59})(?:\/([a-z0-9][a-z0-9-]{0,29}))?$/i.exec(p)) && m[1] !== 'e' && m[1] !== 'i') {
      loading();
      var secret = m[3] ? m[3].toLowerCase() : '';
      return api('GET', '/resolve/' + m[1].toLowerCase() + '/' + m[2].toLowerCase()).then(function (r) { if (secret) { try { sessionStorage.setItem('k:' + r.id, secret); } catch (e) {} } viewGuest(r.id); })
        .catch(function (e) { header('guest'); showError(e); });
    }
    if ((m = /^\/([a-z0-9][a-z0-9_-]{1,29})$/i.exec(p))) {
      var slug = m[1].toLowerCase();
      loading();
      return api('GET', '/resolve/' + slug).then(function (r) { return r.type === 'event' ? viewGuest(slug) : viewOrg(slug); })
        .catch(function (e) { header('guest'); showError(e); });
    }
    header(); main.innerHTML = '<div class="stack center"><p class="when">Nothing here.</p><p><a href="/">Back</a></p></div>';
  }
  window.addEventListener('popstate', route);
  api('GET', '/session').then(function (j) { org = j.org; person = j.person; mailOn = !!j.mail; }).catch(function () {}).then(route);
})();
