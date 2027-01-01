/* Hibiki napplet part (ADR-0006): Discover, shows by topic and Your List (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('find', function (K) {
  'use strict';
  const { add, btn, clear, h, icon, toast } = K;
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.lay.cl.dsc{--pw:340px}.dsc>.split{display:none}.pc .ylb,.yb+.yf input{display:none}
.fdh{position:sticky;top:0;z-index:3;background:var(--pop);padding:14px 18px 10px;border-bottom:1px solid var(--bd2)}.fs{position:relative}.fs .ic{position:absolute;left:16px;top:14px;color:var(--tx2);pointer-events:none}.fs .srch{display:block;width:100%;max-width:none;box-sizing:border-box;margin:0;min-height:48px;padding:0 16px 0 46px;font-size:16px;border-color:var(--bd)}
.fch{display:flex;gap:6px;flex-wrap:wrap;padding-top:10px}.fch .pill{min-height:36px;padding:0 10px;font-size:13px}.fch .pill[aria-pressed=true]{background:var(--a);color:var(--on);border-color:transparent;font-weight:600}.fch[hidden]{display:none}
.fb{padding:4px 18px 24px}.fb h3{font-size:18px;font-weight:650;margin:18px 0 10px}.fb>.m{padding:18px 0}
.tg{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:16px 14px}
.tl{border:0;background:none;padding:0;text-align:left;min-width:0;color:inherit;font:inherit;cursor:pointer}.tl b,.tl .m{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tl b{font-size:14px;font-weight:600;margin-top:8px}.tl .m{font-size:13px}
.ti{display:block;position:relative;aspect-ratio:1;border-radius:14px;overflow:hidden;background:var(--chip);box-shadow:0 2px 10px rgba(0,0,0,.14);transition:transform .15s}.tl:hover .ti{transform:translateY(-3px)}.ti i{position:absolute;inset:0;padding:12px;font-style:normal;font-weight:600;color:var(--tx2);overflow:hidden}.ti .art{position:relative;width:100%;height:100%;border-radius:0;background:none}
.tk{position:absolute;right:8px;top:8px;width:34px;height:34px;border-radius:50%;display:none;align-items:center;justify-content:center;background:var(--a);color:var(--on)}.tl[aria-pressed=true] .tk{display:flex}.tl[aria-pressed=true] .ti{outline:3px solid var(--a);outline-offset:2px}
.dsc .dp{display:flex;flex-direction:column}.dsc .dp .ch{flex-shrink:0}.dsc .dx{display:none}.yb{flex:1;min-height:0;overflow:auto;padding:4px 10px 10px 16px}.yb h3{font-size:13px;color:var(--tx2);font-weight:600;margin:14px 0 4px}
.yr{display:flex;align-items:center;gap:12px;min-height:56px}.yr .art{width:44px;height:44px}.yr>div{flex:1;min-width:0}.yr .m{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ye{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;padding:24px;border:2px dashed var(--bd);border-radius:16px;margin:10px 6px 0 0;box-sizing:border-box}.ye .ic{width:36px!important;height:36px!important;color:var(--a)}.ye p{margin:0;max-width:24ch}
.yf{padding:12px 16px 14px;border-top:1px solid var(--bd2);display:flex;flex-direction:column;gap:8px}
@media(max-width:860px){.fch{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}.pc .ylb,.dsc .dx{display:inline-flex}.dsc .dx{margin-left:auto;width:44px;padding:0}.dsc .dp:not(.open){display:none}.pc .cp .ch>.m{display:none}.tg{grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:14px 10px}.fdh{padding:10px 12px}.fb{padding:2px 12px 20px}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  // o: { go, vid } — the list in the middle, Your List at the side.
  function open(P, list, side, count, o) {
    var topics = [], chip = o.vid ? 'With video' : 'All', q = '', found = null, turn = 0, timer = 0;
    var box = h('input', { class: 'srch', type: 'search', placeholder: 'Search every podcast, or paste an RSS address', 'aria-label': 'Search podcasts' });
    var chips = h('div', { class: 'fch', role: 'group', 'aria-label': 'Topics' }), body = h('div', { class: 'fb' });
    add(clear(list), [h('div', { class: 'fdh' }, h('div', { class: 'fs' }, icon('search'), box), chips), body]);
    function mine(id) { return P.home.shows.find(function (s) { return s.id === id && s.follow; }); }
    function put(s, on) {
      paint(s.id, on);
      return P.act('follow', on ? { url: s.url, on: true } : { id: s.id, on: false }).catch(function () {}).then(sync);
    }
    function paint(id, on) { body.querySelectorAll('[data-show="' + id + '"]').forEach(function (b) { b.setAttribute('aria-pressed', String(!!on)); }); }
    function tile(s) {
      return btn([h('span', { class: 'ti' }, h('i', {}, s.title), P.art(s.art), h('span', { class: 'tk' }, icon('check'))), h('b', {}, s.title), h('span', { class: 'm' }, [s.video ? 'Video' : null, s.sats ? 'Takes sats' : null].filter(Boolean).join(' \u00B7 ') || s.by || '\u00A0')],
        { class: 'tl', 'data-show': s.id, title: s.title + (s.by && s.by !== s.title ? ' \u00B7 ' + s.by : ''), 'aria-pressed': String(!!mine(s.id)) }, function (e) { put(s, e.currentTarget.getAttribute('aria-pressed') !== 'true'); });
    }
    function grid(name, l) { return l.length ? h('section', {}, h('h3', {}, name), h('div', { class: 'tg' }, l.map(tile))) : null; }
    function draw() {
      list.scrollTop = 0; chips.hidden = !!q;
      add(clear(chips), ['All', 'With video', 'Takes sats'].concat(topics.map(function (t) { return t[0]; })).map(function (c) { return btn(c, { class: 'pill', 'aria-pressed': String(c === chip) }, function () { chip = c; draw(); }); }));
      clear(body);
      if (q) return add(body, !found ? h('p', { class: 'm' }, 'Looking\u2026') : found.length ? grid('Results for \u201C' + q.slice(0, 60) + '\u201D', found) : h('p', { class: 'm' }, 'No shows found for that.'));
      add(body, topics.map(function (t) { return grid(t[0], chip === 'With video' ? t[1].filter(function (s) { return s.video; }) : chip === 'Takes sats' ? t[1].filter(function (s) { return s.sats; }) : chip === 'All' || chip === t[0] ? t[1] : []); }));
    }
    box.addEventListener('input', function () {
      clearTimeout(timer); var t = box.value.trim(), my = ++turn;
      if (t.length < 3) { if (q) { q = ''; draw(); } return; }
      timer = setTimeout(function () {
        q = t; found = null; draw();
        P.get('find', { q: t }).then(function (r) { if (my === turn) { found = r.found; draw(); } }, function (e) { if (my === turn) add(clear(body), h('p', { class: 'm' }, 'Search did not work: ' + e.message)); });
      }, 350);
    });

    // ---- Your List: saved on the node with every press ----
    var file = h('input', { type: 'file', accept: '.opml,.xml,text/xml', hidden: true, 'aria-label': 'OPML file' });
    file.addEventListener('change', function () { if (file.files[0]) file.files[0].text().then(function (t) { return P.act('opml', { text: t }); }).then(function (r) { toast('Added ' + r.added + ' shows'); }, function () {}); });
    function sync() {
      if (!list.contains(body)) return;
      var L = P.home.shows.filter(function (s) { return s.follow; }), by = {}, order = topics.map(function (t) { return t[0]; }), top = side.querySelector('.yb'), at = top ? top.scrollTop : 0;
      body.querySelectorAll('[data-show]').forEach(function (b) { b.setAttribute('aria-pressed', String(!!mine(b.dataset.show))); });
      L.forEach(function (s) { var t = s.topic || 'Other shows'; (by[t] = by[t] || []).push(s); });
      var names = Object.keys(by).sort(function (a, b) { var x = order.indexOf(a), y = order.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b); });
      count.textContent = 'Your List \u00B7 ' + L.length;
      add(clear(side), [h('div', { class: 'ch' }, h('h2', {}, 'Your List'), h('span', { class: 'm' }, L.length ? L.length + (L.length === 1 ? ' show' : ' shows') : ''), btn('\u2715', { class: 'btn sm dx', 'aria-label': 'Back to Discover' }, function () { side.classList.remove('open'); })),
        h('div', { class: 'yb' }, L.length ? names.map(function (n) {
          return [h('h3', {}, n), by[n].map(function (s) {
            return h('div', { class: 'yr' }, P.art(s.art), h('div', {}, btn(s.title, { class: 'et', title: 'Open ' + s.title }, function () { side.classList.remove('open'); o.go('show', s.id); }), h('span', { class: 'm' }, s.error ? 'Could not be read: ' + s.error : s.wait ? 'Getting episodes\u2026' : s.n ? s.n + ' new' : 'Up to date')),
              btn(icon('x'), { class: 'mo', 'aria-label': 'Remove ' + s.title, title: 'Remove' }, function () { put(s, false); }));
          })];
        }) : h('div', { class: 'ye' }, icon('plus'), h('b', {}, 'Your List is empty'), h('p', { class: 'm' }, 'Press a cover and the show lands here. It saves by itself.'))),
        h('div', { class: 'yf' }, L.length ? btn([icon('play'), 'See new episodes'], { class: 'btn p' }, function () { side.classList.remove('open'); o.go('new'); }) : null, btn('Import from another app', { class: 'btn', title: 'An OPML file from your other podcast app' }, function () { file.click(); }), file)]);
      var y = side.querySelector('.yb'); if (y) y.scrollTop = at;
    }
    sync();
    P.get('offers').then(function (r) { topics = r.topics; if (list.contains(body)) { if (!q) draw(); sync(); } }, function (e) { add(clear(body), h('p', { class: 'm' }, 'Could not load the shows: ' + e.message)); });
    if (window.matchMedia('(min-width:861px)').matches) box.focus({ preventScroll: true });
    return sync;
  }
  return { open: open };
});
