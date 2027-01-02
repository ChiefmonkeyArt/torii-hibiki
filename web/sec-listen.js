/* Hibiki napplet part (ADR-0006): Listen, podcasts and the circle's audio (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('listen', function (K) {
  'use strict';
  const { S, V, add, ago, btn, clear, h, icon, lay, need, noteCard, ranked, toast } = K;
  function listen(d) {
    V.pg.appendChild(h('p', { class: 'm', style: 'padding:30px;text-align:center' }, 'Gathering\u2026'));
    need('pod').then(function (P) { return P.ready.then(function () { if (S.section === 'listen') { clear(V.pg); page(P, d); } }); }).catch(function (e) { toast('Could not open podcasts: ' + e.message); });
  }
  function page(P, d) {
    var at = S.pod || (S.pod = { k: P.home.shows.length ? 'home' : 'discover' }), sel = null, timer = 0, turn = 0, lists = null, hm = null;
    var nav = h('nav', { class: 'glass cv', 'aria-label': 'Podcasts' }), title = h('h2', {}), sub = h('span', { class: 'm' }), tools = h('span', { style: 'margin-left:auto;display:flex;gap:8px' }), list = h('div', { class: 'cls' });
    var side = h('aside', { class: 'glass panel dp', 'aria-label': 'Episode' });
    S.q = ''; var top = document.querySelector('.srch'); top.nextSibling.style.marginLeft = 'auto'; top.remove(); // Discover has its own, over the results
    var el = lay(h('section', { class: 'glass cp', 'aria-label': 'Episodes' }, h('div', { class: 'ch' }, title, sub, tools), list), side, 'csplit');
    el.classList.add('cl'); V.pg.classList.add('cpg'); V.pg.appendChild(h('div', { class: 'c3 pc' }, nav, el));
    var NAMES = { home: 'Home', discover: 'Discover', new: 'New episodes', on: 'Carry on', queue: 'Queue', fav: 'Favourites', circle: 'From your circle' };

    function go(k, id) { at = S.pod = { k: k, id: id }; draw(); }
    function drawNav() {
      var H = P.home;
      function b(k, ic, n) { return btn([icon(ic), h('span', {}, NAMES[k]), n ? h('span', { class: 'm' }, String(n)) : null], { title: NAMES[k], 'aria-pressed': String(at.k === k) }, function () { go(k); }); }
      add(clear(nav), [H.shows.length ? b('home', 'home') : null, b('discover', 'plus'), b('new', 'fresh', H.counts.new), b('on', 'clock', H.counts.on), b('queue', 'queue', H.queue.length), b('fav', 'heart', H.counts.fav), b('circle', 'user', d.items.length),
        H.shows.length && !lists ? h('h3', {}, 'Your shows') : null, lists ? null : H.shows.map(function (s) { return btn([P.art(s.art), h('span', {}, s.title), s.n ? h('span', { class: 'm' }, String(s.n)) : null], { title: s.title, 'aria-pressed': String(at.k === 'show' && at.id === s.id) }, function () { go('show', s.id); }); })]);
    }
    function wide() { return window.matchMedia('(min-width:861px)').matches; }
    function pick(e, quiet) {
      if (!quiet) side.classList.add('open'); if (sel === e.id) return; sel = e.id;
      list.querySelectorAll('.er').forEach(function (r) { r.classList.toggle('sel', r.dataset.ep === sel); });
      P.get('ep', { id: e.id }).then(function (x) { if (sel === x.id) detail(x); }, function (x) { toast(x.message); });
    }
    function detail(e) {
      var q = P.inQ(e.id);
      add(clear(side), [h('div', { class: 'eh' }, P.art(e.big), h('div', {}, h('span', { class: 'm' }, [e.by, ago(e.date), e.dur ? P.len(e.dur) : ''].filter(Boolean).join(' \u00B7 ')), h('h2', {}, e.title)), btn('\u2715', { class: 'btn sm dx', 'aria-label': 'Back to the list' }, function () { side.classList.remove('open'); if (hm) { sel = null; hm('side'); } })),
        h('div', { class: 'ea' }, btn([icon('play'), e.pos && !e.played ? 'Carry on' : 'Play'], { class: 'btn p', 'data-play': e.id }, function () { P.play(e.id); }), P.canSee(e) ? btn([icon('video'), 'Watch'], { class: 'btn' }, function () { P.play(e.id, 'v').then(function () { K.go('watch'); }); }) : null,
          btn([icon('next'), 'Play next'], { class: 'btn' }, function () { P.next(e); }), btn([icon(q ? 'check' : 'queue'), q ? 'In queue' : 'Add to queue'], { class: 'btn', disabled: q }, function (ev) { P.later(e); ev.currentTarget.disabled = true; }), P.favBtn(e), P.talk.pay(e)),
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
      var k = at.k, my = ++turn; el.classList.toggle('dsc', k === 'discover'); el.classList.toggle('hm', k === 'home');
      if (hm) { hm = null; sel = null; side.classList.remove('open'); add(clear(side), h('p', { class: 'empty' }, 'Choose an episode.')); }
      if (lists && k !== 'discover') { lists = null; side.classList.remove('open'); add(clear(side), h('p', { class: 'empty' }, 'Choose an episode.')); }
      if (k === 'discover') lists = lists || function () {};
      drawNav(); if (!keep) { list.scrollTop = 0; clear(list); }
      title.textContent = NAMES[k] || ''; sub.textContent = ''; clear(tools);
      if (k === 'home') { side.classList.remove('open'); clear(side); return need('home').then(function (m) { if (my === turn && list.isConnected) { clear(list); hm = m.open(P, list, side, sub, tools, { go: go, pick: pick, held: function () { return sel; }, again: function () { P.get('home').then(function (r) { P.home = r; draw(); }); } }); } }, function (e) { none(e.message); }); }
      if (k === 'queue') return queue();
      if (k === 'circle') { var it = ranked(d.items); clear(list); return it.length ? list.appendChild(h('div', { class: 'feed', style: 'padding:12px' }, it.map(function (x) { return noteCard(x); }))) : none('Nothing to listen to from your circle this week.'); }
      if (k === 'discover') return discover();
      P.get(k, at.id ? { id: at.id } : {}).then(function (r) {
        if (my !== turn || !list.isConnected) return;
        if (r.show) { title.textContent = r.show.title; sub.textContent = r.eps.length + ' episodes'; add(tools, [P.sq('heart', 'Favourite show', r.show.fav, function () { P.act('favshow', { id: at.id, on: !r.show.fav }); }), P.follow(r.show)]); }
        else if (r.eps.length > 1 && k !== 'fav') add(tools, btn([icon('play'), 'Play all'], { class: 'btn sm' }, function () { playAll(r.eps); }));
        if (!r.eps.length) return none({ new: P.home.shows.length ? P.home.reading ? 'Getting the latest episodes\u2026' : 'You are up to date. New episodes from the last two weeks land here.' : 'Follow a show and its new episodes land here.', on: 'Episodes you have started wait here.', fav: 'Press the heart on an episode to keep it here.', show: 'No episodes in this feed yet.' }[k], k === 'new' ? btn('Discover shows', { class: 'btn p' }, function () { go('discover'); }) : null);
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
    // Discover (ADR-0019): shows by topic in the middle, Your List at the side.
    function discover() {
      var my = turn, vid = !!at.vid, more = btn('', { class: 'btn sm ylb' }, function () { side.classList.add('open'); });
      sub.textContent = 'Press a cover to add the show to Your List'; add(tools, more); sel = null;
      need('find').then(function (m) { if (my === turn && list.isConnected) lists = m.open(P, list, side, more, { go: go, vid: vid }); }, function (e) { none(e.message); });
    }
    // New shows are read one after the other. Until they are in, the page asks again.
    function wait() { clearTimeout(timer); if (P.home.reading && nav.isConnected) timer = setTimeout(function () { P.get('home').then(function (r) { P.home = r; if (P.draw) P.draw(); }, wait); }, 4000); }
    P.draw = function (op) { if (!nav.isConnected) { P.draw = null; return; } drawNav(); wait(); if (at.k === 'home') return hm && hm(op); if (lists) return lists(); if (op === 'ch' || op === 'rate') return; if (at.k === 'queue') return draw(true); if (at.k !== 'circle') draw(true); };
    add(side, h('p', { class: 'empty' }, 'Choose an episode.'));
    draw(); wait();
  }
  return { listen: listen };
});
