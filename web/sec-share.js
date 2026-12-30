/* Hibiki napplet part (ADR-0006). GPL-3.0-or-later. */
HibikiNap.def('share', function (K) {
  'use strict';
  var S = K.S, add = K.add, btn = K.btn, copy = K.copy, h = K.h, prof = K.prof, quiet = K.quiet, rpc = K.rpc, toast = K.toast;
  // The node knows where the post lives and builds its link, quote tags and repost.
  function info(it) { return rpc('feed.share', { id: it.id }); }
  function get(it, f) { info(it).then(f, function (e) { toast('Could not share: ' + e.message); }); }
  function link(it) { if (it.story) copy(it.url, 'Link copied'); else get(it, function (x) { copy(x.url, 'Link copied'); }); }
  function addr(it) { get(it, function (x) { copy(x.nid, 'Nostr address copied'); }); }
  function repost(it, draw) {
    if (S.reposted[it.id]) return; // a second tap must not repost twice
    S.reposted[it.id] = 1; draw();
    var words = String(it.title || it.content || '').replace(/https:\/\/\S+/g, '').trim().slice(0, 200);
    info(it).then(function (x) {
      var ev = x.repost;
      return rpc('feed.propose', { kind: ev.kind, content: ev.content, tags: ev.tags, title: 'Repost to your followers?', preview: prof(it.pubkey).name + (words ? ': ' + words : '') });
    }).then(function () { toast('Reposted'); }, function (e) { delete S.reposted[it.id]; draw(); quiet(e); });
  }
  // A new post with the quoted post, or the story's link, under your words.
  function compose(it, draw, was) { // the bar passes (it, draw); was only when a failed post comes back
    var title = it.story ? 'Post about this story' : 'Quote post', sh = K.sheet(title);
    var ta = h('textarea', { class: 'zin qta', rows: '4', maxlength: '5000', placeholder: 'Add your thoughts\u2026', 'aria-label': 'Your post' });
    var em = K.emoji(ta), meta = (it.c && it.c.meta) || {};
    var send = btn('Post', { class: 'btn p' }, function () {
      var o = em.out();
      if (!o.text) { ta.focus(); return; }
      sh.close(); // at once; your words come back if it fails
      Promise.resolve(it.story ? null : info(it)).then(function (x) {
        return rpc('feed.propose', { kind: 1, content: o.text + '\n\n' + (x ? 'nostr:' + x.nid : it.url), tags: (x ? x.quote : [['r', it.url]]).concat(o.tags), title: 'Publish this post?', preview: o.text });
      }).then(function () { toast('Posted'); }, function (e) { quiet(e); compose(it, null, o); });
    });
    if (was) em.back(was);
    sh.box._keep = !!was;
    ta.addEventListener('input', function () { sh.box._keep = !!(ta.value.trim() || em.st); }); // a stray tap outside must not lose your words
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send.click(); } });
    sh.box.classList.add('qbox');
    add(sh.box, [h('div', { class: 'zh' }, h('b', {}, title), btn('\u2715', { class: 'more zx', 'aria-label': 'Close' }, sh.close)), ta,
      it.story ? h('div', { class: 'quote' }, h('b', {}, meta.title || it.url), h('div', { class: 'm' }, meta.site || ''))
        : K.quoteCard({ pubkey: it.pubkey, created_at: it.created_at || 0, content: it.title || it.content || '', media: it.media, emoji: it.emoji }), h('div', { class: 'qft' }, em.btn, h('span', { class: 'm' }, 'Emoji and stickers'), send), em.box]);
    ta.focus();
  }
  return { repost: repost, compose: compose, link: link, addr: addr };
});
