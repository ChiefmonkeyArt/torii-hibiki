/* wallet.js — Hibiki trusted shell: Nostr Wallet Connect (NIP-47) for
 * one-tap zaps. The connection secret lives only here (never in the napplet,
 * never on the node in readable form). It is saved encrypted to the owner's
 * own key (NIP-44 via the signer) as a kind 30078 record, so it follows the
 * owner to any device where they sign in. Wallet messages are signed and
 * encrypted here with the connection key (web/nwc.js) and the node only
 * relays them. Limits: zaps within the per-zap cap and the daily total are
 * paid at once (ADR-0012); anything over goes to the confirm dialog.
 * GPL-3.0-or-later. */
(function () {
  'use strict';
  var HEX = /^[0-9a-f]{64}$/, KEY = 'hibiki.nwc';
  var DEF = { tap: 21, cap: 1000, daily: 10000 };

  window.HibikiWallet = function (x) { // x: { call, store, sign, lib, nostr, owner, push }
    var W = null, has = false, where = '', lastTap = 0;

    function parse(s) {
      var m = /^nostr\+walletconnect:(?:\/\/)?([0-9a-fA-F]{64})\?(.+)$/.exec(String(s || '').trim());
      if (!m) return null;
      var q = new URLSearchParams(m[2]);
      var relays = q.getAll('relay').map(function (r) { return r.trim().replace(/\/+$/, ''); }).filter(function (r) { return /^wss:\/\/[^\s/]+\.[^\s]+$/.test(r); }).slice(0, 4);
      var secret = (q.get('secret') || '').toLowerCase();
      if (!relays.length || !HEX.test(secret)) return null;
      return { pk: m[1].toLowerCase(), relays: relays, secret: secret, lud16: (q.get('lud16') || '').slice(0, 120) };
    }
    function limits(o) {
      var n = function (v, d, lo, hi) { v = Math.floor(Number(v)); return v >= lo && v <= hi ? v : d; };
      var cap = n(o && o.cap, DEF.cap, 1, 100000);
      return { tap: Math.min(n(o && o.tap, DEF.tap, 1, 100000), cap), cap: cap, daily: Math.max(n(o && o.daily, DEF.daily, 1, 1000000), cap) };
    }
    function today() { var d = x.store.get('zapday', null), k = new Date().toISOString().slice(0, 10); return d && d.d === k ? d : { d: k, s: 0 }; }
    function spend(n) { var d = today(); d.s = Math.max(0, d.s + n); x.store.set('zapday', d); }
    function state() {
      var l = W ? limits(W) : limits(x.store.get('walletlimits', null));
      return { connected: !!(W || has), locked: !W && has, where: where, tap: l.tap, cap: l.cap, daily: l.daily, spent: today().s };
    }
    function push() { x.push(state()); }

    function use(o, w) {
      var c = parse(o.uri); if (!c) return null;
      W = Object.assign(c, limits(o), { uri: o.uri, scheme: o.scheme || '' }); where = w; has = true;
      x.store.set('walletlimits', limits(W));
      try { sessionStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* ok */ }
      return W;
    }
    // Boot: a cached session copy, else ask the node whether a record exists.
    // Decrypting needs the signer, so that waits for the first wallet use.
    function init() {
      try { var s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && use(s, s.where || 'npub')) return push(); } catch (e) { /* ok */ }
      var local = x.store.get('nwc.local', null);
      if (local && use(local, 'browser')) return push();
      x.call('wallet').then(function (r) { has = !!r.event; where = has ? 'npub' : ''; push(); if (!has) x.call('wallet?live=1').then(function (r2) { if (r2.event) { has = true; where = 'npub'; push(); } }, function () {}); }, function () {});
    }
    function unlock() {
      if (W) return Promise.resolve(W);
      var local = x.store.get('nwc.local', null);
      if (local && use(local, 'browser')) return Promise.resolve(W);
      return x.call('wallet').then(function (r) {
        if (!r.event) { has = false; push(); throw new Error('nowallet'); }
        if (!x.nostr() || !x.nostr().nip44) throw new Error('your signer cannot open the saved wallet (needs NIP-44)');
        return x.nostr().nip44.decrypt(x.owner(), r.event.content);
      }).then(function (txt) {
        var o; try { o = JSON.parse(txt); } catch (e) { o = null; }
        if (!o || !use(Object.assign(o, { where: 'npub' }), 'npub')) throw new Error('the saved wallet record is not readable');
        push(); return W;
      });
    }

    // One NIP-47 request: signed and encrypted here, relayed by the node.
    function request(method, params, check) {
      return x.lib().then(function (L) {
        var scheme = W.scheme === 'nip44_v2' ? 'nip44_v2' : 'nip04', now = Math.floor(Date.now() / 1000);
        var tags = [['p', W.pk], ['expiration', String(now + 60)]];
        if (scheme === 'nip44_v2') tags.push(['encryption', 'nip44_v2']);
        var ev = L.sign({ kind: 23194, created_at: now, tags: tags, content: L.enc(scheme, W.secret, W.pk, JSON.stringify({ method: method, params: params || {} })) }, W.secret);
        return x.call('nwc/request', { method: 'POST', body: JSON.stringify({ relays: W.relays, ev: ev, check: check }) }).then(function (r) {
          var a = r.event;
          if (!a || a.pubkey !== W.pk || !L.verify(a) || !a.tags.some(function (t) { return t[0] === 'e' && t[1] === ev.id; })) throw new Error('the wallet answer did not check out');
          var txt; try { txt = L.dec(scheme, W.secret, W.pk, a.content); } catch (e) { txt = L.dec(scheme === 'nip04' ? 'nip44_v2' : 'nip04', W.secret, W.pk, a.content); }
          var j = JSON.parse(txt);
          if (j.error) { var er = new Error(String(j.error.message || j.error.code || 'wallet error').slice(0, 160)); er.code = j.error.code; throw er; }
          return j.result || {};
        });
      });
    }
    function pay(pr) { return unlock().then(function () { return request('pay_invoice', { invoice: pr }); }); }

    // Tries the link before keeping it; a link that fails leaves the wallet you had.
    function connect(uri, l, say) {
      var c = parse(uri);
      if (!c) return Promise.reject(new Error('That is not a Nostr Wallet Connect link. It starts with nostr+walletconnect://'));
      var o = Object.assign({ v: 1, uri: String(uri).trim() }, limits(l)), old = [W, has, where], was = x.store.get('walletlimits', null), kept = null;
      try { kept = sessionStorage.getItem(KEY); } catch (e) { /* ok */ }
      say('Looking for your wallet\u2026');
      return x.call('nwc/info', { method: 'POST', body: JSON.stringify({ relays: c.relays, pk: c.pk }) }).then(function (info) {
        o.scheme = (info.encryption || []).indexOf('nip44_v2') >= 0 ? 'nip44_v2' : 'nip04';
        if (info.found && info.methods.indexOf('pay_invoice') < 0) throw new Error('this connection is not allowed to pay invoices');
        use(o, 'npub');
        say('Waiting for your wallet to answer. Keep it open\u2026');
        return request('get_info', {}, true).catch(function (e) { if (e.code === 'NOT_IMPLEMENTED' || e.code === 'RESTRICTED') return {}; throw e; });
      }).then(function (gi) {
        o.alias = String(gi.alias || '').slice(0, 60);
        say('Your wallet answered. Saving; approve it in your signer if it asks\u2026');
        return save(o);
      }).catch(function (e) {
        W = old[0]; has = old[1]; where = old[2]; x.store.set('walletlimits', was);
        try { if (kept) sessionStorage.setItem(KEY, kept); else sessionStorage.removeItem(KEY); } catch (e2) { /* ok */ }
        if (e.status === 504) throw new Error('your wallet did not answer. Open it, check that Nostr Wallet Connect is on, leave it open and try again.');
        throw e;
      });
    }
    // Saved encrypted to the owner's key; signers without NIP-44 keep it in this browser only.
    function save(o) {
      if (!x.nostr() || !x.nostr().nip44) { x.store.set('nwc.local', o); use(o, 'browser'); push(); return Promise.resolve('browser'); }
      return Promise.resolve(x.nostr().nip44.encrypt(x.owner(), JSON.stringify(o)))
        .then(function (ct) { return x.sign(30078, [['d', 'hibiki/wallet'], ['alt', 'Hibiki wallet connection (encrypted to its owner)']], ct); })
        .then(function (ev) { return x.call('publish', { method: 'POST', body: JSON.stringify(ev) }); })
        .then(function () { x.store.set('nwc.local', null); use(o, 'npub'); push(); return 'npub'; });
    }
    function forget() {
      var wasNpub = where === 'npub' || has;
      W = null; has = false; where = ''; x.store.set('nwc.local', null);
      try { sessionStorage.removeItem(KEY); } catch (e) { /* ok */ }
      push();
      if (!wasNpub || !x.nostr()) return Promise.resolve();
      return Promise.resolve(x.sign(30078, [['d', 'hibiki/wallet']], '')).then(function (ev) { return x.call('publish', { method: 'POST', body: JSON.stringify(ev) }); });
    }

    // ---- shell-owned toast: what is being paid, which the napplet cannot hide ----
    var tray = null;
    function toast(text) {
      if (!tray) { tray = document.createElement('div'); tray.className = 'ztray'; tray.setAttribute('role', 'status'); document.body.appendChild(tray); }
      var el = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button'), timer;
      function hide() { clearTimeout(timer); el.remove(); }
      function show(s, ms) { t.textContent = s; if (!el.isConnected) tray.appendChild(el); clearTimeout(timer); timer = setTimeout(hide, ms); }
      el.className = 'zt glass'; b.type = 'button'; b.textContent = '\u2715'; b.setAttribute('aria-label', 'Close'); b.onclick = hide; el.append(t, b);
      show(text, 4000); // a slow wallet does not keep it here; the result shows when it comes
      return function (s, cls) { el.classList.add(cls); show(s, cls === 'bad' ? 8000 : 2600); };
    }
    function room(sats) { var l = state(); return sats <= l.cap && l.spent + sats <= l.daily; }
    // A zap within the limits, paid at once (ADR-0012). The shell has checked the
    // press and the limits; `prepare` signs the request and fetches the checked invoice.
    function quick(d, sats, prepare) {
      if (Date.now() - lastTap < 600) return Promise.reject(new Error('cancelled')); // a double tap pays once
      lastTap = Date.now();
      spend(sats); push(); // counted first, so quick zaps in a row cannot pass the daily total
      var what = String(d.name || 'them').slice(0, 40) + ' ' + sats.toLocaleString() + ' sats', tell = toast('Zapping ' + what + '\u2026');
      var fail = function (e) { spend(-sats); push(); tell('Zap not sent: ' + e.message, 'bad'); throw new Error('cancelled'); };
      return prepare().then(function (inv) {
        return request('pay_invoice', { invoice: inv.pr }).then(function () {
          tell('Zapped ' + what, 'ok'); push();
          return { paid: true, sats: sats, req: inv.req };
        }, function (e) {
          if (/did not answer/.test(e.message)) { tell('Your wallet did not answer. It may still pay when you open it, so check it before zapping again.', 'bad'); throw new Error('cancelled'); } // may still have paid
          if (d.one) return fail(e);
          spend(-sats); push(); tell('Zap not sent: ' + e.message, 'bad');
          return { pr: inv.pr, qr: inv.qr, sats: sats, req: inv.req, bound: inv.bound, walletError: e.message };
        });
      }, fail);
    }

    // One payment in several parts (a podcast's shares), one after the other.
    // Only the wallet saying no means a part was not paid. Without that it may still pay, so it stays counted and the rest is not sent.
    function split(parts, who, verb) {
      var sum = function (l) { return l.reduce(function (a, p) { return a + p.sats; }, 0); }, paid = 0, unsure = 0, why = '', to = ' ' + String(who).slice(0, 40) + ' ';
      spend(sum(parts)); push();
      var tell = toast(verb[0] + to + sum(parts).toLocaleString() + ' sats\u2026');
      return parts.reduce(function (p, x) {
        return p.then(function () {
          if (unsure) return spend(-x.sats);
          return request('pay_invoice', { invoice: x.pr }).then(function () { paid += x.sats; }, function (e) { why = e.message; if (e.code) spend(-x.sats); else unsure = x.sats; });
        });
      }, Promise.resolve()).then(function () {
        push();
        tell(unsure ? 'Your wallet did not answer. It may still pay ' + unsure.toLocaleString() + ' sats when you open it, so check it first.' : paid ? verb[1] + to + paid.toLocaleString() + ' sats' + (why ? '. The rest was not sent: ' + why : '') : 'Not sent: ' + why, unsure || why ? 'bad' : 'ok');
        return { paid: paid };
      });
    }

    // ---- settings dialog (shell-owned: the secret never enters the napplet) ----
    function open() {
      var dlg = document.getElementById('wallet') || document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'wallet', className: 'glass' }));
      var s = state();
      dlg.textContent = '';
      var el = function (tag, props, kids) { var e = document.createElement(tag); Object.assign(e, props || {}); (kids || []).forEach(function (k) { e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); }); return e; };
      var num = function (label, v, max) { var i = el('input', { type: 'number', min: '1', max: String(max), step: '1', value: String(v), inputMode: 'numeric', className: 'zin' }); return [el('label', { className: 'wl' }, [el('span', {}, [label]), i]), i]; };
      var msg = el('p', { className: 'm', role: 'status' });
      var tap = num('Sats per press', s.tap, 100000), cap = num('Ask above, per zap', s.cap, 100000), day = num('Ask above, per day', s.daily, 1000000);
      var ta = el('textarea', { rows: 3, className: 'zin zlink', placeholder: 'nostr+walletconnect://\u2026', spellcheck: false, autocomplete: 'off' });
      ta.setAttribute('aria-label', 'Wallet Connect link');
      var close = el('button', { type: 'button', className: 'btn', textContent: 'Close' }); close.onclick = function () { dlg.close(); };
      var go = el('button', { type: 'button', className: 'btn p', textContent: s.connected ? 'Save' : 'Connect wallet' });
      var busy = function (b, t) { go.disabled = b; msg.textContent = t || ''; };
      go.onclick = function () {
        var l = { tap: tap[1].value, cap: cap[1].value, daily: day[1].value };
        if (ta.value.trim()) {
          busy(true);
          connect(ta.value, l, function (t) { busy(true, t); }).then(function (w) { busy(false, w === 'npub' ? 'Connected. Saved encrypted to your npub, so it follows you to other devices.' : 'Connected in this browser only (your signer cannot encrypt to your npub).'); ta.value = ''; }, function (e) { busy(false, 'Not connected: ' + e.message); });
        } else if (s.connected) {
          busy(true, 'Saving\u2026');
          unlock().then(function () { return save(Object.assign({ v: 1, uri: W.uri, scheme: W.scheme }, limits(l))); }).then(function () { busy(false, 'Saved.'); }, function (e) { busy(false, 'Not saved: ' + e.message); });
        } else busy(false, 'Paste the Wallet Connect link from your wallet first.');
      };
      var kids = [el('h2', {}, ['Wallet for one-press zaps']),
        el('p', { className: 'm' }, [s.connected ? (s.where === 'browser' ? 'Connected in this browser.' : 'Connected, saved encrypted to your npub.') + ' Today: ' + s.spent.toLocaleString() + ' of ' + s.daily.toLocaleString() + ' sats.' : 'Press the bolt to zap at once, with no question and no undo, from your own wallet. Works with wallets that offer Nostr Wallet Connect: Alby Hub, Coinos, Cashu.me, Zeus, Primal Wallet and others. Wallet of Satoshi does not support it.']),
        el('ol', { className: 'm' }, ['In your wallet, turn on Nostr Wallet Connect and create a connection for Hibiki. Set a budget there too.', 'Leave the wallet open. One that runs in a browser tab, such as Cashu.me, only answers while its tab is open.', 'Paste its link here' + (s.connected ? ' to replace the current wallet' : '') + '. The link can spend your sats, so it is hidden and should never be shared.'].map(function (t) { return el('li', {}, [t]); })),
        ta, el('div', { className: 'wlg' }, [tap[0], cap[0], day[0]]), el('p', { className: 'm' }, ['Hold the bolt to choose an amount. Zaps within these limits are paid at once and cannot be undone. Bigger zaps, and zaps past the daily total, ask you first. Allow Hibiki to sign zap requests (kind 9734) in your signer, or it will ask every time.']), msg];
      var row = el('div', { className: 'row' }, [s.connected ? el('button', { type: 'button', className: 'btn', textContent: 'Disconnect', onclick: function () { forget().then(function () { msg.textContent = 'Disconnected.'; open(); }, function (e) { msg.textContent = 'Removed here; could not clear the saved record: ' + e.message; }); } }) : el('span'), el('span', {}, [close, document.createTextNode(' '), go])]);
      kids.push(row);
      kids.forEach(function (k) { dlg.appendChild(k); });
      if (!dlg.open) dlg.showModal();
    }

    return { init: init, state: state, open: open, pay: pay, quick: quick, split: split, say: function (t) { toast(t)(t, 'bad'); }, room: room, spend: function (n) { spend(n); push(); }, unlock: unlock, ready: function () { return !!(W || has); }, _parse: parse, _connect: connect, _limits: limits };
  };
})();
