/* Hibiki napplet part (ADR-0006). GPL-3.0-or-later. */
HibikiNap.def('share', function (K) {
  'use strict';
  var S = K.S, add = K.add, btn = K.btn, copy = K.copy, h = K.h, prof = K.prof, quiet = K.quiet, rpc = K.rpc, toast = K.toast;
  // The node knows where the post lives and builds its link, quote tags and repost.
  function open(it, by, draw) {
    if (it.story) return K.menu(by, 'Share this story', null, [['Post about it', function () { compose(it); }], ['Copy link', function () { copy(it.url, 'Link copied'); }]]);
    var info = rpc('feed.share', { id: it.id });
    function get(f) { info.then(f, function (e) { toast('Could not share: ' + e.message); }); }
    info.catch(function () {});
    var done = K.mine(it, 'r');
    K.menu(by, 'Share this post', null, [
      [done ? 'Reposted' : 'Repost', done ? null : function () { get(function (x) { repost(it, x.repost, draw); }); }],
      ['Quote post', function () { compose(it, info); }],
      ['Copy link', function () { get(function (x) { copy(x.url, 'Link copied'); }); }],
      ['Copy Nostr address', function () { get(function (x) { copy(x.nid, 'Nostr address copied'); }); }]]);
  }
  function repost(it, ev, draw) {
    rpc('feed.propose', { kind: ev.kind, content: ev.content, tags: ev.tags, title: 'Repost to your followers?', preview: prof(it.pubkey).name + ': ' + String(it.title || it.content || '').slice(0, 200) })
      .then(function () { S.reposted[it.id] = 1; draw(); toast('Reposted'); }, quiet);
  }
  // A new post with the quoted post, or the story's link, under your words.
  function compose(it, info) {
    var title = it.story ? 'Post about this story' : 'Quote post', sh = K.sheet(title);
    var ta = h('textarea', { class: 'zin qta', rows: '4', maxlength: '5000', placeholder: 'Add your thoughts\u2026', 'aria-label': 'Your post' });
    var meta = (it.c && it.c.meta) || {};
    var send = btn('Post', { class: 'btn p' }, function () {
      var t = ta.value.trim();
      if (!t) { ta.focus(); return; }
      send.disabled = true; send.textContent = 'Posting\u2026';
      Promise.resolve(info).then(function (x) {
        return rpc('feed.propose', { kind: 1, content: t + '\n\n' + (x ? 'nostr:' + x.nid : it.url), tags: x ? x.quote : [['r', it.url]], title: 'Publish this post?', preview: t });
      }).then(function () { sh.close(); toast('Posted'); }, function (e) { quiet(e); send.disabled = false; send.textContent = 'Post'; });
    });
    ta.addEventListener('input', function () { sh.box._keep = !!ta.value.trim(); }); // a stray tap outside must not lose your words
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send.click(); } });
    sh.box.classList.add('qbox');
    add(sh.box, [h('div', { class: 'zh' }, h('b', {}, title), btn('\u2715', { class: 'more zx', 'aria-label': 'Close' }, sh.close)), ta,
      it.story ? h('div', { class: 'quote' }, h('b', {}, meta.title || it.url), h('div', { class: 'm' }, meta.site || ''))
        : K.quoteCard({ pubkey: it.pubkey, created_at: it.created_at || 0, content: it.title || it.content || '', media: it.media }), send]);
    ta.focus();
  }
  return { open: open };
});
