/* Hibiki napplet part (ADR-0006): the news front page, its sections and stories (ADR-0020). GPL-3.0-or-later. */
HibikiNap.def('front', function (K) {
  'use strict';
  const { ICONS, S, V, add, ago, btn, clear, h, icon, need, rpc, tell, toast } = K;
  Object.assign(ICONS, { home: 'M4 5h16v14H4zM8 9h8M8 13h3M14 13h2M8 16h3M14 16h2', bitcoin: 'M8 5v14M6 5h8a3.5 3.5 0 0 1 0 7H8M14 12a3.5 3.5 0 0 1 0 7H6M10 3v2M13 3v2M10 19v2M13 19v2', nostr: 'M12 12h.01M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14', nat: 'M5 21V4h13l-2 4 2 4H5', world: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', business: 'M4 19V9M10 19V5M16 19v-7M21 19H3', tech: 'M6 6h12v12H6zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3', opinion: 'M5 5h14v11H11l-5 4v-4H5z', life: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z', pods: 'M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4', saved: 'M7 4h10v16l-5-4-5 4z', tune: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', back: 'M19 12H5M11 6l-6 6 6 6' });
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.nws .cv{overflow:hidden}.nvl{flex:1;overflow:auto;min-height:0;display:flex;flex-direction:column;gap:2px;scrollbar-width:thin}.nvl button{flex-shrink:0}.nvl hr{border:0;border-top:1px solid var(--bd2);margin:6px 12px;width:auto;flex-shrink:0}.nws .cv>button{border-top:1px solid var(--bd2);border-radius:0 0 12px 12px;padding-top:4px;margin-top:4px}
.nwm{overflow:auto;padding:22px 26px 40px;scrollbar-width:thin}.nwm :is(h1,h2,h3,p){margin:0;overflow-wrap:anywhere}.nwm :is(h1,h2,h3){text-wrap:balance}.nwm.bare{padding:0 4px 0 0}.bare .panel{top:0;height:calc(100vh - 104px)}.haspod .bare .panel{height:calc(100vh - 188px)}
.mast{display:flex;justify-content:space-between;align-items:flex-end;gap:10px 16px;flex-wrap:wrap;padding-bottom:14px;border-bottom:2px solid var(--tx);margin-bottom:20px}.mast h1{font-size:32px;line-height:1.15}.mast .m{margin-top:4px}
.nt{display:inline;border:0;background:none;padding:0;text-align:left;color:inherit;font:inherit;letter-spacing:inherit}.nt:hover{text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:3px}
.np{width:100%;aspect-ratio:3/2;object-fit:cover;border-radius:10px;background:var(--chip);display:block}.np.broken{visibility:hidden}
.nl{display:grid;grid-template-columns:minmax(0,1.62fr) minmax(0,1fr);gap:28px}.nl.one{grid-template-columns:minmax(0,1fr);max-width:820px}.nl>article .np{aspect-ratio:16/9;margin-bottom:14px}.nl>article h2{font-size:29px;line-height:1.2;margin-bottom:8px;font-weight:700;letter-spacing:-.01em}.nl>article>p{font-size:16px;color:var(--tx2)}
.nb{display:flex;align-items:center;gap:2px 7px;flex-wrap:wrap;font-size:13px;color:var(--tx3);margin-top:7px}.nb button{border:0;background:none;padding:0;min-height:28px;font-size:13px;color:var(--tx2);font-weight:600}.nb .no{color:var(--a)}.nb button:hover{text-decoration:underline}
.fv{width:18px;height:18px;border-radius:4px;object-fit:contain;background:#fff;flex:none;display:block}.fv.l{display:grid;place-items:center;font-size:13px;font-weight:700;background:color-mix(in srgb,var(--a) 22%,var(--pop));color:var(--tx)}
.ns{margin-top:34px}.nh2{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--tx);padding-top:6px;margin-bottom:12px;min-height:44px}.nh2 h2{font-size:19px}.nh2 button{border:0;background:none;color:var(--a);font-size:14px;min-height:36px;padding:0;white-space:nowrap}.nh2 button:hover{text-decoration:underline}
.nbs .nh2{margin-bottom:4px;border-top:3px solid var(--a)}.ni{display:grid;grid-template-columns:minmax(0,1fr) 92px;gap:14px;padding:11px 0;border-top:1px solid var(--bd2)}.ni:first-child{border-top:0}.ni.x{grid-template-columns:minmax(0,1fr)}.ni h3{font-size:16px;line-height:1.32;font-weight:600}.ni .np{border-radius:8px}.ni p{font-size:14px;color:var(--tx2);margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ng{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:26px 20px}.ng.g3{grid-template-columns:repeat(3,minmax(0,1fr))}.nc h3{font-size:16.5px;line-height:1.32;font-weight:600}.nc .np{margin-bottom:10px}.nc p{font-size:14px;color:var(--tx2);margin-top:6px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.nc .nq{font-size:16px;color:var(--tx);margin:0 0 8px}
.nci{margin-top:4px}.nci .via{margin:0}.nps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 20px}.npd{display:grid;grid-template-columns:60px minmax(0,1fr) 44px;gap:11px;align-items:center}.npd .art{width:60px;height:60px}.npd h3{font-size:14px;line-height:1.3;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.npd .m{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.npd .ic{width:20px;height:20px}
.nst{max-width:820px;margin:0 auto}.nst h1{font-size:33px;line-height:1.18;letter-spacing:-.01em;margin:14px 0 12px;font-weight:700}.nst>p{font-size:17px;color:var(--tx2)}.nst>.np{aspect-ratio:2/1;margin-top:20px}.nac{display:flex;gap:8px;flex-wrap:wrap;margin-top:18px}.nac .btn{padding:0 16px}.nwm .btn .ic{width:18px;height:18px}.nac .on .ic-saved{fill:currentColor}.nws .nvl .ic,.nws .cv .ic{fill:none}.nws .btn.on{color:var(--a);background:color-mix(in srgb,var(--a) 14%,transparent);border-color:transparent;font-weight:600}
.ncv>div{display:grid;grid-template-columns:28px minmax(0,1fr) auto;gap:12px;padding:13px 0;border-top:1px solid var(--bd2);align-items:start}.ncv>div:first-child{border:0}.ncv .fv{width:26px;height:26px}.ncv h3{font-size:16px;line-height:1.35;font-weight:600}
.nem{padding:40px 0;color:var(--tx2);max-width:560px}.nem .btn{margin-top:14px}
@media(max-width:1180px){.ng{grid-template-columns:repeat(3,minmax(0,1fr))}.nps{grid-template-columns:repeat(2,minmax(0,1fr))}.nl{gap:22px}.nws .cv>button{border-radius:12px}}
@media(max-width:860px){.nws .cv{padding:5px;position:static}.nvl{flex-direction:row;scrollbar-width:none}.nvl hr{display:none}.nws .nvl span:not(.m){display:block;flex:none;overflow:visible}.nws .nvl .ic{display:none}.nws .nvl button{padding:0 12px}.nws .cv>button{border:0;margin:0;padding:0}.nwm{padding:18px 16px 30px}.nws .cp{height:calc(100dvh - 146px)}.haspod .nws .cp{height:calc(100dvh - 244px)}.mast h1{font-size:27px}.nl,.nps,.ng.g3{grid-template-columns:minmax(0,1fr)}.nl>article h2{font-size:24px}.nst h1{font-size:26px}.ng{grid-template-columns:minmax(0,1fr);gap:18px}.nc:not(.x){display:grid;grid-template-columns:minmax(0,1fr) 104px;gap:0 14px;align-content:start}.nc:not(.x) .np{grid-column:2;grid-row:1/9;margin:0}.nc:not(.x)>*{grid-column:1}.nc:not(.x) p{display:none}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  var LAND = { UK: 'United Kingdom', US: 'United States', IE: 'Ireland', DE: 'Germany', FR: 'France', EU: 'Europe', QA: 'Qatar', AU: 'Australia', NZ: 'New Zealand', IN: 'India', ES: 'Spain', BR: 'Brazil', IT: 'Italy', CA: 'Canada', HK: 'Hong Kong', SG: 'Singapore', ZA: 'South Africa', CN: 'China', NL: 'Netherlands', WW: 'Worldwide' };
  var NAMES = { front: 'Front page', bn: 'Bitcoin and Nostr', bitcoin: 'Bitcoin', nostr: 'Nostr', top: 'More top stories', world: 'World', business: 'Business', tech: 'Technology', opinion: 'Opinion', life: 'Life, craft and sport', pods: 'News podcasts', circle: 'From your circle', saved: 'Saved', set: 'News settings' };
  // C: what the pages share. at: the open page. from: where Back returns to.
  var C = { D: null, src: {}, saved: [], prefs: { home: 'UK', off: [], order: [] } }, from = [], feed = null, circleView = null, main = null, nav = null, turn = 0, clusters = {};
  function get(k, a) { return rpc('feed.src', Object.assign({ k: k }, a)).then(keep); }
  function act(op, a) { return rpc('feed.src', Object.assign({ op: op }, a), 90000).then(keep); }
  function keep(r) { ['src', 'saved', 'prefs'].forEach(function (k) { if (r[k]) C[k] = r[k]; }); return r; }
  function name(k) { return k === 'nat' ? C.prefs.home === 'UK' || C.prefs.home === 'US' ? C.prefs.home : LAND[C.prefs.home] || 'Home' : NAMES[k]; }
  function key(u) { return u.replace(/^https:\/\/(www\.|m\.|amp\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, ''); }
  function srcOf(s) { return C.src[s.s] || { n: s.name || 'Unknown source' }; }
  function fav(o, cls) { var l = h('span', { class: 'fv l ' + (cls || ''), 'aria-hidden': 'true' }, (o.n || '?').replace(/^The /, '')[0].toUpperCase()); if (!o.i) return l; var im = h('img', { class: 'fv ' + (cls || ''), src: o.i, alt: '', loading: 'lazy' }); im.addEventListener('error', function () { im.replaceWith(l); }); return im; }

  // ---------- pieces ----------
  function title(s) { return btn(s.t, { class: 'nt' }, function () { open('story', s); }); }
  function pic(s) { return s.i ? h('img', { class: 'np', src: s.i, alt: '', loading: 'lazy', decoding: 'async' }) : null; }
  function by(s) {
    var o = srcOf(s);
    return h('div', { class: 'nb' }, fav(o), btn(o.n, { title: 'Everything from ' + o.n }, function () { if (C.src[s.s] || (s.s && s.s[0] !== 'x')) open('src', s.s); }), h('span', {}, ago(s.at)), s.n && s.n.length ? btn(s.n.length + 1 + ' outlets', { class: 'no', title: 'How others report it' }, function () { open('story', s); }) : null);
  }
  function shared(s) { var c = clusters[key(s.u)]; return c ? h('div', { class: 'nci' }, K.sharedLine(c)) : null; }
  function card(s) { return h('article', { class: 'nc' + (s.i ? '' : ' x') }, pic(s), h('h3', {}, title(s)), s.d ? h('p', {}, s.d) : null, by(s), shared(s)); }
  function item(s) { return h('article', { class: 'ni' + (s.i ? '' : ' x') }, h('div', {}, h('h3', {}, title(s)), !s.i && s.d ? h('p', {}, s.d) : null, by(s), shared(s)), pic(s)); }
  function big(s) { return h('article', {}, pic(s), h('h2', {}, title(s)), s.d ? h('p', {}, s.d) : null, by(s), shared(s)); }
  function bar(t, fn, label) { return h('div', { class: 'nh2' }, h('h2', { class: 'hd' }, t), fn ? btn(label || 'See all', { 'aria-label': (label || 'See all') + ': ' + t }, fn) : null); }
  function mast(t, sub, more) { return h('div', { class: 'mast' }, h('div', {}, h('h1', { class: 'hd' }, t), h('p', { class: 'm' }, sub || '')), more || null); }
  function none(t, label, fn) { return h('div', { class: 'nem' }, h('p', {}, t), fn ? btn(label, { class: 'btn p' }, fn) : null); }
  function find() { open('set'); }
  function shows() { S.nt = { type: 'c' }; find(); }
  function pods(l) {
    return h('div', { class: 'nps' }, l.map(function (e) { return h('article', { class: 'npd' }, V.pod.art(e.art), h('div', {}, h('h3', {}, e.title), h('span', { class: 'm' }, e.by), h('span', { class: 'm' }, ago(e.date) + (e.dur ? ' \u00B7 ' + V.pod.len(e.dur) : ''))), btn(icon('play'), { class: 'pl', 'data-play': e.id, 'aria-label': 'Play' }, function () { V.pod.play(e.id); })); }));
  }
  // What people in the circle said about a story comes first; a story shared without a word still counts.
  function talk(n) {
    return K.storyPrefs(feed.clusters).filter(function (c) { return c.meta && c.meta.title; }).map(function (c) { var w = c.notes && c.notes[0] ? K.plain(c.notes[0].content) : ''; return { c: c, w: w === c.meta.title ? '' : w }; })
      .sort(function (a, b) { return (b.w ? 1 : 0) - (a.w ? 1 : 0) || b.c.shared - a.c.shared; }).slice(0, n).map(function (x) {
        var c = x.c; return h('article', { class: 'nc x' }, x.w ? h('p', { class: 'nq' }, '\u201C' + x.w.slice(0, 180) + (x.w.length > 180 ? '\u2026' : '') + '\u201D') : null, h('h3', {}, btn(c.meta.title, { class: 'nt' }, function () { K.openModal(K.story(c)); })), h('div', { class: 'nb' }, c.meta.site || c.domain, h('span', {}, ago(c.created_at))), h('div', { class: 'nci' }, K.sharedLine(c)));
      });
  }

  // ---------- pages ----------
  function front(r) {
    var day = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), out = [];
    out.push(mast('Your front page', day + ' \u00B7 ' + r.count + ' sources you chose', btn([icon('tune'), 'Choose sources'], { class: 'btn' }, find)));
    if (!r.lead) return out.concat(r.busy ? none('Reading your sources for the first time. This takes about ten seconds.') : none('Your front page is empty. Follow a few sources and today\u2019s stories appear here.', 'Find sources', find));
    var b = r.beside && r.cut[r.beside] || [];
    out.push(h('div', { class: 'nl' + (b.length ? '' : ' one') }, big(r.lead), b.length ? h('section', { class: 'nbs' }, bar(name(r.beside), function () { open(r.beside); }), h('div', {}, b.map(item))) : null));
    r.on.forEach(function (k) {
      if (k === r.beside) return;
      var l = k === 'pods' ? r.pods.length ? V.pod ? pods(r.pods.slice(0, 6)) : null : h('div', { class: 'nac', style: 'margin:0;align-items:center' }, h('p', { class: 's', style: 'flex:1 1 300px' }, 'Follow a news podcast and its latest episode waits here.'), btn('Find podcasts', { class: 'btn' }, shows)) : k === 'circle' ? talk(3) : (r.cut[k] || []).map(card);
      if (!l || !(l.length || l.nodeType)) return;
      out.push(h('section', { class: 'ns' }, bar(name(k), k === 'top' ? null : function () { open(k); }), k === 'pods' ? l : h('div', { class: 'ng' + (k === 'circle' ? ' g3' : '') }, l)));
    });
    return out;
  }
  function list(l) { var i = l.slice(0, 5).findIndex(function (s) { return s.i; }); if (i > 0) l.unshift(l.splice(i, 1)[0]); return l.length > 5 ? [h('div', { class: 'nl' }, big(l[0]), h('div', {}, l.slice(1, 5).map(item))), h('div', { class: 'ns ng' }, l.slice(5).map(card))] : h('div', { class: 'ng' }, l.map(card)); }
  function section(k, r) {
    var from = []; r.list.forEach(function (s) { var n = srcOf(s).n; if (from.indexOf(n) < 0) from.push(n); });
    return [mast(name(k), from.slice(0, 6).join(', ') + (from.length > 6 ? ' and ' + (from.length - 6) + ' more' : '')), r.list.length ? list(r.list) : none('None of your sources has ' + name(k) + ' news this week.', 'Find sources', find)];
  }
  function story(s) {
    var o = srcOf(s), c = clusters[key(s.u)], st = c ? K.story(c) : { story: 1, url: s.u, id: 's' + s.u, c: { meta: { title: s.t, site: o.n } } }, on = C.saved.indexOf(s.id) >= 0;
    function share(what) { return function () { need('share').then(function (m) { m[what](st, null); }, function (e) { toast(e.message); }); }; }
    var keepIt = btn([icon('saved'), on ? 'Saved' : 'Save'], { class: 'btn' + (on ? ' on' : ''), 'aria-pressed': String(on) }, function () {
      on = !on; keepIt.classList.toggle('on', on); keepIt.setAttribute('aria-pressed', String(on)); keepIt.lastChild.data = on ? 'Saved' : 'Save';
      act('save', { id: s.id, on: on }).catch(function (e) { toast(e.message); });
    });
    return h('article', { class: 'nst' }, btn([icon('back'), 'Back'], { class: 'btn sm' }, back), h('h1', {}, s.t), s.d ? h('p', {}, s.d) : null, by(Object.assign({}, s, { n: [] })), s.by && s.by !== o.n ? h('div', { class: 'm' }, 'By ' + s.by) : null,
      h('div', { class: 'nac' }, btn('Read at ' + o.n, { class: 'btn p' }, function () { tell('feed.open', { url: s.u }); }), keepIt, btn([icon('quote'), 'Post about it'], { class: 'btn' }, share('compose')), btn([icon('link'), 'Copy link'], { class: 'btn' }, share('link'))), pic(s),
      c ? h('section', { class: 'ns' }, bar(NAMES.circle, function () { K.openModal(st); }, 'Open the conversation'), K.sharedLine(c), (c.notes || []).slice(0, 3).map(function (n) { var w = K.plain(n.content); return w ? h('p', { style: 'margin-top:10px' }, '\u201C' + w.slice(0, 280) + '\u201D ', h('span', { class: 'm' }, K.prof(n.pubkey).name)) : null; })) : null,
      s.n && s.n.length ? h('section', { class: 'ns' }, bar('How others report it'), h('div', { class: 'ncv' }, s.n.map(function (x) { var y = srcOf(x); return h('div', {}, fav(y), h('div', {}, h('h3', {}, btn(x.t, { class: 'nt', title: 'Read at ' + y.n }, function () { tell('feed.open', { url: x.u }); })), h('span', { class: 'm' }, y.n)), h('span', { class: 'm' }, ago(x.at))); }))) : null);
  }

  // ---------- moving around ----------
  function open(k, id) { if (main) from.push([S.nw, main.scrollTop]); if (from.length > 40) from.shift(); S.nw = { k: k, id: id }; draw(); }
  function back() { var p = from.pop() || [{ k: 'front' }, 0]; S.nw = p[0]; draw(p[1]); }
  function jump(k) { from = []; S.q = ''; var q = document.querySelector('.srch'); if (q) q.value = ''; S.nw = { k: k }; draw(); }
  function show(what, y) { add(clear(main), what); main.scrollTop = y || 0; if (V.pod) V.pod.sync(); }
  function drawNav() {
    function b(k, ic) { return btn([icon(ic || k), h('span', {}, name(k))], { title: name(k), 'aria-pressed': String(S.nw.k === k || (k === 'front' && S.nw.k === 'pick')) }, function () { jump(k); }); }
    var hid = C.prefs.off, secs = ['nat', 'world', 'business', 'tech', 'opinion', 'life'].filter(function (k) { return hid.indexOf(k) < 0; });
    add(clear(nav), [h('div', { class: 'nvl' }, b('front', 'home'), b('bitcoin'), b('nostr'), secs.map(function (k) { return b(k); }), h('hr'), b('pods'), b('circle', 'user'), b('saved')), b('set', 'tune')]);
  }
  function draw(y) {
    var a = S.nw, k = a.k, my = ++turn, bare = k === 'circle';
    drawNav(); V.panel = null;
    main.className = 'cp nwm' + (bare ? ' bare' : ' glass');
    function late(p, f) { var t = setTimeout(function () { if (my === turn) show(h('p', { class: 'm' }, 'Gathering\u2026')); }, 250); p.then(function (r) { clearTimeout(t); if (my === turn && main.isConnected) { show(f(r), y); drawNav(); } }, function (e) { clearTimeout(t); if (my === turn) show(none('Your node did not answer: ' + e.message, 'Try again', function () { draw(y); })); }); }
    if (bare) { clear(main); main.scrollTop = 0; return circleView(feed, main); }
    if (k === 'front') { if (C.D && Date.now() - C.D.t < 120000) return show(front(C.D), y); return refresh(y, my); }
    if (k === 'pick') return late(Promise.all([get('pick'), need('pick')]), function (r) { return r[1].page(r[0], F, main, back); });
    if (k === 'story') return show(story(a.id), y);
    if (k === 'pods') return late(get('pods'), function (r) { return [mast(NAMES.pods, 'They play in the same player as Listen', btn('Find podcasts', { class: 'btn' }, shows)), r.pods.length && V.pod ? pods(r.pods) : none('You are not following any news podcasts with an episode this week.')]; });
    if (k === 'saved') return late(get('saved'), function (r) { return [mast('Saved', r.list.length ? 'Kept on your node until you remove them' : ''), r.list.length ? h('div', { class: 'ng' }, r.list.map(card)) : none('Stories you save are kept here.')]; });
    if (k === 'src') return late(Promise.all([get('src', { s: a.id }), need('sources')]), function (r) { return r[1].source(r[0], C, F, { back: back, again: function () { draw(main.scrollTop); }, card: card }); });
    if (k === 'find') return late(get('find', { q: a.id }), function (r) { return [mast('Search', r.list.length + (r.list.length === 1 ? ' story' : ' stories') + ' for \u201C' + a.id + '\u201D'), r.list.length ? h('div', { class: 'ng' }, r.list.map(card)) : none('Nothing from your sources matches.')]; });
    if (k === 'set') { show(h('p', { class: 'm' }, 'Gathering\u2026')); return need('sources').then(function (m) { if (my === turn) m.page(main, C, F); }, function (e) { toast(e.message); }); }
    late(get('sec', { s: k }), function (r) { return section(k, r); });
  }
  // While the node is still reading sources the page fills itself; after that it only changes when you are at the top.
  function refresh(y, my) {
    var had = C.D; if (had) show(front(had), y); else show(h('p', { class: 'm' }, 'Gathering\u2026'));
    get('front').then(function (r) {
      if (r.first) { if (my === turn && main.isConnected) { S.nw = { k: 'pick' }; draw(); } return; }
      r.t = Date.now(); C.D = r; if (my !== turn || !main.isConnected) return;
      if (!had || main.scrollTop < 60 || y) { show(front(r), y); drawNav(); }
      if (r.busy) { r.t = 0; setTimeout(function () { if (my === turn && main.isConnected && !document.hidden) refresh(main.scrollTop, my); }, 2500); }
    }, function (e) { if (my === turn && !had) show(none('Your node did not answer: ' + e.message, 'Try again', function () { draw(); })); });
  }
  setInterval(function () { if (S.section === 'news' && S.nw.k === 'front' && !document.hidden && main && main.isConnected && main.scrollTop < 60 && !document.querySelector('.modal')) refresh(0, turn); }, 300000);

  function page(d, circle) {
    feed = d; circleView = circle; clusters = {}; (d.clusters || []).forEach(function (c) { clusters[key(c.url)] = c; });
    S.nw = S.nw || { k: 'front' };
    nav = h('nav', { class: 'glass cv', 'aria-label': 'News' }); main = h('section', { class: 'cp', 'aria-label': 'News', tabindex: '-1' });
    clear(V.pg); V.pg.classList.add('cpg'); V.pg.appendChild(h('div', { class: 'c3 nws' }, nav, main));
    var box = document.querySelector('.srch'), wait = 0; box.placeholder = 'Search your news'; box.value = S.q = S.nw.k === 'find' ? S.nw.id : '';
    V.find = function () { clearTimeout(wait); wait = setTimeout(function () { var q = box.value.trim(); if (q.length > 1) { if (S.nw.k !== 'find') from.push([S.nw, main.scrollTop]); S.nw = { k: 'find', id: q }; draw(); } else if (S.nw.k === 'find') back(); }, 250); };
    draw();
    if (!V.pod) need('pod').then(function () { if (main.isConnected && S.nw.k === 'front' && C.D) draw(main.scrollTop); }, function () {});
  }
  var F = { act: act, get: get, name: name, fav: fav, open: open, jump: jump, drawNav: drawNav, mast: mast, bar: bar, none: none, LAND: LAND, NAMES: NAMES, stale: function () { C.D = null; } };
  return { page: page };
});
