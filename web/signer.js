/* signer.js — Hibiki trusted shell: sign in with any remote signer (NIP-46,
 * ADR-0008). The browser makes the connection key, keeps it on this device and
 * does all the encryption (web/nwc.js, loaded on first use). It talks only to
 * Hibiki, which carries the sealed messages to the relays (signer/open, send,
 * poll) and keeps listening while a phone has this page asleep.
 * GPL-3.0-or-later. */
(function () {
  'use strict';
  var HEX = /^[0-9a-f]{64}$/, KEY = 'hibiki.pairing', LIFE = 290000, WAIT = 120000;
  var PERMS = 'get_public_key,nip44_encrypt,nip44_decrypt,' + [27235, 1, 6, 7, 16, 1111, 9734, 10000, 30004, 30078, 9, 9021, 9022, 22242, 450, 10050, 30443, 25910].map(function (k) { return 'sign_event:' + k; }).join(',');
  function rand(n) { return Array.from(crypto.getRandomValues(new Uint8Array(n)), function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }

  window.HibikiSigner = function (x) { // x: { call, store, lib, owner, relays, auth }
    var L = null, S = x.store.get('signer', null); // S: { sk, remote, relays }
    var pair = null, box = null, wait = {};
    // pair: a pairing under way { sk, pk, secret, tok, relays, uri, at, remote?, res, rej }
    // box: the open mailbox on the node { tok, sk, pk, relays, ready, after, on }
    if (S && !(HEX.test(S.sk || '') && HEX.test(S.remote || '') && Array.isArray(S.relays))) S = null;

    function lib() { return x.lib().then(function (l) { L = l; return l; }); }
    function post(route, b, soon) { return x.call('signer/' + route, { method: 'POST', body: JSON.stringify(b), keepalive: !!soon }); }
    function open(o, soon) {
      var b = box = { tok: o.tok || rand(32), sk: o.sk, pk: L.pubkey(o.sk), relays: o.relays, after: 0, on: false };
      // A phone leaving the page can cut this request off: ask again, same mailbox.
      b.ready = (function ask(left) {
        return post('open', { tok: b.tok, pk: b.pk, relays: b.relays }, soon).catch(function (e) {
          if (e.status || !left || box !== b) throw e;
          return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return ask(left - 1); });
        });
      })(6);
      b.ready.catch(function () { if (box === b) box = null; });
      return b;
    }
    function fail(e) { var w = wait; wait = {}; Object.keys(w).forEach(function (id) { w[id].rej(e); }); }
    function listen(b) {
      if (b.on) return; b.on = true;
      var bad = 0;
      (function go() {
        if (box !== b || !(pair && pair.res) && !Object.keys(wait).length) { b.on = false; return; }
        post('poll', { tok: b.tok, after: b.after }).then(function (r) { bad = 0; b.after = r.next; r.events.forEach(function (ev) { take(b, ev); }); go(); }, function (e) {
          if (e.status !== 404 && !(pair && pair.rej && Date.now() - pair.at > LIFE)) return void setTimeout(go, Math.min(500 * Math.pow(2, bad++), 8000)); // page was asleep or offline
          b.on = false; if (box === b) box = null;
          var gone = new Error('the connection ran out of time. Try again.');
          fail(gone); if (pair && pair.rej) pair.rej(gone);
        });
      })();
    }
    // Every message is checked here too: right key, valid signature, readable only by us.
    function take(b, ev) {
      var from = pair ? pair.remote : S && S.remote, m;
      if (!ev || ev.kind !== 24133 || (from && ev.pubkey !== from) || !L.verify(ev)) return;
      try { m = JSON.parse(L.dec('nip44_v2', b.sk, ev.pubkey, ev.content)); } catch (e) { return; }
      if (!m) return;
      if (pair && !pair.remote) { if (m.result === pair.secret && pair.res) pair.res(ev.pubkey); return; }
      var w = wait[m.id]; if (!w) return;
      if (m.result === 'auth_url') { x.auth(String(m.error || '')); return; }
      if (m.error) w.rej(new Error('your signer said: ' + String(m.error).slice(0, 160))); else w.res(m.result);
    }
    // One request: sealed and signed here with the connection key.
    function rpc(method, params, o) {
      o = o || pair || S;
      if (!o) return Promise.reject(new Error('no signer is connected'));
      var id = rand(8), again = true, timer;
      var answer = new Promise(function (res, rej) { wait[id] = { res: res, rej: rej }; });
      function go() {
        var b = box && box.sk === o.sk ? box : open(o);
        return b.ready.then(function () {
          var ev = L.sign({ kind: 24133, created_at: Math.floor(Date.now() / 1000), tags: [['p', o.remote]], content: L.enc('nip44_v2', o.sk, o.remote, JSON.stringify({ id: id, method: method, params: params })) }, o.sk);
          return post('send', { tok: b.tok, ev: ev }).then(function () { listen(b); });
        }).catch(function (e) { if ((e.status === 404 || !e.status) && again) { again = false; if (box === b) box = null; return go(); } throw e; });
      }
      lib().then(go).catch(function (e) { if (wait[id]) wait[id].rej(e); });
      timer = setTimeout(function () { if (wait[id]) wait[id].rej(new Error('your signer did not answer. Open it, then try again.')); }, WAIT);
      return answer.finally(function () { clearTimeout(timer); delete wait[id]; });
    }

    // ---- pairing ----
    function fresh(relays) { var sk = rand(32); return { sk: sk, pk: L.pubkey(sk), secret: rand(16), tok: rand(32), relays: relays, at: Date.now() }; }
    function save(v) { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch (e) { /* private mode */ } }
    function cancel() { var p = pair; pair = null; box = null; save(null); fail(new Error('cancelled')); if (p && p.rej) p.rej(new Error('cancelled')); }
    // A nostrconnect:// link for any signer. Made without touching the network.
    function link() {
      return lib().then(function () {
        var p = fresh(x.relays());
        p.uri = 'nostrconnect://' + p.pk + '?' + p.relays.map(function (r) { return 'relay=' + encodeURIComponent(r); }).join('&') + '&secret=' + p.secret + '&perms=' + encodeURIComponent(PERMS) + '&name=Hibiki&url=' + encodeURIComponent(location.origin);
        return p;
      });
    }
    // Starts listening for the signer's answer. Called in the tap itself, so
    // the request leaves before a phone switches to the signer app.
    function begin(p) {
      cancel(); pair = p; p.at = p.at || Date.now(); save(p);
      return (p.remote ? Promise.resolve(p.remote) : new Promise(function (res, rej) { p.res = res; p.rej = rej; var b = open(p, true); b.ready.then(function () { listen(b); }, rej); }))
        .then(function (remote) { p.remote = remote; p.res = p.rej = null; save(p); return finish(p); })
        .catch(function (e) { if (pair === p) cancel(); throw e; });
    }
    function bunker(text) {
      var m = /^bunker:\/\/([0-9a-fA-F]{64})\/?\?(.+)$/.exec(String(text || '').trim()), q = m && new URLSearchParams(m[2]);
      var relays = q ? q.getAll('relay').map(function (r) { return r.trim().replace(/\/+$/, ''); }).filter(function (r) { return /^wss:\/\/[^\s/]+\.[^\s]+$/.test(r); }).slice(0, 4) : [];
      if (!relays.length) return Promise.reject(new Error('That is not a bunker link. It starts with bunker:// and names a relay.'));
      return lib().then(function () {
        cancel();
        var p = pair = fresh(relays); p.remote = m[1].toLowerCase();
        var secret = q.get('secret') || '';
        return rpc('connect', [p.remote, secret, PERMS]).then(function (r) {
          if (r !== 'ack' && !(secret && r === secret)) throw new Error('the signer did not accept the connection');
          return finish(p);
        }).catch(function (e) { if (pair === p) cancel(); throw e; });
      });
    }
    function finish(p) {
      return rpc('get_public_key', []).then(function (pk) {
        if (pk !== x.owner()) { rpc('logout', []).catch(function () {}); throw new Error('that signer is using a different key. Pick the owner\'s key in it and try again.'); }
        S = { sk: p.sk, remote: p.remote, relays: p.relays }; x.store.set('signer', S);
        pair = null; save(null);
      });
    }
    // Phones may drop the page while the signer is open: pick the same pairing up again.
    function resume() {
      var p; try { p = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { p = null; }
      if (!p || !HEX.test(p.sk || '') || Date.now() - p.at > LIFE) { save(null); return null; }
      return p;
    }
    // The signer may prefer other relays; an empty or odd answer changes nothing.
    function settle() {
      var o = S;
      rpc('switch_relays', []).then(function (r) {
        var list = typeof r === 'string' ? JSON.parse(r) : r;
        if (S !== o || !Array.isArray(list)) return;
        list = list.filter(function (u) { return /^wss:\/\/[^\s/]+\.[^\s]+$/.test(u); }).slice(0, 4);
        if (list.length) { S = Object.assign({}, o, { relays: list }); x.store.set('signer', S); box = null; }
      }).catch(function () {});
    }
    function forget() { S = null; box = null; x.store.set('signer', null); }
    // Sign-out: tell the signer, then delete the key whatever it says.
    function end() {
      if (!S) return Promise.resolve();
      return Promise.race([rpc('logout', []), new Promise(function (r) { setTimeout(r, 2500); })]).catch(function () {}).then(forget);
    }

    var api = { // the same shape as a browser extension (NIP-07)
      signEvent: function (t) {
        return rpc('sign_event', [JSON.stringify({ kind: t.kind, content: t.content, tags: t.tags, created_at: t.created_at })]).then(function (r) {
          var ev = typeof r === 'string' ? JSON.parse(r) : r;
          if (!ev || ev.pubkey !== x.owner() || ev.kind !== t.kind || ev.content !== t.content || JSON.stringify(ev.tags) !== JSON.stringify(t.tags) || !L.verify(ev)) throw new Error('the signer changed the event');
          return ev;
        });
      },
      nip44: { encrypt: function (pk, s) { return rpc('nip44_encrypt', [pk, s]); }, decrypt: function (pk, s) { return rpc('nip44_decrypt', [pk, s]); } },
    };

    // ---- sign-in page ----
    // el: container, note(text), done(): paired, now sign in.
    function gate(el, note, done) {
      var phone = matchMedia('(pointer: coarse)').matches, p = null;
      function mk(tag, props, kids) { var e = Object.assign(document.createElement(tag), props || {}); (kids || []).forEach(function (k) { e.append(k); }); return e; }
      function btn(t, cls, fn) { return mk('button', { type: 'button', className: cls || 'btn', textContent: t, onclick: fn }); }
      function show(kids, text) { el.textContent = ''; el.append(mk('div', { className: 'stack' }, kids)); note(text); }
      function failed(e) { if (e.message !== 'cancelled') start('Not connected: ' + e.message); }
      function go() { if (pair !== p) begin(p).then(done).catch(failed); }
      function opener(cls) { return mk('a', { className: cls, textContent: 'Open signer app', href: p.uri, onclick: function () { go(); setTimeout(waiting, 0); } }); }
      function copier() {
        return btn('Copy link', 'btn', function () {
          go(); waiting();
          navigator.clipboard.writeText(p.uri).then(function () { note('Link copied. Paste it into your signer.'); }, function () { note('This browser did not allow copying. Use the QR code instead.'); });
        });
      }
      function qr() {
        go();
        import('./qr.mjs').then(function (m) {
          var rows = m.encodeQR(p.uri).rows, n = rows.length, d = '', ns = 'http://www.w3.org/2000/svg';
          rows.forEach(function (r, y) { for (var i = 0; i < n; i++) if (r[i] === '1') d += 'M' + i + ' ' + y + 'h1v1h-1z'; });
          var svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
          svg.setAttribute('viewBox', '-3 -3 ' + (n + 6) + ' ' + (n + 6)); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Sign-in QR code'); svg.setAttribute('class', 'gate-qr'); path.setAttribute('d', d); svg.append(path);
          if (pair === p) waiting(svg);
        }).catch(function () { note('The QR code did not load. Use Copy link instead.'); });
      }
      function waiting(svg) {
        if (pair !== p) return;
        show([mk('div', { className: 'gate-wait' }, [mk('i'), mk('span', {}, [mk('b', { textContent: 'Waiting for your signer' }), mk('br'), svg instanceof Element ? 'Scan this with your signer and approve.' : 'Approve the connection, then come back here.'])])]
          .concat(svg instanceof Element ? [svg] : [opener('btn p')], [copier(), btn('Cancel', 'txt', function () { cancel(); start(); })]), 'You can switch apps. Hibiki keeps listening for up to five minutes.');
      }
      function paste() {
        var ta = mk('textarea', { rows: 3, className: 'zin', placeholder: 'bunker://\u2026', spellcheck: false, autocomplete: 'off', autocapitalize: 'off' });
        ta.setAttribute('aria-label', 'Bunker link');
        var b = btn('Connect', 'btn p', function () {
          b.disabled = true; note('Waiting for your signer\u2026');
          bunker(ta.value).then(done).catch(function (e) { b.disabled = false; if (e.message !== 'cancelled') note('Not connected: ' + e.message); });
        });
        show([ta, b, btn('Back', 'txt', function () { cancel(); start(); })], 'Copy the bunker link from your signer and paste it here. Hibiki uses the relays named in the link.');
      }
      function start(text) {
        link().then(function (made) {
          p = made;
          var a = opener(phone ? 'btn p' : 'btn'), c = copier(), q = btn('Show QR code', phone ? 'btn' : 'btn p', qr);
          show([phone ? a : q, mk('div', { className: 'two' }, [c, phone ? q : a]), btn('Paste a bunker link instead', 'txt', paste)], text || 'Works with any Nostr signer. Your key stays in the signer, and relays don\u2019t see this browser\u2019s address.');
        }).catch(function () { note('The sign-in code did not load. Reload the page to try again.'); });
      }
      var old = resume();
      if (old && old.uri) lib().then(function () { p = old; go(); waiting(); }).catch(function () { start(); }); else start();
    }

    return { api: api, gate: gate, paired: function () { return !!S; }, settle: settle, forget: forget, end: end, cancel: cancel, _link: link, _begin: begin, _bunker: bunker };
  };
})();
