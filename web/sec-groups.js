/* Hibiki napplet part (ADR-0006): Groups: find public groups, join them, and your own list (NIP-29, ADR-0021). GPL-3.0-or-later. */
HibikiNap.def('groups', function (K) {
  'use strict';
  const { ICONS, S, V, add, ago, avatar, btn, clear, h, icon, need, prof, rpc, siteHue, toast } = K;
  Object.assign(ICONS, { find: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', plus: 'M12 5v14M5 12h14', srv: 'M4 5h16v6H4zM4 13h16v6H4zM7.5 8v.1M7.5 16v.1', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6M18 14.5a6 6 0 0 1 3.5 5.5', dots: 'M5 12h.1M12 12h.1M19 12h.1' });
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.grw{display:grid;grid-template-columns:208px minmax(0,1fr) 360px;gap:12px}.grw.my{grid-template-columns:208px 320px minmax(0,1fr)}.grw>*{height:calc(100vh - 102px);min-width:0}.grw .cv .new{margin-top:auto;background:var(--a);color:var(--on);font-weight:600;border-radius:999px}.grw .cv .new:hover{background:var(--a)}
.haspod .grw>*{height:calc(100vh - 186px)}.grt .dx{display:none}
.gmd,.grt{display:flex;flex-direction:column;overflow:hidden}.ghd{padding:18px 20px 12px;border-bottom:1px solid var(--bd2)}.ghd h1{margin:0;font-size:26px;line-height:1.2}.ghd>p{margin:2px 0 12px}.gsb{display:flex;gap:10px;margin-bottom:12px}.ghd .chips{margin:0}.ghd .chips .chip{min-height:36px;padding:0 14px;font-size:14px}
.gin{font:inherit;color:var(--tx);background:var(--chip);border:1px solid transparent;border-radius:999px;min-height:44px;padding:0 16px;min-width:0;flex:1}textarea.gin{border-radius:16px;padding:10px 16px;resize:vertical}.gin:focus{outline:none;border-color:var(--a)}.gin::placeholder{color:var(--tx3);opacity:1}select.gin option{background:var(--pop);color:var(--tx)}
.ggs{overflow:auto;padding:16px 20px 20px;flex:1}.ggr{display:grid;grid-template-columns:repeat(auto-fill,minmax(236px,1fr));gap:12px}.gcd{position:relative;border:1px solid var(--bd2);border-radius:16px;background:var(--gl2);padding:14px;display:flex;flex-direction:column;gap:8px;min-width:0}.gcd:hover{border-color:color-mix(in srgb,var(--a) 40%,transparent)}.gcd.sel{border-color:var(--a);box-shadow:0 0 0 1px var(--a)}
.gcd .op{border:0;background:none;padding:0;text-align:left;color:inherit;font:inherit;font-size:15px;font-weight:650;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;display:block}.gcd .op:after{content:"";position:absolute;inset:0;border-radius:16px}.gcd .op:focus-visible{outline:none}.gcd:has(.op:focus-visible){outline:2px solid var(--a)}.gcd .btn{position:relative;min-height:40px;padding:0 16px;font-size:14px;margin-top:auto}
.gcd p{margin:0;font-size:14px;line-height:1.4;color:var(--tx2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:39px;overflow-wrap:anywhere}.gti{display:flex;gap:10px;align-items:center;min-width:0}.gti>div{flex:1;min-width:0}.gti h2{margin:0;font-size:18px;line-height:1.3;overflow-wrap:anywhere}.gti .m{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gpi{width:48px;height:48px;border-radius:13px;object-fit:cover;flex-shrink:0;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-weight:600;font-size:19px;background-color:var(--chip)}.gft{display:flex;justify-content:space-between;gap:8px;font-size:13px;white-space:nowrap}.gft .ok{color:var(--ok);font-weight:600}.gft .fo{color:var(--a);font-weight:600}.gmo{margin:16px auto 0;display:flex}
.grl{overflow:auto;padding:6px;flex:1}.grl .gr{display:flex;gap:12px;width:100%;padding:9px 10px;border:0;border-radius:14px;background:none;text-align:left;color:inherit;font:inherit;align-items:center}.grl .gr:hover{background:var(--chip)}.grl .gr[aria-current]{background:color-mix(in srgb,var(--a) 13%,transparent)}.gr .gpi{width:44px;height:44px}.gr>span:last-child{flex:1;min-width:0}.gr .l{display:flex;justify-content:space-between;gap:8px;align-items:center}.gr :is(b,.t){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gr b{font-weight:650}.gr .t{font-size:14px;color:var(--tx2)}.gr i{font-style:normal;font-size:13px;font-weight:700;background:var(--a);color:var(--on);border-radius:99px;min-width:22px;padding:0 6px;text-align:center}.gr .l .m{flex-shrink:0}
.gpv{padding:18px;border-bottom:1px solid var(--bd2);flex-shrink:0;max-height:55%;overflow:auto}.gpv p{margin:12px 0;overflow-wrap:anywhere}.gpv .btn.w{width:100%}.gpv .c{text-align:center;margin:10px 0 0}.gwh{display:flex;align-items:center;gap:10px;margin-bottom:14px;font-size:14px;color:var(--tx2)}.gwh>span{display:flex}.gwh .av{width:30px;height:30px;margin-left:-8px;border:2px solid var(--pop)}.gwh .av:first-child{margin-left:0}.gem{margin:auto;padding:30px;text-align:center;color:var(--tx2);max-width:420px}.gem .btn{margin-top:12px}
@media(max-width:1280px){.grw{grid-template-columns:60px minmax(0,1fr) 330px}.grw.my{grid-template-columns:60px 280px minmax(0,1fr)}.grw .cv span:not(.av),.grw .cv h3{display:none}.grw .cv button{justify-content:center;padding:0}}
@media(max-width:860px){.haspod .grw>*{height:calc(100dvh - 252px)}.haspod .grw .grt.open{height:calc(100dvh - 138px)}.grw,.grw.my{grid-template-columns:minmax(0,1fr)}.grw>*{height:calc(100dvh - 160px)}.grw.grw>.cv{height:auto;overflow-x:auto}.grw .cv .new{margin:0}.grt{display:none}.grt .dx{display:inline-flex}.grw .grt.open{display:flex;position:fixed;inset:0;height:100dvh;z-index:40;border-radius:0;background:var(--pop)}.gsb{flex-wrap:wrap}.ghd{padding:14px 14px 10px}.ggs{padding:12px 14px}.ggr{grid-template-columns:minmax(0,1fr)}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  // What is open: 'find', 'mine', or a server's address. Kept while you visit other pages.
  var at = 'find', sort = 'busy', q = '', sel = null, code = {}, D = null, all = false, timer = 0, live = null, P = null, N = null;
  // The pages with a list of chats, not cards: all yours, public, private, invites.
  function mine() { return at === 'mine' || at === 'pub' || at === 'priv' || at === 'inv'; }
  var TITLES = { mine: 'Your groups', pub: 'Public groups', priv: 'Private groups', inv: 'Invites' };
  var SORTS = [['busy', 'Most active'], ['people', 'Most members'], ['follow', 'People you follow'], ['fresh', 'Newest']];
  function by(k) { return D.groups.find(function (g) { return g.k === k; }); }
  function pic(g) { return g.pic ? h('img', { class: 'gpi', src: g.pic, alt: '', loading: 'lazy' }) : h('span', { class: 'gpi', style: 'background:' + siteHue(g.priv || g.inv ? g.name : g.k), 'aria-hidden': 'true' }, (Array.from(g.name)[0] || '#').toUpperCase()); }
  function members(g) { return g.n + (g.n === 1 ? ' member' : ' members'); }
  function take(r) { D = r; Object.assign(S.profiles, r.profiles); mix(); return r; }
  // Private groups (ADR-0022) live in this browser, so they are added to what the node knows.
  // P: Cordn. N: White Noise (ADR-0026). Each says what it has in the same shape.
  function ways() { return [P, N].filter(function (w) { return w && w.data(); }); }
  function all2(k) { return ways().reduce(function (a, w) { return a.concat(w.data()[k]); }, []); }
  function way(g) { return g.net ? N : P; }
  function mix() { if (ways().length) D.groups = D.groups.filter(function (g) { return !g.priv; }).concat(all2('groups')); }
  function grp(d, ms) { return rpc('feed.grp', d, ms); }
  // Signs and sends to the group's own server; the signer may wait for its owner.
  function sign(g, evs) { return grp({ r: g.r, sign: evs }, 150000); }

  function join(g, b) {
    if (g.closed && !code[g.k] && !g.in) return toast(g.name + ' is invite only. Paste an invite to join.');
    b.disabled = true; b.textContent = 'Joining\u2026';
    sign(g, [{ kind: 9021, tags: [['h', g.id]].concat(code[g.k] ? [['code', code[g.k]]] : []), content: '' }]).then(function (r) {
      toast(r.pending ? 'Asked to join ' + g.name + '. Someone there has to let you in.' : 'You joined ' + g.name);
      g.mine = true; at = 'mine'; sel = g.k; draw(true);
    }, function (e) { b.disabled = false; b.textContent = 'Join'; toast(e.message); });
  }
  function joinBtn(g, cls) {
    return g.mine ? btn('Open', { class: 'btn ' + cls }, function () { at = 'mine'; sel = g.k; draw(); }) : btn(g.closed && !code[g.k] ? 'Invite only' : 'Join', { class: 'btn p ' + cls }, function (e) { join(g, e.currentTarget); });
  }
  function card(g) {
    return h('article', { class: 'gcd' + (sel === g.k ? ' sel' : ''), 'data-k': g.k },
      h('div', { class: 'gti' }, pic(g), h('div', {}, btn(g.name, { class: 'op', title: g.name }, function () { sel = g.k; look(); }), h('span', { class: 'm' }, members(g)))),
      h('p', {}, g.about || 'No description.'),
      h('div', { class: 'gft' }, g.w ? h('span', { class: 'ok' }, g.w + ' this week') : h('span', { class: 'm' }, 'Quiet this week'), g.fn ? h('span', { class: 'fo' }, g.fn + ' you follow') : null), joinBtn(g, ''));
  }

  var box, list, side;
  function rail() {
    var my = D.groups.filter(function (g) { return g.mine; }), un = my.filter(function (g) { return g.un; }).length, pr = my.filter(function (g) { return g.priv; }).length, got = all2('invites').length;
    function b(k, ic, label, n) { return btn([icon(ic), h('span', {}, label), h('span', { class: 'm' }, n == null ? '' : String(n))], { 'aria-pressed': at === k ? 'true' : 'false', title: label }, function () { at = k; sel = null; all = false; draw(); if (k === 'inv') check(); }); }
    return h('nav', { class: 'glass cv', 'aria-label': 'Groups' }, h('h3', { style: 'padding-top:8px' }, 'Find'), b('find', 'find', 'Discover', D.groups.filter(function (g) { return !g.thin && !g.priv; }).length), P || N ? b('inv', 'mail', 'Invites', got) : null,
      h('h3', {}, 'Your groups'), b('mine', P || N ? 'rows' : 'people', un ? 'All, ' + un + ' new' : 'All', my.length), P || N ? [b('pub', 'world', 'Public', my.length - pr), b('priv', 'lock', 'Private', pr)] : null,
      h('h3', {}, 'Group servers'), D.servers.map(function (s) { return b(s.r, 'srv', s.host, s.why === 'down' ? 'off' : s.why ? 'sign in' : s.n); }),
      btn([icon('plus'), h('span', {}, 'Add a server')], { title: 'Add a server' }, addServer),
      btn([icon('plus'), h('span', {}, 'New group')], { class: 'new', title: 'New group' }, function () { N ? N.choose(create, P && function () { P.create(openPriv); }) : create(); }));
  }
  function draw(fresh) {
    if (live) { live.stop(); live = null; }
    clear(box); box.className = 'grw' + (mine() ? ' my' : '');
    list = h('div', { class: mine() ? 'grl' : 'ggs' }); side = h('aside', { class: 'glass grt', 'aria-label': 'Group' });
    add(box, [rail(), h('section', { class: 'glass gmd', 'aria-label': mine() ? TITLES[at] : 'Discover groups' }, mine() ? h('div', { class: 'ch', style: 'min-height:60px' }, h('h2', {}, TITLES[at]), at === 'priv' && P ? btn('Who sees what', { class: 'btn sm', style: 'margin-left:auto' }, P.sees) : at === 'inv' ? btn('Check now', { class: 'btn sm', style: 'margin-left:auto' }, function (e) { check(e.currentTarget); }) : null) : top(), list), side]);
    fill();
    var s = picked(), wide = window.matchMedia('(min-width:861px)').matches;
    if (!sel && wide && s.length) sel = s[0].k;
    if (sel) look(true); else empty();
    if (fresh) load();
  }
  function empty() { clear(side); add(side, h('p', { class: 'gem' }, at === 'inv' ? 'Invites to private groups open here.' : mine() ? 'Groups you join show up here.' : 'Pick a group to look inside.')); }
  function openPriv(k) { mix(); at = k ? 'priv' : 'inv'; sel = k || null; draw(); if (k) side.classList.add('open'); }
  // Reading invites needs the signer, so it is done now and then, or when asked.
  function check(b) { var w = ways().filter(function (x) { return x.data().ready; }); if (!w.length) return; if (b) { b.disabled = true; b.textContent = 'Checking\u2026'; } Promise.all(w.map(function (x) { return x.ask('check', { now: !!b }, 120000).then(null, function (e) { if (b) oops(e); }); })).then(function () { if (b) { b.disabled = false; b.textContent = 'Check now'; } }); }
  function top() {
    var s = D.servers.find(function (x) { return x.r === at; }), find = h('input', { class: 'gin', type: 'search', value: q, placeholder: 'Search groups by name or subject', 'aria-label': 'Search groups' });
    find.addEventListener('input', function () { q = find.value.trim().toLowerCase(); all = false; fill(); });
    return h('div', { class: 'ghd' }, h('h1', { class: 'hd' }, s ? s.host : 'Discover groups'),
      s ? h('p', { class: 's' }, s.why === 'down' ? 'This server is not answering right now. ' : s.why ? 'This server shows its groups to people who sign in. ' : 'Groups that live on this server. ', s.why === 'login' ? btn('Sign in', { class: 'btn sm' }, function (e) { e.currentTarget.disabled = true; grp({ r: s.r, sign: [] }, 150000).then(load, function (x) { toast(x.message); draw(); }); }) : null, s.own ? btn('Remove server', { class: 'btn sm' }, function () { grp({ op: 'server', r: s.r, on: false }).then(function (r) { take(r); at = 'find'; draw(); }, oops); }) : null)
        : h('p', { class: 's' }, 'Public groups you can read now and ask to join.'),
      h('div', { class: 'gsb' }, find, btn([icon('link'), 'Paste an invite'], { class: 'btn' }, invite)),
      h('div', { class: 'chips' }, SORTS.map(function (o) { return btn(o[1], { class: 'chip' + (sort === o[0] ? ' on' : ''), 'aria-pressed': sort === o[0] ? 'true' : 'false' }, function (e) { sort = o[0]; e.currentTarget.parentNode.querySelectorAll('button').forEach(function (b) { var on = b === e.currentTarget; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); fill(); }); })));
  }
  function picked() {
    if (at === 'inv') return all2('invites').map(function (i) { return { k: i.id, net: i.net, name: i.name, inv: i, priv: true, last: { at: i.at > 1e11 ? i.at / 1000 : i.at, pk: i.by[0], text: 'invited you' } }; });
    if (mine()) return D.groups.filter(function (g) { return g.mine && (at === 'mine' || !!g.priv === (at === 'priv')); }).sort(function (a, b) { return (b.last ? b.last.at : 0) - (a.last ? a.last.at : 0) || b.n - a.n; });
    var o = D.groups.filter(function (g) { return !g.priv && (at === 'find' || g.r === at) && !g.lost && (q ? (g.name + ' ' + g.about).toLowerCase().indexOf(q) >= 0 : all || !g.thin) && (sort !== 'follow' || g.fn); });
    return o.sort({ busy: function (a, b) { return b.w - a.w || b.fn - a.fn || b.n - a.n; }, people: function (a, b) { return b.n - a.n; }, follow: function (a, b) { return b.fn - a.fn || b.w - a.w; }, fresh: function (a, b) { return b.at - a.at; } }[sort]);
  }
  function fill() {
    var s = picked(), y = list.scrollTop; clear(list);
    if (at === 'priv' && P) add(list, P.due());
    if ((at === 'priv' || at === 'inv') && !s.length) {
      var w = ways(), on = w.some(function (x) { return x.data().ready; });
      add(list, h('div', { class: 'gem' }, !w.length ? 'Opening your private groups\u2026' : at === 'inv' && on ? 'No invites right now.' : on ? 'No private groups yet.' : 'Chats only the people in them can read.', P && P.data() && !(on && at === 'inv') ? h('div', {}, P.data().ready ? btn('New private group', { class: 'btn p' }, function () { P.create(openPriv); }) : btn('Turn on private groups', { class: 'btn p' }, function () { P.turnOn(draw); })) : null));
    } else if (mine()) {
      if (!s.length) add(list, h('div', { class: 'gem' }, 'You are not in any groups yet.', h('div', {}, btn('Find a group', { class: 'btn p' }, function () { at = 'find'; draw(); }))));
      s.forEach(function (g) { add(list, btn([pic(g), h('span', {}, h('span', { class: 'l' }, h('b', {}, g.name), h('span', { class: 'm' }, g.last ? ago(g.last.at) : '')), h('span', { class: 'l' }, h('span', { class: 't' }, g.last ? (!g.last.pk ? '' : g.last.pk === (S.me && S.me.owner) ? 'You' : prof(g.last.pk).name) + (g.last.pk ? g.inv ? ' ' : ': ' : '') + g.last.text : members(g)), g.un && g.k !== sel ? h('i', { title: g.un + ' new' }, g.un > 19 ? '20+' : String(g.un)) : null), (P || N) && at !== 'pub' ? (way(g) || N).tag(!g.priv) : null)], { class: 'gr', 'data-k': g.k, 'aria-current': g.k === sel ? 'true' : null }, function () { sel = g.k; look(); })); });
    } else {
      add(list, s.length ? h('div', { class: 'ggr' }, s.map(card)) : h('p', { class: 'gem' }, D.busy ? 'Looking for groups\u2026' : q ? 'No group matches that.' : 'No groups here right now.'));
      var n = q || all ? 0 : D.groups.filter(function (g) { return g.thin && !g.lost && (at === 'find' || g.r === at); }).length;
      if (n) add(list, btn('Show ' + n + ' empty and test groups', { class: 'btn gmo' }, function () { all = true; fill(); }));
    }
    if (N && (at === 'priv' || at === 'inv')) add(list, N.due(at === 'inv'));
    list.scrollTop = y;
  }
  // The group on the right: a look inside before you join, or the whole chat once you have.
  function look(first) {
    var g = at === 'inv' ? picked().find(function (x) { return x.k === sel; }) : by(sel), my = mine(), el = side;
    if (live) { live.stop(); live = null; }
    if (!g) return empty();
    list.querySelectorAll('[data-k]').forEach(function (x) { var on = x.dataset.k === sel; if (my) { if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); } else x.classList.toggle('sel', on); });
    clear(el); el.classList.toggle('open', !first || (my && !!sel && !window.matchMedia('(max-width:860px)').matches));
    function back() { el.classList.remove('open'); if (live) { live.stop(); live = null; } }
    if (at === 'inv') return way(g).pane(el, g.inv, pic, openPriv);
    if (!my) add(el, h('div', { class: 'gpv' }, h('div', { class: 'gti' }, pic(g), h('div', {}, h('h2', {}, g.name), h('span', { class: 'm' }, members(g) + ' \u00B7 ' + g.host)), btn('\u2715', { class: 'btn sm dx', 'aria-label': 'Back to the list' }, back)),
      h('p', { class: 's' }, g.about || 'No description.'),
      g.f.length ? h('div', { class: 'gwh' }, h('span', {}, g.f.slice(0, 3).map(function (p) { return avatar(p, 'sm'); })), h('div', {}, g.f.slice(0, 2).map(function (p) { return prof(p).name; }).join(g.fn > 2 ? ', ' : ' and ') + (g.fn > 2 ? ' and ' + (g.fn - 2) + (g.fn > 3 ? ' others' : ' other') : '') + ' you follow')) : null,
      joinBtn(g, 'w'), g.mine ? null : h('p', { class: 'm c' }, 'Joining tells this group\u2019s server who you are. Anyone can read what you post.')));
    need('room').then(function (m) {
      if (sel !== g.k || el !== side || live) return;
      live = m.open(el, g, { full: my, P: way(g), pic: pic, back: back, members: members, sign: sign, seen: function (now) { if (g.un || now) { g.un = 0; fill(); } }, left: function () { g.mine = false; sel = null; draw(true); } });
    }, oops);
  }
  function oops(e) { toast(e.message); }

  function form(title, text, kids, yes, go) {
    var sh = K.sheet(title), ok = btn(yes, { class: 'btn p' }, run);
    function run() { ok.disabled = true; Promise.resolve(go()).then(sh.close, function (e) { ok.disabled = false; toast(e.message); }); }
    add(sh.box, [h('b', { style: 'font-size:18px' }, title), h('span', { class: 's' }, text), kids, h('div', { class: 'row' }, btn('Cancel', { class: 'btn' }, sh.close), ok)]);
    kids[0].addEventListener('keydown', function (e) { if (e.key === 'Enter' && kids.length < 2) run(); }); kids[0].focus();
  }
  function field(label, hint, tag) { return h(tag || 'input', { class: 'gin', placeholder: hint, 'aria-label': label, rows: tag ? '3' : null, style: 'flex:none' }); }
  function addServer() {
    var t = field('Server address', 'groups.example.com');
    form('Add a group server', 'Its public groups will show in Discover.', [t], 'Add server', function () { return grp({ op: 'server', r: t.value, on: true }).then(function (r) { take(r); q = ''; draw(); toast('Server added'); }); });
  }
  function invite() {
    var t = field('Invite', 'naddr1\u2026 or a group link');
    form('Paste an invite', 'Opens the group so you can look before you join.', [t], 'Open', function () {
      return grp({ op: 'invite', text: t.value }).then(function (r) { if (r.code) code[r.g.k] = r.code; if (!by(r.g.k)) D.groups.push(r.g); else Object.assign(by(r.g.k), r.g); at = r.g.mine ? 'mine' : 'find'; q = ''; sel = r.g.k; draw(); side.classList.add('open'); });
    });
  }
  function create() {
    var n = field('Name', 'Name of the group'), a = field('About', 'What it is about', 'textarea'), s = h('select', { class: 'gin', 'aria-label': 'Group server', style: 'flex:none' }, D.servers.filter(function (x) { return !x.why; }).map(function (x) { return h('option', { value: x.r }, x.host); }));
    form('New public group', 'Anyone can find it, read it and join. It lives on the server you pick, and some servers only let their own members make groups. Your signer asks twice.', [n, a, s], 'Create group', function () {
      var name = n.value.trim(), id = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      if (!name) { n.focus(); return Promise.reject(new Error('Give the group a name.')); }
      return sign({ r: s.value }, [{ kind: 9007, tags: [['h', id]], content: '' }, { kind: 9002, tags: [['h', id], ['name', name], ['about', a.value.trim()]], content: '' }]).then(function (r) { at = 'mine'; sel = r.k; toast(name + ' is ready'); return load().then(function () { draw(); }); });
    });
  }

  function load() {
    ways().forEach(function (w) { w.ask('sync').catch(function () {}); });
    return grp({ k: 'home' }).then(function (r) { var first = !D; take(r); if (S.section !== 'groups' || !box.isConnected) return; if (first || !live || !by(sel)) draw(); else { box.replaceChild(rail(), box.firstChild); fill(); } },
      function (e) { if (D || !box.isConnected) return; clear(box); add(box, h('div', { class: 'glass empty', style: 'grid-column:1/-1' }, h('p', {}, 'Could not read the groups: ' + e.message), btn('Try again', { class: 'btn' }, load))); });
  }
  function groupsPage() {
    clearInterval(timer); if (live) { live.stop(); live = null; }
    V.pg.classList.add('cpg'); box = h('div', { class: 'grw' }); V.pg.appendChild(box);
    if (D) draw(); else add(box, h('p', { class: 'm', style: 'grid-column:1/-1;padding:30px;text-align:center' }, 'Looking for groups\u2026'));
    load();
    if (S.me && !N) Promise.all([need('private'), need('noise')]).then(function (m) {
      if (S.me.cordn) P = m[0]; N = m[1]; N.use(m[0]);
      [P, N].forEach(function (w) { if (!w) return; w.on(function () { if (!D || S.section !== 'groups' || !box.isConnected) return; mix(); if (at === 'inv' || !live) draw(); else { box.replaceChild(rail(), box.firstChild); if (mine()) fill(); } }); });
      if (D) draw(); Promise.all([P, N].map(function (w) { return w && w.ask('home').then(function () { w.ask('sync').catch(function () {}); }, oops); })).then(function () { check(); });
    }, oops);
    var own = box; timer = setInterval(function () { if (!own.isConnected) { clearInterval(timer); if (live && box === own) { live.stop(); live = null; } } else if (!document.hidden) load(); }, D && D.busy ? 5000 : 30000);
  }
  return { groupsPage: groupsPage };
});
