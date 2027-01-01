/* Hibiki napplet part (ADR-0006): comments, zaps and streaming sats for podcasts (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('talk', function (K) {
  'use strict';
  const { S, add, ago, avatar, btn, clear, h, icon, menu, richText, rpc, tell, toast, who } = K;
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.cbx{padding:6px 8px 14px;border-bottom:1px solid var(--bd2)}.cbx textarea{width:100%;box-sizing:border-box;resize:vertical;min-height:64px;padding:10px 14px;border-radius:14px;border:1px solid var(--bd);background:var(--chip);color:var(--tx);font:inherit;font-size:15px}.cbr{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px}.cbr .btn{margin-left:auto}.cbr .seg button{padding:0 11px}.cbx p{margin:8px 0 0;font-size:13px}
.ctl{padding:6px 8px}.cmt{display:flex;gap:12px;padding:12px 0;border-bottom:1px solid var(--bd2)}.cmt>div{flex:1;min-width:0}.cmt .txt{padding:0;margin-top:2px;overflow-wrap:anywhere}.zc{display:inline-flex;align-items:center;gap:4px;margin-left:10px;color:var(--a);font-weight:600;font-size:14px}.zc .ic{width:15px;height:15px}
.zp .ic{color:var(--a)}.pbar .st{padding:0 14px}@media(max-width:1180px){.pbar .st{width:44px;padding:0}.pbar .st span{display:none}}@media(max-width:860px){.pbar .rt{gap:4px}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  var AMOUNTS = [0, 100, 500, 1000, 5000], RATES = [0, 10, 21, 50, 100], words = {}, sent = {};
  function wallet() { return !!(S.wallet && S.wallet.connected); }
  function trouble(e) { if (e.message === 'nowallet') tell('feed.wallet'); else if (e.message !== 'cancelled') toast(e.message); }

  // ---------- comments ----------
  function show(P, e, body) {
    var ta = h('textarea', { rows: '2', placeholder: 'Say something about this episode\u2026', 'aria-label': 'Your comment', maxlength: '2000' }), list = h('div', { class: 'ctl' }, h('p', { class: 'm' }, 'Looking for comments\u2026')), sats = 0, seen = [];
    ta.value = words[e.id] || ''; ta.addEventListener('input', function () { words[e.id] = ta.value; });
    ta.addEventListener('keydown', function (x) { if (x.key === 'Enter' && (x.metaKey || x.ctrlKey)) { x.preventDefault(); go.click(); } });
    var go = btn('', { class: 'btn p' }, post), amt = e.left ? h('div', { class: 'seg', role: 'group', 'aria-label': 'Sats with the comment' }, AMOUNTS.map(function (n) { return btn(n ? n.toLocaleString() : 'No sats', { 'data-n': String(n) }, function () { if (n && !wallet()) return tell('feed.wallet'); sats = n; label(); }); })) : null;
    function label() { go.textContent = sats ? 'Zap ' + sats.toLocaleString() + ' and comment' : 'Comment'; if (amt) amt.childNodes.forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.n) === sats)); }); }
    label();
    function post() {
      var text = ta.value.trim(), id = 'podcast:item:guid:' + e.guid, at = [id].concat(e.link || []);
      if (!text) return ta.focus();
      go.disabled = true;
      var p = sats ? rpc('feed.podzap', { id: e.id, sats: sats, text: text }, 300000) : rpc('feed.propose', { kind: 1111, content: text, tags: [['I'].concat(at), ['K', 'podcast:item:guid'], ['i'].concat(at), ['k', 'podcast:item:guid']], title: 'Comment on ' + e.title + '?', preview: text });
      p.then(function (r) {
        go.disabled = false;
        if (r.lost) return toast(r.sats.toLocaleString() + ' sats sent, but the comment was not posted. Your words are still here: send them with no sats.'), sats = 0, label();
        (sent[e.id] = sent[e.id] || []).unshift({ id: r.id, pk: S.me.owner, at: Date.now() / 1000, text: text, sats: r.sats || 0, to: null });
        words[e.id] = ta.value = ''; sats = 0; label(); draw(); toast('Comment posted');
      }, function (x) { go.disabled = false; trouble(x); });
    }
    function draw() {
      var all = (sent[e.id] || []).filter(function (c) { return !seen.some(function (s) { return s.id === c.id; }); }).concat(seen), ids = {}; all.forEach(function (c) { ids[c.id] = 1; });
      clear(list);
      if (!all.length) return add(list, h('p', { class: 'm' }, 'No comments yet. Be the first.'));
      function row(c, n) { return [h('div', { class: 'cmt', style: n ? 'margin-left:' + Math.min(n, 3) * 24 + 'px' : null }, avatar(c.pk, 'sm'), h('div', {}, who(c.pk), h('span', { class: 'm' }, ' \u00B7 ' + ago(c.at)), c.sats ? h('span', { class: 'zc', title: 'What their app says they sent' }, icon('bolt'), c.sats.toLocaleString() + ' sats') : null, h('div', { class: 'txt' }, richText(c.text)))), all.filter(function (x) { return x.to === c.id; }).reverse().map(function (x) { return n < 9 ? row(x, n + 1) : null; })]; }
      add(list, all.filter(function (c) { return !ids[c.to]; }).map(function (c) { return row(c, 0); }));
    }
    add(clear(body), [h('div', { class: 'cbx' }, ta, h('div', { class: 'cbr' }, amt, go), e.left && e.left.length ? h('p', { class: 'm' }, 'Sats go to the shares with a Lightning address. Not included: ' + e.left.join(', ') + '.') : e.left ? null : h('p', { class: 'm' }, 'This show has not set up a way to receive sats.')), list]);
    P.get('talk', { id: e.id }).then(function (r) { Object.assign(S.profiles, r.profiles); seen = r.list; if (body.contains(list)) draw(); }, function (x) { clear(list); add(list, h('p', { class: 'm' }, 'Could not load the comments: ' + x.message)); });
  }

  // ---------- zap and stream buttons, on the episode and in the player ----------
  function rate(show) { return (S.streams && S.streams.rates[show]) || 0; }
  function zapBtn(e, small) {
    var n = (S.wallet && S.wallet.tap) || 21, t = wallet() ? 'Zap ' + n + ' sats to ' + e.by : 'Connect a wallet to zap';
    return btn([icon('bolt'), small ? null : 'Zap'], { class: 'btn zp' + (small ? ' sq' : ''), title: t, 'aria-label': t }, function (ev) { var b = ev.currentTarget; b.disabled = true; rpc('feed.podzap', { id: e.id }, 300000).catch(trouble).then(function () { b.disabled = false; }); });
  }
  function streamText(show) { var n = rate(show); return !n ? 'Stream sats' : S.streams.held ? 'Paused today' : n + ' sats/min'; }
  function streamBtn(e, cls) {
    return btn([icon('stream'), h('span', {}, streamText(e.show))], { class: 'btn st' + (rate(e.show) ? ' on' : '') + (cls || ''), 'data-stream': e.show, title: 'Stream sats to ' + e.by + ' while you listen' }, function (ev) {
      ev.stopPropagation();
      menu(ev.currentTarget, 'Stream sats', h('p', { class: 'm', style: 'margin:0 0 6px;max-width:220px' }, 'Sats for each minute you play. Paid every 10 minutes, within your wallet limits.'), RATES.map(function (n) {
        return [(rate(e.show) === n ? '\u2713 ' : '') + (n ? n + ' sats a minute' : 'Off'), function () { rpc('feed.stream', { show: e.show, n: n }).then(function (s) { S.streams = s; sync(); toast(n ? 'Streaming ' + n + ' sats a minute to ' + e.by : 'Streaming is off'); }, trouble); }];
      }));
    });
  }
  function off(show) { if (rate(show)) rpc('feed.stream', { show: show, n: 0 }).catch(function () {}); }
  function sync() { document.querySelectorAll('[data-stream]').forEach(function (b) { b.classList.toggle('on', !!rate(b.dataset.stream)); b.lastChild.textContent = streamText(b.dataset.stream); }); }
  function pay(e, small) { return e.left ? [zapBtn(e, small), streamBtn(e, small ? ' sb' : '')] : null; }
  // Real time spent playing, whatever the speed. The shell counts it and pays.
  function beat(P, v) {
    var last = 0, sum = 0;
    function flush() { if (sum >= 1 && P.ep) tell('feed.played', { show: P.ep.show, id: P.ep.id, s: sum }); sum = 0; }
    v.addEventListener('timeupdate', function () { var t = Date.now(); if (last && t - last < 5000 && !v.paused) sum += (t - last) / 1000; last = t; if (!P.ep || !rate(P.ep.show)) sum = 0; else if (sum >= 30) flush(); });
    v.addEventListener('pause', function () { flush(); last = 0; }); v.addEventListener('emptied', function () { sum = last = 0; });
  }
  return { show: show, pay: pay, sync: sync, off: off, beat: beat };
});
