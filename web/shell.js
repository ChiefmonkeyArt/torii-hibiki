/* shell.js — Hibiki trusted shell. Owns sign-in (NIP-07 or NIP-46, + NIP-98), all
 * network calls, signing and the confirm-before-publish dialog. The feed UI
 * runs in a sandboxed napplet that cannot reach the network; it asks the
 * shell for data over postMessage (feed.* namespace). GPL-3.0-or-later. */
(function () {
  'use strict';
  var BASE = location.pathname.replace(/\/[^/]*$/, '');
  var API = BASE + '/api/';
  var $ = function (id) { return document.getElementById(id); };
  var frame = $('app'), gate = $('gate');
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('hibiki.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('hibiki.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  };
  var me = null;

  function theme() {
    var t = store.get('theme', 'auto');
    if (t === 'auto') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    return t;
  }
  theme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { send('feed.theme', { theme: theme() }); });

  function call(path, opts) {
    opts = opts || {};
    var h = { accept: 'application/json' };
    if (opts.method === 'POST') h['x-hibiki'] = '1';
    if (opts.body) h['content-type'] = 'application/json';
    if (opts.auth) h.authorization = opts.auth;
    return fetch(API + path, { method: opts.method || 'GET', headers: h, body: opts.body, keepalive: opts.keepalive, credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; throw e; } return j; }); });
  }

  function button(label, cls, fn) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn ' + (cls || ''); b.textContent = label; b.addEventListener('click', fn);
    return b;
  }
  function note(t) { $('gate-note').textContent = t || ''; }

  // Crypto for remote signers and the wallet (web/nwc.js), loaded on first use.
  var lib = null;
  function loadLib() {
    return lib || (lib = new Promise(function (res, rej) {
      var s = document.createElement('script'), bad = function () { lib = null; rej(new Error('the signing code did not load')); };
      s.src = 'nwc.js'; s.onload = function () { window.HibikiNWC ? res(window.HibikiNWC) : bad(); }; s.onerror = bad;
      document.head.appendChild(s);
    }));
  }
  var remote = window.HibikiSigner({ call: call, store: store, lib: loadLib, owner: function () { return me && me.owner; }, relays: function () { return me.signerRelays; },
    auth: function (url) { if (/^https:\/\//.test(url)) ask({ title: 'Your signer needs you to confirm', body: url, sub: 'It asked Hibiki to open this page.', yes: 'Open page' }).then(function () { window.open(url, '_blank', 'noopener,noreferrer'); }, function () {}); } });
  // The signer in use: the one paired on this device, else the browser extension.
  function nostr() { return remote.paired() ? remote.api : window.nostr; }

  function showGate(why) {
    gate.hidden = false; frame.hidden = true;
    var act = $('gate-action'), box = document.createElement('div'); act.textContent = '';
    var apps = function () { act.textContent = ''; act.appendChild(box); remote.gate(box, note, signIn); };
    var ext = window.nostr && window.nostr.signEvent;
    if (!remote.paired() && !ext) return apps();
    if (remote.paired()) act.appendChild(button('Sign in with your signer app', 'p', signIn));
    if (ext) act.appendChild(button('Sign in with your browser extension', remote.paired() ? '' : 'p', function () { remote.forget(); signIn(); }));
    act.appendChild(button(remote.paired() ? 'Connect another signer' : 'Use a signer app', '', function () { remote.forget(); apps(); }));
    note(why || (me && me.profile ? 'This Hibiki belongs to ' + me.profile.name + '.' : ''));
  }

  function signIn() {
    note('Waiting for your signer…');
    var url = location.origin + API + 'login';
    sign(27235, [['u', url], ['method', 'POST']])
      .then(function (ev) {
        var b64 = btoa(unescape(encodeURIComponent(JSON.stringify(ev))));
        return call('login', { method: 'POST', auth: 'Nostr ' + b64 });
      })
      .then(function () { if (remote.paired()) remote.settle(); boot(); })
      .catch(function (e) {
        showGate(/owner/.test(e.message) && me ? 'That key is not the owner of this node. Sign in as ' + me.profile.name + '.' : 'Sign-in failed: ' + e.message);
      });
  }

  // ---- napplet bridge ----
  var ready = false;
  function send(type, data, id) { if (ready) frame.contentWindow.postMessage({ type: type, id: id, data: data }, '*'); }
  function reply(id, p) {
    p.then(function (d) { send('feed.result', d, id); }, function (e) { send('feed.error', { message: e.message, status: e.status || 0 }, id); });
  }
  var confirmQ = Promise.resolve();
  // One dialog at a time; each request waits for the previous decision.
  // o: { title, body, meta, yes, sub, never }: never = [setting, words] when the owner may choose not to be asked
  function ask(o) {
    var run = function () {
      return new Promise(function (resolve, reject) {
        var dlg = $('confirm');
        $('c-title').textContent = o.title;
        $('c-body').textContent = o.body || '';
        $('c-kind').textContent = o.meta || '';
        $('c-sub').textContent = o.sub || 'Your signer will ask you to sign this event. Nothing is sent until you approve.';
        $('c-yes').textContent = o.yes || 'Sign and publish';
        $('c-skip').hidden = !o.never; $('c-skipbox').checked = false; if (o.never) $('c-what').textContent = o.never[1];
        var done = function (ok) { if (ok && o.never && $('c-skipbox').checked) { store.set(o.never[0], true); send('feed.asks', asks()); } dlg.close(); $('c-yes').onclick = $('c-no').onclick = null; ok ? resolve() : reject(new Error('cancelled')); };
        $('c-yes').onclick = function () { done(true); };
        $('c-no').onclick = function () { done(false); };
        dlg.oncancel = function () { done(false); };
        dlg.showModal();
      });
    };
    var p = o.skip ? confirmQ : confirmQ.then(run);
    confirmQ = p.catch(function () {});
    return p;
  }
  function sign(kind, tags, content) { return Promise.resolve(nostr()).then(function (n) { return n.signEvent({ kind: kind, created_at: Math.floor(Date.now() / 1000), tags: tags || [], content: content || '' }); }); }
  function confirmPublish(draft) {
    // Likes and reposts can each skip the dialog once the owner opts out (re-enable on the Signal page).
    var never = { 7: ['skip7', 'likes'], 6: ['skip6', 'reposts'], 16: ['skip6', 'reposts'] }[draft.kind];
    return ask({ title: draft.title || 'Publish to Nostr?', body: draft.preview || draft.content || '', meta: 'kind ' + draft.kind + (draft.tags && draft.tags.length ? ' · ' + draft.tags.length + ' tags' : ''), never: never, skip: never && store.get(never[0], false) })
      .then(function () { return sign(draft.kind, draft.tags, draft.content); })
      .then(function (ev) { return call('publish', { method: 'POST', body: JSON.stringify(ev) }); });
  }
  // Zap (NIP-57): the node looks up the wallet and checks the invoice; the
  // shell signs the zap request and pays. A normal zap always shows the
  // confirm dialog. A one-tap zap (ADR-0001 9.4) skips it only within the
  // owner's own limits, and only behind the shell's 3 s Undo toast; the
  // amount is the shell's own tap amount, never the napplet's.
  var HEX = /^[0-9a-f]{64}$/;
  var wallet = window.HibikiWallet ? window.HibikiWallet({ call: call, store: store, sign: sign, lib: loadLib, nostr: nostr, owner: function () { return me && me.owner; }, push: function (s) { send('feed.walletstate', s); } }) : null;
  function zapInfo(d, sats) {
    return call('zap/info/' + d.pubkey).then(function (info) {
      if (sats < info.min || sats > info.max) throw new Error('their wallet takes ' + info.min.toLocaleString() + ' to ' + info.max.toLocaleString() + ' sats');
      return info;
    });
  }
  function zapInvoice(d, info, sats, comment) {
    var tags = [['relays'].concat(info.relays), ['amount', String(sats * 1000)], ['lnurl', info.lnurl], ['p', d.pubkey]];
    if (d.id) { tags.push(['e', d.id]); if (d.kind) tags.push(['k', String(d.kind)]); }
    return Promise.resolve(sign(9734, tags, comment)).then(function (ev) {
      return call('zap/invoice', { method: 'POST', body: JSON.stringify(ev) }).then(function (inv) { return { pr: inv.pr, qr: inv.qr, bound: inv.bound !== false, req: ev.id }; });
    });
  }
  function zap(d) {
    if (!HEX.test(d.pubkey || '') || (d.id && !HEX.test(d.id))) return Promise.reject(new Error('bad zap'));
    if (d.one) {
      if (!wallet || !wallet.ready()) return Promise.reject(new Error('nowallet'));
      return wallet.oneTap(d, function (sats) { return zapInfo(d, sats).then(function (info) { return zapInvoice(d, info, sats, ''); }); },
        function (sats) { return zapAsk(d, sats); });
    }
    return zapAsk(d, Math.floor(Number(d.sats)));
  }
  function zapAsk(d, sats) {
    var comment = String(d.comment || '').slice(0, 280);
    if (!(sats >= 1 && sats <= 1000000)) return Promise.reject(new Error('bad zap'));
    var nwc = wallet && wallet.ready();
    return zapInfo(d, sats).then(function (info) {
      return ask({ title: 'Zap ' + sats.toLocaleString() + ' sats?', body: (comment ? comment + '\n\n' : '') + 'To ' + String(d.name || 'this person').slice(0, 60) + ' at ' + info.address + '.', meta: sats.toLocaleString() + ' sats · real bitcoin', sub: nwc ? 'This pays from your connected wallet. Your signer signs the zap request first.' : 'This pays from your own Lightning wallet. Your signer signs the zap request first; nothing is paid until your wallet confirms.', yes: 'Zap ' + sats.toLocaleString() + ' sats' })
        .then(function () { return zapInvoice(d, info, sats, comment); });
    }).then(function (inv) {
      var out = { pr: inv.pr, qr: inv.qr, sats: sats, req: inv.req, bound: inv.bound };
      var paid = function () { return { paid: true, sats: sats, req: inv.req }; };
      if (nwc) return wallet.pay(inv.pr).then(paid, function (e) { out.walletError = e.message; return out; });
      if (!window.webln) return out;
      return Promise.resolve(window.webln.enable()).then(function () { return window.webln.sendPayment(inv.pr); }).then(paid, function () { return out; });
    });
  }
  var INVOICE = /^lnbc[0-9a-z]{20,2000}$/;

  function asks() { return { askLikes: !store.get('skip7', false), askReposts: !store.get('skip6', false) }; }
  function init() { send('feed.init', { me: me, theme: theme(), tune: store.get('tune', null), news: store.get('news', null), onboarded: store.get('onboarded', false), asks: asks(), split: store.get('split', 0), wallet: wallet && wallet.state(), version: me && me.version }); }
  // News preferences from the napplet: only known fields, bounded lists, plain values.
  function newsPrefs(d) {
    var list = function (a, re, n) { return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && re.test(x); }).slice(-n) : []; };
    var site = /^[a-z0-9.-]{1,80}$/;
    return { followsOnly: d.followsOnly === true, sort: ['top', 'latest', 'discussed'].indexOf(d.sort) >= 0 ? d.sort : 'top',
      hidden: list(d.hidden, site, 100), trusted: list(d.trusted, site, 100), read: list(d.read, /^[\w-]{8,64}$/, 300),
      seen: typeof d.seen === 'number' && d.seen > 0 && d.seen < 4e9 ? Math.floor(d.seen) : 0 };
  }
  var KINDS = { 1: 1, 6: 1, 7: 1, 16: 1, 10000: 1, 30004: 1, 30078: 1 };
  function onMessage(e) {
    if (e.source !== frame.contentWindow || !e.data || typeof e.data.type !== 'string') return;
    var m = e.data, d = m.data || {};
    switch (m.type) {
      case 'feed.ready':
        ready = true;
        init();
        break;
      case 'feed.query': reply(m.id, call('feed?section=' + encodeURIComponent(d.section || 'today'))); break;
      case 'feed.thread': if (/^[0-9a-f]{64}$/.test(d.id)) reply(m.id, call('thread/' + d.id + (d.live ? '?live=1' : ''))); break;
      case 'feed.note': if (/^[0-9a-f]{64}$/.test(d.id)) reply(m.id, call('note/' + d.id)); break;
      case 'feed.share': if (HEX.test(d.id || '')) reply(m.id, call('share/' + d.id)); break;
      case 'feed.link': reply(m.id, call('link?url=' + encodeURIComponent(d.url || '') + '&sig=' + encodeURIComponent(d.sig || ''))); break;
      case 'feed.author': if (HEX.test(d.pk || '')) reply(m.id, call('author/' + d.pk + (d.live ? '?live=1' : ''))); break;
      case 'feed.zap': if (nostr()) reply(m.id, zap(d)); else send('feed.error', { message: 'no signer' }, m.id); break;
      case 'feed.zapcheck': if (HEX.test(d.req || '')) reply(m.id, call('zap/receipt/' + d.req)); break;
      case 'feed.lightning': if (INVOICE.test(d.pr || '')) window.open('lightning:' + d.pr, '_blank', 'noopener,noreferrer'); break;
      case 'feed.copy':
        if (INVOICE.test(d.text || '') || /^(n(pub|event|addr)1[02-9ac-hj-np-z]{58,1500}|https:\/\/[^\s]{4,2000})$/.test(d.text || '')) reply(m.id, navigator.clipboard.writeText(d.text).then(function () { return { ok: true }; }));
        break;
      case 'feed.signal': reply(m.id, call('signal')); break;
      case 'feed.status': reply(m.id, call('health')); break;
      case 'feed.sync': reply(m.id, call('sync', { method: 'POST' })); break;
      case 'feed.tune': store.set('tune', d.weights || null); break;
      case 'feed.news': store.set('news', newsPrefs(d)); break;
      case 'feed.pref':
        if (typeof d.askLikes === 'boolean') store.set('skip7', !d.askLikes);
        if (typeof d.askReposts === 'boolean') store.set('skip6', !d.askReposts);
        if (d.split === 0 || (d.split >= 280 && d.split <= 1600)) store.set('split', Math.round(d.split));
        break;
      case 'feed.wallet': if (wallet) wallet.open(); break;
      case 'feed.onboarded': store.set('onboarded', true); break;
      case 'feed.settheme': store.set('theme', d.theme === 'dark' || d.theme === 'light' ? d.theme : 'auto'); send('feed.theme', { theme: theme() }); break;
      case 'feed.propose':
        if (!KINDS[d.kind] || !nostr()) { send('feed.error', { message: KINDS[d.kind] ? 'no signer on this device. Sign out, then sign in again' : 'not allowed' }, m.id); break; }
        reply(m.id, confirmPublish(d));
        break;
      case 'feed.open':
        if (/^https:\/\//.test(d.url || '')) window.open(d.url, '_blank', 'noopener,noreferrer');
        break;
      case 'feed.logout': remote.end().then(function () { return call('logout', { method: 'POST' }); }).then(function () { location.reload(); }); break;
    }
  }
  window.addEventListener('message', onMessage);

  function boot() {
    call('me').then(function (j) {
      me = j;
      if (!j.signedIn) return showGate();
      gate.hidden = true; frame.hidden = false;
      if (wallet) wallet.init();
      if (ready) init();
    }).catch(function (e) { gate.hidden = false; note('Your node did not answer (' + e.message + '). Try again in a moment.'); });
  }
  // NIP-07 extensions inject late; give them a moment before deciding.
  setTimeout(boot, window.nostr ? 0 : 400);
})();
