/* Hibiki napplet part (ADR-0006). GPL-3.0-or-later. */
HibikiNap.def('person', function (K) {
  'use strict';
  var zapSheet = K.zapSheet, S = K.S, act = K.act, add = K.add, avatar = K.avatar, btn = K.btn, clear = K.clear, copy = K.copy, fmt = K.fmt, go = K.go, h = K.h, icon = K.icon, lay = K.lay, noteCard = K.noteCard, prof = K.prof, renderPanel = K.renderPanel, richText = K.richText, rpc = K.rpc, toast = K.toast, V = K.V;
  function tagEl(t, c) { return h('span', { class: 'tag' + (c ? ' ' + c : '') }, t); }
  function idLine(p) { return [p.nip05 ? p.nip05.replace(/^_@/, '') : '', p.lud16 !== p.nip05 ? p.lud16 : ''].filter(Boolean).join(' \u00B7 '); }
  function relTags(rel) { return h('div', { class: 'tags' }, rel.owner ? tagEl('You', 'f') : rel.follow ? tagEl('In your circle', 'f') : rel.hop2 ? tagEl('Followed by ' + rel.hop2 + ' in your circle') : tagEl('Outside your circle'), rel.muted ? tagEl('Muted', 'warn') : null); }
  function acts(p, rel) {
    return h('div', { class: 'acts' }, p.zap && !rel.owner ? act([icon('bolt'), ' Zap'], { class: 'zb' }, function () { zapSheet({ pubkey: S.person }); }) : null,
      act([icon('share'), ' Copy link'], {}, function () { copy(p.url, 'Link copied'); }),
      act('Copy npub', {}, function () { copy(p.npub, 'npub copied'); }));
  }
  function site(p) { return p.site ? btn(p.site.replace(/^https:\/\/(www\.)?|\/$/g, '').slice(0, 60), { class: 'lk', title: p.site }, function () { K.tell('feed.open', { url: p.site }); }) : null; }

  // The full profile, in the right-hand column (a full page on phones).
  function details(d, close) {
    var p = d.profile, m = d.more || {}, n = {}, pics = [];
    d.items.forEach(function (it) {
      (it.t || []).forEach(function (t) { n[t] = (n[t] || 0) + 1; });
      if (!it.cw) it.media.forEach(function (x) { if (x.type === 'image' && x.src) pics.push([it, x, it.media.filter(function (y) { return y.type === 'image'; }).indexOf(x)]); });
    });
    var tops = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; }).slice(0, 8);
    var week = Date.now() / 1000 - 7 * 86400, recent = d.items.filter(function (x) { return x.created_at > week; }).length;
    function part(t, c) { return c ? [h('div', { class: 'h6' }, t), c] : null; }
    function stat(v, t) { return h('div', {}, h('b', {}, v), h('span', { class: 'm' }, t)); }
    return h('div', { class: 'pb pdet' },
      h('div', { class: 'pban' + (p.banner ? '' : ' none') }, p.banner ? h('img', { src: p.banner, alt: '' }) : null, btn('\u2715', { class: 'btn sm px', 'aria-label': 'Close profile' }, close)),
      avatar(S.person, 'xl', p.big), h('div', {}, h('h2', {}, p.name), h('div', { class: 'm' }, idLine(p)), relTags(d.rel)),
      p.about ? h('div', { class: 'txt' }, richText(p.about, true)) : null, site(p), acts(p, d.rel),
      h('div', { class: 'pst' }, m.follows == null ? null : stat(fmt(m.follows), 'follows'), stat(fmt(m.known || 0), 'in your circle follow them'), stat(recent + (d.items.length === recent && recent >= 40 ? '+' : ''), 'posts this week')),
      part('Followed by', (m.knownPks || []).length ? h('div', { class: 'pkn' }, m.knownPks.map(function (k) { return h('span', { title: prof(k).name }, avatar(k)); }), m.known > m.knownPks.length ? h('span', { class: 'm' }, '+' + fmt(m.known - m.knownPks.length)) : null) : null),
      part('Recent photos', pics.length ? h('div', { class: 'pph' }, pics.slice(0, 9).map(function (x) { return btn(h('img', { src: x[1].src, alt: x[1].alt || 'Photo', loading: 'lazy' }), { 'aria-label': 'Open photo' }, function () { K.select(x[0], 'media', x[2]); }); })) : null),
      part('Talks about', tops.length ? h('div', { class: 'tags' }, tops.map(function (t) { return tagEl('#' + t); })) : null),
      part('Posts to', (m.relays || []).length ? h('div', { class: 'm' }, m.relays.map(function (r) { return r.replace(/^wss:\/\//, ''); }).join(' \u00B7 ')) : null));
  }

  function personPage() {
    var pk = S.person, shown = -1, last = null;
    var head = h('div', { class: 'glass phead' }, h('p', { class: 'm' }, 'Opening ' + prof(pk).name + '\u2026'));
    var posts = h('div', { class: 'feed' });
    var feed = h('div', { class: 'feed' }, head, posts);
    var panel = V.panel = h('aside', { class: 'glass panel', 'aria-label': 'Details' });
    panel._empty = function () { return last ? details(last, function () { panel.classList.remove('open'); }) : h('p', { class: 'pempty' }, 'Opening the profile\u2026'); };
    V.pg.appendChild(lay(feed, panel));
    renderPanel();
    // Anywhere on the card shows the full profile: beside the posts, or over them on a phone.
    head.addEventListener('click', function (e) {
      if (!last || e.target.closest('button')) return;
      K.closePanel(); panel.classList.add('open'); panel.firstChild.scrollTop = 0;
    });
    function draw(d, final) {
      Object.assign(S.profiles, d.profiles || {}); Object.assign(S.quoted, d.quoted || {});
      var p = d.profile, up = panel.classList.contains('open');
      last = d;
      S.profiles[pk] = Object.assign({}, S.profiles[pk] || {}, p);
      clear(head); head.classList.add('pick');
      add(head, [btn('\u2039 Back', { class: 'more' }, function () { go(S.prev && S.prev !== 'person' ? S.prev : 'circle'); }),
        h('div', { class: 'ph' }, avatar(pk, 'xl', p.big), h('div', { style: 'min-width:0' }, h('h2', {}, p.name), h('div', { class: 'm' }, idLine(p)), relTags(d.rel))),
        p.about ? h('div', { class: 'txt pcl' }, richText(p.about, true)) : null, site(p), acts(p, d.rel),
        btn('Full profile', { class: 'more pmore' }, function () { K.closePanel(); panel.classList.add('open'); })]);
      if (!S.sel) { renderPanel(); if (up) panel.classList.add('open'); }
      if (d.items.length === shown && !final) return;
      shown = d.items.length;
      clear(posts);
      d.items.sort(function (a, b) { return b.created_at - a.created_at; }).forEach(function (it) { posts.appendChild(noteCard(it, { peek: false })); });
      if (!d.items.length) posts.appendChild(h('div', { class: 'glass empty' }, final ? 'No recent posts from ' + p.name + '.' : 'Looking for recent posts\u2026'));
    }
    rpc('feed.author', { pk: pk }).then(function (d) {
      if (S.section !== 'person' || S.person !== pk) return;
      draw(d, false);
      return rpc('feed.author', { pk: pk, live: true }).then(function (d2) { if (S.section === 'person' && S.person === pk) { shown = -1; draw(d2, true); } });
    }).catch(function (e) { clear(head); head.appendChild(h('p', { class: 'm' }, 'Could not open this profile: ' + e.message)); });
  }
  return { personPage: personPage };
});
