/* Hibiki napplet part (ADR-0006): one group: its chat, photos, video and sound, and who is in it (NIP-29, ADR-0021). GPL-3.0-or-later. */
HibikiNap.def('room', function (K) {
  'use strict';
  const { S, add, ago, avatar, btn, clear, cover, emoji, h, icon, linkCard, mediaBlock, mediaPanel, menu, modal, plain, prof, richText, rpc, toast, who } = K;
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.rhd{display:flex;gap:10px;align-items:center;padding:10px 12px 10px 18px;border-bottom:1px solid var(--bd2);flex-shrink:0}.rhd .gpi{width:44px;height:44px}.rhd .gti{flex:1}.rhd .seg button{min-height:36px}.rhd>.btn{width:44px;padding:0;flex-shrink:0}.rhd>.btn.ivt{width:auto;padding:0 16px}.rhd .ic,.rbx .ic{width:20px;height:20px}.rti{padding:14px 18px 0;font-weight:600;font-size:14px;display:flex;align-items:center;justify-content:space-between}
.rms{flex:1;overflow:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px;overscroll-behavior:contain}.rms>:first-child{margin-top:auto}.rdy{text-align:center;font-size:13px;color:var(--tx3)}.rm{display:flex;gap:10px;max-width:min(86%,720px);position:relative}.rm.own{align-self:flex-end}.rm>.av{width:34px;height:34px}.rm>div{min-width:0}.rmh{display:flex;gap:8px;align-items:center;margin-bottom:3px;font-size:14px}.own .rmh{justify-content:flex-end}.rm.go .rmh,.rm.go>.av{display:none}.rm.go{margin-top:-8px}.rm.go:not(.own){margin-left:44px}
.rbu{width:fit-content;max-width:100%;padding:9px 14px;border-radius:4px 16px 16px 16px;background:var(--chip)}.rbu .txt{margin:0;font-size:15px;line-height:1.45}.own .rbu{border-radius:16px 4px 16px 16px;background:color-mix(in srgb,var(--a) 20%,transparent);margin-left:auto}.rbu .ig{width:min(440px,100%);margin:6px 0 0}.rbu>.ig:first-child{margin-top:0}.rbu .ig img{max-height:360px}.rbu :is(.vid,video,.au,audio,.lnk){width:min(440px,100%);margin-top:6px}.rbu video{max-height:380px;border-radius:14px}.rre{display:block;width:100%;border:0;border-left:3px solid var(--a);background:none;color:var(--tx2);font:inherit;font-size:13px;text-align:left;padding:0 0 0 10px;margin-bottom:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rm:has(.rbu :is(.ig,.vid,video,.au,audio,.lnk)){width:100%}.rm:has(.rbu :is(.ig,.vid,video,.au,audio,.lnk))>div{flex:1}.rbu:has(.ig,.vid,video,.au,audio,.lnk){width:min(468px,100%)}
.rrx{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;align-items:center}.own .rrx{justify-content:flex-end}.rrx button{border:1px solid var(--bd2);background:none;color:var(--tx2);border-radius:99px;min-height:28px;padding:0 10px;font-size:13px}.rrx [aria-pressed=true]{border-color:var(--a);color:var(--a)}.rrx .q{border-color:transparent;padding:0 8px;color:var(--tx3)}.rrx .q:hover{background:var(--chip);color:var(--tx)}
.rbx{padding:12px 18px 10px;border-top:1px solid var(--bd2);flex-shrink:0}.rbx .cmp{border:0;padding:0;margin:0}.rbx>p{margin:6px 4px 0}.rto{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--tx2);padding-bottom:8px}.rto span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rmd{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;align-content:start;flex:1;overflow:auto;padding:16px 20px}.sm .rmd{grid-template-columns:repeat(2,minmax(0,1fr));padding:12px 18px}.rmd>button{border:0;padding:0;background:none;min-width:0}.rmd>button img,.rmd .vid :is(img,video){width:100%;height:auto;aspect-ratio:1;object-fit:cover;display:block;border-radius:12px;background:var(--chip)}.rmd .vid{margin:0;min-height:0;width:100%;overflow:visible}.rmd>video{width:100%;aspect-ratio:1;border-radius:12px;background:#000}.rmd>:is(.au,audio){grid-column:1/-1;width:100%;aspect-ratio:auto}.rmd>p{grid-column:1/-1}
.rpp{max-height:60vh;overflow:auto;display:grid;gap:4px}.rpp>div{display:flex;align-items:center;gap:10px;min-height:52px}
@media(max-width:860px){.rms{padding:12px}.rm{max-width:94%}.rhd{padding:8px;flex-wrap:wrap}.rhd .gti{flex:1 0 50%}.rhd .seg{order:1;width:100%}.rhd .seg button{flex:1}.rhd:has(.ptag){flex-wrap:nowrap}.rhd .ptag{font-size:0;gap:0;padding:6px}.rhd:has(.ptag) .gti{flex:1;min-width:0}.rhd>.btn.ivt{width:44px;padding:0;font-size:0;gap:0}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  var drafts = {};

  /** Fills `el` with group g. c.full: the whole chat with a box to write in; otherwise a look inside. */
  function open(el, g, c) {
    var on = true, tab = 'chat', from = 0, last = null, sig = '', items = [], to = null, timer = 0, busy = false, me = S.me && S.me.owner, P = g.priv && c.P, many = 80;
    // A private group (ADR-0022) is read and written by the page around this one, never by the node.
    if (P) c = Object.assign({}, c, { sign: function (x, evs) { var e = evs[0]; return P.ask('send', { gid: g.id, kind: e.kind, content: e.content, tags: e.tags.filter(function (t) { return t[0] !== 'h' && t[0] !== 'previous' && t[0] !== 'emoji'; }) }, 60000); }, members: function () { return g.n + (g.n === 1 ? ' person' : ' people'); } });
    var box = h('div', { class: 'rms', tabindex: '0', 'aria-label': 'Messages' }, h('p', { class: 'm rdy' }, 'Opening the group\u2026')), view = h('div', { style: 'display:contents' }, box), foot = h('div');
    var tabs = h('div', { class: 'seg' }, [['chat', 'Chat'], ['media', 'Media']].map(function (t) { return btn(t[1], { 'aria-pressed': t[0] === tab ? 'true' : 'false' }, function (e) { tab = t[0]; e.currentTarget.parentNode.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b === e.currentTarget ? 'true' : 'false'); }); show(); }); }));
    el.classList.toggle('sm', !c.full);
    var num = h('span', { class: 'm' }); function tally() { num.textContent = c.members(g) + (g.net ? '' : ' \u00B7 ' + (P ? 'on your node' : g.host)); } tally();
    if (c.full) add(el, h('div', { class: 'rhd' }, h('div', { class: 'gti' }, c.pic(g), h('div', {}, h('h2', {}, g.name), num)), P ? P.tag() : tabs,
      P && g.admin ? btn([icon('plus'), 'Invite'], { class: 'btn ivt', title: 'Invite people' }, function () { got(function (r) { P.invite(r.g, r.people.concat(r.g.wait)); }); }) : null,
      btn(icon('people'), { class: 'btn', 'aria-label': 'Who is here', title: 'Who is here' }, function () { P ? got(function (r) { P.people(r.g, r); }) : people(); }), btn(icon('dots'), { class: 'btn', 'aria-label': 'More', title: 'More' }, more), btn('\u2715', { class: 'btn dx', 'aria-label': 'Back to the list' }, c.back)));
    else add(el, h('div', { class: 'rti' }, g.mine ? 'Inside this group' : 'Look inside first', tabs));
    add(el, [view, foot]);
    if (c.full) writer();
    if (P && P.side) P.side(el, g, null);

    function got(fn) { last ? fn(last) : ask({ k: 'group' }).then(fn, function (e) { toast(e.message); }); }
    function ask(d) { if (P) return P.ask('room', { gid: g.id, n: many, see: !!d.see, still: !!d.before }).then(function (r) { g.n = r.g.n; g.admin = r.g.admin; tally(); if (r.g.last && (!g.last || g.last.text !== r.g.last.text || g.last.at !== r.g.last.at)) { g.last = r.g.last; c.seen(true); } if (g.on !== r.g.on) { g.on = r.g.on; clear(foot); writer(); } return r; }); return rpc('feed.grp', Object.assign({ g: g.k }, d)).then(function (r) { Object.assign(S.profiles, r.profiles); return r; }); }
    function wall(why) {
      clear(view); add(view, h('div', { class: 'gem' }, why === 'login' ? 'This group\u2019s server wants to know who is reading.' : why === 'member' ? 'Only members can read this group.' : 'This group\u2019s server is not answering.',
        h('div', {}, why === 'login' ? btn('Sign in to read', { class: 'btn p' }, function (e) { e.currentTarget.disabled = true; c.sign(g, []).then(again, function (x) { toast(x.message); again(); }); }) : why === 'down' ? btn('Try again', { class: 'btn' }, again) : null)));
      function again() { clear(view); add(view, box); load(); }
    }
    function load() {
      if (!on || busy) return; busy = true;
      var q = { k: 'group' }; if (from) q.from = from; if (c.full && !document.hidden) q.see = 1;
      ask(q).then(function (r) { busy = false; if (!on) return; last = r; if (r.need) return wall(r.need); if (P && P.side) P.side(el, g, r); if (c.full) c.seen(); if (tab === 'chat') paint(); }, function (e) { busy = false; if (on && !last) { clear(box); add(box, h('p', { class: 'gem' }, e.message)); } });
    }
    function show() {
      clear(view); foot.hidden = tab === 'media';
      if (tab === 'chat') { add(view, box); box.scrollTop = box.scrollHeight; return last && !last.need ? paint() : load(); }
      var grid = h('div', { class: 'rmd' }, h('p', { class: 'm' }, 'Gathering photos and videos\u2026')); add(view, grid);
      ask({ k: 'media' }).then(function (r) {
        if (!on || tab !== 'media') return; if (r.need) return wall(r.need);
        clear(grid); if (!r.items.length) return add(grid, h('p', { class: 'gem' }, 'No photos, videos or sound here yet.'));
        r.items.forEach(function (it) {
          var imgs = it.media.filter(function (m) { return m.type === 'image' && m.src; }), rest = it.media.filter(function (m) { return m.type !== 'image'; });
          if (it.cw) return;
          imgs.forEach(function (m, i) { add(grid, btn(h('img', { src: m.src, alt: m.alt || 'Photo from ' + prof(it.pubkey).name, loading: 'lazy' }), { 'aria-label': 'Open photo from ' + prof(it.pubkey).name }, function () { big(it, imgs, i); })); });
          if (rest.length) add(grid, mediaBlock({ media: rest, content: it.content }));
        });
      }, function (e) { clear(grid); add(grid, h('p', { class: 'gem' }, e.message)); });
    }
    function big(it, imgs, i) { var b = h('div'); S.idx = i; add(b, h('div', { class: 'nh', style: 'margin-bottom:10px' }, avatar(it.pubkey, 'sm'), who(it.pubkey), h('span', { class: 'm' }, ago(it.created_at)))); mediaPanel(b, it, imgs); modal(b); }

    function day(t) { var d = new Date(t * 1000), n = new Date(); return d.toDateString() === n.toDateString() ? 'Today' : d.toDateString() === new Date(n - 864e5).toDateString() ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }); }
    function words(it) { return plain(it.content).slice(0, 120) || (it.odd ? 'A message Hibiki cannot show yet' : '') || (it.media.length ? { image: 'Photo', video: 'Video', audio: 'Audio' }[it.media[0].type] : 'Link'); }
    function nm(p) { return p === me ? 'You' : prof(p).name; }
    function paint() {
      var list = last.items, s = list.map(function (i) { return i.id + i.rx + (P ? i.content : ''); }).join() + Object.keys(last.profiles).map(function (p) { return prof(p).name; }).join();
      if (s === sig) return;
      if (box.querySelector('video,audio') && sig) { var v = [].some.call(box.querySelectorAll('video:not(.vprev),audio'), function (x) { return !x.paused; }); if (v) return; } // never cut off what is playing
      var end = !sig || box.scrollHeight - box.scrollTop - box.clientHeight < 80, h0 = box.scrollHeight, y = box.scrollTop, older = items.length && list.length && list[0].created_at < items[0].created_at;
      sig = s; items = list; clear(box);
      if (!list.length) return add(box, h('p', { class: 'gem' }, 'No messages yet.' + (c.full ? ' Say hello.' : '')));
      add(box, (P ? last.more : list.length >= 80 && from !== 1) ? btn('Show earlier messages', { class: 'btn sm', style: 'align-self:center' }, earlier) : h('span'));
      var d = '', who0 = '', t0 = 0;
      list.forEach(function (it) {
        var dd = day(it.created_at); if (dd !== d) { add(box, h('div', { class: 'rdy' }, dd)); d = dd; who0 = ''; }
        if (it.note) { add(box, h('div', { class: 'rdy' }, { joined: nm(it.who) + ' joined', removed: it.who === me ? 'You were removed from this group' : nm(it.who) + ' was removed', named: nm(it.pubkey) + ' named the group ' + it.who }[it.note])); who0 = ''; return; }
        add(box, msg(it, it.pubkey === who0 && it.created_at - t0 < 300 && !it.re)); who0 = it.pubkey; t0 = it.created_at;
      });
      box.scrollTop = end ? box.scrollHeight : older ? y + box.scrollHeight - h0 : y;
      // Pictures arrive later and push the newest message down; stay with it.
      if (end) box.querySelectorAll('img').forEach(function (i) { i.addEventListener('load', function () { if (box.scrollHeight - box.scrollTop - box.clientHeight < i.offsetHeight + 120) box.scrollTop = box.scrollHeight; }); });
    }
    function earlier(e) {
      e.currentTarget.disabled = true; var first = items[0].created_at;
      if (P) { many += 200; return ask({ before: 1 }).then(function (r) { last = r; sig += ' '; var h1 = box.scrollHeight; paint(); box.scrollTop = box.scrollHeight - h1; }, function (x) { toast(x.message); }); }
      ask({ k: 'group', before: first }).then(function (r) { if (!on) return; if (!r.items.length || r.items[0].created_at >= first) from = 1; else from = r.items[0].created_at; last = r; sig += ' '; paint(); }, function (x) { toast(x.message); });
    }
    function msg(it, go) {
      var own = it.pubkey === me, re = it.re && items.find(function (x) { return x.id === it.re; }), b = [];
      if (re) add(b0(), [prof(re.pubkey).name + ': ' + words(re)]);
      function b0() { var x = btn('', { class: 'rre' }, function () { var o = box.querySelector('[data-id="' + re.id + '"]'); if (o) o.scrollIntoView({ block: 'center', behavior: 'smooth' }); }); b.push(x); return x; }
      if (it.title) b.push(h('b', {}, it.title));
      var t = richText(it.content.replace(/^\s*nostr:(nevent|note)1[02-9ac-hj-np-z]+\s*/, ''), true, it.emoji); if (t.length) b.push(h('div', { class: 'txt' }, t));
      var c1 = h('div', {}, b, mediaBlock(it, function (i) { big(it, it.media.filter(function (m) { return m.type === 'image' && m.src; }), i); }), !it.media.length && it.links.length ? linkCard(it.links[0]) : null);
      var bu = h('div', { class: 'rbu' }, [].slice.call(c1.childNodes));
      if (!bu.childNodes.length) add(bu, h('span', { class: 'm' }, P ? words(it) : 'A post Hibiki cannot show'));
      return h('div', { class: 'rm' + (own ? ' own' : '') + (go ? ' go' : ''), 'data-id': it.id }, own ? null : avatar(it.pubkey, 'sm'), h('div', {}, h('div', { class: 'rmh' }, own ? h('b', {}, 'You') : who(it.pubkey), last.admins && last.admins.indexOf(it.pubkey) >= 0 ? h('span', { class: 'tag' }, 'admin') : null, h('span', { class: 'm' }, new Date(it.created_at * 1000).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }))), cover(it, bu),
        h('div', { class: 'rrx' }, it.rx.map(function (x) { return btn([x[0][0] === ':' ? '\u2665' : x[0], ' ' + x[1]], { 'aria-pressed': x[2] ? 'true' : 'false', 'aria-label': x[0] + ' ' + x[1], disabled: !c.full }, function () { if (!x[2]) react(it, x[0]); }); }),
          c.full ? [it.rx.length ? null : btn('\u2665', { class: 'q', 'aria-label': 'Like', title: 'Like' }, function () { react(it, '+'); }), btn(icon('reply'), { class: 'q', 'aria-label': 'Reply', title: 'Reply' }, function () { aim(it); })] : null)));
    }
    function react(it, s) {
      var k = s === '+' ? '\u2665' : s, o = it.rx.find(function (x) { return x[0] === k; });
      if (o) { o[1]++; o[2] = true; } else it.rx.push([k, 1, true]); sig = ''; var y = box.scrollTop; paint(); box.scrollTop = y;
      c.sign(g, [{ kind: 7, tags: [['h', g.id], ['e', it.id], ['p', it.pubkey], ['k', String(it.kind)]], content: s === '\u2665' ? '+' : s }]).then(load, function (e) { toast(e.message); sig = ''; load(); });
    }

    var ta, aimed;
    function aim(it) { to = it; clear(aimed); if (it) { add(aimed, h('div', { class: 'rto' }, h('span', {}, 'Replying to ' + prof(it.pubkey).name + ': ' + words(it)), btn('Cancel', { class: 'btn sm' }, function () { aim(null); }))); ta.focus(); } }
    function writer() {
      if (P && g.on !== 'yes') { foot.className = 'rbx'; ta = null; return add(foot, h('p', { class: 's' }, g.on === 'gone' ? 'You are no longer in this group. What you read before is still here.' : 'This copy of the group is out of date, so it cannot be read or written here. Ask an admin to remove you and invite you again.')); }
      ta = h('textarea', { rows: '1', placeholder: 'Message ' + g.name, 'aria-label': 'Message ' + g.name }); aimed = h('div');
      var em = emoji(ta), was = drafts[g.k] && drafts[g.k].out(); drafts[g.k] = em; if (was && was.text) em.back(was);
      var send = btn('Send', { class: 'btn p' }, function () {
        var o = em.out(), re = to; if (!o.text) return ta.focus();
        var tags = [['h', g.id]].concat(last && last.prev && last.prev.length ? [['previous'].concat(last.prev)] : [], re ? [['q', re.id, g.r || '', re.pubkey], ['p', re.pubkey]] : [], o.tags);
        send.disabled = true; send.textContent = 'Sending\u2026';
        c.sign(g, [{ kind: 9, tags: tags, content: o.text }]).then(function () { em.back(); aim(null); box.scrollTop = box.scrollHeight; load(); }, function (e) { toast(e.message); }).then(function () { send.disabled = false; send.textContent = 'Send'; });
      });
      ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!send.disabled) send.click(); } });
      foot.className = 'rbx'; add(foot, [aimed, h('div', { class: 'cmp' }, ta, em.btn, h('div', { class: 'cmpb' }, send), em.box), h('p', { class: 'm' }, P ? 'Only people in this group can read it. No signer press needed to send.' : 'Public: anyone can read this. Paste a link to share a photo or video.')]);
    }
    function people() {
      var b = h('div', {}, h('h2', { style: 'margin:0 0 10px;font-size:20px' }, c.members(g))), l = last && last.people || [];
      add(b, h('div', { class: 'rpp' }, l.map(function (p) { return h('div', {}, avatar(p, 'sm'), who(p), last.admins.indexOf(p) >= 0 ? h('span', { class: 'tag' }, 'admin') : null); })));
      if (g.n > l.length) add(b, h('p', { class: 'm' }, 'and ' + (g.n - l.length) + ' more'));
      modal(b);
    }
    function more(e) {
      e.stopPropagation();
      if (P) return menu(e.currentTarget, 'Group menu', h('b', { style: 'padding:6px 10px' }, g.name), [['Who sees what, and backups', P.sees], [g.on === 'yes' ? 'Leave group' : 'Delete chat', function () { P.leave(g, c.left); }]]);
      menu(e.currentTarget, 'Group menu', h('b', { style: 'padding:6px 10px' }, g.name), [['Leave group', function () {
        var sh = K.sheet('Leave ' + g.name), y = btn('Leave group', { class: 'btn p' }, function () { y.disabled = true; c.sign(g, [{ kind: 9022, tags: [['h', g.id]], content: '' }]).then(function () { sh.close(); toast('You left ' + g.name); c.left(); }, function (x) { y.disabled = false; toast(x.message); }); });
        add(sh.box, [h('b', {}, 'Leave ' + g.name + '?'), h('span', { class: 's' }, 'You can join again later.'), h('div', { class: 'row' }, btn('Stay', { class: 'btn' }, sh.close), y)]);
      }]]);
    }
    load(); timer = setInterval(function () { if (!el.isConnected) return stop(); if (!document.hidden && tab === 'chat' && !(last && last.need)) load(); }, c.full ? 5000 : 15000);
    function stop() { on = false; clearInterval(timer); if (P && P.side) P.side(el); }
    return { stop: stop };
  }
  return { open: open };
});
