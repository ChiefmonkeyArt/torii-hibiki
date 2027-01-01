/* Hibiki napplet part (ADR-0006): White Noise groups: connecting, invites, what each group is, and the choice when making a group (ADR-0026).
   The chat keys and all the encryption are in the page around this one; here are only the screens. GPL-3.0-or-later. */
HibikiNap.def('noise', function (K) {
  'use strict';
  const { ICONS, S, add, avatar, btn, clear, h, icon, prof, rpc, toast } = K;
  Object.assign(ICONS, { phone: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2', key: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM11 12l8-8M16 7l3 3' });
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.ptag.wn{color:var(--zap);background:color-mix(in srgb,var(--zap) 15%,transparent)}.wnt{display:flex;gap:10px;padding:12px 14px;border-radius:14px;background:color-mix(in srgb,var(--zap) 12%,transparent);font-size:14px;line-height:1.45}.wnt .ic{width:18px;height:18px;flex-shrink:0;margin-top:2px;color:var(--zap)}.wti{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.modal>.glass.zbox.pbx.wch{max-width:min(960px,100%)}.wop{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.wop button{display:flex;flex-direction:column;align-items:flex-start;gap:8px;text-align:left;font:inherit;color:inherit;padding:18px;border:1px solid var(--bd2);border-radius:16px;background:var(--gl2);line-height:1.45}.wop button:hover{border-color:color-mix(in srgb,var(--a) 40%,transparent)}.wop [aria-checked=true]{border-color:var(--a);box-shadow:0 0 0 1px var(--a)}.wop button:disabled{opacity:.5}
.wop i{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;color:var(--a);background:color-mix(in srgb,var(--a) 16%,transparent)}.wop .ic{width:22px;height:22px}.wop b{font-size:17px}.wop .s{min-height:3em}.wop ul{margin:0 0 8px;padding-left:20px;font-size:14px}.wop .m{margin-top:auto}
.wab{display:none;flex-direction:column;gap:12px;padding:18px;overflow:auto}.wab h2{margin:0;font-size:19px}.wab h3{margin:8px 0 0;font-size:15px}.wab>.btn{margin-top:auto}.wpl{display:grid;gap:8px}.wpl>div{display:flex;align-items:center;gap:10px;min-width:0;font-size:15px}.wpl .av{width:30px;height:30px;font-size:13px}
@media(min-width:1101px){.wab{display:flex}.grw.my.wa{grid-template-columns:290px minmax(0,1fr) 290px}}@media(min-width:1101px) and (max-width:1500px){.grw.wa>.cv{display:none}}@media(min-width:1501px){.grw.my.wa{grid-template-columns:208px 300px minmax(0,1fr) 290px}}
@media(max-width:860px){.wop{grid-template-columns:minmax(0,1fr)}.wop .s{min-height:0}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  // T: the buttons and sheets private groups already have.
  var D = null, T = null, told = function () {}, shut = false, now = null, WAIT = 'Waiting for your signer\u2026';
  function ask(op, d, ms) { return rpc('feed.marmot', Object.assign({ op: op }, d), ms || 60000).then(function (r) { Object.assign(S.profiles, r.profiles || {}); if (r.groups) { D = r; told(); } return r; }); }
  function tag(pub) { return pub ? T.tag(true) : h('span', { class: 'ptag wn', title: 'Private, made in White Noise' }, icon('lock'), 'Private \u00B7 White Noise'); }
  function steps(l) { return h('ol', { class: 'pst' }, l.map(function (x, i) { return h('li', {}, h('i', {}, String(i + 1)), h('span', {}, h('b', {}, x[0]), x[1])); })); }

  function connect(then) {
    T.box('Connect White Noise', function (sh) {
      return [h('p', { class: 's' }, 'Join groups made in the White Noise phone app, and chat from your computer.'), T.me(),
        steps([['Approve in your signer', 'This lets White Noise users invite your npub. Your secret key stays in the signer.'], ['Hibiki makes a chat key here', 'It lives in this browser. It does not share chats with White Noise on your own phone yet.'], ['Ask for an invite', 'Someone in the group adds your npub in White Noise. It then shows here under Invites.']]),
        h('div', { class: 'wnt' }, icon('lock'), h('span', {}, h('b', {}, 'Early software. '), 'Use it for everyday chat, not for secrets, until its makers call it ready.')),
        h('div', { class: 'row' }, btn('I have a backup file', { class: 'btn', style: 'margin-right:auto' }, function () { restore(sh.close); }), btn('Not now', { class: 'btn' }, sh.close), T.does('Approve in signer', WAIT, function () { return ask('on', {}, 180000).then(function () { sh.close(); toast('White Noise is connected'); if (then) then(); }); }))];
    });
  }
  function restore(then) {
    var f = h('input', { type: 'file', accept: '.json,application/json' });
    f.addEventListener('change', function () {
      if (!f.files[0]) return; toast('Your signer opens the backup\u2026');
      f.files[0].text().then(function (t) { return ask('restore', { text: t }, 180000); }).then(function (r) { toast(r.n === 1 ? '1 White Noise group is back. Stop using it in the old browser.' : r.n + ' White Noise groups are back. Stop using them in the old browser.'); then(); }, T.oops);
    });
    f.click();
  }
  function how() {
    T.box('Start a White Noise group', function (sh) {
      return [steps([['A friend makes the group', 'They use the White Noise app, free from whitenoise.chat.'], ['They add your npub', 'Send it to them with the button below.'], ['You join here', 'The invite shows under Invites. Press Check now if you are in a hurry.']]), T.me(),
        h('p', { class: 'm' }, 'Hibiki cannot make these groups itself yet: White Noise does not show what we send in them.'),
        h('div', { class: 'row' }, btn('Close', { class: 'btn' }, sh.close), btn('Copy my npub', { class: 'btn p' }, function () { K.copy(S.me.profile.npub, 'Your npub is copied'); }))];
    });
  }
  // Three kinds, side by side, so people can pick what suits them.
  function choose(pub, priv) {
    T.box('New group', function (sh) {
      var on = priv ? 1 : 0, go = btn('', { class: 'btn p' }, function () { sh.close(); if (on === 0) pub(); else if (on === 1) priv(); else if (D && D.ready) how(); else connect(how); });
      var all = [['world', 'Public group', 'Anyone can find it, read it and ask to join.', ['Listed in Discover', 'Lives on a group server'], 'NIP-29'], ['lock', 'Private group', 'Invite only. Best for your team.', ['Never listed', 'Runs on your own node'], 'Cordn'], ['phone', 'White Noise group', 'Invite only, and it works on phones.', ['Never listed', 'A friend makes it in the app and invites you'], 'White Noise \u00B7 Marmot']].map(function (x, i) {
        return btn([h('i', {}, icon(x[0])), h('b', {}, x[1]), h('span', { class: 's' }, x[2]), h('ul', {}, x[3].map(function (t) { return h('li', {}, t); })), h('span', { class: 'm' }, x[4])], { role: 'radio', disabled: i === 1 && !priv }, function () { on = i; mark(); });
      });
      function mark() { all.forEach(function (b, i) { b.setAttribute('aria-checked', String(i === on)); }); go.textContent = on === 2 ? 'How to start one' : 'Next: name it'; }
      mark(); sh.box.classList.add('wch');
      return [h('p', { class: 's' }, 'Pick what suits the people you want to talk to.'), h('div', { class: 'wop', role: 'radiogroup', 'aria-label': 'Kind of group' }, all), h('div', { class: 'row' }, h('span', { class: 's' }, 'A group cannot change type later.'), btn('Cancel', { class: 'btn' }, sh.close), go)];
    });
  }

  // An invite, on the right: who, how you know them, and the two answers.
  function pane(el, i, pic, then) {
    var by = i.by[0], t = i.tie, others = i.people.filter(function (p) { return p !== S.me.owner; }), names = others.slice(0, 3).map(function (p) { return prof(p).name; }), last = others.length < 4 && names.length > 1 ? ' and ' + names.pop() : others.length > 3 ? ' and ' + (others.length - 3) + ' more' : '';
    function say(yes) { return ask('answer', { id: i.id, yes: yes }, 120000).then(function (r) { toast(yes ? 'You joined ' + i.name : 'Invite declined'); then(r.gid ? 'p/' + r.gid : ''); }); }
    add(el, h('div', { class: 'pin' }, pic({ inv: i, name: i.name }), h('h2', { class: 'hd' }, i.name), tag(), i.about ? h('p', { class: 's' }, i.about) : null, h('p', { class: 's' }, prof(by).name + ' invited you from White Noise.'),
      t ? h('div', { class: 'wti' }, h('span', { class: 'tag' + (t.you ? ' f' : ' warn') }, t.you ? t.back ? 'You follow each other' : 'You follow' : t.back ? 'Follows you' : 'You don\u2019t follow'), t.trust == null ? null : h('span', { class: 'tag' }, 'Trust ' + t.trust)) : null,
      others.length ? h('div', { class: 'gwh', style: 'margin:0' }, h('span', {}, others.slice(0, 3).map(function (p) { return avatar(p, 'sm'); })), h('div', {}, names.join(', ') + last + (others.length === 1 ? ' is here' : ' are here'))) : null,
      h('span', { class: 's' }, 'You will join as'), T.me(), h('div', { class: 'row' }, T.does('Decline', 'Declining\u2026', function () { return say(false); }, ''), T.does('Join group', 'Joining\u2026', function () { return say(true); })), h('p', { class: 'm' }, 'You will see messages sent after you join, not earlier ones.')));
  }

  // About this group: beside the chat where there is room, otherwise in a sheet.
  function wide() { return window.matchMedia('(min-width:1101px)').matches; }
  function facts(r) {
    function part(t, l) { return [h('h3', {}, t), h('ul', { class: 'psee' }, l.map(function (x) { var no = x[0] === '-'; return h('li', { class: no ? 'no' : '' }, icon(no ? 'lock' : 'yes'), no ? x.slice(1) : x); }))]; }
    return [T.me(), part('Made in White Noise', ['You chat here, they chat on their phones', 'People are added in the phone app']), part('The people here', ['See your name, picture and messages']),
      r ? h('div', { class: 'wpl' }, r.people.map(function (p) { return h('div', {}, avatar(p, 'sm'), K.who(p), r.admins.indexOf(p) >= 0 ? h('span', { class: 'tag' }, 'admin') : null); })) : null,
      part('The relays it uses', ['See that a locked message passed, and when', '-Cannot read it'])];
  }
  function save() { return T.does('Save a backup', WAIT, function () { return ask('backup', {}, 180000).then(function () { toast('Backup saved to your downloads'); told(); side(now.el, now.g, now.r, true); }); }, ''); }
  /** Keeps the panel in step with the open chat; without a group it goes away. */
  function side(el, g, r, again) {
    var b = el.parentNode, was = b && b.querySelector('.wab'), key = r ? r.people.map(function (p) { return prof(p).name; }).join() + r.admins : '';
    if (!g) { now = null; if (was) was.remove(); if (b) b.classList.remove('wa'); return; }
    var same = now && now.key === key && was && !again; now = { el: el, g: g, r: r, key: key }; if (!b || same) return;
    b.classList.toggle('wa', !shut); if (was) was.remove();
    if (!shut) b.appendChild(h('aside', { class: 'glass wab', 'aria-label': 'About this group' }, h('h2', {}, 'About this group'), facts(r), save()));
  }
  function people(g, r) {
    if (wide() && now) { shut = !shut; return side(now.el, now.g, r, true); }
    T.box('About this group', function (sh) { return [facts(r), h('div', { class: 'row' }, btn('Close', { class: 'btn' }, sh.close), save())]; });
  }
  function sees() { if (!now) return; if (wide()) { shut = false; side(now.el, now.g, now.r, true); } else people(now.g, now.r); }
  function leave(g, then) {
    var on = g.on === 'yes';
    T.box((on ? 'Leave ' : 'Delete ') + g.name + '?', function (sh) { return [h('p', { class: 's' }, 'This deletes the chat from this browser for good.' + (on ? ' The group is told you left.' : '')), h('div', { class: 'row' }, btn('Keep it', { class: 'btn' }, sh.close), T.does(on ? 'Leave and delete' : 'Delete', on ? 'Leaving\u2026' : 'Deleting\u2026', function () { return ask('forget', { gid: g.id }).then(function () { sh.close(); then(); }); }))]; });
  }
  /** What the list of private groups or invites should say about White Noise. */
  function due(inv) {
    if (!D) return null;
    if (D.busy) return T.note('White Noise is open in another Hibiki tab.', 'Its chats show there. Close that tab to use them here.');
    if (!D.ready) return T.note('Friends on White Noise?', 'Join groups they made in the phone app.', btn('Connect White Noise', { class: 'btn' }, function () { connect(); }));
    return inv && D.other ? T.note(D.other === 1 ? '1 invite is for another app.' : D.other + ' invites are for another app.', 'They were locked for White Noise on another device of yours. Open them there, or ask to be invited again.') : null;
  }
  return { use: function (t) { T = t; }, ask: ask, tag: tag, choose: choose, pane: pane, people: people, side: side, sees: sees, leave: leave, due: due, data: function () { return D; }, on: function (f) { told = f; } };
});
