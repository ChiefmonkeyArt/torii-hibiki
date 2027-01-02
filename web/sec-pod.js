/* Hibiki napplet part (ADR-0006): the podcast player and the pieces Listen and Watch share (ADR-0019). GPL-3.0-or-later. */
HibikiNap.def('pod', function (K) {
  'use strict';
  const { ICONS, PROXY, V, ago, btn, clear, copy, go, h, icon, menu, richText, rpc, toast } = K;
  Object.assign(ICONS, { home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', up: 'M12 19V5M6 11l6-6 6 6', play: 'M8 5l12 7-12 7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z', plus: 'M12 5v14M5 12h14', queue: 'M4 6h12M4 12h12M4 18h7M17 15l4 2.5-4 2.5z', clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z', video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3', fresh: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6', more: 'M5 12h.01M12 12h.01M19 12h.01', next: 'M4 6h9M4 12h9M4 18h16M17 4v9M13.5 9.5L17 13l3.5-3.5', grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', search: 'M16.5 16.5L21 21M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z', stream: 'M3 8c3-3 6 3 9 0s6-3 9 0M3 15c3-3 6 3 9 0s6-3 9 0', check: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18' });
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.ic-play,.ic-pause,.on>.ic-heart{fill:currentColor!important}.ic-play,.ic-pause{stroke:none}.ic-more,.ic-grip{stroke-width:2.8!important}
.pc .ic,.pbar .ic{width:20px;height:20px;flex-shrink:0}.art{border-radius:10px;object-fit:cover;display:block;flex-shrink:0;background:var(--chip)}
.c3.pc{grid-template-columns:232px minmax(0,1fr)}.pc .cv .art{width:30px;height:30px;margin-left:-6px;border-radius:7px}.pc .ch{min-height:56px;padding-right:12px}.pc .ch .btn{margin-left:auto}
.haspod .pg{padding-bottom:116px}.haspod .cpg{padding-bottom:0}.haspod :is(.cp,.dp,.cv){height:calc(100vh - 186px)}
.er{display:grid;grid-template-columns:52px minmax(0,1fr) auto 40px 32px;gap:0 12px;align-items:center;padding:0 8px 0 16px;height:76px;border-bottom:1px solid var(--bd2);cursor:pointer}.er:hover{background:var(--chip)}.er.sel{background:color-mix(in srgb,var(--a) 14%,transparent)}
.er .art{width:52px;height:52px}.er>div{min-width:0}.et{display:block;width:100%;border:0;background:none;padding:0;text-align:left;font-weight:600}.et,.er .m{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.er .m{display:block}.er .t{text-align:right}
.er.fr{grid-template-columns:52px minmax(0,1fr) auto}.er.qrow{grid-template-columns:20px 52px minmax(0,1fr) auto 40px 32px;padding-left:10px}.qrow>.ic{color:var(--tx3);cursor:grab}.er.over{box-shadow:inset 0 2px var(--a)}
.pr{height:3px;border-radius:2px;background:var(--trk);margin:6px 0 0 auto;overflow:hidden;width:72px}.pr i{display:block;height:100%;background:var(--a)}
.pl{width:40px;height:40px;border-radius:50%;border:1px solid var(--bd);background:var(--chip);display:flex;align-items:center;justify-content:center;padding:0}.pl.on{background:var(--a);color:var(--on);border:0}
.mo{border:0;background:none;color:var(--tx2);width:32px;height:44px;padding:0;border-radius:10px;display:flex;align-items:center;justify-content:center}.mo:hover{background:var(--chip)}.ql{padding:12px 18px 8px;margin:0;font-size:13px;font-weight:600;color:var(--tx2)}
.eh{display:flex;gap:20px;padding:20px 24px 0}.eh .art{width:132px;height:132px;border-radius:14px}.eh h2,.wt h2{font-size:21px;line-height:1.25;margin:4px 0 0;font-weight:650;overflow-wrap:anywhere}.eh .dx{display:none}.eh>div{flex:1;min-width:0}
.ea{display:flex;gap:8px;padding:16px 24px 0;flex-wrap:wrap}.ea .btn,.wt .btn{padding:0 15px}.btn.sq{width:44px;padding:0;flex-shrink:0}.btn.on{color:var(--a)}
.tb{display:flex;gap:4px;padding:12px 24px 0;border-bottom:1px solid var(--bd2)}.tb button{border:0;background:none;min-height:44px;padding:0 14px;color:var(--tx2);border-bottom:2px solid transparent}.tb [aria-pressed=true]{color:var(--a);border-color:var(--a);font-weight:600}
.cps{padding:8px 16px;overflow:auto;flex:1;min-height:0}.cps .txt{padding:0 10px;font-size:15px;max-width:68ch}.chp{display:grid;grid-template-columns:62px minmax(0,1fr);gap:8px;width:100%;min-height:40px;align-items:baseline;padding:8px 10px;border:0;border-radius:10px;background:none;text-align:left}.chp:hover{background:var(--chip)}.chp .m{font-variant-numeric:tabular-nums}.chp.on{background:color-mix(in srgb,var(--a) 14%,transparent);font-weight:600}
.sh{display:flex;gap:12px;align-items:center;margin:12px 24px 20px;padding:14px 16px;border:1px solid var(--bd);border-radius:16px}.sh .art{width:48px;height:48px}.sh>div{flex:1;min-width:0}.sh .m,.sh .et{display:block}
.pbar{position:fixed;left:16px;right:16px;bottom:12px;z-index:25;height:80px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr) auto;gap:22px;align-items:center;padding:0 18px;background:var(--pop)}
.now{display:flex;gap:12px;align-items:center;min-width:0}.now>.art{width:54px;height:54px}.now>div:last-child{min-width:0}.now b,.now .m{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.now.v>.art{display:none}.pv{display:none}.now.v .pv{display:block;width:96px;height:54px;border-radius:10px;overflow:hidden;background:#000;flex-shrink:0;cursor:pointer}.pv video{width:100%;height:100%;display:block}
.mid{display:flex;align-items:center;gap:12px}.ib{border:0;background:none;color:var(--tx2);font-weight:600;font-size:14px;min-width:44px;height:44px;padding:0;white-space:nowrap}.big{width:50px;height:50px;border-radius:50%;background:var(--a);color:var(--on);border:0;display:flex;align-items:center;justify-content:center;flex-shrink:0;padding:0}.mid .m{font-variant-numeric:tabular-nums}
.sk{flex:1;min-width:60px;position:relative;height:24px;display:flex;align-items:center}.sk input{-webkit-appearance:none;appearance:none;width:100%;height:6px;margin:0;border-radius:3px;background:linear-gradient(90deg,var(--a) var(--p,0%),var(--trk) 0);cursor:pointer}.sk input::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:var(--a)}.sk input::-moz-range-thumb{width:14px;height:14px;border:0;border-radius:50%;background:var(--a)}.sk u{position:absolute;top:8px;width:2px;height:8px;background:var(--pop);pointer-events:none}
.rt{display:flex;align-items:center;gap:8px}.rt .seg button{display:inline-flex;align-items:center;gap:6px}
.w2{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,420px);gap:12px}.stg{border-radius:16px;overflow:hidden;background:#000;aspect-ratio:16/9;max-height:calc(100vh - 270px);width:100%}.stg video{width:100%;height:100%;display:block;object-fit:contain}.wt{display:flex;gap:14px;align-items:center;padding:12px 4px}.wt>div{flex:1;min-width:0}.wt>.art{width:48px;height:48px}.w2 .dp{position:static}
.vcd{padding:0;overflow:hidden;text-align:left;color:inherit;font:inherit}.vcd .art{width:100%;height:auto;aspect-ratio:16/9;border-radius:0}.vcd span,.vcd b{display:block;padding:0 14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.vcd b{padding-top:10px}.vcd span{padding-bottom:12px}
@media(max-width:1180px){.c3.pc{grid-template-columns:60px minmax(0,1fr)}.pc .cv .art{margin:0}.pbar{gap:12px}.now .m{display:none}.rt .seg button{font-size:0;padding:0 10px;gap:0}}
@media(max-width:860px){.c3.pc,.w2{grid-template-columns:minmax(0,1fr)}.pc .cv{height:auto}.pc .cp{height:calc(100dvh - 252px)}.pc .dp.open{z-index:40;height:100dvh}.eh{padding:14px 14px 0;gap:12px}.eh .art{width:84px;height:84px}.eh .dx{display:inline-flex;align-self:flex-start;width:44px;padding:0;flex-shrink:0}.ea{padding:12px 14px 0}.tb{padding:8px 6px 0;overflow-x:auto}.er{grid-template-columns:48px minmax(0,1fr) 40px 32px}.er .art{width:48px;height:48px}.er .t{display:none}.er.qrow{grid-template-columns:20px 48px minmax(0,1fr) 40px 32px}
.pbar{left:8px;right:8px;bottom:8px;height:auto;padding:8px 10px;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px}.mid{grid-column:1/-1;grid-row:2;gap:6px}.haspod .pg{padding-bottom:150px}.w2 .dp{height:60vh}.rt .seg button{min-height:44px}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  // home: shows, queue and counts. ep: what is in the player. want: it should be playing.
  var P = { home: null, ep: null, mode: 'a', want: false, ch: [], draw: null };
  var v = h('video', { playsinline: true, preload: 'none' }), bar = null, U = {}, start = 0, saved = 0;
  var HLS = !!v.canPlayType('application/vnd.apple.mpegurl');
  function get(k, a) { return rpc('feed.pod', Object.assign({ k: k }, a)); }
  // One change on the node; every list on screen follows the answer.
  function act(op, a, said) {
    return rpc('feed.pod', Object.assign({ op: op }, a)).then(function (r) { if (op === 'follow' && !a.on) P.talk.off(a.id); if (r.shows) { P.home = r; sync(); if (P.draw) P.draw(op); } if (said) toast(said); return r; }, function (e) { toast(e.message); throw e; });
  }
  function clock(s) { s = Math.max(0, Math.floor(s || 0)); var m = Math.floor(s / 60) % 60, z = function (n) { return (n < 10 ? '0' : '') + n; }; return (s >= 3600 ? Math.floor(s / 3600) + ':' + z(m) : m) + ':' + z(s % 60); }
  function len(s) { var m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 : ''); }
  function art(u) { return u ? h('img', { class: 'art', src: u, alt: '', loading: 'lazy' }) : h('span', { class: 'art' }); }
  function sq(i, label, on, fn) { return btn(icon(i), { class: 'btn sq' + (on ? ' on' : ''), 'aria-label': label, title: label, 'aria-pressed': on == null ? null : String(!!on) }, fn); }
  function canSee(e) { return e.vt === 'file' || (e.vt === 'hls' && HLS); }

  // ---------- the player ----------
  function load(e, at, playing) {
    P.ep = e; P.want = playing; P.ch = []; start = at;
    if (!canSee(e)) P.mode = 'a';
    source(); build(); place();
    if (e.ch) get('ch', { id: e.id }).then(function (c) { if (P.ep === e) { P.ch = c; build(); place(); if (P.draw) P.draw('ch'); } }, function () {});
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: e.title, artist: e.by });
  }
  function source() {
    var u = P.mode === 'v' ? P.ep.vid : P.ep.src;
    if (!PROXY.test(u)) return;
    v.setAttribute('src', u);
    if (P.want) v.play().catch(function (e) { if (e.name === 'NotAllowedError') { P.want = false; sync(); } });
  }
  // Starts an episode where you left it, or pauses and resumes the one in the player.
  function play(id, mode) {
    if (P.ep && P.ep.id === id && (!mode || mode === P.mode)) return toggle();
    if (P.ep && P.ep.id === id) return swap(mode);
    save(); if (mode) P.mode = mode;
    return get('ep', { id: id }).then(function (e) { load(e, e.pos, true); act('play', { id: id }); }, function (e) { toast(e.message); });
  }
  function toggle() { if (v.paused) { P.want = true; v.play().catch(function () {}); } else { P.want = false; v.pause(); } }
  function swap(m) { start = v.currentTime || start; P.mode = m; P.want = P.want || !v.paused; source(); build(); place(); if (m === 'v') { if (K.S.section === 'watch') K.render(); else go('watch'); } else if (K.S.section === 'watch') K.render(); }
  function seek(t) { t = Math.max(0, Math.min(t, (v.duration || P.ep.dur || t + 1) - 1)); if (v.readyState) v.currentTime = t; else start = t; tick(); }
  function pos() { return v.readyState ? v.currentTime : start; }
  function dur() { return isFinite(v.duration) && v.duration || (P.ep && P.ep.dur) || 0; }
  function save() { if (P.ep && v.readyState && v.currentTime > 5 && dur() - v.currentTime > 30) { saved = v.currentTime; rpc('feed.pod', { op: 'place', id: P.ep.id, pos: saved, dur: dur() }).catch(function () {}); } }
  v.addEventListener('loadedmetadata', function () { v.playbackRate = P.home ? P.home.rate : 1; if (start > 1) v.currentTime = Math.min(start, v.duration - 5 || start); });
  v.addEventListener('timeupdate', function () { tick(); if (Math.abs(v.currentTime - saved) > 12) save(); });
  v.addEventListener('play', sync); v.addEventListener('pause', function () { sync(); save(); });
  v.addEventListener('error', function () { if (P.ep) { P.want = false; sync(); toast('This ' + (P.mode === 'v' ? 'video' : 'episode') + ' could not be played.'); } });
  v.addEventListener('ended', function () {
    var id = P.ep.id;
    act('played', { id: id, on: true }).then(function () { var n = P.home.queue[0]; if (n) play(n.id); });
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) save(); });
  document.addEventListener('keydown', function (e) { if (e.key === ' ' && P.ep && !/^(INPUT|TEXTAREA|SELECT|BUTTON|VIDEO)$/.test(e.target.tagName) && !document.querySelector('.modal')) { e.preventDefault(); toggle(); } });
  if ('mediaSession' in navigator) [['play', toggle], ['pause', toggle], ['seekbackward', function () { seek(pos() - 15); }], ['seekforward', function () { seek(pos() + 30); }]].forEach(function (x) { navigator.mediaSession.setActionHandler(x[0], x[1]); });

  function chapter() { var t = pos(), c = null; P.ch.forEach(function (x) { if (x[0] <= t + .5) c = x; }); return c; }
  function build() {
    var e = P.ep; if (bar) bar.remove();
    document.body.classList.toggle('haspod', !!e); if (!e) return;
    var D = dur();
    U = { at: h('span', { class: 'm' }), end: h('span', { class: 'm' }, clock(D)), big: btn('', { class: 'big' }, toggle), sub: h('span', { class: 'm' }), slot: h('div', { class: 'pv', title: 'Open in Watch' }), rate: btn('', { class: 'ib', title: 'Speed' }, speeds),
      r: h('input', { type: 'range', min: '0', max: String(Math.max(1, Math.floor(D))), step: '1', 'aria-label': 'Place in the episode' }) };
    U.r.addEventListener('input', function () { seek(Number(U.r.value)); });
    U.slot.addEventListener('click', function () { go('watch'); });
    U.now = h('div', { class: 'now' }, art(e.art), U.slot, h('div', {}, h('b', { title: e.title }, e.title), U.sub));
    bar = h('section', { class: 'glass pbar', 'aria-label': 'Player' }, U.now,
      h('div', { class: 'mid' }, btn('\u2212 15', { class: 'ib', 'aria-label': 'Back 15 seconds' }, function () { seek(pos() - 15); }), U.big, btn('+ 30', { class: 'ib', 'aria-label': 'Forward 30 seconds' }, function () { seek(pos() + 30); }), U.at,
        h('div', { class: 'sk' }, U.r, D ? P.ch.slice(1).map(function (c) { return h('u', { style: 'left:' + c[0] / D * 100 + '%' }); }) : null), U.end),
      h('div', { class: 'rt' }, P.talk.pay(e, true), U.rate, sq('queue', 'Queue', null, function () { K.S.pod = { k: 'queue' }; go('listen'); }),
        canSee(e) ? h('div', { class: 'seg' }, [['a', 'audio', 'Audio'], ['v', 'video', 'Video']].map(function (m) { return btn([icon(m[1]), m[2]], { 'aria-label': m[2], 'aria-pressed': String(P.mode === m[0]) }, function () { if (P.mode !== m[0]) swap(m[0]); else if (m[0] === 'v') go('watch'); }); })) : null));
    document.body.appendChild(bar); sync(); tick();
  }
  function speeds(e) { e.stopPropagation(); menu(e.currentTarget, 'Speed', null, [0.8, 1, 1.2, 1.5, 1.75, 2].map(function (r) { return [r + '\u00D7', function () { v.playbackRate = r; act('rate', { v: r }); }]; })); }
  // The one video element sits on the Watch page when it is open, else small in the bar.
  function place() {
    if (!bar) return;
    var st = P.mode === 'v' && document.querySelector('.stg'), to = st || U.slot;
    v.controls = !!st; U.now.classList.toggle('v', P.mode === 'v' && !st);
    if (v.parentNode !== to) { to.appendChild(v); if (P.want && v.paused) v.play().catch(function () {}); }
  }
  function tick() {
    if (!bar) return;
    var t = pos(), D = dur(), c = chapter();
    U.at.textContent = clock(t); U.end.textContent = clock(D); U.r.max = Math.max(1, Math.floor(D)); U.r.value = Math.floor(t); U.r.style.setProperty('--p', (D ? t / D * 100 : 0) + '%'); U.r.setAttribute('aria-valuetext', clock(t));
    U.sub.textContent = P.ep.by + (c ? ' \u00B7 ' + c[1] : '');
    if (U.c !== c) { U.c = c; document.querySelectorAll('.chp[data-t]').forEach(function (b) { b.classList.toggle('on', !!c && b.dataset.ep === P.ep.id && Number(b.dataset.t) === c[0]); }); }
  }
  // Every play button for the episode in the player shows whether it is playing.
  function sync() {
    var on = !v.paused;
    if (bar) { clear(U.big).appendChild(icon(on ? 'pause' : 'play')); U.big.setAttribute('aria-label', on ? 'Pause' : 'Play'); U.rate.textContent = (P.home ? P.home.rate : 1) + '\u00D7'; }
    document.querySelectorAll('[data-play]').forEach(function (b) { var me = P.ep && b.dataset.play === P.ep.id; b.classList.toggle('on', !!me && b.classList.contains('pl')); b.replaceChild(icon(me && on ? 'pause' : 'play'), b.firstChild); if (b.lastChild.nodeType === 3) b.lastChild.data = me && on ? 'Pause' : 'Play'; b.setAttribute('aria-label', me && on ? 'Pause' : 'Play'); });
  }

  // ---------- shared pieces ----------
  function inQ(id) { return !!P.home && P.home.queue.some(function (q) { return q.id === id; }); }
  function next(e) { return act('queue', { id: e.id, next: true }, 'Plays next'); }
  function later(e) { return act('queue', { id: e.id }, 'Added to the queue'); }
  function fav(e) { e.fav = !e.fav; return act('fav', { id: e.id, on: e.fav }, e.fav ? 'Added to Favourites' : 'Removed from Favourites'); }
  function more(e) {
    return btn(icon('more'), { class: 'mo', 'aria-label': 'More for ' + e.title, 'aria-haspopup': 'true' }, function (ev) {
      ev.stopPropagation();
      menu(ev.currentTarget, 'Episode', null, [['Play next', function () { next(e); }], inQ(e.id) ? ['Remove from queue', function () { act('unqueue', { id: e.id }); }] : ['Add to queue', function () { later(e); }], [e.fav ? 'Remove from Favourites' : 'Favourite', function () { fav(e); }],
        [e.played ? 'Mark as not played' : 'Mark as played', function () { e.played = !e.played; act('played', { id: e.id, on: e.played }); }], ['Copy link', function () { get('ep', { id: e.id }).then(function (x) { if (x.link) copy(x.link, 'Link copied'); else toast('This show gives no page for the episode'); }); }]]);
    });
  }
  function playBtn(e) { return btn(icon('play'), { class: 'pl', 'data-play': e.id, 'aria-label': 'Play' }, function (ev) { ev.stopPropagation(); play(e.id); }); }
  function row(e, open, o) {
    o = o || {};
    var left = e.pos && !e.played && e.dur, el = h('div', { class: 'er' + (o.drag ? ' qrow' : ''), 'data-ep': e.id, draggable: o.drag ? 'true' : null }, o.drag ? icon('grip') : null, art(e.art),
      h('div', {}, btn(e.title, { class: 'et' }), h('span', { class: 'm' }, [o.show ? null : e.by, ago(e.date), e.played ? 'played' : null, canSee(e) ? 'has video' : null].filter(Boolean).join(' \u00B7 '))),
      h('div', { class: 't m' }, e.dur ? left ? len(e.dur - e.pos) + ' left' : len(e.dur) : '', left ? h('div', { class: 'pr' }, h('i', { style: 'width:' + e.pos / e.dur * 100 + '%' })) : null), playBtn(e),
      o.drag ? btn(icon('x'), { class: 'mo', 'aria-label': 'Remove from queue' }, function (ev) { ev.stopPropagation(); act('unqueue', { id: e.id }); }) : more(e));
    el.addEventListener('click', function () { open(e); });
    return el;
  }
  function follow(s, after) {
    return btn(s.follow ? [icon('check'), 'Following'] : 'Follow', { class: 'btn' + (s.follow ? ' on' : ' p'), title: s.follow ? 'Press to unfollow' : null }, function (ev) {
      ev.stopPropagation(); var b = ev.currentTarget; b.disabled = true;
      act('follow', { url: s.url, id: s.id, on: !s.follow }, s.follow ? 'Unfollowed ' + s.title : 'Following ' + s.title).then(function () { s.follow = !s.follow; if (b.isConnected) b.replaceWith(follow(s, after)); if (after) after(); }, function () { b.disabled = false; });
    });
  }
  // Chapters, transcript and notes, under the episode in Listen and beside the video in Watch.
  function tabs(e) {
    var body = h('div', { class: 'cps' }), T = [e.ch ? ['ch', 'Chapters'] : null, ['co', 'Comments'], ['no', 'Notes'], e.tr ? ['tr', 'Transcript'] : null].filter(Boolean);
    var bs = T.map(function (t) { return btn(t[1], {}, function () { show(t[0]); }); });
    function jump(t) { if (P.ep && P.ep.id === e.id) { seek(t); if (v.paused) toggle(); } else { save(); load(e, t, true); act('play', { id: e.id }); } }
    function times(l) { clear(body); if (!l.length) body.appendChild(h('p', { class: 'm' }, 'Nothing here yet.')); l.forEach(function (c) { body.appendChild(btn([h('span', { class: 'm' }, clock(c[0])), h('span', {}, c[1])], { class: 'chp', 'data-t': String(c[0]), 'data-ep': e.id }, function () { jump(c[0]); })); }); U.c = null; tick(); }
    function show(k) {
      bs.forEach(function (b, i) { b.setAttribute('aria-pressed', String(T[i][0] === k)); });
      clear(body); body.scrollTop = 0;
      if (k === 'co') return P.talk.show(P, e, body);
      if (k === 'no') return body.appendChild(h('div', { class: 'txt' }, e.about ? richText(e.about) : 'No notes for this episode.'));
      body.appendChild(h('p', { class: 'm' }, 'Loading\u2026'));
      get(k, { id: e.id }).then(function (l) { if (bs[T.findIndex(function (t) { return t[0] === k; })].getAttribute('aria-pressed') === 'true') times(l); }, function (x) { clear(body).appendChild(h('p', { class: 'm' }, 'Could not load: ' + x.message)); });
    }
    show(T[0][0]);
    return [h('div', { class: 'tb' }, bs), body];
  }
  function favBtn(e) { var b = sq('heart', 'Favourite', e.fav, function () { fav(e); b.classList.toggle('on', e.fav); b.setAttribute('aria-pressed', String(e.fav)); }); return b; }

  V.pod = P;
  Object.assign(P, { get: get, act: act, play: play, place: place, sync: sync, row: row, art: art, len: len, clock: clock, follow: follow, tabs: tabs, favBtn: favBtn, next: next, later: later, inQ: inQ, canSee: canSee, sq: sq, sats: function () { if (P.talk) P.talk.sync(); }, stop: function () { save(); P.want = false; v.pause(); P.ep = null; build(); act('stop'); },
    // After a reload the bar comes back where it was, paused.
    ready: Promise.all([get('home'), K.need('talk')]).then(function (a) { var r = a[0]; P.home = r; P.talk = a[1]; P.talk.beat(P, v); if (r.now && !P.ep) return get('ep', { id: r.now.id }).then(function (e) { if (!P.ep) load(e, e.pos, false); }, function () {}); }) });
  P.ready.catch(function () {});
  return P;
});
