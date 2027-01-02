/* Hibiki napplet part (ADR-0006): Watch, video podcasts first when one is playing (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('watch', function (K) {
  'use strict';
  const { S, V, add, ago, btn, h, like, linkCard, liveCard, need, ranked, sec, sharedLine, videoCard } = K;
  function watch(d) {
    var top = h('div'), pg = V.pg; pg.appendChild(top);
    need('pod').then(function (P) { return P.ready.then(function () { if (S.section === 'watch' && top.isConnected) shows(P, top); }); }).catch(function () {});
    if (d.live.length) { V.pg.appendChild(sec('Live now')); V.pg.appendChild(h('div', { class: 'grid sm' }, d.live.map(liveCard))); }
    V.pg.appendChild(sec('Your circle', 'Videos from this week \u00B7 played through your node'));
    var items = ranked(d.items);
    V.pg.appendChild(items.length ? h('div', { class: 'grid sm' }, items.map(videoCard)) : h('div', { class: 'glass empty' }, 'No videos from your circle this week.'));
    // Video links (YouTube and the like) shared in the circle; they open on the original site.
    if ((d.shared || []).length) { V.pg.appendChild(sec('Shared videos', 'Links your circle is sharing \u00B7 open on the original site')); V.pg.appendChild(h('div', { class: 'grid sm' }, d.shared.map(function (c) { return h('div', { class: 'glass card' }, linkCard({ url: c.url, sig: c.sig }), h('div', { class: 'row' }, sharedLine(c), h('span', { class: 'cacts end' }, K.shareActs(K.story(c))))); }))); }
  }
  function shows(P, top) {
    var e = P.ep;
    if (e && P.mode === 'v') {
      add(top, h('div', { class: 'w2' }, h('div', { style: 'min-width:0' }, h('div', { class: 'stg' }), h('div', { class: 'wt' }, P.art(e.art), h('div', {}, h('h2', {}, e.title), h('span', { class: 'm' }, [e.by, ago(e.date), P.len(e.dur)].join(' \u00B7 '))), P.favBtn(e), P.talk.pay(e), P.follow(e.s))),
        h('aside', { class: 'glass panel dp open', 'aria-label': 'About this episode' }, P.tabs(e))));
      P.place();
    }
    P.get('vid').then(function (r) {
      var l = r.eps.filter(function (x) { return P.canSee(x) && !(e && P.mode === 'v' && x.id === e.id); });
      if (!top.isConnected) return;
      // Videos a show only puts on YouTube: pictures come through the node, a press opens YouTube.
      function yt() { if (r.yt.length) add(top, [sec('Your shows on YouTube', 'Open on YouTube'), h('div', { class: 'grid sm' }, r.yt.slice(0, 8).map(function (x) { return btn([P.art(x.art), h('b', {}, x.title), h('span', { class: 'm' }, x.by + ' \u00B7 ' + ago(x.date))], { class: 'glass vcd', title: x.title + ' (opens on YouTube)' }, function () { K.tell('feed.open', { url: x.url }); }); }))]); }
      if (!l.length && r.yt.length) return yt();
      if (!l.length) return add(top, h('div', { class: 'glass empty' }, h('p', {}, 'Follow a show with video and its episodes play here.'), btn('Find video shows', { class: 'btn p' }, function () { S.pod = { k: 'discover', vid: true }; K.go('listen'); })));
      add(top, [sec('Your shows', 'Video episodes \u00B7 played through your node at 720p'), h('div', { class: 'grid sm' }, l.slice(0, 12).map(function (x) {
        return btn([P.art(x.big || x.art), h('b', {}, x.title), h('span', { class: 'm' }, [x.by, ago(x.date), P.len(x.dur)].join(' \u00B7 '))], { class: 'glass vcd', title: x.title }, function () { P.play(x.id, 'v').then(function () { K.render(); window.scrollTo(0, 0); }); });
      }))]); yt();
    });
    P.draw = null;
  }
  return { watch: watch };
});
