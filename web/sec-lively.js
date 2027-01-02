/* Hibiki napplet part (ADR-0006): what the pages that keep themselves up to date share (ADR-0019, ADR-0029). GPL-3.0-or-later. */
HibikiNap.def('lively', function (K) {
  'use strict';
  const { btn, h } = K;
  var sheet = new CSSStyleSheet();
  sheet.replaceSync(`
.lay.cl.hm{--pw:336px}.hm>.split{display:none}.hp{padding:2px 20px 22px}.hs{display:flex;align-items:baseline;gap:4px 10px;margin:20px 0 10px;flex-wrap:wrap}.hs h3{margin:0;font-size:18px;font-weight:650}.hs .lk{margin-left:auto;border:0;background:none;padding:4px 0;color:var(--a);font-weight:600}.hs .lk:hover{text-decoration:underline}
.lv{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}.lv i{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 4px color-mix(in srgb,var(--ok) 22%,transparent)}.pc .ch .lv{margin-left:6px}
.cs{display:flex;gap:16px;align-items:center;font-size:13px;color:var(--tx2);border-top:1px solid var(--bd2);padding-top:10px;margin-top:auto}.cs>span{display:inline-flex;gap:5px;align-items:center;font-variant-numeric:tabular-nums;white-space:nowrap}.cs .ic{width:15px;height:15px}.cs .z,.hv .z{color:var(--zap);font-weight:600}.cs .fc{margin-left:auto;gap:0}.fc .av{width:24px;height:24px;font-size:13px;margin-left:-6px;border:2px solid var(--pop)}.up{animation:hup 1.6s ease-out}@keyframes hup{0%{color:var(--a);transform:scale(1.25)}}
.hm .dp .ch{flex-shrink:0;padding-right:16px}.hm .dp .ch .lv{margin-left:auto}.hv{padding:0 16px;flex:1 1 auto;min-height:0;overflow:auto;border-bottom:1px solid var(--bd2)}.hv>div{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:10px;padding:11px 0;font-size:14px;line-height:1.4}.hv>div+div{border-top:1px solid var(--bd2)}.hv .av,.hv .art{width:34px;height:34px;border-radius:50%}.hv .art{border-radius:8px}.hv .who{max-width:130px}.hv .lk{all:unset;cursor:pointer;font-weight:600;overflow-wrap:anywhere}.hv .lk:hover{color:var(--a)}.hv q{margin-top:3px}
.hp .g3,.hm .g3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.cc{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.ci{border:1px solid var(--bd);border-radius:14px}
.ci{display:flex;flex-direction:column;padding:6px 12px 10px}.ci q,.hv q{color:var(--tx2);font-size:13px;line-height:1.4;overflow-wrap:anywhere}
.ci q{margin:0 0 10px}
.hv q,.ci q{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
@container(max-width:640px){.cc,.hp .g3,.hm .g3{grid-template-columns:minmax(0,1fr)}}@media(prefers-reduced-motion:reduce){.up{animation:none}}`);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  function head(t, note, link, fn) { return h('div', { class: 'hs' }, h('h3', {}, t), note ? h('span', { class: 'm' }, note) : null, link ? btn(link, { class: 'lk' }, fn) : null); }
  // A number that changes while you look at it lights up for a moment.
  function put(el, t) { if (el.textContent === t) return; if (el.textContent) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); } el.textContent = t; }
  // Runs fn every 30 seconds while `box` is on the page, and at once when you come back to the tab.
  function beat(box, fn) {
    function go() { if (!box.isConnected) { clearInterval(timer); document.removeEventListener('visibilitychange', go); } else if (!document.hidden) fn(); }
    var timer = setInterval(go, 30000); document.addEventListener('visibilitychange', go);
  }
  return { head: head, put: put, beat: beat };
});
