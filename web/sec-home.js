/* Hibiki napplet part (ADR-0006): Listen's Home, which keeps itself up to date (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('home', function (K) {
  'use strict';
  const { S, add, ago, avatar, btn, clear, fmt, h, icon, prof, tell, who } = K;
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.lay.cl.hm{--pw:336px}.hm>.split{display:none}.hp{padding:2px 20px 22px}.hs{display:flex;align-items:baseline;gap:4px 10px;margin:20px 0 10px;flex-wrap:wrap}.hs h3{margin:0;font-size:18px;font-weight:650}.hs .lk{margin-left:auto;border:0;background:none;padding:4px 0;color:var(--a);font-weight:600}.hs .lk:hover{text-decoration:underline}
.lv{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.lv i{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 4px color-mix(in srgb,var(--ok) 22%,transparent)}.pc .ch .lv{margin-left:6px}
.ld h2 button,.jr b button{all:unset;cursor:pointer}.ld{display:flex;gap:20px}.ld>.art{width:212px;height:212px;border-radius:16px;cursor:pointer}.ld>div{flex:1;min-width:0;display:flex;flex-direction:column}.ld h2{margin:6px 0;font-size:23px;line-height:1.25;font-weight:650;overflow-wrap:anywhere}:is(.ld h2,.jr b) button:hover{color:var(--a)}:is(.ld h2,.jr b) button:focus-visible{outline:2px solid var(--a);outline-offset:2px}
:is(.ld h2,.jr b) button,.ld p,.hv q,.ci q{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.ld p{margin:0;font-size:14px;line-height:1.5;color:var(--tx2)}.ld .ea{padding:14px 0 0;margin-top:auto}
.g2,.cc{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 18px}.ld+.g2{margin-top:14px}.jr{display:grid;grid-template-columns:60px minmax(0,1fr) auto;gap:12px;align-items:center;padding:7px 0}.jr .art{width:60px;height:60px}.jr b{font-size:14px;line-height:1.3;font-weight:600;overflow-wrap:anywhere}.jr .m{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}.hm .btn.p>.ic{fill:currentColor}
.g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.co,.ci{border:1px solid var(--bd);border-radius:14px;padding:4px 10px}.co .jr,.uq .jr{grid-template-columns:48px minmax(0,1fr) auto}.co .art,.uq .art{width:48px;height:48px}.hm .co b button{-webkit-line-clamp:1}.co .pr{width:100%;height:4px}
.cc{gap:12px}.ci{display:flex;flex-direction:column;padding:6px 12px 10px}.ci q,.hv q{color:var(--tx2);font-size:13px;line-height:1.4;overflow-wrap:anywhere}.ci q{margin:0 0 10px}.cs{display:flex;gap:16px;align-items:center;font-size:13px;color:var(--tx2);border-top:1px solid var(--bd2);padding-top:10px;margin-top:auto}.cs>span{display:inline-flex;gap:5px;align-items:center;font-variant-numeric:tabular-nums;white-space:nowrap}.cs .ic{width:15px;height:15px}.cs .z,.hv .z{color:var(--zap);font-weight:600}.cs .fc{margin-left:auto;gap:0}.fc .av{width:24px;height:24px;font-size:13px;margin-left:-6px;border:2px solid var(--pop)}.up{animation:hup 1.6s ease-out}@keyframes hup{0%{color:var(--a);transform:scale(1.25)}}
.g5{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}.hnt{position:relative;min-width:0}.hnt .art{width:100%;height:auto;aspect-ratio:1;border-radius:14px}.hnt b,.hnt .m{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hnt b{font-size:14px;font-weight:600;margin-top:7px}.hnt button{position:absolute;right:8px;top:8px;width:36px;height:36px;border-radius:50%;border:0;background:var(--a);color:var(--on);display:grid;place-items:center;padding:0}
.hm .dp .ch{flex-shrink:0;padding-right:16px}.hm .dp .ch .lv{margin-left:auto}.hv{padding:0 16px;flex:1 1 auto;min-height:0;overflow:auto;border-bottom:1px solid var(--bd2)}.hv>div{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:10px;padding:11px 0;font-size:14px;line-height:1.4}.hv>div+div{border-top:1px solid var(--bd2)}.hv .av,.hv .art{width:34px;height:34px;border-radius:50%}.hv .art{border-radius:8px}.hv .who{max-width:130px}.hv .lk{all:unset;cursor:pointer;font-weight:600;overflow-wrap:anywhere}.hv .lk:hover{color:var(--a)}.hv q{margin-top:3px}.uq{padding:2px 16px;flex:0 0 auto;max-height:42%;overflow:auto}.uq p{margin:14px 0}.uf{padding:12px 16px;border-top:1px solid var(--bd2)}.uf .btn{width:100%;justify-content:center}
.hm .eh{padding:16px 16px 0;gap:12px}.hm .eh .art{width:84px;height:84px}.hm .eh h2{font-size:17px}.hm .eh .dx{display:inline-flex;flex-shrink:0;align-self:flex-start;width:40px;height:40px;min-height:0;padding:0}.hm .ea:not(.ld *){padding:14px 16px 0}.hm .tb{padding:10px 8px 0}.hm .tb button{padding:0 10px}.hm .sh{margin:12px 16px 16px}
@container(max-width:640px){.g2,.cc{grid-template-columns:minmax(0,1fr)}.g3{grid-template-columns:minmax(0,1fr)}.ld>.art{width:120px;height:120px}.ld h2{font-size:18px}.g5{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(prefers-reduced-motion:reduce){.up{animation:none}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  function open(P, list, side, sub, tools, o) {
    var F = null, C = null, known = {}, cards = {}, beats = 0, gone = false, all = false;
    var box = h('div', { class: 'hp' }, h('p', { class: 'm' }, 'Gathering\u2026')), talk = h('div'), mark = h('span', {});
    list.appendChild(box); add(sub, h('span', { class: 'lv' }, h('i'), mark));

    function head(t, note, link, fn) { return h('div', { class: 'hs' }, h('h3', {}, t), note ? h('span', { class: 'm' }, note) : null, link ? btn(link, { class: 'lk' }, fn) : null); }
    function play(e) { return btn(icon('play'), { class: 'pl', 'data-play': e.id, 'aria-label': 'Play' }, function () { P.play(e.id); }); }
    function row(e, note, more, on) { return h('div', { class: 'jr' }, P.art(e.big || e.art), h('div', {}, h('b', {}, btn(e.title, { title: e.title }, on || function () { o.pick(e); })), h('span', { class: 'm' }, note), more || null), on ? null : play(e)); }
    function left(e) { return Math.max(0, e.dur - e.pos); }

    function draw() {
      var L = F.just[0], y = list.scrollTop; clear(box);
      known = {}; F.ids.forEach(function (i) { known[i] = 1; }); news(0);
      if (L) {
        var q = P.inQ(L.id), pic = P.art(L.big); pic.addEventListener('click', function () { o.pick(L); });
        add(box, [head('Just out', 'One per show, newest first', 'See all', function () { o.go('new'); }),
          h('div', { class: 'ld' }, pic, h('div', {}, h('span', { class: 'm' }, [L.by, ago(L.date), L.dur ? P.len(L.dur) : '', L.more ? L.more + ' more' : ''].filter(Boolean).join(' \u00B7 ')), h('h2', {}, btn(L.title, { title: L.title }, function () { o.pick(L); })), h('p', {}, L.about),
            h('div', { class: 'ea' }, btn([icon('play'), 'Play'], { class: 'btn p', 'data-play': L.id }, function () { P.play(L.id); }), btn([icon('next'), 'Play next'], { class: 'btn' }, function () { P.next(L); }), btn([icon(q ? 'check' : 'queue'), q ? 'In queue' : 'Add to queue'], { class: 'btn', disabled: q }, function (ev) { P.later(L); ev.currentTarget.disabled = true; ev.currentTarget.lastChild.data = 'In queue'; })))),
          h('div', { class: 'g2' }, F.just.slice(1).map(function (e) { return row(e, [e.by, ago(e.date), e.more ? e.more + ' more' : ''].filter(Boolean).join(' \u00B7 ')); }))]);
      } else add(box, [head('Just out'), h('p', { class: 'm' }, P.home.reading ? 'Getting the latest episodes\u2026' : 'You are up to date. New episodes land here by themselves.')]);
      if (F.on.length) add(box, [head('Carry on', '', F.on.length > 2 ? 'See all' : null, function () { o.go('on'); }), h('div', { class: 'g3' }, F.on.map(function (e) { return h('div', { class: 'co' }, row(e, e.dur ? P.len(left(e)) + ' left' : e.by, h('div', { class: 'pr' }, h('i', { style: 'width:' + (e.dur ? Math.min(100, e.pos / e.dur * 100) : 0) + '%' })))); }))]);
      add(box, talk);
      if (F.daily.length) add(box, [head('Something new today', 'Shows you don\u2019t follow, changed every day', 'Discover', function () { o.go('discover'); }), h('div', { class: 'g5' }, F.daily.map(function (s) {
        return h('div', { class: 'hnt', title: s.title }, P.art(s.art), btn(icon('plus'), { 'aria-label': 'Follow ' + s.title, title: 'Add to your shows' }, function (ev) { ev.currentTarget.disabled = true; P.act('follow', { url: s.url, id: s.id, on: true }, 'Following ' + s.title); }), h('b', {}, s.title), h('span', { class: 'm' }, s.topic)); }))]);
      P.sync(); list.scrollTop = y; aside(); clockText();
    }
    function clockText() { var m = F && F.at ? Math.floor((Date.now() / 1000 - F.at) / 60) : -1; mark.textContent = m < 0 ? 'Live' : 'Live \u00B7 checked ' + (m < 1 ? 'just now' : m < 60 ? m + ' min ago' : ago(F.at) + ' ago'); }
    // New episodes wait behind this button, so the page never moves while you read it.
    function news(n) { clear(tools); if (n) add(tools, btn([icon('up'), n + (n === 1 ? ' new episode' : ' new episodes')], { class: 'btn p sm' }, function () { list.scrollTop = 0; o.again(); })); }

    // The circle's episodes stay where they are; only their numbers change.
    var STATS = [['replies', 'reply', 'Replies'], ['likes', 'heart', 'Likes'], ['reposts', 'repost', 'Reposts'], ['sats', 'bolt', 'Sats boosted and zapped, as their apps report it']];
    function stats(x) {
      var c = cards[x.key];
      STATS.forEach(function (s, i) { var t = s[0] === 'sats' ? x.sats.toLocaleString() + ' sats' : fmt(x[s[0]]), b = c.n[i]; if (b.textContent === t) return; if (b.textContent) { b.classList.remove('up'); void b.offsetWidth; b.classList.add('up'); } b.textContent = t; });
    }
    function circle() {
      var l = C.top.slice(0, all ? 6 : 2);
      if (!l.length) return;
      if (talk.firstChild) return C.top.forEach(function (x) { if (cards[x.key]) stats(x); });
      add(talk, [head('Your circle is talking about', 'This week \u00B7 counts update as you watch', C.top.length > l.length ? 'Show more' : null, function () { all = true; clear(talk); circle(); }), h('div', { class: 'cc' }, l.map(function (x) {
        var e = x.ep || x.link, n = STATS.map(function () { return h('span', {}); }); cards[x.key] = { n: n };
        return h('div', { class: 'ci' }, row(e, x.ep ? e.by : e.show + ' \u00B7 opens ' + new URL(e.url).hostname, null, x.ep ? null : function () { tell('feed.open', { url: e.url }); }), x.text ? h('q', {}, x.text) : null,
          h('div', { class: 'cs' }, STATS.map(function (s, i) { return h('span', { title: s[2], class: s[0] === 'sats' ? 'z' : null }, icon(s[1]), n[i]); }), h('span', { class: 'fc' }, x.by.slice(0, 3).map(function (p) { var a = avatar(p, 'sm'); a.title = prof(p).name; return a; }))));
      }))]);
      l.forEach(stats); P.sync();
    }

    function aside() {
      if (o.held()) return;
      var Q = P.home.queue, L = (C ? C.live : []).concat(F ? F.just.map(function (e) { return { at: e.date, e: e }; }) : []).sort(function (a, b) { return b.at - a.at; }).slice(0, 14), was = side.querySelector('.hv'), y = was ? was.scrollTop : 0, hv;
      add(clear(side), [h('div', { class: 'ch' }, h('h2', {}, 'Happening now'), h('span', { class: 'm lv' }, h('i'), 'Live')),
        hv = h('div', { class: 'hv' }, L.map(function (x) {
          if (x.e) return h('div', {}, P.art(x.e.art), h('div', {}, 'New episode of ', btn(x.e.by, { class: 'lk' }, function () { o.pick(x.e); })), h('span', { class: 'm' }, ago(x.at)));
          return h('div', {}, avatar(x.pk, 'sm'), h('div', {}, who(x.pk), x.how === 'boost' ? [' boosted ', h('span', { class: 'z', title: 'What their app says they sent' }, x.sats.toLocaleString() + ' sats'), ' to '] : x.how === 'comment' ? ' commented on ' : ' shared ', btn(x.show, { class: 'lk' }, function () { if (x.ep) o.pick({ id: x.ep }); else tell('feed.open', { url: x.url }); }), x.text ? h('q', {}, x.text) : null), h('span', { class: 'm' }, ago(x.at)));
        })),
        h('div', { class: 'ch' }, h('h2', {}, 'Up next'), Q.length ? h('span', { class: 'm' }, Q.length + (Q.length === 1 ? ' episode' : ' episodes') + ' \u00B7 ' + P.len(Q.reduce(function (a, e) { return a + left(e); }, 0))) : null),
        h('div', { class: 'uq' }, Q.length ? Q.slice(0, 8).map(function (e) { return row(e, [e.by, e.dur ? P.len(left(e)) : ''].filter(Boolean).join(' \u00B7 ')); }) : h('p', { class: 'm' }, 'Nothing is waiting. Use Play next or Add to queue on any episode.')),
        Q.length ? h('div', { class: 'uf' }, btn([icon('play'), 'Play the queue'], { class: 'btn p' }, function () { P.play(Q[0].id); })) : null]);
      hv.scrollTop = y; P.sync();
    }

    function front(fresh) { return P.get('front').then(function (r) { if (gone) return; if (fresh || !F) { F = r; draw(); } else { F.at = r.at; news(r.ids.filter(function (i) { return !known[i]; }).length); clockText(); } }, function (e) { if (!F) clear(box).appendChild(h('p', { class: 'm' }, e.message)); }); }
    function people() { return P.get('circle').then(function (r) { if (gone) return; Object.assign(S.profiles, r.profiles); C = r; circle(); aside(); }, function () {}); }
    // While you look: counts every 30 seconds, episodes every minute. Nothing while the tab is hidden.
    function beat() { if (gone || !box.isConnected) return stop(); if (document.hidden) return; people(); if (beats++ % 2) front(); else clockText(); }
    function seen() { if (!document.hidden) { beats = 1; beat(); } }
    function stop() { gone = true; clearInterval(timer); document.removeEventListener('visibilitychange', seen); }
    var timer = setInterval(beat, 30000);
    document.addEventListener('visibilitychange', seen);
    front(true); people();
    return function (op) { if (op === 'ch' || op === 'rate') return; aside(); if (!op || /^(follow|played|opml)$/.test(op)) front(true); };
  }
  return { open: open };
});
