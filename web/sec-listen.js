/* Hibiki napplet part (ADR-0006). GPL-3.0-or-later. */
HibikiNap.def('listen', function (K) {
  'use strict';
  const { h, noteCard, ranked, sec, V } = K;
  function listen(d) {
    V.pg.appendChild(sec('Listen', 'Music, voice notes and podcasts from your circle'));
    var items = ranked(d.items);
    V.pg.appendChild(items.length ? h('div', { class: 'feed', style: 'max-width:760px' }, items.map(function (it) { return noteCard(it); })) : h('div', { class: 'glass empty' }, 'Nothing to listen to yet this week.'));
  }
  return { listen: listen };
});
