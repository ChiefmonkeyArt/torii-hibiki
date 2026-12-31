/* Hibiki napplet part (ADR-0006). GPL-3.0-or-later. */
HibikiNap.def('circle', function (K) {
  'use strict';
  const { S, V, add, ago, avatar, btn, clear, closePanel, cover, fmt, h, host, icon, lay, linkSummary, mediaBlock, mediaPanel, panelActs, plain, prof, quoteCard, ranked, renderPanel, richText, select, signalPill, viaLine, who, why } = K;
  // One line that says what a post is, even when it has no words.
  function gist(it) {
    if (it.cw) return 'Content warning: ' + it.cw;
    var t = plain(it.content).slice(0, 200), n = it.media.filter(function (m) { return m.type === 'image'; }).length;
    if (t) return t;
    if (n) return n > 1 ? n + ' photos' : 'Photo';
    if (it.media.length) return it.media[0].type === 'video' ? 'Video' : 'Audio';
    return it.links.length ? 'Link to ' + host(it.links[0].url) : 'Shared a post';
  }
  function has(it, t) { return it.media.some(function (m) { return m.type === t; }); }
  // The groups down the left. Counts cover the posts that are loaded.
  var VIEWS = [['all', 'All posts', 'all', function () { return true; }], ['follow', 'Following', 'user', function (x) { return x.f.c; }], ['talk', 'Most discussed', 'reply', function (x) { return x.replies > 9; }],
    ['photo', 'Photos', 'photo', function (x) { return has(x, 'image'); }], ['link', 'Links', 'link', function (x) { return x.links.length; }], ['av', 'Video and audio', 'audio', function (x) { return has(x, 'video') || has(x, 'audio'); }]];
  function row(it) {
    var on = S.sel && S.sel.id === it.id, k = it.cw ? '' : has(it, 'video') || has(it, 'audio') ? 'audio' : has(it, 'image') ? 'photo' : it.links.length ? 'link' : '';
    return btn([avatar(it.pubkey, 'ra'), h('b', {}, prof(it.pubkey).name), h('span', { class: 'cx' }, gist(it)), h('span', { class: 'm ck' }, k ? icon(k) : null),
      h('span', { class: 'm rn', hidden: !it.replies }, icon('reply'), h('span', { class: 'sr' }, 'Replies: '), fmt(it.replies)), h('span', { class: 'm ca' }, ago(it.created_at))], { class: 'cr' + (on ? ' sel' : ''), 'data-id': it.id, 'aria-current': on ? 'true' : null }, function () { select(it); });
  }
  // The whole post on the right: words, every photo, video, sound, link and quote.
  function head(it) {
    var p = prof(it.pubkey), a = ago(it.created_at);
    return h('div', { class: 'dh' }, avatar(it.pubkey), h('div', { class: 'nm' },
      h('span', { class: 'dn' }, who(it.pubkey), p.nip05 ? h('span', { class: 'm' }, p.nip05.replace(/^_@/, '')) : null),
      h('span', { class: 'm dv' }, h('span', {}, /^\d+[mhd]$/.test(a) ? a + ' ago' : a), viaLine(it))),
    btn('Why this?', { class: 'btn sm' }, function (e) { e.stopPropagation(); why(it, e.currentTarget); }),
    btn('\u2715', { class: 'btn sm dx', 'aria-label': 'Back to the list' }, closePanel));
  }
  function post(pb, it) {
    var c = h('div', { class: 'dc' }), imgs = it.media.filter(function (m) { return m.type === 'image'; });
    if (plain(it.content) || !it.media.length) add(c, h('div', { class: 'txt' }, richText(it.content, true, it.emoji)));
    if (imgs.length) mediaPanel(c, it, imgs);
    add(c, mediaBlock({ media: it.media.filter(function (m) { return m.type !== 'image'; }), content: it.content }));
    if (!it.media.length && it.links.length) add(c, linkSummary(it.links[0]));
    (it.quotes || []).forEach(function (id) { if (S.quoted[id]) add(c, quoteCard(S.quoted[id])); });
    add(pb, [cover(it, c), panelActs(it)]);
    var el = document.querySelector('.cr[data-id="' + it.id + '"]'); if (el) el.setAttribute('aria-current', 'true');
  }
  function circlePage(d) {
    var items = ranked(d.items), list = h('div', { class: 'cls' }), said = h('p', { class: 'm cq', role: 'status' }), timer = 0;
    var title = h('h2', {}), total = h('span', { class: 'm' }), by = {}, busy;
    items.forEach(function (x) { if (Date.now() / 1000 - x.created_at < 86400) by[x.pubkey] = (by[x.pubkey] || 0) + 1; });
    busy = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).slice(0, 8);
    if (S.filter.length < 60 && !VIEWS.some(function (v) { return v[0] === S.filter; })) S.filter = 'all';
    function pick(f, kids, name) { return btn(kids, { 'data-f': f, title: name }, function () { S.filter = S.filter === f ? 'all' : f; draw(); }); }
    var nav = h('nav', { class: 'glass cv', 'aria-label': 'Groups of posts' }, VIEWS.map(function (v) { return pick(v[0], [icon(v[2]), h('span', {}, v[1]), h('span', { class: 'm' }, String(items.filter(v[3]).length))], v[1]); }),
      busy.length ? h('h3', {}, 'Most active today') : null, busy.map(function (pk) { return pick(pk, [avatar(pk, 'ra'), h('span', {}, prof(pk).name), h('span', { class: 'm' }, String(by[pk]))], prof(pk).name); }));
    function draw() {
      var v = VIEWS.find(function (x) { return x[0] === S.filter; });
      var all = items.filter(function (x) {
        return (v ? v[3](x) : x.pubkey === S.filter) && (!S.q || (x.content || '').toLowerCase().indexOf(S.q) >= 0 || prof(x.pubkey).name.toLowerCase().indexOf(S.q) >= 0);
      });
      if (S.filter === 'talk') all.sort(function (a, b) { return b.replies - a.replies; });
      title.textContent = v ? v[1] : prof(S.filter).name; total.textContent = String(all.length);
      nav.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.f === S.filter ? 'true' : 'false'); });
      said.textContent = S.q ? all.length + ' matching \u201C' + S.q + '\u201D' : ''; said.hidden = !S.q;
      clear(list); list.scrollTop = 0; add(list, all.map(row));
      if (!all.length) add(list, h('div', { class: 'empty' }, S.q || S.filter !== 'all' ? 'Nothing loaded matches that.' : 'No original posts yet. Your node checks for new ones every few minutes.'));
      return all;
    }
    // Up and down walk the list; the post opens once you stop on it.
    list.addEventListener('keydown', function (e) {
      var r = e.target.closest('.cr'), to = r && { ArrowDown: r.nextElementSibling, ArrowUp: r.previousElementSibling, Home: list.firstElementChild, End: list.lastElementChild }[e.key];
      if (!r || !/^(Arrow(Up|Down)|Home|End)$/.test(e.key)) return;
      e.preventDefault(); if (!to) return;
      to.focus(); clearTimeout(timer);
      if (wide()) timer = setTimeout(function () { if (to.isConnected && document.activeElement === to) to.click(); }, 160);
    });
    function wide() { return window.matchMedia('(min-width:861px)').matches; }
    V.panel = h('aside', { class: 'glass panel dp', 'aria-label': 'Post' });
    V.panel._head = head; V.panel._post = post;
    var el = lay(h('section', { class: 'glass cp', 'aria-label': 'Posts' }, h('div', { class: 'ch' }, title, total, signalPill()), said, list), V.panel, 'csplit');
    el.classList.add('cl'); V.pg.classList.add('cpg'); V.pg.appendChild(h('div', { class: 'c3' }, nav, el));
    var all = draw(); V.find = draw;
    if (!S.sel && all.length && wide()) select(all[0]); else renderPanel();
  }
  return { circlePage: circlePage };
});
