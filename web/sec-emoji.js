/* Hibiki napplet part (ADR-0006): emoji and sticker picker (ADR-0014). GPL-3.0-or-later. */
HibikiNap.def('emoji', function (K) {
  'use strict';
  var S = K.S, add = K.add, btn = K.btn, clear = K.clear, h = K.h, rpc = K.rpc, tell = K.tell, toast = K.toast;
  var TABS = ['Recent', 'Standard', 'Bitcoin', 'Nostr', 'Stickers'], got = null, D = null;
  // Everything to choose from, asked for once per visit.
  function data() { return got || (got = rpc('feed.emoji').then(function (d) { D = d; }, function (e) { got = null; throw e; })); }
  function has(s, q) { return s.toLowerCase().replace(/[_-]+/g, ' ').indexOf(q) >= 0; }
  function recent(k) { S.recent = [k].concat(S.recent.filter(function (x) { return x !== k; })).slice(0, 24); tell('feed.pref', { recent: S.recent }); }
  function customs() { return D.symbols.concat(D.packs); }

  /** Takes over a text box's emoji button; x comes from emoji() in napplet.js. */
  function attach(x) {
    var ta = x.ta, open = false, adding = false, tab = S.recent.length ? 'Recent' : 'Standard', timer = 0, seq = 0;
    var pv = h('div', { class: 'epv' }), find = h('input', { class: 'zin', type: 'search', maxlength: '60' }), tabs = h('div', { class: 'etb' }), body = h('div', { class: 'ebd' }), pane = h('div', { class: 'epk' }, find, tabs, body);
    add(x.box, [pv, pane]);

    function show(on) { open = on; pane.hidden = !on; x.btn.setAttribute('aria-expanded', String(on)); if (on) { x.box.scrollIntoView({ block: 'nearest' }); load(); } }
    function load() { if (D) return draw(); clear(body).appendChild(h('p', { class: 'm' }, 'Loading\u2026')); data().then(draw, function (e) { clear(body).appendChild(h('p', { class: 'm' }, 'Could not load: ' + e.message)); }); }
    function put(s) {
      // An unfocused box forgets its cursor in some browsers, so it is kept here.
      var at = document.activeElement === ta ? [ta.selectionStart, ta.selectionEnd] : x.at || [ta.value.length, ta.value.length];
      ta.setRangeText(s, at[0], at[1], 'end');
      at = at[0] + s.length; x.at = [at, at];
      changed();
      if (!matchMedia('(pointer:coarse)').matches) ta.focus(); // on a phone the keyboard would cover the picker
    }
    function changed() { ta.dispatchEvent(new Event('input')); }
    // A text box cannot show pictures, so they are shown underneath as they will look.
    x.set = function (done) {
      var o = x.out();
      clear(pv);
      if (o.words && Object.keys(o.emoji).length) pv.appendChild(h('div', { class: 'txt' }, K.richText(o.words, true, o.emoji)));
      if (x.st) pv.appendChild(h('div', { class: 'esk' }, h('img', { src: x.st.src, alt: 'Sticker: ' + x.st.name }), btn('\u2715', { class: 'btn sm', 'aria-label': 'Remove sticker' }, function () { x.st = null; changed(); })));
      if (done) show(false);
    };
    ta.addEventListener('input', function () { x.set(); });
    ta.addEventListener('blur', function () { x.at = [ta.selectionStart, ta.selectionEnd]; });
    x.btn.addEventListener('click', function () { show(!open); });

    function tile(label, src, on, text) {
      var b = btn(src ? h('img', { src: src, alt: '', loading: 'lazy' }) : text, { class: 'e', 'aria-label': label, title: label }, on);
      if (src) b.firstChild.addEventListener('error', function () { b.remove(); });
      return b;
    }
    function plain(e) { return tile(e[1] || e[0], null, function () { put(e[0]); recent('u' + e[0]); }, e[0]); }
    function custom(e) {
      return tile(e[0].replace(/_/g, ' '), e[2], function () {
        // Codes are letters, digits and _; two pictures with one code in a post get different ones.
        var c = e[0].replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+$/, '') || 'emoji', n = c, i = 2;
        while (x.used[n] && x.used[n][0] !== e[1]) n = c + '_' + i++;
        x.used[n] = [e[1], e[2]]; put(':' + n + ':'); recent('c' + e[0]);
      });
    }
    function sticker(s) { return tile(s[1], s[3], function () { x.st = { name: s[1], url: s[2], src: s[3], dim: s[4], sha: s[5] }; changed(); recent('s' + s[5]); show(false); }); }
    function group(name, cls, list, make) { if (list.length) add(body, [h('div', { class: 'h6' }, name), h('div', { class: 'eg ' + cls }, list.map(make))]); }

    function draw() {
      var q = find.value.trim().toLowerCase().replace(/[_-]+/g, ' ');
      find.placeholder = adding ? 'Search packs on Nostr' : 'Search emoji and stickers'; find.setAttribute('aria-label', find.placeholder);
      clear(tabs);
      add(tabs, adding ? [h('b', {}, 'Add a pack'), btn('Done', { class: 'more' }, function () { adding = false; tab = 'Nostr'; find.value = ''; draw(); })]
        : TABS.map(function (t) { return btn(t, { 'aria-pressed': String(!q && t === tab) }, function () { tab = t; find.value = ''; draw(); }); }).concat(btn('+', { class: 'epl', 'aria-label': 'Add a pack', title: 'Add a pack' }, function () { adding = true; find.value = ''; draw(); })));
      if (adding) return packs(q);
      clear(body); body.scrollTop = 0;
      if (q) {
        group('Emoji', '', [].concat.apply([], D.std.map(function (g) { return g[1]; })).filter(function (e) { return has(e[1], q); }).slice(0, 120), plain);
        group('Pictures', 'eb1', [].concat.apply([], customs().map(function (p) { return has(p.name, q) ? p.e : p.e.filter(function (e) { return has(e[0], q); }); })).slice(0, 120), custom);
        group('Stickers', 'es', D.stickers.filter(function (s) { return has(s[1], q); }), sticker);
      } else if (tab === 'Recent') {
        var em = [], pic = [], st = [];
        S.recent.forEach(function (k) {
          var v = k.slice(1), f;
          if (k[0] === 'u') em.push([v]);
          else if (k[0] === 's') { f = D.stickers.filter(function (s) { return s[5] === v; })[0]; if (f) st.push(f); }
          else customs().some(function (p) { f = p.e.filter(function (e) { return e[0] === v; })[0]; if (f) pic.push(f); return f; });
        });
        group('Emoji', '', em, plain); group('Pictures', 'eb1', pic, custom); group('Stickers', 'es', st, sticker);
      } else if (tab === 'Standard') D.std.forEach(function (g) { group(g[0], '', g[1], plain); });
      else if (tab === 'Bitcoin') { D.symbols.forEach(function (p) { group(p.name, 'eb1', p.e, custom); }); }
      else if (tab === 'Nostr') { D.packs.forEach(function (p) { group(p.name, 'eb1', p.e, custom); }); add(body, btn('Add a pack', { class: 'btn sm', style: 'align-self:flex-start' }, function () { adding = true; draw(); })); }
      else group('Here Comes Bitcoin', 'es', D.stickers, sticker);
      if (!body.firstChild) body.appendChild(h('p', { class: 'm' }, q ? 'Nothing found.' : 'What you use shows up here.'));
    }

    // Packs people made on Nostr: the ones you have, then what the search finds.
    function packs(q) {
      var mine = ++seq, have = {};
      function row(p, on) {
        var face = h('span', { class: 'epi' }, (p.name[0] || '?').toUpperCase());
        if (p.pic) add(face, h('img', { src: p.pic, alt: '', loading: 'lazy' }));
        var b = btn(on ? 'Remove' : 'Add', { class: 'btn sm' + (on ? '' : ' p') }, function () {
          b.disabled = true;
          rpc('feed.emoji', { a: p.a, on: !on }).then(function (r) { D.packs = r.packs; if (adding) packs(q); }, function (e) { b.disabled = false; toast(e.message); });
        });
        return h('div', { class: 'epr' }, face, h('div', {}, h('b', {}, p.name), h('div', { class: 'm' }, p.n + ' emoji' + (p.by ? ' \u00B7 by ' + p.by : ''))), b);
      }
      clear(body);
      D.packs.forEach(function (p) { have[p.a] = 1; if (has(p.name, q)) body.appendChild(row({ a: p.a, name: p.name, n: p.e.length, pic: p.e[0][2] }, true)); });
      var wait = h('p', { class: 'm' }, 'Looking on Nostr\u2026'); body.appendChild(wait);
      rpc('feed.emoji', { q: q }).then(function (r) {
        if (mine !== seq || !adding) return;
        var l = r.found.filter(function (p) { return !have[p.a]; });
        if (l.length) wait.remove(); else wait.textContent = 'No other packs found.';
        l.forEach(function (p) { body.appendChild(row(p)); });
      }, function (e) { if (mine === seq) wait.textContent = 'Could not search: ' + e.message; });
    }
    find.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { if (D) draw(); }, adding ? 350 : 120); });

    x.set(); show(true);
  }
  return { attach: attach };
});
