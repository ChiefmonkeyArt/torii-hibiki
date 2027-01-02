/* Hibiki napplet part (ADR-0006): Today, which finds the big story and keeps itself up to date (ADR-0029). GPL-3.0-or-later. */
HibikiNap.def('today', function (K) {
  'use strict';
  const { S, V, add, ago, avatar, btn, clear, fmt, go, h, icon, lay, like, load, mine, need, openModal, prof, quiet, richText, rpc, storyPrefs, who, zapSheet } = K;
  var sheet = new CSSStyleSheet(), lively = need('lively'), base = {}, opened = {};
  sheet.replaceSync(`
.td .ch .p{margin-left:auto}.tby{display:flex;align-items:center;gap:9px;font-size:14px;min-width:0}.tby .who{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.tby .m{flex:none}.tby .av{width:28px;height:28px;font-size:13px}
.td .go{all:unset;cursor:pointer;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.td .go:hover{color:var(--a)}.td button:focus-visible{outline:2px solid var(--a);outline-offset:2px}.tp{all:unset;cursor:pointer;display:block;flex:none;border-radius:12px;overflow:hidden;background:var(--chip);border:1px solid var(--bd)}.tp img{width:100%;height:100%;object-fit:cover;object-position:50% 20%;display:block}
.tbs{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);border:1px solid var(--bd);border-radius:16px}.tbs>div{padding:18px 20px;display:flex;flex-direction:column;min-width:0}.tbs>div+div{border-left:1px solid var(--bd2);padding:6px 18px}
.tld{display:flex;gap:16px;align-items:center}.tld>div{min-width:0}.tld>.av{width:84px;height:84px;border-radius:18px;font-size:30px;flex:none}.tld h2{margin:4px 0 0;font-size:25px;line-height:1.25;font-weight:650}
.tth{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:16px 0}.tth>div,.tg4>div{min-width:0}.tth .tp{aspect-ratio:4/3}.tth .go{-webkit-line-clamp:2;font-size:13px;line-height:1.35;font-weight:600;margin-top:7px}.td :is(.tth,.tg4) .m{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
.tup{border-radius:12px;background:color-mix(in srgb,var(--a) 9%,transparent);padding:12px 14px;font-size:14px;line-height:1.45;margin-bottom:14px}.tup b{color:var(--a);display:block;font-size:13px;margin-bottom:3px}.tld+.tup,.tld+.cs{margin-top:16px}
.tvo{padding:11px 0}.tvo+.tvo{border-top:1px solid var(--bd2)}.tvo .av{width:40px;height:40px}.tvo .go{margin:2px 0 0 49px;font-size:14px;line-height:1.4;-webkit-line-clamp:2}.tal{all:unset;cursor:pointer;color:var(--a);font-weight:600;padding:10px 0 12px;margin-top:auto}.tal:hover{text-decoration:underline}
.td .ci{padding:14px}.tpp{display:flex;gap:14px;margin-bottom:12px}.tpp>div{flex:1;min-width:0}.tpp .go{margin-top:9px;font-size:14px;line-height:1.45}.tpp .tp{width:148px;height:124px}.td .g3 .tpp{margin:0}.g3 .tpp .tp{width:84px;height:84px}.g3 .tpp .go{margin-top:6px}.tls{margin-top:12px}
.cs>button{all:unset;cursor:pointer;display:inline-flex;gap:5px;align-items:center;font-variant-numeric:tabular-nums;white-space:nowrap;min-height:24px}.cs>button:hover{color:var(--a)}.cs>[aria-pressed=true]{color:var(--a)}.cs>[aria-pressed=true]:not(.z) .ic{stroke-width:2.6}
.tg4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.tg4 .tp{width:100%;aspect-ratio:16/10;margin-bottom:8px}.tg4 b{font-size:13px;color:var(--a)}.tg4 .go{-webkit-line-clamp:2;font-size:14px;line-height:1.35;font-weight:600;margin-top:2px}
.trt{text-align:right}.trt .tp{width:44px;height:44px;border-radius:9px;margin:5px 0 0 auto}.hv .hot{background:color-mix(in srgb,var(--a) 9%,transparent);margin:0 -16px;padding:11px 16px}.td q:before,.td q:after{content:none}
@container(max-width:820px){.tbs{grid-template-columns:minmax(0,1fr)}.tbs>div+div{border-left:0;border-top:1px solid var(--bd2)}.tg4{grid-template-columns:repeat(2,minmax(0,1fr))}.g3 .tpp{flex-direction:column-reverse}.tpp .tp{width:104px;height:104px}}
@container(max-width:640px){.g3 .tpp{flex-direction:row}.tld>.av{width:60px;height:60px}.tld h2{font-size:20px}.tth{gap:8px}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  // The words of a post in one line, with names where it mentions people.
  function words(x) { return x.cw ? 'Content warning: ' + x.cw : h('div', {}, richText(String(x.title || x.content || '').replace(/https?:\/\/\S+/g, ''), true, x.emoji)).textContent.replace(/\s+/g, ' ').trim(); }
  function first(t) { var m = /^.{20,}?[.!?](?=\s)/.exec(t); return (m ? m[0] : t).slice(0, 180).replace(/\.$/, ''); }
  function open(x) { opened[x.id] = 1; if (x.f) openModal(x); else rpc('feed.note', { id: x.id }).then(function (r) { Object.assign(S.profiles, r.profiles); Object.assign(S.quoted, r.quoted); openModal(r.item); }).catch(quiet); }
  function link(x, t) { return btn(t || 'Open the post', { class: 'go' }, function () { open(x); }); }
  function pic(src, fn, label) { return src ? btn(h('img', { src: src, alt: '', loading: 'lazy' }), { class: 'tp', 'aria-label': label || 'Open the post' }, fn) : null; }
  function by(x) { return h('div', { class: 'tby' }, avatar(x.pubkey, 'sm'), who(x.pubkey), h('span', { class: 'm' }, ago(x.created_at))); }

  function today(d) { return lively.then(function (L) { if (S.section === 'today' && S.data.today === d) page(d, L); }); }
  function page(d, L) {
    var n = d.n, bars = {}, known = null, at = 0, busy = false, s = d.story, local = {};
    var box = h('div', { class: 'hp' }), mark = h('span', {}), tools = h('span', { class: 'p' }), side = h('div', { class: 'hv' }), list = h('div', { class: 'cls' }, box);
    (s ? s.posts : []).concat(d.rising, d.missed).forEach(function (x) { local[x.id] = x; });

    // Replies, likes, reposts and sats. Your own press counts at once, and is not counted again when the node sees it.
    function bar(it) {
      var v = ['reply', 'heart', 'repost', 'bolt'].map(function () { return h('span', {}); }), el, b;
      function one(i, label, fn) { return btn([icon(['reply', 'heart', 'repost', 'bolt'][i]), v[i]], { 'aria-label': label, title: label, class: i === 3 ? 'z' : null }, fn); }
      function draw() {
        var c = n[it.id] || [it.replies, 0, 0, 0], o = base[it.id] || (base[it.id] = []), on = [0, S.liked[it.id] ? 1 : 0, S.reposted[it.id] ? 1 : 0, S.zapped[it.id] || 0];
        on.forEach(function (x, i) { if (!x) o[i] = c[i]; var t = x ? Math.max(c[i], o[i] + x) : c[i]; L.put(v[i], i === 3 ? (t ? fmt(t) + ' sats' : 'Zap') : fmt(t)); });
        b[1].setAttribute('aria-pressed', String(mine(it, 'l'))); b[2].setAttribute('aria-pressed', String(mine(it, 'r')));
      }
      b = [one(0, 'Replies', function () { open(it); }), one(1, 'Like', function () { if (!mine(it, 'l')) like(it, draw); }), one(2, 'Repost', function () { if (!mine(it, 'r')) need('share').then(function (m) { m.repost(it, draw); }, quiet); }),
        prof(it.pubkey).zap || (n[it.id] || [])[3] ? one(3, 'Zap', function () { if (S.wallet && S.wallet.connected) K.oneTap(it, draw); else zapSheet(it); }) : null];
      el = h('div', { class: 'cs' }, b, h('span', { class: 'fc' }, (it.via || []).slice(0, 3).map(function (p) { var a = avatar(p.pk, 'sm'); a.title = prof(p.pk).name + ' ' + p.how + ' this'; return a; })));
      draw(); (bars[it.id] = bars[it.id] || []).push(draw);
      return el;
    }
    function card(x, small) { return h('div', { class: 'ci' }, h('div', { class: 'tpp' }, small ? pic(x.pic, function () { open(x); }) : null, h('div', {}, by(x), link(x, words(x).slice(0, 260))), small ? null : pic(x.pic, function () { open(x); })), small ? null : bar(x)); }
    // A few cards, and the rest in the same place on request.
    function some(t, note, l, k, cls, small) {
      if (!l.length) return;
      var g = h('div', { class: cls }, l.slice(0, k).map(function (x) { return card(x, small); })), hd = L.head(t, note, l.length > k ? 'See all' : null, function (e) { e.currentTarget.remove(); add(g, l.slice(k).map(function (x) { return card(x, small); })); });
      add(box, [hd, g]);
    }

    function big() {
      var a = local[s.lead], u = s.latest && local[s.latest], all = h('div', { class: 'cc tls', hidden: true }), t = words(a), name, more, read = 'Read ' + (s.count > s.posts.length ? 'the top ' : 'all ') + s.posts.length + ' posts';
      var voices = s.word ? s.voices.map(function (i) { return local[i]; }) : s.said, rest = s.posts.slice().sort(function (x, y) { return y.created_at - x.created_at; });
      for (var i = 0; s.word && !name && i < rest.length; i++) name = rest[i].content.match(new RegExp('\\b' + s.word + '\\b', 'i'));
      if (rest.length > 1) more = btn(read, { class: 'tal', 'aria-expanded': 'false' }, function () {
        if (!all.firstChild) add(all, rest.map(function (x) { return card(x); }));
        all.hidden = !all.hidden; more.setAttribute('aria-expanded', String(!all.hidden)); more.textContent = all.hidden ? read : 'Show fewer';
        if (!all.hidden) all.scrollIntoView({ block: 'start' });
      });
      else if (voices.length) more = btn('Read the replies', { class: 'tal' }, function () { open(a); });
      add(box, [s.word ? L.head('The big story in your circle', s.people + ' people \u00B7 ' + s.count + ' posts about ' + (name ? name[0].charAt(0).toUpperCase() + name[0].slice(1) : s.word) + ' since yesterday') : L.head('Most talked about in your circle', 'Since yesterday'),
        h('div', { class: 'tbs', style: voices.length ? null : 'grid-template-columns:1fr' }, h('div', {}, h('div', { class: 'tld' }, avatar(a.pubkey, 'sm'), h('div', {}, h('div', { class: 'tby' }, who(a.pubkey), h('span', { class: 'm' }, ago(a.created_at))), h('h2', {}, link(a, first(t))))),
          s.thumbs.length ? h('div', { class: 'tth' }, s.thumbs.map(function (x) { return h('div', {}, pic(x.src, function () { open(local[x.id] || x); }), link(local[x.id] || x, words(x).slice(0, 140)), h('span', { class: 'm' }, prof(x.pubkey).name + ' \u00B7 ' + ago(x.created_at))); })) : null,
          u ? h('div', { class: 'tup' }, h('b', {}, 'Latest \u00B7 ' + ago(u.created_at) + ' ago'), link(u, words(u).replace(/^update:\s*/i, '').slice(0, 300))) : null, bar(a)),
        voices.length ? h('div', {}, voices.map(function (x) { return h('div', { class: 'tvo' }, by(x), link(x, words(x).slice(0, 200))); }), more) : null), all]);
    }

    // The newest pick of every other room. News and Listen answer when they are ready; the page does not wait for them.
    function rooms() {
      var g = h('div', { class: 'tg4' }), slot = ['News', 'Watch', 'Listen', 'Read'].map(function (k) { return h('div', { hidden: true, 'data-k': k }); }), hd = L.head('New in your other rooms', 'The newest pick from each');
      function fill(i, t, from, when, src, fn) { add(clear(slot[i]), [pic(src, fn, t), h('b', {}, slot[i].dataset.k), btn(t, { class: 'go' }, fn), h('span', { class: 'm' }, from + ' \u00B7 ' + ago(when))]); slot[i].hidden = hd.hidden = false; }
      hd.hidden = true; add(g, slot); add(box, [hd, g]);
      var c = storyPrefs(d.news)[0], w = d.watch[0], r = d.read[0];
      function shared() { if (c) fill(0, (c.meta && c.meta.title) || c.title || c.site, c.site, c.created_at, c.meta && c.meta.image, function () { go('news'); }); }
      if (w) fill(1, words(w).slice(0, 140) || 'Video', prof(w.pubkey).name, w.created_at, w.media.map(function (m) { return m.thumb; }).filter(Boolean)[0], function () { open(w); });
      if (r) fill(3, r.title, prof(r.pubkey).name, r.created_at, r.image, function () { open(r); });
      rpc('feed.src', { k: 'front' }).then(function (x) { var l = x.lead; if (l) fill(0, l.t, (x.src[l.s] || {}).n || l.s, l.at, l.i, function () { go('news'); }); else shared(); }, shared);
      rpc('feed.pod', { k: 'front' }).then(function (x) { var e = x.just[0]; if (e) fill(2, e.title, e.by, e.date, e.big || e.art, function () { go('listen'); }); }, function () {});
    }

    function happening(now) {
      var was = known; known = {};
      var y = side.scrollTop, me = S.me && S.me.owner, name = function (pk) { return pk === me ? 'you' : who(pk); };
      add(clear(side), now.length ? now.map(function (x) {
        known[x.id] = 1;
        var on = { id: x.post };
        return h('div', { class: x.to === me ? 'hot' : was && !was[x.id] ? 'up' : null }, avatar(x.pk, 'sm'), h('div', {}, who(x.pk), x.how === 'zap' ? [' zapped ', h('span', { class: 'z' }, x.sats.toLocaleString() + (x.sats === 1 ? ' sat' : ' sats')), ' to '] : ' replied to ', name(x.to), h('q', {}, link(on, words({ content: x.text }) || (x.how === 'zap' ? 'See the post' : 'See the reply')))),
          h('span', { class: 'm trt' }, ago(x.at), pic(x.pic, function () { open(on); })));
      }) : h('p', { class: 'm' }, 'Quiet right now. Replies and zaps from people you follow show up here.'));
      side.scrollTop = y;
    }
    function clock() { var m = at ? Math.floor((Date.now() / 1000 - at) / 60) : -1; mark.textContent = m < 0 ? 'Live' : 'Live \u00B7 checked ' + (m < 1 ? 'just now' : m < 60 ? m + ' min ago' : ago(at) + ' ago'); }
    // New posts wait behind this button, so the page never moves while you read it.
    function fresh(k) { clear(tools); if (k) add(tools, btn([icon('up'), fmt(k) + (k === 1 ? ' new post' : ' new posts')], { class: 'btn p sm' }, function (e) { e.currentTarget.disabled = true; delete S.data.today; load('today').then(function (x) { if (S.section === 'today') { clear(V.pg); page(x, L); } }, quiet); })); }
    function pulse() {
      if (busy) return; busy = true;
      rpc('feed.pulse', { ids: Object.keys(n).join(','), since: d.newest }).then(function (r) {
        busy = false; if (!box.isConnected) return;
        Object.assign(S.profiles, r.profiles); Object.assign(n, r.n); at = r.at;
        Object.keys(bars).forEach(function (i) { bars[i].forEach(function (f) { f(); }); });
        happening(r.now); fresh(r.fresh); clock();
      }, function () { busy = false; clock(); });
    }

    if (s) big();
    some('Rising now', 'Posts from the last few hours, picking up fastest', d.rising, 4, 'cc');
    rooms();
    some('In case you missed it', 'The best from earlier', d.missed.filter(function (x) { return !opened[x.id]; }), 3, 'g3', true);
    if (!s && !d.rising.length && !d.missed.length) add(box, h('div', { class: 'empty' }, 'Your node is still gathering your circle. This fills up within a few minutes.'));
    var el = lay(h('section', { class: 'glass cp td', 'aria-label': 'Today' }, h('div', { class: 'ch' }, h('h2', {}, 'Today'), h('span', { class: 'm lv' }, h('i'), mark), tools), list),
      h('aside', { class: 'glass panel dp td', 'aria-label': 'Happening now' }, h('div', { class: 'ch' }, h('h2', {}, 'Happening now'), h('span', { class: 'm lv' }, h('i'), 'Live')), side), 'csplit');
    el.classList.add('cl', 'hm'); V.pg.classList.add('cpg'); V.pg.appendChild(el);
    clock(); pulse(); L.beat(box, pulse);
  }
  return { today: today };
});
