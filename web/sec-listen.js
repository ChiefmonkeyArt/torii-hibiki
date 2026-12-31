/* Hibiki napplet part (ADR-0006): Listen, podcasts and the circle's audio (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('listen', function (K) {
  'use strict';
  const { S, V, add, ago, btn, clear, h, icon, lay, need, noteCard, ranked, toast } = K;
  function listen(d) {
    V.pg.appendChild(h('p', { class: 'm', style: 'padding:30px;text-align:center' }, 'Gathering\u2026'));
    need('pod').then(function (P) { return P.ready.then(function () { if (S.section === 'listen') { clear(V.pg); page(P, d); } }); }).catch(function (e) { toast('Could not open podcasts: ' + e.message); });
  }
  function page(P, d) {
    var at = S.pod || (S.pod = { k: P.home.shows.length ? 'new' : 'add' }), sel = null, timer = 0, turn = 0;
    var nav = h('nav', { class: 'glass cv', 'aria-label': 'Podcasts' }), title = h('h2', {}), sub = h('span', { class: 'm' }), tools = h('span', { style: 'margin-left:auto;display:flex;gap:8px' }), list = h('div', { class: 'cls' });
    var side = h('aside', { class: 'glass panel dp', 'aria-label': 'Episode' });
    var box = document.querySelector('.srch'); S.q = ''; box.value = ''; box.placeholder = 'Find a show, or paste an RSS address';
    var el = lay(h('section', { class: 'glass cp', 'aria-label': 'Episodes' }, h('div', { class: 'ch' }, title, sub, tools), list), side, 'csplit');
    el.classList.add('cl'); V.pg.classList.add('cpg'); V.pg.appendChild(h('div', { class: 'c3 pc' }, nav, el));
    var NAMES = { new: 'New episodes', on: 'Carry on', queue: 'Queue', fav: 'Favourites', circle: 'From your circle', add: 'Add or import shows' };

    function go(k, id) { at = S.pod = { k: k, id: id }; draw(); }
    function drawNav() {
      var H = P.home;
      function b(k, ic, n) { return btn([icon(ic), h('span', {}, NAMES[k]), n ? h('span', { class: 'm' }, String(n)) : null], { title: NAMES[k], 'aria-pressed': String(at.k === k) }, function () { go(k); }); }
      add(clear(nav), [b('new', 'fresh', H.counts.new), b('on', 'clock', H.counts.on), b('queue', 'queue', H.queue.length), b('fav', 'heart', H.counts.fav), b('circle', 'user', d.items.length),
        H.shows.length ? h('h3', {}, 'Your shows') : null, H.shows.map(function (s) { return btn([P.art(s.art), h('span', {}, s.title), s.n ? h('span', { class: 'm' }, String(s.n)) : null], { title: s.title, 'aria-pressed': String(at.k === 'show' && at.id === s.id) }, function () { go('show', s.id); }); }), b('add', 'plus')]);
    }
    function wide() { return window.matchMedia('(min-width:861px)').matches; }
    function pick(e, quiet) {
      if (!quiet) side.classList.add('open'); if (sel === e.id) return; sel = e.id;
      list.querySelectorAll('.er').forEach(function (r) { r.classList.toggle('sel', r.dataset.ep === sel); });
      P.get('ep', { id: e.id }).then(function (x) { if (sel === x.id) detail(x); }, function (x) { toast(x.message); });
    }
    function detail(e) {
      var q = P.inQ(e.id);
      add(clear(side), [h('div', { class: 'eh' }, P.art(e.big), h('div', {}, h('span', { class: 'm' }, [e.by, ago(e.date), e.dur ? P.len(e.dur) : ''].filter(Boolean).join(' \u00B7 ')), h('h2', {}, e.title)), btn('\u2715', { class: 'btn sm dx', 'aria-label': 'Back to the list' }, function () { side.classList.remove('open'); })),
        h('div', { class: 'ea' }, btn([icon('play'), e.pos && !e.played ? 'Carry on' : 'Play'], { class: 'btn p', 'data-play': e.id }, function () { P.play(e.id); }), P.canSee(e) ? btn([icon('video'), 'Watch'], { class: 'btn' }, function () { P.play(e.id, 'v').then(function () { K.go('watch'); }); }) : null,
          btn([icon('next'), 'Play next'], { class: 'btn' }, function () { P.next(e); }), btn([icon(q ? 'check' : 'queue'), q ? 'In queue' : 'Add to queue'], { class: 'btn', disabled: q }, function (ev) { P.later(e); ev.currentTarget.disabled = true; }), P.favBtn(e)),
        P.tabs(e), h('div', { class: 'sh' }, P.art(e.s.art), h('div', {}, btn(e.by, { class: 'et' }, function () { side.classList.remove('open'); go('show', e.show); }), h('span', { class: 'm' }, e.eps + (e.eps === 1 ? ' episode' : ' episodes'))), P.follow(e.s))]);
      P.sync();
    }
    function none(t, b) { add(clear(list), h('div', { class: 'empty' }, h('p', {}, t), b || null)); }
    function rows(eps, o) {
      clear(list); eps.forEach(function (e) { var r = P.row(e, pick, o); if (e.id === sel) r.classList.add('sel'); list.appendChild(r); });
      P.sync(); if (eps.length && wide() && !sel) pick((P.ep && eps.find(function (e) { return e.id === P.ep.id; })) || eps[0], true);
    }
    function playAll(eps) { P.play(eps[0].id); if (eps.length > 1) P.act('queue', { ids: eps.slice(1, 100).map(function (e) { return e.id; }) }, eps.length - 1 + ' more in the queue'); }
    function draw(keep) {
      var k = at.k, my = ++turn; drawNav(); if (!keep) { list.scrollTop = 0; clear(list); }
      title.textContent = NAMES[k] || ''; sub.textContent = ''; clear(tools);
      if (k === 'queue') return queue();
      if (k === 'circle') { var it = ranked(d.items); clear(list); return it.length ? list.appendChild(h('div', { class: 'feed', style: 'padding:12px' }, it.map(function (x) { return noteCard(x); }))) : none('Nothing to listen to from your circle this week.'); }
      if (k === 'add') return adding();
      if (k === 'find') return finding(my);
      P.get(k, at.id ? { id: at.id } : {}).then(function (r) {
        if (my !== turn || !list.isConnected) return;
        if (r.show) { title.textContent = r.show.title; sub.textContent = r.eps.length + ' episodes'; add(tools, [P.sq('heart', 'Favourite show', r.show.fav, function () { P.act('favshow', { id: at.id, on: !r.show.fav }); }), P.follow(r.show)]); }
        else if (r.eps.length > 1 && k !== 'fav') add(tools, btn([icon('play'), 'Play all'], { class: 'btn sm' }, function () { playAll(r.eps); }));
        if (!r.eps.length) return none({ new: P.home.shows.length ? 'You are up to date. New episodes from the last two weeks land here.' : 'Follow a show and its new episodes land here.', on: 'Episodes you have started wait here.', fav: 'Press the heart on an episode to keep it here.', show: 'No episodes in this feed yet.' }[k], k === 'new' && !P.home.shows.length ? btn('Find a show', { class: 'btn p' }, function () { go('add'); }) : null);
        rows(r.eps, { show: !!r.show });
      }, function (e) { if (my === turn) none(e.message); });
    }
    function queue() {
      var Q = P.home.queue, sum = Q.reduce(function (a, e) { return a + Math.max(0, e.dur - e.pos); }, 0), from = null;
      clear(list);
      if (Q.length) { sub.textContent = Q.length + (Q.length === 1 ? ' episode' : ' episodes') + ' \u00B7 ' + P.len(sum); add(tools, btn('Clear', { class: 'btn sm' }, function () { P.act('clear'); })); }
      if (P.ep) add(list, [h('p', { class: 'ql' }, 'In the player'), P.row(P.ep, pick), h('p', { class: 'ql' }, 'Then')]);
      Q.forEach(function (e) {
        var r = P.row(e, pick, { drag: true });
        r.addEventListener('dragstart', function (ev) { from = e.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', e.id); });
        r.addEventListener('dragover', function (ev) { ev.preventDefault(); r.classList.add('over'); });
        r.addEventListener('dragleave', function () { r.classList.remove('over'); });
        r.addEventListener('drop', function (ev) { ev.preventDefault(); if (from && from !== e.id) { var ids = Q.map(function (x) { return x.id; }).filter(function (x) { return x !== from; }); ids.splice(ids.indexOf(e.id), 0, from); P.act('order', { ids: ids }); } });
        list.appendChild(r);
      });
      add(list, h('p', { class: 'm', style: 'padding:14px 18px;margin:0' }, Q.length ? 'Drag to change the order.' : 'Nothing is waiting. Use Play next or Add to queue on any episode.'));
      P.sync();
    }
    function adding() {
      var file = h('input', { type: 'file', accept: '.opml,.xml,text/xml', hidden: true, 'aria-label': 'OPML file' });
      file.addEventListener('change', function () { if (file.files[0]) file.files[0].text().then(function (t) { return P.act('opml', { text: t }); }).then(function (r) { toast('Following ' + r.added + ' shows. Their episodes arrive over the next minutes.'); go('new'); }, function () {}); });
      add(clear(list), h('div', { class: 'addp' }, h('p', {}, 'Search by name in the box at the top, or paste the RSS address of any show.'), btn('Search for a show', { class: 'btn p' }, function () { box.focus(); }),
        h('p', {}, 'Moving from another podcast app? Export your shows there as an OPML file, then choose it here.'), btn('Import an OPML file', { class: 'btn' }, function () { file.click(); }), file, h('p', { class: 'm' }, 'Your node reads the feeds and plays the episodes, so the shows see your node and not you. What you follow stays on your node.')));
    }
    function finding(my) {
      title.textContent = 'Search'; sub.textContent = at.q; clear(list).appendChild(h('p', { class: 'm', style: 'padding:18px' }, 'Looking\u2026'));
      P.get('find', { q: at.q }).then(function (r) {
        if (my !== turn) return;
        if (r.show) return go('show', r.show);
        clear(list); if (!r.found.length) return none('No shows found for that.');
        r.found.forEach(function (s) {
          var x = h('div', { class: 'er fr' }, P.art(s.art), h('div', {}, btn(s.title, { class: 'et' }), h('span', { class: 'm' }, [s.author, s.n + ' episodes'].filter(Boolean).join(' \u00B7 '))), P.follow(s));
          x.addEventListener('click', function () { sub.textContent = 'Opening ' + s.title + '\u2026'; P.get('find', { q: s.url }).then(function (o) { go('show', o.show); }, function (e) { toast(e.message); }); });
          list.appendChild(x);
        });
      }, function (e) { if (my === turn) none(e.message); });
    }
    // Search waits until you stop typing. An empty box goes back to New episodes.
    V.find = function () { clearTimeout(timer); timer = setTimeout(function () { var q = box.value.trim(); if (q.length > 2) { at = S.pod = { k: 'find', q: q }; draw(); } else if (!q && at.k === 'find') go('new'); }, 450); };
    P.draw = function (op) { if (!nav.isConnected) { P.draw = null; return; } drawNav(); if (op === 'ch' || op === 'rate') return; if (at.k === 'queue') return draw(true); if (at.k !== 'find' && at.k !== 'add' && at.k !== 'circle') draw(true); };
    add(side, h('p', { class: 'empty' }, 'Choose an episode.'));
    if (at.k === 'find') go('new'); else draw();
  }
  return { listen: listen };
});
