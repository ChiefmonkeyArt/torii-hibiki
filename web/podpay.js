/* podpay.js — Hibiki trusted shell: zaps with a comment and streaming sats for
 * podcasts (ADR-0019). The page in the frame is not trusted with either: it says
 * which episode, and here the press, the amounts and the owner's limits are
 * checked. GPL-3.0-or-later. */
(function () {
  'use strict';
  var ID = /^[0-9a-f]{16}$/, RATES = { 10: 1, 21: 1, 50: 1, 100: 1 }, BLOCK = 600;
  window.HibikiPodPay = function (x) { // x: { call, store, sign, ask, pressed, wallet, push }
    var W = x.wallet, on = x.store.get('streams', {}), last = 0, busy = false, zapping = false;
    function today() { return new Date().toISOString().slice(0, 10); }
    function state() { var r = {}; Object.keys(on).forEach(function (k) { r[k] = on[k].n; }); return { rates: r, held: x.store.get('streamhold', '') === today() }; }
    function save() { x.store.set('streams', on); }
    // The node fetches the invoices; what they add up to is checked again here.
    function invoices(b, sats) {
      return x.call('pod/pay', { method: 'POST', body: JSON.stringify(Object.assign({ sats: sats }, b)) }).then(function (r) {
        var sum = r.parts.reduce(function (a, p) { return a + p.sats; }, 0);
        if (!r.parts.length) throw new Error(r.failed[0] ? r.failed[0].name + ' ' + r.failed[0].why : 'no one to pay');
        if (!(sum >= 1 && sum <= sats)) throw new Error('the amounts do not add up');
        r.sum = sum; return r;
      });
    }
    function comment(r, sats, text) {
      var id = 'podcast:item:guid:' + r.guid, tags = [['I', id], ['K', 'podcast:item:guid'], ['i', id], ['k', 'podcast:item:guid']];
      if (r.link) { tags[0].push(r.link); tags[2].push(r.link); }
      return x.sign(1111, tags.concat([['amount', String(sats * 1000)]]), text);
    }
    // Sign the words, pay, then post them. Nothing paid, nothing posted.
    function zap(d) {
      if (!ID.test(d.id || '')) return Promise.reject(new Error('bad zap'));
      if (!W || !W.ready()) return Promise.reject(new Error('nowallet'));
      if (zapping) return Promise.reject(new Error('cancelled')); // a double press pays once
      zapping = true;
      var quick = x.pressed(), text = String(d.text || '').trim().slice(0, 2000);
      var p = W.unlock().then(function () {
        var sats = d.sats ? Math.floor(Number(d.sats)) : W.state().tap;
        if (!(sats >= 1 && sats <= 1000000)) throw new Error('bad zap');
        return invoices({ id: d.id, text: text }, sats).then(function (r) {
          var n = r.sum.toLocaleString() + ' sats';
          return x.ask({ skip: quick && W.room(r.sum) && !(text && x.store.get('ask', false)), title: 'Zap ' + n + '?', body: text, meta: n + ' \u00B7 real bitcoin', yes: 'Zap ' + n,
            sub: 'To ' + r.by + ': ' + r.parts.map(function (p) { return p.name + ' ' + p.sats; }).join(', ') + '. Paid from your connected wallet.' })
            .then(function () { return text ? comment(r, r.sum, text) : null; })
            .then(function (ev) {
              return W.split(r.parts, r.by, ['Zapping', 'Zapped']).then(function (p) {
                if (!p.paid) throw new Error('cancelled'); // the shell has said why
                if (!ev) return { sats: p.paid };
                return Promise.resolve(p.paid === r.sum ? ev : comment(r, p.paid, text)).then(function (e) { return x.call('publish', { method: 'POST', body: JSON.stringify(e) }).then(function () { return { sats: p.paid, id: e.id }; }); })
                  .catch(function () { return { sats: p.paid, lost: true }; });
              });
            });
        });
      });
      var end = function () { zapping = false; }; p.then(end, end);
      return p;
    }
    // Turning streaming on needs a real press and a wallet whose limit allows ten minutes of it.
    function set(d) {
      var n = Number(d.n) || 0;
      if (!ID.test(d.show || '') || (n && !RATES[n])) return Promise.reject(new Error('bad rate'));
      if (!n) { delete on[d.show]; save(); x.push(); return Promise.resolve(state()); }
      if (!x.pressed()) return Promise.reject(new Error('cancelled'));
      if (!W || !W.ready()) return Promise.reject(new Error('nowallet'));
      return W.unlock().then(function () {
        if (n * 10 > W.state().cap) throw new Error('ten minutes would be ' + n * 10 + ' sats, above your limit of ' + W.state().cap + ' per zap');
        on[d.show] = { n: n, s: (on[d.show] || {}).s || 0 }; save(); x.push(); return state();
      });
    }
    // The page reports seconds played. The clock here is the ceiling, so it cannot report more than has passed.
    function played(d) {
      var o = on[d.show], t = Date.now(), most = Math.min(65, (t - last) / 1000 + 1); last = t;
      if (!o || !ID.test(d.id || '') || state().held) return;
      o.s += Math.max(0, Math.min(Number(d.s) || 0, most)); save();
      if (o.s >= BLOCK && !busy) pay(d.show, d.id, o);
    }
    function pay(show, id, o) {
      if (!W || !W.ready()) { delete on[show]; save(); x.push(); return; }
      busy = true; o.s -= BLOCK; save(); // a failed ten minutes is let go, never added to the next
      var sats = o.n * 10, end = function () { busy = false; };
      W.unlock().then(function () {
        if (!W.room(sats)) { x.store.set('streamhold', today()); x.push(); W.say('Your wallet limit is reached. Streaming sats is paused until tomorrow.'); return; }
        return invoices({ id: id, stream: true }, sats).then(function (r) {
          if (r.show !== show) throw new Error('wrong show');
          return W.split(r.parts, r.by, ['Streaming to', 'Streamed to']);
        });
      }).catch(function (e) { W.say('Sats not streamed: ' + e.message); }).then(end, end);
    }
    return { zap: zap, set: set, played: played, state: state };
  };
})();
