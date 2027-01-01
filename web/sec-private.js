/* Hibiki napplet part (ADR-0006): private groups: turning them on, inviting, backups and who sees what (ADR-0022).
   The chat keys and all the encryption are in the page around this one; here are only the screens. GPL-3.0-or-later. */
HibikiNap.def('private', function (K) {
  'use strict';
  const { ICONS, S, add, avatar, btn, clear, h, icon, prof, rpc, siteHue, toast } = K;
  Object.assign(ICONS, { lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', mail: 'M4 6h16v12H4zM4 7l8 6 8-6', world: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', rows: 'M4 7h16M4 12h16M4 17h16', save: 'M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14', yes: 'M5 12.5l4.5 4.5L19 7.5' });
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.modal>.glass.zbox.pbx{max-width:min(600px,100%);padding:26px;gap:16px;max-height:calc(100dvh - 40px);overflow:auto}.pbx h2{margin:0;font-size:26px;line-height:1.2}.pbx h3{margin:6px 0 0;font-size:15px}.pbx p{margin:0}.pbx .row{justify-content:flex-end;gap:10px;align-items:center;flex-wrap:wrap}.pbx .row .s{margin-right:auto}
.pme{display:flex;align-items:center;gap:12px;border:1px solid var(--bd2);border-radius:16px;background:var(--gl2);padding:14px;text-align:left}.pme .av{width:44px;height:44px}.pme div{flex:1;min-width:0}.pme .m{display:block}
.pst{display:grid;grid-template-columns:30px minmax(0,1fr);gap:12px;margin:0;padding:0;list-style:none}.pst li{display:contents}.pst i{font-style:normal;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-weight:700;font-size:14px;color:var(--a);background:color-mix(in srgb,var(--a) 16%,transparent)}.pst b{display:block;color:var(--tx)}.pst span{color:var(--tx2);font-size:15px;line-height:1.45}
.pls{display:grid;min-height:120px;max-height:min(330px,38vh);overflow:auto;align-content:start}.pls label{display:flex;align-items:center;gap:12px;padding:9px 4px;border-bottom:1px solid var(--bd2);min-height:56px}.pls label>span:not(.av){flex:1;min-width:0}.pls .av{width:42px;height:42px;font-size:17px}.pls .pn{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pls b,.pls .m{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pls .tr{width:58px;text-align:center;flex:none!important;font-size:13px;color:var(--tx2);line-height:1.25}.pls .tr b{font-size:18px;color:var(--ok)}.pls .tr.mid b{color:var(--tx)}.pls .tr.low b{color:var(--warn)}.pls input{width:22px;height:22px;accent-color:var(--a);flex-shrink:0}.rpp h3{margin:12px 0 0;font-size:15px}.rpp .m{margin-left:auto}
.psee{margin:0;padding:0;list-style:none;display:grid;gap:8px}.psee li{display:flex;gap:10px;font-size:15px;line-height:1.4}.psee .ic{width:18px;height:18px;flex-shrink:0;margin-top:2px;color:var(--ok)}.psee .no .ic{color:var(--a)}
.ptag{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;border-radius:99px;padding:2px 10px;color:var(--a);background:color-mix(in srgb,var(--a) 14%,transparent);width:fit-content;white-space:nowrap}.ptag.pu{color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent)}.ptag .ic{width:14px;height:14px}.gr .ptag{margin-top:4px}
.pin{margin:auto;padding:30px;width:min(520px,100%);text-align:center;display:grid;gap:16px;justify-items:center;overflow:auto}.pin h2{margin:0;font-size:30px;overflow-wrap:anywhere}.pin p{margin:0}.pin .gpi{width:88px;height:88px;border-radius:20px;font-size:36px}.pin .pme{width:100%}.pin .row{width:100%;display:flex;gap:12px}.pin .row .btn{flex:1}
.pdu{margin:6px 6px 8px;padding:12px;border:1px solid var(--bd2);border-radius:14px;background:var(--gl2);display:grid;gap:10px;font-size:14px;line-height:1.4}.pch{display:grid;gap:10px}.pch .btn{height:auto;justify-content:flex-start;text-align:left;padding:14px 16px;border-radius:16px;gap:14px;white-space:normal}.pch b,.pch .m{display:block}
@media(max-width:860px){.modal>.glass.zbox.pbx{padding:18px}.pbx h2{font-size:22px}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  var D = null, told = function () {};
  function ask(op, d, ms) { return rpc('feed.cordn', Object.assign({ op: op }, d), ms || 60000).then(function (r) { Object.assign(S.profiles, r.profiles || {}); if (r.groups) { D = r; told(); } return r; }); }
  function oops(e) { if (e.message !== 'cancelled') toast(e.message); }
  function tag(pub) { return h('span', { class: 'ptag' + (pub ? ' pu' : ''), title: pub ? 'Public' : 'Private' }, icon(pub ? 'world' : 'lock'), pub ? 'Public' : 'Private \u00B7 Cordn'); }
  function me() { var p = S.me.profile; return h('div', { class: 'pme' }, avatar(S.me.owner), h('div', {}, h('b', {}, p.name), h('span', { class: 'm' }, p.npub.slice(0, 10) + '\u2026' + p.npub.slice(-4)))); }
  function box(title, kids) { var sh = K.sheet(title); sh.box.classList.add('pbx'); add(sh.box, [h('h2', { class: 'hd' }, title)].concat(kids(sh))); return sh; }
  // A button that waits: off while it works, back on if it did not.
  function does(label, busy, fn, cls) { var b = btn(label, { class: 'btn ' + (cls == null ? 'p' : cls) }, function () { b.disabled = true; b.textContent = busy; fn().then(null, function (e) { b.disabled = false; b.textContent = label; oops(e); }); }); return b; }

  function turnOn(then) {
    box('Turn on private groups', function (sh) {
      return [h('p', { class: 's' }, 'You do this once in this browser.'), me(),
        h('ol', { class: 'pst' }, [['Approve in your signer', 'Two signatures and two locks. They prove these chats belong to your npub. Your own key never leaves the signer.'], ['Hibiki makes a chat key here', 'It lives in this browser and opens your messages. Your node never gets it.'], ['Backups look after themselves', 'A locked copy goes to your node whenever something changes. Only your signer can open it.']].map(function (x, i) { return h('li', {}, h('i', {}, String(i + 1)), h('span', {}, h('b', {}, x[0]), x[1])); })),
        D && D.kept ? back(sh.close) : null,
        h('p', { class: 'm' }, 'Others can then see that you can be invited, and nothing more.'),
        h('div', { class: 'row' }, btn('I have a backup file', { class: 'btn', style: 'margin-right:auto' }, function () { restore(sh.close); }), btn('Not now', { class: 'btn' }, sh.close), does('Approve in signer', 'Waiting for your signer\u2026', function () { return ask('on', {}, 180000).then(function () { sh.close(); toast('Private groups are on'); if (then) then(); }); }))];
    });
  }

  function picker(here) {
    var on = new Map(), t = 0, n = 0, find = h('input', { class: 'gin', type: 'search', placeholder: 'Search by name, or paste an npub', 'aria-label': 'Search people', style: 'flex:none' }), list = h('div', { class: 'pls' }), count = h('span', { class: 's' }, 'Nobody chosen yet');
    function look() {
      var mine = ++n, q = find.value.trim();
      if (!list.childNodes.length) add(list, h('p', { class: 'm' }, 'Looking for people\u2026'));
      ask('find', { q: npub(q) || q }).then(function (r) {
        if (mine !== n) return; clear(list);
        var l = r.people.filter(function (p) { return here.indexOf(p.pk) < 0; }).sort(function (a, b) { return b.ready - a.ready; });
        if (!l.length) return add(list, h('p', { class: 'm' }, q ? 'Nobody you follow has that name. Paste their npub instead.' : 'Follow people and they show here.'));
        if (l[0].trust == null) setTimeout(function () { if (mine === n && list.isConnected) look(); }, 4000);
        l.forEach(function (p) {
          S.profiles[p.pk] = S.profiles[p.pk] || p;
          var c = h('input', { type: 'checkbox', 'aria-label': prof(p.pk).name }); c.checked = on.has(p.pk);
          c.addEventListener('change', function () { c.checked ? on.set(p.pk, 1) : on.delete(p.pk); count.textContent = on.size ? on.size + ' chosen' : 'Nobody chosen yet'; });
          add(list, h('label', {}, avatar(p.pk, 'sm'), h('span', {}, h('span', { class: 'pn' }, h('b', {}, prof(p.pk).name), h('span', { class: 'tag' + (p.you ? ' f' : ' warn') }, p.you ? p.back ? 'You follow each other' : 'You follow' : p.back ? 'Follows you' : 'You don\u2019t follow'), p.twin ? h('span', { class: 'tag warn' }, 'Same name as another') : null, p.ready ? h('span', { class: 'tag' }, 'Ready') : null),
              h('span', { class: 'm' }, p.trust == null ? 'Counting who follows them\u2026' : 'Followed by ' + (p.by ? p.by + (p.by === 1 ? ' person' : ' people') : 'nobody') + ' you follow')), p.trust == null ? null : h('span', { class: 'tr ' + (p.trust >= 60 ? '' : p.trust >= 30 ? 'mid' : 'low') }, h('b', {}, String(p.trust)), 'Trust'), c));
        });
      }, function (e) { if (mine === n) { clear(list); add(list, h('p', { class: 'm' }, e.message)); } });
    }
    find.addEventListener('input', function () { clearTimeout(t); t = setTimeout(look, 300); }); look();
    return { els: [find, list], count: count, get: function () { return [...on.keys()]; } };
  }
  // An npub is the key in another alphabet (NIP-19); the checksum is not needed to look someone up.
  function npub(s) {
    var m = /^(?:nostr:)?npub1([02-9ac-hj-np-z]{58})$/.exec(s), A = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l', bits = '';
    if (!m) return /^[0-9a-f]{64}$/.test(s) ? s : '';
    for (var i = 0; i < 52; i++) bits += A.indexOf(m[1][i]).toString(2).padStart(5, '0');
    return bits.slice(0, 256).match(/.{4}/g).map(function (b) { return parseInt(b, 2).toString(16); }).join('');
  }

  function LATE() { return h('p', { class: 'm' }, 'Trust is out of 100: how many people you follow also follow them. Anyone not marked Ready needs the invite link. They are let in once they are set up and your Groups page is open.'); }
  function waits(n) { return n === 1 ? '1 person will join once they are set up.' : n + ' people will join once they are set up.'; }
  // The link opens nothing by itself: whoever follows it asks, and an admin says yes.
  function linkBtn(g) { return btn([icon('link'), 'Copy invite link'], { class: 'btn' }, function () { ask('link', { gid: g.id }).then(function (r) { K.copy(r.link, 'Link copied. People who open it ask to join, and you say yes'); }, oops); }); }
  function create(then) {
    if (!D || !D.ready) return turnOn(function () { create(then); });
    box('New private group', function (sh) {
      var pic = h('span', { class: 'gpi', 'aria-hidden': 'true' }, icon('lock')), name = h('input', { class: 'gin', maxlength: '80', placeholder: 'Name of the group', 'aria-label': 'Name of the group' }), p = picker([]);
      name.addEventListener('input', function () { var v = name.value.trim(); pic.textContent = (Array.from(v)[0] || '#').toUpperCase(); pic.style.background = siteHue(v); });
      setTimeout(function () { name.focus(); });
      return [h('div', { class: 'gti' }, pic, name), h('h3', {}, 'Invite people you follow'), p.els, LATE(), h('div', { class: 'row' }, p.count, btn('Cancel', { class: 'btn' }, sh.close), does('Create group', 'Creating\u2026', function () {
        if (!name.value.trim()) { name.focus(); return Promise.reject(new Error('Give the group a name.')); }
        return ask('create', { name: name.value, pks: p.get() }, 180000).then(function (r) { sh.close(); toast(r.why ? 'The group is ready, but the invites did not go: ' + r.why : name.value.trim() + ' is ready' + (r.late ? '. ' + waits(r.late) : '')); then('p/' + r.gid); });
      }))];
    });
  }
  function invite(g, here) {
    box('Invite to ' + g.name, function (sh) { var p = picker(here); return [h('p', { class: 's' }, 'They see what is said after they join, not before.'), p.els, LATE(), h('div', { class: 'row' }, p.count, linkBtn(g), does('Send invites', 'Sending\u2026', function () { var l = p.get(); if (!l.length) return Promise.reject(new Error('Choose someone first.')); return ask('invite', { gid: g.id, pks: l }, 180000).then(function (r) { var n = l.length - r.late; sh.close(); toast([n ? n === 1 ? 'Invite sent.' : n + ' invites sent.' : '', r.late ? waits(r.late) : ''].join(' ').trim()); }); }))]; });
  }

  function backup() { return ask('backup', {}, 180000).then(function () { toast('Backup saved to your downloads'); }); }
  function returned(r) { toast(r.n === 1 ? '1 private group is back' : r.n + ' private groups are back'); }
  // The newest automatic backup on the node, for a browser that has no chats yet.
  function back(then) { return h('div', { class: 'pdu', style: 'margin:0' }, h('span', {}, h('b', {}, 'Your node has a backup from ' + day(D.kept.at) + '. '), 'Bring your chats here if you no longer use the browser they came from. It stops working with them.'), does('Bring them back', 'Waiting for your signer\u2026', function () { return ask('back', {}, 180000).then(function (r) { returned(r); if (then) then(); }); })); }
  function day(t) { return new Date(t * 1000).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function arm() { return ask('auto', {}, 180000).then(function () { toast('Automatic backups are on'); }); }
  function restore(then) {
    var f = h('input', { type: 'file', accept: '.json,application/json' });
    f.addEventListener('change', function () {
      if (!f.files[0]) return; toast('Your signer opens the backup\u2026');
      f.files[0].text().then(function (t) { return ask('restore', { text: t }, 180000); }).then(function (r) { returned(r); if (then) then(); }, oops);
    });
    f.click();
  }
  function sees() { return ask('home').then(seen, seen); } // with the dates of the last backups
  function seen() {
    function part(t, l) { return [h('h3', {}, t), h('ul', { class: 'psee' }, l.map(function (x) { var no = x[0] === '-'; return h('li', { class: no ? 'no' : '' }, icon(no ? 'lock' : 'yes'), no ? x.slice(1) : x); }))]; }
    box('Who sees what', function (sh) {
      return [part('The people in this group', ['Your name, picture and npub', 'Everything you send from here on']), part('Your node', ['Which npubs get an invite, and when', 'Whose names and pictures it looks up for you', 'The size and time of each locked message', '-Not the words']),
        part('Everyone else', ['That you have turned on private groups', '-Not which groups, who is in them or what is said']),
        D && D.ready ? part('Backups', [D.moved ? '-These chats moved to another browser' : D.auto > 0 ? 'Your chats: a locked copy went to your node on ' + day(D.auto) : D.auto === 0 ? 'Your chats: a locked copy goes to your node when you have a group' : '-Automatic backups are off',
          !D.copy ? '-No copy away from your node yet. It tries every night' : D.copy.on ? 'Your node\u2019s side: a locked copy went to ' + D.copy.on + ' other servers on ' + day(D.copy.at) : '-The copy away from your node did not work on ' + day(D.copy.at)]) : null,
        h('p', { class: 'm' }, 'The encryption is MLS. The library Hibiki uses for it has not had an independent security audit yet.'),
        h('div', { class: 'row' }, btn('Restore a backup', { class: 'btn', style: 'margin-right:auto' }, function () { restore(sh.close); }), D && D.groups.length ? does('Save a backup file', 'Waiting for your signer\u2026', function () { return backup().then(sh.close); }) : btn('Close', { class: 'btn' }, sh.close))];
    });
  }
  function people(g, r) {
    box(g.n + (g.n === 1 ? ' person' : ' people'), function (sh) {
      function row(p, kids) { return h('div', {}, avatar(p, 'sm'), K.who(p), h('span', { style: 'margin-left:auto;display:flex;gap:8px' }, kids)); }
      function off(p) { return ask('unask', { gid: g.id, pk: p }).then(sh.close); }
      var l = h('div', { class: 'rpp' }, g.asks.length && g.admin ? [h('h3', {}, 'Asking to join'), g.asks.map(function (p) { return row(p, [does('Decline', 'Declining\u2026', function () { return off(p); }, 'sm'), does('Let in', 'Letting in\u2026', function () { return ask('invite', { gid: g.id, pks: [p] }, 180000).then(function () { sh.close(); toast(prof(p).name + ' can join now'); }); }, 'p sm')]); }), h('h3', {}, 'In the group')] : null, r.people.map(function (p) {
        return h('div', {}, avatar(p, 'sm'), K.who(p), r.admins.indexOf(p) >= 0 ? h('span', { class: 'tag' }, 'admin') : null, r.unsure.indexOf(p) >= 0 ? h('span', { class: 'tag warn', title: 'Their app did not prove this npub is theirs' }, 'not confirmed') : null,
          g.admin && p !== S.me.owner ? h('span', { style: 'margin-left:auto' }, btn('Remove', { class: 'btn sm' }, function () { drop(g, p, sh); })) : null);
      }), g.wait.length ? [h('h3', {}, 'Waiting for them to set up'), g.wait.map(function (p) { return row(p, does('Cancel', 'Cancelling\u2026', function () { return off(p); }, 'sm')); })] : null);
      return [l, h('div', { class: 'row' }, btn('Close', { class: 'btn' }, sh.close), g.admin ? linkBtn(g) : null, g.admin ? btn('Invite people', { class: 'btn p' }, function () { sh.close(); invite(g, r.people); }) : null)];
    });
  }
  function drop(g, p, was) {
    box('Remove ' + prof(p).name + '?', function (sh) { return [h('p', { class: 's' }, 'They keep what they have already read and see nothing sent after this.'), h('div', { class: 'row' }, btn('Cancel', { class: 'btn' }, sh.close), does('Remove', 'Removing\u2026', function () { return ask('remove', { gid: g.id, pk: p }, 120000).then(function () { sh.close(); was.close(); toast(prof(p).name + ' was removed'); }); }))]; });
  }
  function leave(g, then) {
    box((g.on === 'yes' ? 'Leave ' : 'Delete ') + g.name + '?', function (sh) { return [h('p', { class: 's' }, 'This deletes the chat from this browser for good.' + (g.on === 'yes' ? ' Your name stays on the group\u2019s list until an admin removes you, so tell them you are going.' : '')), h('div', { class: 'row' }, btn('Keep it', { class: 'btn' }, sh.close), does(g.on === 'yes' ? 'Leave and delete' : 'Delete', 'Deleting\u2026', function () { return ask('forget', { gid: g.id }).then(function () { sh.close(); then(); }); }))]; });
  }

  // An invite, on the right: who, what and the two answers.
  function pane(el, i, pic, then) {
    var by = i.by[0], others = i.people.filter(function (p) { return p !== S.me.owner; }), names = others.slice(0, 3).map(function (p) { return prof(p).name; });
    function say(yes) { return ask('answer', { id: i.id, yes: yes }, 120000).then(function (r) { toast(yes ? 'You joined ' + i.name : 'Invite declined'); then(r.gid ? 'p/' + r.gid : ''); }); }
    add(el, h('div', { class: 'pin' }, pic({ k: i.name, name: i.name }), h('h2', { class: 'hd' }, i.name), tag(), i.about ? h('p', { class: 's' }, i.about) : null, h('p', {}, by ? prof(by).name + ' runs this group.' : 'An invite to a private group.'),
      h('div', { class: 'gwh', style: 'margin:0' }, h('span', {}, others.slice(0, 3).map(function (p) { return avatar(p, 'sm'); })), h('div', {}, names.join(', ') + (others.length > 3 ? ' and ' + (others.length - 3) + ' more' : '') + (others.length === 1 ? ' is here' : ' are here'))),
      h('span', { class: 's' }, 'You will join as'), me(), h('div', { class: 'row' }, does('Decline', 'Declining\u2026', function () { return say(false); }, ''), does('Join group', 'Joining\u2026', function () { return say(true); })), h('p', { class: 'm' }, 'You will see messages sent after you were invited, not earlier ones.')));
  }
  function choose(pub, then) {
    box('New group', function (sh) { return [h('div', { class: 'pch' }, btn([icon('world'), h('span', {}, h('b', {}, 'Public group'), h('span', { class: 'm' }, 'Anyone can find it, read it and join.'))], { class: 'btn' }, function () { sh.close(); pub(); }), btn([icon('lock'), h('span', {}, h('b', {}, 'Private group'), h('span', { class: 'm' }, 'Only people you invite. Locked so nobody else can read it, up to 50 people.'))], { class: 'btn' }, function () { sh.close(); create(then); })), h('div', { class: 'row' }, btn('Cancel', { class: 'btn' }, sh.close))]; });
  }
  function note(b, t, go) { return h('div', { class: 'pdu' }, h('span', {}, h('b', {}, b + ' '), t), go || null); }
  function due() {
    if (!D || !D.ready) return null;
    var w = 'Waiting for your signer\u2026';
    if (D.moved) return note('These chats moved to another browser.', 'They carry on there.', D.kept ? does('Bring them back here', w, function () { return ask('back', {}, 180000).then(returned); }, '') : null);
    if (D.kept) return back();
    var k = D.groups.filter(function (g) { return g.admin && g.asks.length; })[0];
    if (k) return note(prof(k.asks[0]).name + (k.asks.length > 1 ? ' and ' + (k.asks.length - 1) + ' more ask' : ' asks') + ' to join ' + k.name + '.', '', btn('See who', { class: 'btn' }, function () { ask('room', { gid: k.id, n: 1 }).then(function (r) { people(r.g, r); }, oops); }));
    if (D.auto < 0 && D.groups.length) return note('Turn on automatic backups.', 'Without them, clearing this browser loses your private chats. Your signer asks once.', does('Turn on backups', w, arm));
    return D.bad && D.auto >= 0 ? note('The backup has not reached your node.', 'Hibiki keeps trying. ' + D.bad) : null;
  }
  return { ask: ask, tag: tag, turnOn: turnOn, create: create, choose: choose, sees: sees, people: people, invite: invite, leave: leave, pane: pane, due: due, oops: oops, data: function () { return D; }, on: function (f) { told = f; } };
});
