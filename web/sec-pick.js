/* Hibiki napplet part (ADR-0006): the interest picker, shown the first time News opens and from News settings (ADR-0020). GPL-3.0-or-later. */
HibikiNap.def('pick', function (K) {
  'use strict';
  const { ICONS, add, btn, clear, h, icon, toast } = K;
  // One line drawing for each interest. The others are already part of News.
  Object.assign(ICONS, { iliberty: 'M9 10h6l-1 10h-4zM12 10c-4-3 0-4 0-7 3 2 4 5 0 7', iprivacy: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3M12 15v2', iland: 'M5 20c0-9 5-15 15-16 0 10-5 15-12 14M5 20c2-5 5-8 9-10', itrades: 'M13 3L5 14h6l-1 7 8-11h-6z', ihealth: 'M12 20C5 15 3 12 3 8.500a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 3.5-2 6.5-9 11.500z', icounter: 'M5.6 5.600l12.8 12.800M18.4 5.600L5.6 18.400M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', iculture: 'M4 5h16v14H4zM8 5v14M16 5v14M4 12h16', igrow: 'M12 21v-9M12 12c0-4-3-6-8-6 0 5 3 7 8 6M12 14c0-4 3-6 8-6 0 5-3 7-8 6M5 21h14', ienergy: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', icraft: 'M9 3h6M10 3c0 4-5 5-5 11 0 4 3 7 7 7s7-3 7-7c0-6-5-7-5-11M5.500 12h13', iart: 'M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3a3 3 0 0 0 3-3c0-5-4-9-9-9zM8 10v.1M12 7v.1M16 10v.1', itick: 'M5 12l5 5 9-10' });
  var ART = { bitcoin: 'bitcoin', econ: 'business', uk: 'nat', foreign: 'world', main: 'home' };
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.pik h1{font-size:32px;line-height:1.15}.pik h1:focus{outline:none}.pik .lead{font-size:16px;color:var(--tx2);max-width:800px;margin-top:8px;text-wrap:pretty}.pik .stp{font-size:13px;color:var(--tx3);font-weight:600;margin-bottom:6px}.pik .ic{fill:none}
.pkt{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:22px}.pkt button{font:inherit;color:inherit;text-align:left;background:var(--chip);border:1.5px solid transparent;border-radius:16px;padding:14px 16px;display:grid;grid-template-columns:30px minmax(0,1fr) 24px;gap:2px 12px;align-content:start;min-height:112px}.pkt button:hover{border-color:color-mix(in srgb,var(--a) 40%,transparent)}.pkt .ic{width:22px;height:22px;color:var(--tx2)}.pkt b{font-size:16px;font-weight:600;line-height:1.3}.pkt .d{grid-column:2/4;font-size:14px;color:var(--tx2);line-height:1.35}.pkt .f{grid-column:2/4;display:flex;gap:6px;margin-top:9px}.pkt .fv{width:22px;height:22px;border-radius:5px;padding:1px}.pkt .fv.l{padding:0}
.pkt [aria-pressed=true]{border-color:var(--a);background:color-mix(in srgb,var(--a) 12%,transparent)}.pkt [aria-pressed=true]>.ic{color:var(--a)}
.pik .ck{width:24px;height:24px;border-radius:50%;border:1.5px solid var(--tx3);display:grid;place-items:center;color:transparent}.pik .ck .ic{width:15px;height:15px;stroke-width:2.4;color:inherit}.pik :is([aria-pressed=true],[aria-checked=true]) .ck{background:var(--a);border-color:var(--a);color:var(--on)}
.pks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px 30px;margin-top:20px}.pks h2{font-size:18px;display:flex;justify-content:space-between;align-items:baseline;gap:10px;border-top:1px solid var(--tx);padding-top:10px;margin-bottom:4px}.pks h2 span{font-size:13px;letter-spacing:0;color:var(--tx3);white-space:nowrap}.pks .nte{font-size:13px;color:var(--tx2);margin:4px 0 6px}
.pkr{display:grid;grid-template-columns:30px minmax(0,1fr) 44px;gap:11px;align-items:center;padding:4px 0;border-bottom:1px solid var(--bd2)}.pkr>.fv{width:30px;height:30px;border-radius:7px;padding:3px}.pkr>.fv.l{padding:0}.pkr .nt{display:block;font-size:15px;font-weight:600;line-height:1.3}.pkr .m{display:block}.pkr>[role=checkbox]{border:0;background:none;padding:0;width:44px;height:44px;display:grid;place-items:center end}.pkr:has([aria-checked=false]) .nt{color:var(--tx2);font-weight:500}
.pkf{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:22px;padding-top:16px;border-top:1px solid var(--bd2)}.pkf .g{flex:1 1 180px;font-size:14px;color:var(--tx2)}
@media(max-width:1180px){.pkt,.pks{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:860px){.pik h1{font-size:26px}.pkt,.pks{grid-template-columns:minmax(0,1fr)}.pkt{gap:9px}.pkt button{min-height:0;padding:12px 14px}.pkt .f{display:none}.pkf .g{flex-basis:100%}.pkf .btn{flex:1 1 auto;white-space:nowrap}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  // Kept while a source page is open, so Back returns to the same ticks.
  var P = null;
  function page(r, F, main, back) {
    P = P || { step: 1, on: {}, off: {} };
    var box = h('div', { class: 'pik' });
    function chosen() { return r.list.filter(function (i) { return P.on[i.k]; }); }
    function each(l) { var o = {}; l.forEach(function (i) { i.s.forEach(function (s) { o[s.id] = s; }); }); return Object.keys(o).map(function (k) { return o[k]; }); }
    function ticked() { return each(chosen()).filter(function (s) { return !P.off[s.id]; }); }
    function head(t, sub) { return [h('div', { class: 'stp' }, 'Step ' + P.step + ' of 2'), h('h1', { class: 'hd', tabindex: '-1' }, t), h('p', { class: 'lead' }, sub)]; }
    function step(n) { P.step = n; draw(); main.scrollTop = 0; box.querySelector('h1').focus({ preventScroll: true }); }
    function done(b, busy, a) {
      var was = b.textContent; b.disabled = true; b.textContent = busy;
      F.act('pick', a).then(function (x) {
        P = null; F.stale(); F.jump('front');
        if (x.n) toast('Following ' + x.n + (x.n === 1 ? ' source' : ' sources') + (x.missed.length ? '. ' + x.missed.join(', ') + ' did not answer. Try again in News settings.' : ''));
      }, function (e) { b.disabled = false; b.textContent = was; toast(e.message); });
    }

    function interests() {
      var n = h('span', { class: 'g', role: 'status' }), go = btn('See the sources', { class: 'btn p' }, function () { step(2); });
      function count() { var c = chosen().length; n.textContent = (c || 'None') + ' chosen. Your choices stay on your node.'; go.disabled = !c; }
      var tiles = h('div', { class: 'pkt' }, r.list.map(function (i) {
        return btn([icon(ART[i.k] || 'i' + i.k), h('b', {}, i.n), h('span', { class: 'ck' }, icon('itick')), h('span', { class: 'd' }, i.d), h('span', { class: 'f' }, i.s.map(function (s) { return F.fav(s); }))], { 'aria-pressed': String(!!P.on[i.k]), 'aria-label': i.n + ': ' + i.d }, function (e) { P.on[i.k] = !P.on[i.k]; e.currentTarget.setAttribute('aria-pressed', String(P.on[i.k])); count(); });
      }));
      count();
      return [head('What matters to you?', 'Pick a few. Hibiki suggests sources for each, chosen by hand, and you decide which to follow.'), tiles,
        h('div', { class: 'pkf' }, n, r.first ? btn('Skip', { class: 'btn', title: 'Start with a general mix of 22 sources' }, function (e) { done(e.currentTarget, 'Starting\u2026', { skip: true }); }) : btn('Cancel', { class: 'btn' }, function () { P = null; back(); }), go)];
    }

    function review() {
      var go = btn('', { class: 'btn p' }, function () { done(go, 'Following\u2026', { ids: ticked().map(function (s) { return s.id; }), drop: each(chosen()).filter(function (s) { return P.off[s.id]; }).map(function (s) { return s.id; }) }); });
      function count() { var n = ticked().length; go.textContent = 'Follow ' + n + (n === 1 ? ' source' : ' sources'); go.disabled = !n; }
      count();
      return [head('Your sources', 'Untick any you don\u2019t want. Press a name to see who runs it and what it publishes.'),
        h('div', { class: 'pks' }, chosen().map(function (i) {
          var n = h('span', {});
          function some() { n.textContent = i.s.filter(function (s) { return !P.off[s.id]; }).length + ' of ' + i.s.length; }
          some();
          return h('section', {}, h('h2', { class: 'hd' }, i.n, n), i.note ? h('p', { class: 'nte' }, i.note) : null, i.s.map(function (s) {
            return h('div', { class: 'pkr' }, F.fav(s), h('div', {}, s.k === 'c' ? h('b', { class: 'nt' }, s.n) : btn(s.n, { class: 'nt', title: 'About ' + s.n }, function () { F.open('src', s.id); }), h('span', { class: 'm' }, (s.k === 'c' ? 'Podcast \u00B7 ' : '') + (F.LAND[s.c] || s.c))),
              btn(h('span', { class: 'ck' }, icon('itick')), { role: 'checkbox', 'aria-checked': String(!P.off[s.id]), 'aria-label': 'Follow ' + s.n }, function (e) { P.off[s.id] = !P.off[s.id]; e.currentTarget.setAttribute('aria-checked', String(!P.off[s.id])); some(); count(); }));
          }));
        })),
        h('div', { class: 'pkf' }, h('span', { class: 'g' }, r.first ? 'You can change these any time in News settings.' : 'The other sources you follow stay as they are.'), btn('Back', { class: 'btn' }, function () { step(1); }), go)];
    }
    function draw() { add(clear(box), P.step === 2 ? review() : interests()); }
    draw();
    return box;
  }
  return { page: page };
});
