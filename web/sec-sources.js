/* Hibiki napplet part (ADR-0006): News settings: find, follow and filter sources, read about one, and arrange the front page (ADR-0020). GPL-3.0-or-later. */
HibikiNap.def('sources', function (K) {
  'use strict';
  const { ICONS, S, add, btn, clear, h, icon, menu, tell, toast } = K;
  Object.assign(ICONS, { up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6' });
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.sst .seg{margin-top:14px}.sst .seg button{white-space:nowrap}.ssc{overflow:auto;scrollbar-width:none}.sst .mast{border:0;margin:0;padding:0}.ssb{display:flex;gap:10px;flex-wrap:wrap;margin:16px 0}.ssb .grow{flex:1 1 300px}
.sin{font:inherit;color:var(--tx);background:var(--chip);border:1px solid transparent;border-radius:999px;min-height:44px;padding:0 16px;min-width:0}.sin:focus{outline:none;border-color:var(--a)}.sin::placeholder{color:var(--tx3);opacity:1}select.sin option{background:var(--pop);color:var(--tx)}
.sst .chips{margin:0;gap:8px}.sst .chips .chip{min-height:38px;padding:0 14px;font-size:14px}.sst .ns{margin-top:22px}.srs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 32px}.sr1{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:13px;align-items:center;padding:13px 0;border-bottom:1px solid var(--bd2)}.sr1>.fv{width:40px;height:40px;border-radius:9px;padding:4px}.sr1>.fv.l{padding:0}.sr1>div{min-width:0}
.sr1 h3{font-size:15.5px;font-weight:600}.sr1 :is(.m,.s){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sr1 .s{font-size:14px}.sr1>.btn{padding:0 16px;font-size:14px;min-width:104px}.swh{border:0;background:none;padding:0;min-height:28px;font-size:13px;color:var(--a);font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}.swh:hover{text-decoration:underline}
.sor{max-width:760px}.sor>div{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--bd2)}.sor .g{flex:1;min-width:0}.sor .w{flex-wrap:wrap}.sor .w .g{flex-basis:240px}.sor .w .sin{flex:1 1 240px}.sor .pl .ic{width:19px;height:19px}.sor .pl:disabled{opacity:.35}
.swt{width:46px;height:28px;border-radius:99px;border:0;background:color-mix(in srgb,var(--tx3) 60%,transparent);position:relative;flex:none;padding:0}.swt:after{content:"";position:absolute;width:22px;height:22px;border-radius:50%;background:#fff;left:3px;top:3px;transition:left .15s}.swt[aria-checked=true]{background:var(--a)}.swt[aria-checked=true]:after{left:21px}@media(prefers-reduced-motion:reduce){.swt:after{transition:none}}

.sfh{display:grid;grid-template-columns:72px minmax(0,1fr) auto;gap:8px 18px;align-items:start;margin-top:16px}.sfh>.fv{width:72px;height:72px;border-radius:14px;padding:6px}.sfh>.fv.l{padding:0;font-size:30px}.sft h1{font-size:30px;line-height:1.15}.sft p{font-size:16px;color:var(--tx2);margin-top:6px;max-width:640px}.sft .swh{margin-top:4px}.sfw{display:flex;flex-direction:column;align-items:flex-end;gap:4px;max-width:260px}.sfw .btn{min-width:124px}
.sfd{display:flex;flex-wrap:wrap;gap:12px 36px;margin:18px 0 22px;padding:14px 0;border-top:1px solid var(--bd2);border-bottom:2px solid var(--tx)}.sfd>div{max-width:300px}.sfd dt{font-size:13px;color:var(--tx3)}.sfd dd{margin:2px 0 0;font-size:15px;font-weight:600}
@media(max-width:1180px){.srs{grid-template-columns:minmax(0,1fr)}}@media(max-width:860px){.sr1{grid-template-columns:36px minmax(0,1fr) auto}.sr1>.fv{width:36px;height:36px}.sfh{grid-template-columns:52px minmax(0,1fr);gap:12px 14px}.sfh>.fv{width:52px;height:52px;border-radius:11px}.sft h1{font-size:25px}.sfw{grid-column:1/-1;flex-direction:row;align-items:center;max-width:none}.sfd{gap:12px 24px}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  var TYPE = { b: 'Bitcoin', n: 'Nostr', t: 'TV and radio', p: 'Newspaper', i: 'Independent', c: 'Podcast', a: 'Added by you' };
  var TYPES = [['', 'All'], ['alt', 'By subject'], ['b', 'Bitcoin'], ['n', 'Nostr'], ['t', 'TV and radio'], ['p', 'Newspapers'], ['i', 'Independent'], ['c', 'Podcasts']];
  // The sources under By subject: their headings, and what to know before following.
  var ALT = [['grow', 'Permaculture and growing'], ['land', 'Land and food'], ['energy', 'Renewable energy'], ['trades', 'Trades and repair'], ['craft', 'Makers and craft'], ['art', 'Art and design'], ['culture', 'Culture and entertainment'], ['tech', 'Privacy and open tools'], ['liberty', 'Freedom and economics'], ['anarchy', 'Community and mutual aid'], ['uk', 'Independent UK voices'], ['world', 'World news'], ['health', 'Natural health']];
  var HEALTH = 'These sites often disagree with mainstream medical advice. Check with a doctor before acting on what you read.';
  var ORDER = ['bn', 'top', 'pods', 'circle', 'nat', 'world', 'business', 'tech', 'opinion', 'life'];

  function oops(e) { toast(e.message); }
  function what(s) { return !s.w ? 'Everything' : s.w === 'bn' ? 'Only Bitcoin and Nostr stories' : 'Only stories about ' + s.w.replace(/\bbn\b/, 'Bitcoin and Nostr'); }
  function kind(s) { return TYPE[s.k] + (s.x ? ', ' + TYPE[s.x] : ''); }
  // The menu that chooses which stories to keep. done(answer) runs once the node has saved it.
  function pick(s, by, F, done) {
    menu(by, 'Which stories', h('b', { style: 'padding:0 12px' }, s.n), [['Everything', set('')], ['Only Bitcoin and Nostr', set('bn')], ['Only stories about\u2026', words]]);
    function set(w) { return function () { F.act('filter', { id: s.id, words: w }).then(function (r) { done(r); toast(s.n + ': ' + what(r.list.find(function (x) { return x.id === s.id; })).toLowerCase()); }, oops); }; }
    function words() {
      var sh = K.sheet('Stories to keep from ' + s.n), t = h('input', { class: 'sin', value: s.w === 'bn' ? 'Bitcoin, Nostr' : s.w.replace(/\bbn\b/, 'Bitcoin, Nostr'), placeholder: 'for example: Bitcoin, energy, Cornwall', 'aria-label': 'Words, separated by commas' });
      function save() { sh.close(); set(t.value)(); }
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(); });
      add(sh.box, [h('b', {}, 'Only show ' + s.n + ' stories about'), t, h('span', { class: 'm' }, 'Separate words with commas. A story stays when its headline, description or label has one of them.'), h('div', { class: 'row' }, btn('Cancel', { class: 'btn' }, sh.close), btn('Save', { class: 'btn p' }, save))]); t.focus();
    }
  }
  function filter(s, F, done) { return btn([what(s) + ' \u25BE'], { class: 'swh', 'aria-haspopup': 'true', title: 'Choose which stories' }, function (e) { e.stopPropagation(); pick(s, e.currentTarget, F, done); }); }

  // ---------- one outlet ----------
  function source(r, C, F, go) {
    var s = r.of, slot = h('div', { class: 'sfw' }), web = 'https://' + s.h + '/';
    function fact(k, v) { return v ? h('div', {}, h('dt', {}, k), h('dd', {}, v)) : null; }
    function follow() {
      add(clear(slot), [btn(s.f ? 'Following' : 'Follow', { class: 'btn ' + (s.f ? 'on' : 'p'), 'aria-pressed': String(s.f), 'aria-label': (s.f ? 'Following ' : 'Follow ') + s.n, title: s.f ? 'Press to stop following' : null }, function (e) {
        var on = !s.f; e.currentTarget.disabled = true;
        // A source you added yourself is forgotten when you stop following it, so following again adds it again.
        F.act(on && s.u ? 'add' : 'follow', on && s.u ? { url: s.u } : { id: s.id, on: on }).then(function () { s.f = on; F.stale(); follow(); slot.firstChild.focus({ preventScroll: true }); toast(on ? 'Following ' + s.n + '. Its stories join your front page.' : 'You no longer follow ' + s.n); }, function (x) { oops(x); follow(); });
      }), s.f ? filter(s, F, function () { F.stale(); go.again(); }) : null]);
    }
    follow();
    return [btn([icon('back'), 'Back'], { class: 'btn sm', style: 'justify-self:start;align-self:flex-start' }, go.back),
      h('header', { class: 'sfh' }, F.fav(s), h('div', { class: 'sft' }, h('h1', { class: 'hd' }, s.n), s.d ? h('p', {}, s.d) : null, s.h ? btn(s.h, { class: 'swh', title: 'Open ' + s.h }, function () { tell('feed.open', { url: web }); }) : null), slot),
      h('dl', { class: 'sfd' }, fact('Type', kind(s)), fact('Based in', s.c === 'WW' ? '' : F.LAND[s.c]), fact('Since', s.y ? String(s.y) : ''), fact('Who runs it', s.o), fact(s.w ? 'Matching stories' : 'Publishes', s.day ? 'About ' + s.day + ' a day' : s.wk ? s.wk + ' this week' : 'Nothing this week')),
      s.g === 'health' ? h('p', { class: 's', style: 'margin-bottom:16px' }, HEALTH) : null,
      s.e ? h('p', { class: 's', style: 'margin-bottom:16px' }, 'Not working now: ' + s.e) : null,
      r.list.length ? h('div', { class: 'ng' }, r.list.map(go.card)) : F.none(s.w ? 'No stories match your choice at the moment.' : 'No stories from this source this week.')];
  }

  function page(main, C, F) {
    var L = [], T = S.nt = Object.assign({ tab: 'find', type: '', cc: '', q: '' }, S.nt), body = h('div', { class: 'sst' });
    function take(r) { if (r.list) L = r.list; F.stale(); F.drawNav(); return r; }
    F.get('set').then(function (r) { take(r); if (S.nw.k !== 'set') return; add(clear(main), body); draw(); }, function (e) { add(clear(main), F.none('Your node did not answer: ' + e.message)); });

    function draw() {
      var n = L.filter(function (s) { return s.f; }).length;
      add(clear(body), [F.mast('News settings'), h('div', { class: 'ssc' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Settings' }, [['find', 'Find sources'], ['mine', 'Following ' + n], ['page', 'Front page'], ['more', 'More']].map(function (t) { return btn(t[1], { 'aria-pressed': String(T.tab === t[0]), 'data-t': t[0] }, function () { T.tab = t[0]; draw(); main.scrollTop = 0; body.querySelector('[data-t=' + t[0] + ']').focus({ preventScroll: true }); }); }))),
        { find: finding, mine: mine, page: order, more: more }[T.tab]()]);
    }

    // ---------- sources ----------
    function row(s) {
      return h('article', { class: 'sr1', 'data-s': s.id }, F.fav(s), h('div', {}, h('h3', {}, s.k !== 'c' ? btn(s.n, { class: 'nt', title: 'About ' + s.n + ', and its stories' }, function () { F.open('src', s.id); }) : s.n), h('span', { class: 'm' }, kind(s) + (s.c ? ' \u00B7 ' + (F.LAND[s.c] || s.c) : ' \u00B7 ' + s.h)),
        s.f && s.k !== 'c' ? filter(s, F, function (r) { take(r); again(s.id); }) : s.w ? h('span', { class: 'm' }, what(s)) : null, s.f && (s.e || s.l) ? h('span', { class: 's' }, s.e ? 'Not working now: ' + s.e : s.l) : null),
      btn(s.f ? 'Following' : 'Follow', { class: 'btn' + (s.f ? ' on' : ''), 'aria-pressed': String(s.f), 'aria-label': (s.f ? 'Following ' : 'Follow ') + s.n, title: s.f ? 'Press to stop following' : null }, function (e) {
        var b = e.currentTarget, on = !s.f; b.disabled = true; b.textContent = on ? 'Following' : 'Follow';
        F.act('follow', { id: s.id, on: on }).then(function (r) { take(r); again(s.id); }, function (x) { oops(x); again(s.id); });
      }));
    }
    // One row changes in place, so the list does not jump.
    function again(id) {
      var el = body.querySelector('[data-s="' + id + '"]'), s = L.find(function (x) { return x.id === id; }), t = body.querySelector('[data-t=mine]');
      if (t) t.textContent = 'Following ' + L.filter(function (x) { return x.f; }).length;
      if (el && s) { var r = row(s); el.replaceWith(r); r.lastChild.focus({ preventScroll: true }); } else if (el) draw();
    }
    function rows(l) { return h('div', { class: 'srs' }, l.map(row)); }
    function isUrl(q) { return /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(q); }
    function finding() {
      var res = h('div', {}), wait = 0;
      var q = h('input', { class: 'sin grow', type: 'search', value: T.q, placeholder: 'Any subject, or paste a site, feed or podcast address', 'aria-label': 'Find a source' });
      var lands = {}; L.forEach(function (s) { if (s.c) lands[s.c] = F.LAND[s.c] || s.c; });
      var cc = h('select', { class: 'sin', 'aria-label': 'Country' }, h('option', { value: '' }, 'All countries'), Object.keys(lands).sort(function (a, b) { return lands[a] < lands[b] ? -1 : 1; }).map(function (k) { return h('option', { value: k, selected: T.cc === k }, lands[k]); }));
      q.addEventListener('input', function () { T.q = q.value.trim(); clearTimeout(wait); wait = setTimeout(results, 120); });
      q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var b = res.querySelector('[data-add]'); if (b) b.click(); } });
      cc.addEventListener('change', function () { T.cc = cc.value; results(); });
      var chips = h('div', { class: 'chips' }, TYPES.map(function (t) { return btn(t[1], { class: 'chip', 'aria-pressed': String(T.type === t[0]) }, function (e) { T.type = t[0]; [].forEach.call(chips.children, function (c) { c.setAttribute('aria-pressed', String(c === e.currentTarget)); }); results(); }); }));
      function results() {
        var w = T.q.toLowerCase(), bare = w.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
        var l = L.filter(function (s) { return (!w || (s.n + ' ' + s.h + ' ' + (F.LAND[s.c] || '')).toLowerCase().indexOf(bare) >= 0) && (!T.type || (T.type === 'alt' ? s.g : s.k === T.type || s.x === T.type)) && (!T.cc || s.c === T.cc); });
        clear(res);
        var far = T.q.length > 2 && !T.cc && !T.type && !isUrl(T.q);
        if (far) { if (l.length) res.appendChild(h('section', { class: 'ns' }, F.bar('Hibiki\u2019s own list'), rows(l))); return wide(res, T.q); }
        if (!l.length || (isUrl(T.q) && /\/./.test(bare))) res.appendChild(isUrl(T.q) ? h('div', { class: 'nem' }, h('p', {}, bare + (l.length ? ' may be a different feed from the ones below.' : ' is not in the list.') + ' You can add it, and it will be marked \u201CAdded by you\u201D.'), btn('Add this source', { class: 'btn p', 'data-add': '1' }, function (e) { addIt(T.q, e.currentTarget); })) : F.none('Nothing matches. Paste the address of a site or feed to add it yourself.'));
        if (!l.length) return;
        if (T.type === 'alt') {
          res.appendChild(h('p', { class: 's', style: 'margin-top:16px;max-width:640px' }, 'Independent, specialist and state-run sources, grouped by subject. Nothing here is a recommendation. Open a name to see who runs it, then follow the ones you want.'));
          return ALT.forEach(function (a) { var r = l.filter(function (s) { return s.g === a[0]; }); if (r.length) res.appendChild(h('section', { class: 'ns' }, F.bar(a[1]), a[0] === 'health' ? h('p', { class: 's', style: 'margin:8px 0 12px' }, HEALTH) : null, rows(r))); });
        }
        if (w || T.type || T.cc) return res.appendChild(rows(l));
        var seen = [];
        [['Added by you', function (s) { return s.m; }], ['Bitcoin and Nostr', function (s) { return s.k === 'b' || s.k === 'n' || s.x; }], [F.LAND[C.prefs.home] || 'Home', function (s) { return s.c === C.prefs.home; }], ['United States', function (s) { return s.c === 'US'; }], ['Rest of the world', function () { return true; }]].forEach(function (g) {
          var r = l.filter(function (s) { return seen.indexOf(s) < 0 && g[1](s); }); seen = seen.concat(r);
          if (r.length) res.appendChild(h('section', { class: 'ns' }, F.bar(g[0]), rows(r)));
        });
      }
      results();
      return [h('div', { class: 'ssb' }, q, cc, btn('Choose by interest', { class: 'btn' }, function () { F.open('pick'); })), chips, res];
    }
    // ---------- the open web: blogs are searched on the node; sites and podcasts only when asked, as that asks outside directories ----------
    function wide(res, q) {
      var blogs = h('section', { class: 'ns' }), sites = h('section', { class: 'ns' }), pods = h('section', { class: 'ns' });
      function here() { return blogs.isConnected && T.q === q; }
      function say(t) { return h('p', { class: 's', style: 'margin:8px 0 4px;max-width:640px' }, t); }
      function found(box, name, note, l) {
        var all = l.length < 9;
        (function show() { add(clear(box), [F.bar(name), say(l.length ? note : 'Nothing found for that.'), h('div', { class: 'srs' }, (all ? l : l.slice(0, 6)).map(hit)), all ? null : btn('Show ' + (l.length - 6) + ' more', { class: 'btn', style: 'margin-top:14px' }, function () { all = true; show(); })]); })();
      }
      function hit(x) {
        var b = btn('', { class: 'btn' }, function () {
          var on = !x.id; b.disabled = true; b.textContent = on ? 'Adding\u2026' : 'Follow';
          F.act(on ? 'add' : 'follow', on ? { url: x.u } : { id: x.id, on: false }).then(function (r) { take(r); x.id = on ? r.added : ''; body.querySelector('[data-t=mine]').textContent = 'Following ' + L.filter(function (s) { return s.f; }).length; }).catch(oops).then(function () { b.disabled = false; look(); });
        });
        function look() { b.textContent = x.id ? 'Following' : 'Follow'; b.classList.toggle('on', !!x.id); b.setAttribute('aria-pressed', String(!!x.id)); b.setAttribute('aria-label', b.textContent + ' ' + x.n); }
        look();
        return h('article', { class: 'sr1' }, F.fav(x), h('div', {}, h('h3', {}, x.h ? btn(x.n, { class: 'nt', title: 'Open ' + x.h }, function () { tell('feed.open', { url: x.w || 'https://' + x.h + '/' }); }) : x.n), h('span', { class: 'm' }, [x.h || x.by, x.week > 1 ? 'about ' + x.week + ' a week' : null].filter(Boolean).join(' \u00B7 ')), x.d ? h('span', { class: 's', title: x.d }, x.d) : null), b);
      }
      var go = btn('Search the wider web', { class: 'btn p', 'data-wide': '1' }, function () {
        go.disabled = true; go.textContent = 'Looking\u2026';
        function bad(box, name) { return function (e) { if (here()) add(clear(box), [F.bar(name), say('Did not answer: ' + e.message)]); }; }
        var s = F.get('sites', { q: q }).then(function (r) { if (here()) found(sites, 'Websites and channels', 'Found by Feedly. Anyone can be in here, so look before you follow.', r.list); }).catch(bad(sites, 'Websites and channels'));
        var p = K.rpc('feed.pod', { k: 'find', q: q }).then(function (r) { if (here()) found(pods, 'Podcasts', 'Found by Podcast Index, the open directory. Hibiki has not checked them.', r.found.map(function (x) { return { n: x.title, u: x.url, by: x.by, i: x.art }; })); }).catch(bad(pods, 'Podcasts'));
        Promise.all([s, p]).then(function () { ask.remove(); });
      });
      var ask = h('div', { class: 'row', style: 'margin-top:24px;gap:12px;flex-wrap:wrap;justify-content:flex-start' }, go, h('span', { class: 'm' }, 'Sends \u201C' + q.slice(0, 40) + '\u201D from your node to Feedly and Podcast Index'));
      add(res, [blogs, sites, pods, ask]);
      setTimeout(function () { if (here()) F.get('blogs', { q: q }).then(function (r) { if (here() && r.list.length) found(blogs, 'Personal blogs', (r.n > r.list.length ? 'The closest ' + r.list.length + ' of ' + r.n + '. ' : '') + 'From an open list of blogs written by people. Hibiki has not checked them one by one.', r.list); }, oops); }, 250);
    }
    function addIt(url, b) {
      b.disabled = true; b.textContent = 'Looking for its feed\u2026';
      F.act('add', { url: url }).then(function (r) { take(r); var s = L.find(function (x) { return x.id === r.added; }); T.q = ''; T.tab = 'mine'; draw(); toast('Following ' + (s ? s.n : url)); }, function (e) { b.disabled = false; b.textContent = 'Add this source'; oops(e); });
    }
    function mine() {
      var m = L.filter(function (s) { return s.f; }).sort(function (a, b) { return (b.m ? 1 : 0) - (a.m ? 1 : 0); }), file = h('input', { type: 'file', accept: '.opml,.xml,text/xml', hidden: true, 'aria-label': 'OPML file' });
      file.addEventListener('change', function () { if (file.files[0]) file.files[0].text().then(function (t) { return F.act('opml', { text: t }); }).then(function (r) { take(r); draw(); toast('Following ' + r.n + ' sources from your file'); }, oops); });
      return [h('div', { class: 'ssb' }, btn('Import a list', { class: 'btn', title: 'An OPML file from any news or podcast app' }, function () { file.click(); }), btn('Export', { class: 'btn', title: 'Save your sources as an OPML file' }, function () { tell('feed.src', { k: 'opml' }); }), file), m.length ? rows(m) : F.none('You are not following any sources.')];
    }

    // ---------- the front page ----------
    function save(p) { return F.act('prefs', p).then(function (r) { C.prefs = r.prefs; take(r); }, oops); }
    function tog(on, label, fn) { var b = btn('', { class: 'swt', role: 'switch', 'aria-checked': String(on), 'aria-label': label }, function () { on = !on; b.setAttribute('aria-checked', String(on)); fn(on); }); return b; }
    function order() {
      var O = C.prefs.order.length ? C.prefs.order.slice() : ORDER, box = h('div', { class: 'sor' });
      var home = h('select', { class: 'sin', 'aria-label': 'Your country' }), lands = {}; L.forEach(function (s) { if (s.k !== 'c' && s.c && s.c !== 'WW' && s.c !== 'EU') lands[s.c] = 1; });
      add(home, Object.keys(lands).sort(function (a, b) { return F.LAND[a] < F.LAND[b] ? -1 : 1; }).map(function (k) { return h('option', { value: k, selected: C.prefs.home === k }, F.LAND[k] || k); }));
      home.addEventListener('change', function () { save({ home: home.value }).then(list); });
      function move(i, by) { return function () { var k = O.splice(i, 1)[0]; O.splice(i + by, 0, k); list(); save({ order: O }); var r = box.children[i + by].querySelectorAll('.pl'), b = r[by < 0 ? 0 : 1]; (b.disabled ? r[by < 0 ? 1 : 0] : b).focus({ preventScroll: true }); }; }
      function list() {
        add(clear(box), O.map(function (k, i) {
          var n = k === 'nat' ? F.LAND[C.prefs.home] || 'Home' : F.NAMES[k];
          return h('div', {}, h('b', { class: 'g' }, n), btn(icon('up'), { class: 'pl', 'aria-label': 'Move ' + n + ' up', disabled: !i }, move(i, -1)), btn(icon('down'), { class: 'pl', 'aria-label': 'Move ' + n + ' down', disabled: i === O.length - 1 }, move(i, 1)),
            tog(C.prefs.off.indexOf(k) < 0, 'Show ' + n, function (on) { var off = C.prefs.off.filter(function (x) { return x !== k; }); if (!on) off.push(k); C.prefs.off = off; save({ off: off }); }));
        }));
      }
      list();
      return [h('div', { class: 'sor', style: 'margin-top:10px' }, h('div', { class: 'w' }, h('div', { class: 'g' }, h('b', {}, 'Your country'), h('p', { class: 'm' }, 'Its national news gets a section of its own')), home)), h('p', { class: 's', style: 'margin:18px 0 6px;max-width:640px' }, 'The highest news topic sits beside the main story. Move a section up or switch it off.'), box];
    }
    function more() {
      var m = h('input', { class: 'sin', value: C.prefs.mute, placeholder: 'for example: celebrity, football', 'aria-label': 'Words to hide' });
      m.addEventListener('change', function () { save({ mute: m.value }).then(function () { toast(C.prefs.mute ? 'Hiding stories about ' + C.prefs.mute : 'Nothing is hidden'); }); });
      return h('div', { class: 'sor', style: 'margin-top:10px' }, h('div', { class: 'w' }, h('div', { class: 'g' }, h('b', {}, 'Hide stories about'), h('p', { class: 'm' }, 'Separate words with commas')), m),
        h('div', {}, h('div', { class: 'g' }, h('b', {}, 'Your sources are private'), h('p', { class: 'm' }, 'They stay on your node. Nothing is posted to Nostr, and outlets see your node, not you, until you open a story.'))),
        h('div', {}, h('div', { class: 'g' }, h('b', {}, 'Stories a machine wrote'), h('p', { class: 'm' }, 'A story whose byline says a machine wrote it is left out. Text that does not say so cannot be spotted reliably.'))));
    }
  }
  return { page: page, source: source };
});
