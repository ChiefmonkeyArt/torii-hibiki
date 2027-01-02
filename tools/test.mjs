#!/usr/bin/env node
// tools/test.mjs — no-dependency checks for the web app, headers, installer and
// docs. The service has its own node:test suite in service/test (npm test runs both).
import cp from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { SHELL_CSP, NAPPLET_CSP, HEADERS } from './headers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// What a browser downloads: install.sh drops the comment lines from these files (ADR-0010).
const SHIPPED = /^web\/(napplet|rank|shell|signer|wallet|podpay|sec-\w+)\.js$/;
const shipped = (f) => SHIPPED.test(f) ? read(f).replace(/^ *\/\/ .*\n/gm, '') : fs.readFileSync(path.join(ROOT, f));
const gz = (f) => zlib.gzipSync(shipped(f), { level: 9 }).length;
let passed = 0;
function t(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n     ${e.message}`); process.exitCode = 1; }
}

const VERSION = read('VERSION').trim();
const html = read('web/index.html'), napHtml = read('web/napplet.html');
const pkg = JSON.parse(read('package.json')), svcPkg = JSON.parse(read('service/package.json'));
const lock = JSON.parse(read('service/package-lock.json'));
const sh = read('install.sh');
const FLIP = sh.lastIndexOf('mv -Tf "${CURRENT_LINK}.new" "$CURRENT_LINK"\nsystemctl'); // the release goes live here
// The napplet is a core file plus parts loaded on first use (ADR-0006); its rules apply to all of them.
const PART_FILES = fs.readdirSync(path.join(ROOT, 'web')).filter((f) => /^sec-[a-z]+\.js$/.test(f)).sort().map((f) => 'web/' + f);
const NAP_FILES = ['web/napplet.js', ...PART_FILES];
const readNap = () => NAP_FILES.map(read).join('\n');
const WEB_JS = ['web/shell.js', 'web/wallet.js', 'web/podpay.js', 'web/signer.js', 'web/qr.mjs', ...NAP_FILES, 'web/rank.js'];
const WEB_ALL = [...WEB_JS, 'web/index.html', 'web/napplet.html', 'web/shell.css', 'web/napplet.css', 'web/hibiki.css'];
const metaCsp = (s) => s.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || '';
// <meta> CSP cannot carry frame-ancestors or sandbox; the header adds them.
const headerOnly = (csp) => csp.split('; ').filter((d) => !/^(frame-ancestors|sandbox)/.test(d)).join('; ');

// Pulls one top-level function out of a source file so its real behaviour can be run here.
const fnSrc = (src, name) => { const i = src.indexOf(`function ${name}(`); assert.ok(i >= 0, `${name} exists`); let d = 0, j = src.indexOf('{', i); for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; } return src.slice(i, j + 1); };
t('VERSION is semver', () => assert.match(VERSION, /^\d+\.\d+\.\d+$/));
t('every version marker matches VERSION', () => {
  assert.equal(pkg.version, VERSION, 'package.json');
  assert.equal(svcPkg.version, VERSION, 'service/package.json');
  assert.equal(lock.version, VERSION, 'service/package-lock.json');
  assert.ok(html.includes(`v${VERSION}`), 'web/index.html footer');
  assert.ok(read('README.md').includes(`v${VERSION}`), 'README');
});
t('Node floor: 22.13 on a server (built-in sqlite and WebSocket), 22.18 to run the source (ADR-0015)', () => {
  assert.match(pkg.engines.node, /22\.18/); assert.match(svcPkg.engines.node, /22\.13/);
  assert.match(sh, /a<22\|\|\(a===22&&b<13\)/);
});
t('service dependencies are pinned exactly and locked', () => {
  for (const [n, v] of Object.entries(svcPkg.dependencies)) {
    assert.match(v, /^\d+\.\d+\.\d+$/, `${n} must be pinned`);
    assert.equal(lock.packages[`node_modules/${n}`]?.version, v, `${n} lock mismatch`);
  }
  assert.ok(!svcPkg.dependencies.ws, 'Node 22 has a global WebSocket');
});
t('shell CSP: same-origin only, no inline, header adds frame-ancestors', () => {
  assert.equal(metaCsp(html), headerOnly(SHELL_CSP));
  for (const c of [SHELL_CSP, NAPPLET_CSP]) {
    assert.ok(c.startsWith("default-src 'none'"));
    assert.ok(!/unsafe-|https?:|\*|blob:/.test(c), 'no unsafe-*, hosts, wildcards or blob:');
  }
  assert.match(SHELL_CSP, /frame-ancestors 'self'/);
});
t('napplet CSP: no network at all, opaque-origin sandbox', () => {
  assert.equal(metaCsp(napHtml), headerOnly(NAPPLET_CSP));
  assert.match(NAPPLET_CSP, /connect-src 'none'/);
  assert.match(NAPPLET_CSP, /sandbox allow-scripts$/);
  const frame = html.match(/<iframe[^>]+>/)[0];
  assert.match(frame, /sandbox="allow-scripts"/);
  assert.ok(!/allow-same-origin/.test(frame), 'napplet must stay opaque-origin');
  assert.match(frame, /referrerpolicy="no-referrer"/);
});
t('installer writes exactly the CSP and headers from tools/headers.mjs', () => {
  assert.ok(sh.includes(`SHELL_CSP="${SHELL_CSP}"`), 'shell CSP drift');
  assert.ok(sh.includes(`NAPPLET_CSP="${NAPPLET_CSP}"`), 'napplet CSP drift');
  for (const [k, v] of Object.entries({ ...HEADERS.common, ...HEADERS.shell, ...HEADERS.fonts })) {
    const name = k.replace(/(^|-)([a-z])/g, (_, d, c) => d + c.toUpperCase()).replace('Csp', 'CSP');
    if (k === 'content-security-policy') continue;
    assert.ok(sh.toLowerCase().includes(`${k} "${v}"`.toLowerCase()), `${name}: ${v}`);
  }
});
t('no HTML injection sinks or dynamic code in browser code', () => {
  for (const f of WEB_JS) assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|setAttribute\(\s*['"]on/.test(read(f)), f);
});
t('napplet never touches the network or storage directly', () => {
  const js = readNap();
  assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|indexedDB|localStorage|document\.cookie/.test(js));
  assert.match(js, /postMessage/);
});
t('napplet only renders same-origin node paths as media sources', () => {
  const js = readNap();
  assert.ok(js.includes("var PROXY = /^\\/hibiki\\/((img|media)\\/[\\w-]{22}\\/|stickers\\/)/;"), 'PROXY guard');
  assert.match(js, /k === 'src' \|\| k === 'poster'\) \{ if \(PROXY\.test\(v\)\)/, 'h() drops any other src');
  assert.ok(!/\bhref\b/.test(js), 'no anchors: links open through the shell');
  for (const m of js.matchAll(/\.src = (\w+)/g)) assert.equal(m[1], 'srcs', 'direct src writes only from the PROXY-filtered list');
  assert.match(js, /srcs = \[big, p\.pic\]\.filter\(function \(s\) \{ return s && PROXY\.test\(s\); \}\)/);
});
t('shell accepts messages only from its napplet and sends the CSRF header', () => {
  const js = read('web/shell.js');
  assert.match(js, /e\.source\s*!==\s*[\w.]+contentWindow/);
  assert.match(js, /'x-hibiki'/);
});
t('zero third-party requests from web files', () => {
  for (const f of WEB_ALL) {
    const s = read(f);
    const refs = [...s.matchAll(/(?:src|href)\s*=\s*"([^"]+)"|url\(([^)]+)\)|@import\s+['"]([^'"]+)/g)].map((m) => m[1] || m[2] || m[3]);
    for (const r of refs) {
      if (f === 'web/index.html' && r === 'https://github.com/ChiefmonkeyArt/torii-hibiki') continue; // source link, a plain anchor
      assert.ok(!/^(https?:)?\/\//i.test(r.trim()), `${f}: external reference ${r}`);
    }
    assert.ok(!/fonts\.(googleapis|gstatic)/.test(s), f);
  }
});
t('fonts are bundled with their OFL licence', () => {
  for (const f of ['plus-jakarta-sans.woff2', 'OFL.txt', 'plebeian-console.woff2', 'OFL-plebeian-console.txt']) assert.ok(fs.existsSync(path.join(ROOT, 'web/fonts', f)), f);
  assert.match(read('web/fonts/OFL.txt'), /SIL OPEN FONT LICENSE/i);
  assert.match(read('web/fonts/OFL-plebeian-console.txt'), /^Copyright 2026 Chiefmonkey[\s\S]*SIL OPEN FONT LICENSE/);
});
t('warm look: every font a stylesheet names is bundled, readable colours, pictures installed (ADR-0016)', () => {
  const css = ['web/hibiki.css', 'web/shell.css', 'web/napplet.css'].map(read).join('\n');
  for (const m of css.matchAll(/url\((fonts\/[^)]+)\)/g)) assert.ok(fs.existsSync(path.join(ROOT, 'web', m[1])), m[1]);
  const lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const theme of ['light', 'dark']) {
    const v = Object.fromEntries([...css.match(new RegExp(`\\[data-theme=${theme}\\]\\{(--[^}]+)`))[1].matchAll(/(--[\w-]+):(#[0-9a-fA-F]{6}|#fff)(?=[;}]|$)/g)].map((m) => [m[1], m[2] === '#fff' ? '#ffffff' : m[2]]));
    for (const k of ['--tx', '--tx2', '--tx3', '--a', '--zap', '--ok', '--warn']) assert.ok(ratio(v[k], v['--pop']) >= 4.5, `${theme} ${k} ${ratio(v[k], v['--pop'])}`);
    assert.ok(ratio(v['--on'], v['--a']) >= 4.5, `${theme} button text`);
  }
  for (const f of ['icon.svg', 'icon-180.png', 'welcome.webp']) { assert.ok(fs.statSync(path.join(ROOT, 'web', f)).size <= 60 * 1024, f); assert.equal(sh.split('web/' + f).length, 3, `installer checks and copies ${f}`); }
});
t('size budgets (gzip, ADR-0006): shell <= 9 KB, signer <= 6 KB, QR (on use) <= 4 KB, wallet <= 6 KB + lazy crypto <= 28 KB, napplet first load <= 32 KB, each part <= 8 KB, napplet in all <= 120 KB, fonts <= 64 KB', () => {
  const wal = gz('web/wallet.js'), crypto = gz('web/nwc.js');
  console.log(`     wallet ${wal} B, wallet crypto (loaded on first use) ${crypto} B`);
  assert.ok(wal <= 6 * 1024, `wallet ${wal}`); assert.ok(crypto <= 28 * 1024, `nwc ${crypto}`);
  const pay = gz('web/podpay.js'); console.log(`     podcast payments ${pay} B`); assert.ok(pay <= 4 * 1024, `podpay ${pay}`);
  const sig = gz('web/signer.js'), qr = gz('web/qr.mjs'); console.log(`     signer ${sig} B, QR (loaded on use) ${qr} B`);
  assert.ok(sig <= 6 * 1024, `signer ${sig}`); assert.ok(qr <= 4 * 1024, `qr ${qr}`);
  const shell = ['web/index.html', 'web/shell.js', 'web/shell.css'].reduce((a, f) => a + gz(f), 0);
  const first = ['web/napplet.html', 'web/napplet.js', 'web/rank.js', 'web/napplet.css', 'web/hibiki.css'].reduce((a, f) => a + gz(f), 0);
  const parts = PART_FILES.map((f) => [f.slice(8, -3), gz(f)]);
  const all = first + parts.reduce((a, p) => a + p[1], 0);
  const fonts = fs.readdirSync(path.join(ROOT, 'web/fonts')).filter((f) => f.endsWith('.woff2')).reduce((a, f) => a + fs.statSync(path.join(ROOT, 'web/fonts', f)).size, 0);
  console.log(`     shell ${shell} B, napplet first load ${first} B, in all ${all} B, fonts ${fonts} B`);
  console.log(`     parts: ${parts.map((p) => p.join(' ')).join(', ')}`);
  assert.ok(shell <= 9 * 1024, `shell ${shell}`); assert.ok(first <= 32 * 1024, `napplet first load ${first}`);
  for (const [n, b] of parts) assert.ok(b <= 8 * 1024, `part ${n} ${b}`);
  assert.ok(all <= 120 * 1024, `napplet in all ${all}`); assert.ok(fonts <= 64 * 1024, `fonts ${fonts}`);
});
t('podcasts: the offered shows are well formed, and only the trusted page can pay them (ADR-0019)', () => {
  const g = JSON.parse(read('service/src/shows.json')), all = g.flatMap((x) => x[1]);
  assert.ok(g.length >= 6 && all.length >= 60); assert.equal(new Set(all.map((s) => s.url)).size, all.length, 'each show once');
  for (const s of all) assert.ok(/^https:/.test(s.url) && /^https:/.test(s.art) && s.title && !/primal/.test(s.url), s.title);
  const p = read('web/podpay.js');
  assert.match(p, /sum >= 1 && sum <= sats/, 'the node cannot raise the amount'); assert.match(p, /if \(!x\.pressed\(\)\) return Promise\.reject/, 'streaming starts with a real press');
  assert.match(p, /skip: quick && W\.room\(r\.sum\)/); assert.match(p, /if \(!W\.room\(sats\)\)/, 'the daily limit stops streaming');
  assert.match(sh, /service\/src\/shows\.json/); assert.match(sh, /web\/podpay\.js/);
});
t('emoji and stickers: every picture is on this node, named by its hash, and the lists are well formed (ADR-0014)', () => {
  const d = JSON.parse(read('service/src/emoji.json')), rows = [...d.symbols.flatMap((g) => g[1]), ...d.stickers];
  const files = fs.readdirSync(path.join(ROOT, 'web/stickers'));
  assert.deepEqual([...new Set(rows.map((r) => r[2] + '.webp'))].sort(), files.sort(), 'the list and the folder match');
  let total = 0;
  for (const f of files) { const b = fs.readFileSync(path.join(ROOT, 'web/stickers', f)); total += b.length; assert.equal(crypto.createHash('sha256').update(b).digest('hex') + '.webp', f); }
  assert.ok(total <= 2.5 * 1024 * 1024, `stickers ${total}`);
  for (const r of rows) { assert.match(r[0], /^[a-z0-9_]{2,60}$/); assert.match(r[3], /^\d{2,3}x\d{2,3}$/); }
  assert.ok(d.servers.length >= 3 && !d.servers.some((s) => /primal/.test(s)), 'several servers, never Primal');
  assert.ok(d.std.every(([n, l]) => n && l.every((e) => e.length === 2)) && d.std.reduce((a, g) => a + g[1].length, 0) > 1000);
  assert.match(sh, /service\/src\/emoji\.json/); assert.match(sh, /web\/stickers\/\*\.webp/, 'the installer copies the pictures');
});
t('custom emoji in text become pictures only when the post names them (NIP-30)', () => {
  const nap = readNap();
  assert.match(nap, /typeof emo\[m\[4\]\] === 'string'/, 'unknown :codes: stay as written');
  assert.match(nap, /o\.tags\.push\(\['emoji', c, x\.used\[c\]\[0\]\]\)/, 'a post carries a tag for each code it uses');
});
t('an open tab learns of an update once, and never loses a draft (ADR-0014)', () => {
  const shell = read('web/shell.js'), nap = readNap();
  assert.match(shell, /sessionStorage\.getItem\('hibiki\.up'\) === j\.version\) return;/, 'no reload loop');
  assert.match(nap, /if \(document\.hidden && !busy\) return tell\('feed\.reload'\)/, 'by itself only when hidden and idle');
});
t('replies and likes: no reply gating, in-place like, one press publishes (ADR-0012)', () => {
  const nap = readNap(), shell = read('web/shell.js');
  assert.ok(!/outside your circle/.test(nap) && !/showOthers/.test(nap), 'every reply is shown, no Show gate');
  assert.match(nap, /function patch\(it\)/); assert.ok(!/S\.liked\[it\.id\] = 1; render\(\)/.test(nap), 'liking does not re-render the page');
  const cp = shell.slice(shell.indexOf('function confirmPublish('), shell.indexOf('var HEX ='));
  assert.match(shell, /var QUICK = \{ 1: 1, 6: 1, 7: 1, 16: 1, 1111: 1 \}/, 'only posts, replies, comments, reposts and likes go without a question');
  assert.match(shell, /navigator\.userActivation; return !!\(a && a\.isActive\)/, 'the browser, not the napplet, says there was a press');
  assert.match(cp, /skip: QUICK\[draft\.kind\] && pressed\(\) && !store\.get\('ask', false\)/, 'needs a real press, and the owner can turn questions on');
  assert.ok(!/skip6|skip7|askLikes|askReposts|c-skip/.test(shell + nap + read('web/index.html')), 'the two old switches and the tick box are gone');
  assert.match(nap, /tell\('feed\.pref', \{ ask: o\[0\] \}\)/);
  assert.match(read('web/signer.js'), /27235, 1, 6, 7, 16, 1111, 9734,/, 'signer apps are asked for every kind up front');
});
t('watch: preview frames are lazy and capped, the player keeps everything on screen', () => {
  const nap = readNap(), css = read('web/napplet.css');
  assert.match(nap, /frameBusy < 3/, 'at most three preview frames load at once');
  assert.match(nap, /preload: 'metadata'.*'aria-hidden': 'true'/, 'preview frames load metadata only');
  const wm = nap.slice(nap.indexOf('function watchModal'), nap.indexOf('function liveCard'));
  assert.ok(wm && !/noteCard|videoBox/.test(wm), 'no second copy of the post or a placeholder under the playing video');
  assert.match(css, /\.modal>\.glass\.vm\{[^}]*height:calc\(100vh - 48px\)[^}]*overflow:hidden/, 'player fits the viewport on desktop');
  assert.match(css, /\.pb>\*\{flex-shrink:0\}/);
});
t('zaps: at once within the owner limits, asked above them, shell checks every value the napplet sends', () => {
  const shell = read('web/shell.js'), nap = readNap();
  const z = shell.slice(shell.indexOf('function zap(d)'), shell.indexOf('var INVOICE'));
  const za = z.slice(z.indexOf('function zapAsk('));
  assert.ok(za && /return ask\(\{/.test(za), 'a normal zap goes through the confirm dialog');
  assert.match(z, /quick && !nwc && \(!window\.webln \|\| room\)/, 'no question only after a press, and with no wallet or within the limits');
  assert.match(z, /if \(d\.one && !nwc\) return Promise\.reject/, 'one-tap only with a connected wallet');
  assert.match(z, /room = quick && wallet && wallet\.room\(sats\);\s*if \(nwc && room\) return wallet\.quick/, 'paid at once only after a real press and within the limits');
  assert.ok(z.indexOf('wallet.unlock()') < z.indexOf('wallet.room('), 'the saved limits are open before they are checked');
  assert.match(z, /sats >= 1 && sats <= 1000000/); assert.match(z, /HEX\.test\(d\.pubkey/);
  assert.match(shell, /case 'feed\.lightning': if \(INVOICE\.test\(d\.pr/, 'only invoices open a wallet');
  assert.match(shell, /case 'feed\.copy':\s*if \(INVOICE\.test\(d\.text[^)]*\) \|\| \/\^\(n\(pub\|event\|addr\)1/, 'clipboard takes invoices, Nostr addresses and https links only');
  assert.match(shell, /case 'feed\.author': if \(HEX\.test/); assert.match(shell, /case 'feed\.zapcheck': if \(HEX\.test/);
  assert.ok(!/webln|window\.nostr/.test(nap), 'the napplet never reaches a wallet or signer itself');
});
t('one-tap zaps: shell owns the secret, the amount, and the limits (ADR-0012)', () => {
  const shell = read('web/shell.js'), nap = readNap(), w = read('web/wallet.js'), html = read('web/index.html');
  const said = ['Your secret key stays in the signer', 'not for secrets']; // the words people read when connecting White Noise
  assert.ok(!/walletconnect|secret|nip44|HibikiNWC/i.test(said.reduce((t, w) => t.replace(w, ''), nap)), 'the napplet never sees the wallet connection');
  assert.ok(html.indexOf('src="wallet.js"') > 0 && html.indexOf('src="wallet.js"') < html.indexOf('src="shell.js"'), 'wallet.js loads before shell.js');
  const one = w.slice(w.indexOf('function room('), w.indexOf('// ---- settings dialog'));
  assert.match(shell, /d\.one \? wallet\.state\(\)\.tap/, 'a tap uses the shell\'s own amount, not the message');
  assert.match(one, /return sats <= l\.cap && l\.spent \+ sats <= l\.daily/, 'both limits');
  assert.ok(one.indexOf('spend(sats)') < one.indexOf("request('pay_invoice'"), 'counted before paying');
  assert.match(one, /Date\.now\(\) - lastTap < 600/, 'tap rate limit');
  assert.match(w, /var DEF = \{ tap: 21, cap: 1000, daily: 10000 \}/, 'owner-chosen defaults');
  assert.match(w, /nip44\.encrypt\(x\.owner\(\), JSON\.stringify\(o\)\)/, 'record encrypted to the owner');
  assert.match(w, /\['d', 'hibiki\/wallet'\]/);
  assert.ok(!/localStorage/.test(w), 'no raw storage: secrets only via the shell store fallback or sessionStorage');
  assert.match(w, /a\.pubkey !== W\.pk \|\| !L\.verify\(a\) \|\| !a\.tags\.some/, 'wallet answers are checked in the browser too');
  assert.match(shell, /case 'feed\.wallet': if \(wallet\) wallet\.open\(\); break;/);
  assert.match(shell, /send\('feed\.walletstate', s\)/); assert.match(nap, /m\.type === 'feed\.walletstate'/);
  assert.match(sh, /web\/wallet\.js web\/nwc\.js/, 'installer preflight lists the wallet files');
});
t('private groups: a new server with the saved key gets its copy back before the coordinator starts (ADR-0023)', () => {
  const had = sh.indexOf('had=1'), key = sh.indexOf('Keeps the saved key for ever'), back = sh.indexOf('if [[ -n "$had"'), start = sh.indexOf('systemctl enable "$CORDN_UNIT"');
  assert.ok(had > 0 && key > had && back > key && start > back, 'look for the key, then fetch, then start');
  assert.match(sh, /dist\/groupcopy\.mjs/); assert.match(sh, /service\/src\/keep\.ts service\/src\/groupcopy\.ts/);
});

t('private groups: the bundle matches its source, loads on first use, and the settings survive updates (ADR-0022)', () => {
  const size = gz('web/cordn.js'); console.log(`     private groups crypto (loaded on first use) ${size} B`);
  assert.ok(size <= 112 * 1024, `cordn ${size}`);
  assert.match(read('web/cordn.js').split('\n')[0], new RegExp(`ts-mls ${svcPkg.devDependencies['ts-mls'].replace(/\./g, '\\.')} `), 'built with the pinned ts-mls');
  assert.ok(!html.includes('cordn.js') && !napHtml.includes('cordn.js'), 'never on the first load');
  assert.match(sh, /web\/cordn\.js/); assert.match(sh, /service\/src\/cordn\.ts/);
  for (const k of ['HIBIKI_CORDN', 'HIBIKI_CORDN_RELAYS']) assert.ok(sh.includes(`\n${k}="\${${k}-$(envval ${k} "$ENV_FILE")}"\n`) && sh.includes(`\n${k}=\${${k}}\n`), `${k} is kept`);
  // The coordinator and the node must meet on the same relays.
  assert.ok(read('service/src/config.ts').includes(`'${/^CORDN_RELAYS="([^"]+)"/m.exec(sh)[1].replace(',', ' ')}'`), 'one list of relays');
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'tools/build-cordn.mjs'), '--check'], { encoding: 'utf8' });
  if (/Cannot find (package|module) 'esbuild'/.test(r.stderr)) { console.log('     (esbuild not installed; rebuild check skipped)'); return; }
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
t('White Noise groups: the bundle matches its source and loads only once White Noise is connected (ADR-0026)', () => {
  const size = gz('web/marmot.js'), v = svcPkg.devDependencies['@internet-privacy/marmot-ts']; console.log(`     White Noise engine (loaded once connected) ${size} B`);
  assert.ok(size <= 320 * 1024, `marmot ${size}`);
  assert.match(v, /^\d+\.\d+\.\d+$/, 'marmot-ts pinned exactly');
  assert.ok(read('web/marmot.js').split('\n')[0].includes(`marmot-ts ${v} `), 'built with the pinned marmot-ts');
  assert.ok(!html.includes('marmot.js') && !napHtml.includes('marmot.js'), 'never on the first load');
  assert.match(sh, /web\/marmot\.js/); assert.match(sh, /service\/src\/marmot\.ts/);
  for (const k of [450, 10050, 30443]) assert.match(read('web/signer.js'), new RegExp(`\\[27235,[^\\]]*\\b${k}\\b`), `a new signer connection asks for ${k}`);
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'tools/build-marmot.mjs'), '--check'], { encoding: 'utf8' });
  if (/Cannot find (package|module) 'esbuild'/.test(r.stderr)) { console.log('     (esbuild not installed; rebuild check skipped)'); return; }
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
t('wallet crypto bundle matches its source and pinned versions', () => {
  const head = read('web/nwc.js').split('\n')[0];
  assert.match(head, new RegExp(`nostr-tools ${lock.packages['node_modules/nostr-tools'].version.replace(/\./g, '\\.')} .*esbuild ${svcPkg.devDependencies.esbuild.replace(/\./g, '\\.')}`));
  assert.match(svcPkg.devDependencies.esbuild, /^\d+\.\d+\.\d+$/, 'esbuild pinned exactly');
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'tools/build-nwc.mjs'), '--check'], { encoding: 'utf8' });
  if (/Cannot find (package|module) 'esbuild'/.test(r.stderr)) { console.log('     (esbuild not installed; rebuild check skipped)'); return; }
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
t('the service passes the type check, which stays off the server (ADR-0015)', () => {
  for (const x of ['typescript', '@types/node']) assert.match(svcPkg.devDependencies[x], /^\d+\.\d+\.\d+$/, `${x} pinned exactly`);
  assert.match(sh, /prune --omit=dev[^]{0,120}&& rm -rf node_modules\/typescript /, 'npm prune keeps it, so the installer removes it');
  const tsc = path.join(ROOT, 'service/node_modules/typescript/bin/tsc');
  if (!fs.existsSync(tsc)) { console.log('     (typescript not installed; type check skipped)'); return; }
  const r = cp.spawnSync(process.execPath, [tsc, '-p', path.join(ROOT, 'service'), '--pretty', 'false'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout || r.stderr);
});
t('sign-in: any NIP-46 signer, no signer relay, the browser talks only to Hibiki (ADR-0008)', () => {
  const s = read('web/signer.js'), shell = read('web/shell.js'), cfg = read('service/src/config.ts');
  assert.ok(!/WebSocket|fetch\(|XMLHttp/.test(s + shell.replace(/return fetch\(API/, '')), 'no direct connections');
  assert.ok(!/powr\.build|clave|amber|nsec\.app|primal/i.test(s + shell + cfg), 'no signer or signer relay is named');
  assert.match(cfg, /signerRelays: list\(.*'wss:\/\/relay\.ditto\.pub wss:\/\/offchain\.pub wss:\/\/relay\.nostr\.net'/);
  assert.ok(!/Buffer|process\.|require\(/.test(read('web/qr.mjs')), 'the QR encoder also runs in browsers');
  assert.match(s, /m\.result === pair\.secret/, 'the one-time secret is checked');
  assert.match(sh, /HIBIKI_SIGNER_RELAYS=/, 'the owner\'s relay choice survives updates');
  assert.ok(html.indexOf('src="signer.js"') > 0 && html.indexOf('src="signer.js"') < html.indexOf('src="shell.js"'));
  assert.ok(!/HibikiSigner|nostrconnect|bunker/i.test(readNap()), 'the napplet never sees the signer');
});
t('columns: draggable, remembered divider, hidden on phones', () => {
  const nap = readNap(), css = read('web/napplet.css'), shell = read('web/shell.js');
  assert.match(nap, /role: 'separator', 'aria-orientation': 'vertical'/);
  assert.match(nap, /ArrowLeft/); assert.match(nap, /dblclick/);
  assert.match(nap, /d\[k\] = S\[k\]; tell\('feed\.pref', d\)/);
  assert.match(shell, /\['split', 'csplit'\]\.forEach\(function \(k\) \{ if \(d\[k\] === 0 \|\| \(d\[k\] >= 280 && d\[k\] <= 1600\)\)/, 'shell bounds both stored widths');
  assert.match(shell, /csplit: store\.get\('csplit', 0\)/, 'Circle keeps its own width (ADR-0018)');
  assert.match(css, /calc\(100% - 400px\)/, 'the feed column keeps at least 400px');
  assert.match(css, /max-width:860px\)\{\.split\{display:none\}/);
});
t('Circle: compact rows, the whole post beside them, nothing hidden shows in a row (ADR-0018)', () => {
  const c = read('web/sec-circle.js'), core = read('web/napplet.js'), css = read('web/napplet.css');
  assert.ok(!/noteCard/.test(c), 'the list has rows, not cards');
  const gist = new Function('plain', 'host', fnSrc(c, 'gist') + '; return gist;')((t) => (t || '').trim(), () => 'a.com');
  const it = (x) => ({ content: '', media: [], links: [], ...x });
  assert.equal(gist(it({ cw: 'spoiler', content: 'the butler' })), 'Content warning: spoiler', 'a warned post keeps its words to itself');
  assert.equal(gist(it({ content: 'hi' })), 'hi');
  assert.equal(gist(it({ media: [{ type: 'image' }, { type: 'image' }] })), '2 photos');
  assert.equal(gist(it({ media: [{ type: 'audio' }] })), 'Audio');
  assert.equal(gist(it({ links: [{ url: 'x' }] })), 'Link to a.com');
  assert.match(fnSrc(c, 'row'), /avatar\(it\.pubkey[\s\S]*prof\(it\.pubkey\)\.name/, 'every row shows who posted it');
  for (const f of ['mediaPanel', 'mediaBlock', 'linkSummary', 'quoteCard', 'cover', 'panelActs']) assert.ok(new RegExp(`${f}\\(`).test(fnSrc(c, 'post')), `the open post uses ${f}`);
  assert.match(core, /\.card\[tabindex\],\.cr'/, 'J and K walk the rows too');
  assert.match(c, /ArrowDown/); assert.match(c, /min-width:861px/, 'phones start on the list');
  assert.match(core, /was = drafts\[k\]/, 'a half-written reply is kept');
  assert.match(css, /\.cr\{[^}]*height:48px/);
});
t('conversation: names open profiles, Reply opens a form under that comment', () => {
  const nap = readNap();
  assert.match(nap, /function who\(pk/); assert.match(nap, /function personPage\(/);
  assert.match(nap, /function composer\(/); assert.match(nap, /myReplies/, 'your reply shows at once');
  assert.match(nap, /posted ' \+ \w+\.dup \+ ' times|dup \+ ' times/, 'collapsed duplicates are labelled');
});
t('old deploy access is gone (ADR-0007 retires ADR-0002)', () => {
  for (const f of ['ops', '.github/workflows/deploy.yml']) assert.ok(!fs.existsSync(path.join(ROOT, f)), f);
});
t('installer: Caddy checked first, nothing live before validation, rollback restores every file (ADR-0007)', () => {
  assert.ok(sh.startsWith('#!/usr/bin/env bash') && /set -euo pipefail/.test(sh));
  assert.ok(!/nginx|torii|7777|CONTINUUM/i.test(sh), 'no nginx, Torii Base or local relay left');
  const at = (x) => { const i = sh.indexOf(x); assert.ok(i > 0, x); return i; };
  const order = [at('fix that first (nothing was changed)'), at('is already in use'), at('RELEASE_DIR="${RELEASES}/'), at('cat > "$SITE_FILE"'), at('Caddy rejected the site file'), at('systemctl stop "$UNIT"'), FLIP, at('did not report v'), at('Caddy did not reload')];
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'order of steps');
  const rb = sh.slice(at('rollback() {'), at('everything was put back as it was'));
  for (const f of ['SITE', 'ENV', 'UNIT']) assert.ok(rb.includes(`"$${f}_BACKUP" "$${f}_FILE"`), `${f} restored`);
  assert.ok(![...sh.matchAll(/kobo/gi)].length, 'no server-specific names');
  assert.match(sh, /runuser -u "\$\{CADDY_USER:-root\}"/, 'validates as the Caddy user, not root');
  assert.match(sh, /NPM" ci --ignore-scripts[^]*run --silent build[^]*prune --omit=dev --ignore-scripts/, 'one file is built, then the bundler goes (ADR-0013)');
  assert.match(sh, /KEEP_RELEASES=2\n/, 'current release plus one spare (ADR-0003)');
  assert.match(sh, /\[\[ "\$RELEASES\/\$d" == "\$CUR" \]\] \|\| rm -rf/, 'never removes the live release');
});
t('installer: a private Node only when needed, pinned and checksum-checked', () => {
  assert.match(sh, /NODE_VERSION="v22\.\d+\.\d+"/);
  assert.equal((sh.match(/NODE_SHA_(x64|arm64)="[0-9a-f]{64}"/g) || []).length, 2);
  assert.ok(sh.indexOf('sha256sum -c') < sh.indexOf('tar -xzf'), 'checked before unpacking');
});
t('installer: compacts the event store with the service stopped, before the flip (ADR-0003)', () => {
  const test = sh.indexOf('Caddy rejected the site file'), stop = sh.indexOf('systemctl stop "$UNIT"'), run = sh.indexOf('service/dist/compact.mjs" "${DATA_DIR}/events.db"');
  assert.ok(test > 0 && stop > test && run > stop && FLIP > run, 'validate, stop, compact, then flip');
  assert.match(sh, /runuser -u "\$SVC_USER" -- env SQLITE_TMPDIR="\$DATA_DIR"/, 'runs as the service user, temp files on the data disk');
  assert.match(sh, /warning: event store compaction failed; continuing/, 'a failed compaction does not break the deploy');
  for (const f of ['service/src/eventdb.ts', 'service/src/schema.ts', 'service/src/compact.ts', 'service/src/links.ts']) assert.ok(sh.includes(f), `preflight lists ${f}`);
  assert.ok(!/VACUUM INTO|backups/.test(read('service/src/compact.ts')), 'no backup code: the store is a relay cache (ADR-0003)');
});
t('feed service keeps one version per replaceable slot (ADR-0003)', () => {
  const srv = read('service/src/server.ts');
  assert.match(srv, /new HibikiEventDatabase\(/); assert.ok(!/new NativeSqliteEventDatabase\(/.test(srv));
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/adr/0003-event-store-replacement.md')), 'ADR-0003');
});
t('installer: image backend falls back from sharp to libvips on CPUs without x86-64-v2', () => {
  const probe = sh.indexOf("import('sharp')"), apt = sh.indexOf('apt-get install -y -qq --no-install-recommends libvips-tools');
  assert.ok(probe > 0 && apt > probe && FLIP > apt, 'probe sharp, then install libvips-tools, before going live');
  assert.match(sh, /IMG="copy"/);
});
t('installer: service is unprivileged, loopback-only, memory-capped, keeps its secret', () => {
  for (const d of ['User=${SVC_USER}', 'NoNewPrivileges=yes', 'ProtectSystem=strict', 'ProtectHome=yes', 'PrivateTmp=yes', 'MemoryMax=', 'CapabilityBoundingSet=', 'ReadWritePaths=${DATA_DIR}', 'RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX'])
    assert.ok(sh.includes(d), d);
  assert.match(sh, /reverse_proxy 127\.0\.0\.1:\$\{PORT\} \{\n\t\t\theader_up X-Real-IP \{remote_host\}/, 'sign-in rate limit sees the visitor, not Caddy');
  assert.match(sh, /SECRET="\$\(envval HIBIKI_SECRET "\$ENV_FILE"\)"/, 'secret survives upgrades');
  assert.match(sh, /install -m 0640 -o root -g "\$SVC_USER" "\$ENV_NEW" "\$ENV_FILE"/);
  assert.ok(!/HIBIKI_DEV/.test(sh), 'the dev auth bypass is never configured by the installer');
});
t('GPL-3.0 licence present and declared', () => {
  assert.match(read('LICENSE'), /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  assert.equal(pkg.license, 'GPL-3.0-or-later'); assert.equal(svcPkg.license, 'GPL-3.0-or-later');
});
t('event model adds no new kinds', () => {
  const em = read('docs/event-model.md');
  const kinds = new Set([...em.matchAll(/"kind":\s*(\d+)/g)].map((m) => Number(m[1])));
  for (const k of kinds) assert.ok([0, 1984, 10000, 10040, 30004, 30078, 30382, 30383, 30384, 30385].includes(k), `unexpected kind ${k}`);
});
t('ADR-0001 is accepted at rev 4 and the event model is accepted', () => {
  assert.ok(/Status:\s*\*{0,2}Accepted\*{0,2},? rev(ision)? 4/i.test(read('docs/adr/0001-personalised-discovery.md')), 'ADR-0001 status');
  assert.ok(/Status:\s*\*{0,2}Accepted/i.test(read('docs/event-model.md')), 'event model status');
});
t('node_modules and local data are never committed', () => {
  const gi = read('.gitignore');
  assert.match(gi, /node_modules\//); assert.match(gi, /\*\.db/);
});
t('lean event store: one tag copy, deletions honoured, engagement window (ADR-0004)', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/adr/0004-lean-event-store.md')), 'ADR-0004');
  const schema = read('service/src/schema.ts');
  assert.match(schema, /WITHOUT ROWID/); assert.match(schema, /WHERE 0/, 'placeholder index');
  const server = read('service/src/server.ts');
  assert.match(server, /withDeletions\(store\)/, 'the live store honours NIP-09');
  assert.match(read('service/src/config.ts'), /HIBIKI_ENGAGE_DAYS/);
  // Follow lists have no tag rows, so nothing may query them by tag.
  for (const f of fs.readdirSync(path.join(ROOT, 'service/src')))
    assert.ok(!/kinds:\s*\[[^\]]*\b3\b[^\]]*\][^}]*'#/.test(read('service/src/' + f)), `${f} queries kind 3 by tag`);
});
t('news link quality: links read in the background, articles only, lead card (ADR-0005)', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'docs/adr/0005-news-link-quality.md')), 'ADR-0005');
  const server = read('service/src/server.ts'), links = read('service/src/links.ts'), proxy = read('service/src/proxy.ts');
  assert.match(server, /makeLinks\(/, 'the server reads shared links'); assert.match(server, /warmLinks\(\)/);
  assert.match(server, /\.unref\(\)/, 'background timers do not hold the process');
  assert.match(links, /fetchMeta/, 'links go through the link proxy (safefetch), never a new fetch path');
  assert.ok(!/\bfetch\(/.test(links), 'links.ts makes no direct requests');
  assert.match(proxy, /function signed\(/, 'previews are cached raw and signed when read');
  assert.match(readNap(), /storyCard\(list\[0\], true\)/, 'News opens with a lead card');
});
t('napplet parts: fixed names, same-origin only, every name they use is defined (ADR-0006)', () => {
  const core = read('web/napplet.js');
  const names = core.match(/var PARTS = \{([^}]+)\}/)[1].match(/\w+(?=:)/g).sort();
  assert.deepEqual(names, PART_FILES.map((f) => f.slice(8, -3)).sort(), 'PARTS lists exactly the sec-*.js files');
  assert.equal((core.match(/createElement\('script'\)/g) || []).length, 1, 'one script loader');
  assert.match(core, /if \(!PARTS\[n\]\) return Promise\.reject/, 'unknown names are refused');
  assert.match(core, /el\.setAttribute\('src', 'sec-' \+ n \+ '\.js'\)/, 'relative, same-origin file names only');
  assert.match(sh, /web\/sec-\*\.js/, 'the installer checks the part files');
  const kit = core.match(/var K = \{([^}]+)\}/)[1];
  const GLOBALS = new Set('Array Object Math Date Number String JSON Promise Error Boolean RegExp Set Map URL window document parent setTimeout clearTimeout setInterval clearInterval requestAnimationFrame encodeURIComponent decodeURIComponent parseInt parseFloat isNaN isFinite Intl navigator crypto Uint8Array getComputedStyle IntersectionObserver matchMedia Event CSSStyleSheet MediaMetadata HibikiNap function if for while switch return typeof catch new'.split(' '));
  for (const f of PART_FILES) {
    const src = read(f), name = f.slice(8, -3);
    assert.match(src, new RegExp(`^HibikiNap\\.def\\('${name}', function \\(K\\) \\{`, 'm'), `${f} registers as ${name}`);
    const hdr = src.split('\n').find((l) => /^  const \{ .* \} = K;/.test(l)) || '';
    const fromK = hdr.slice(0, -5).match(/\w+/g).slice(1), has = new Set(kit.match(/\w+/g));
    for (const n of fromK) assert.ok(has.has(n), `${f}: ${n} is in the kit`);
    const known = new Set([...fromK, ...[...src.matchAll(/\bfunction (\w+)|\bvar (\w+)|, (\w+) = /g)].map((m) => m[1] || m[2] || m[3])].concat([...src.matchAll(/\bfunction \w*\s*\(([^)]*)\)/g)].flatMap((m) => m[1].split(/\s*,\s*/))));
    const code = src.replace(/'(?:[^'\\\n]|\\.)*'/g, "''").replace(/`[^`]*`/g, "''").replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/([=(,:!&|?]\s*)\/(?:[^/\\\n[]|\\.|\[(?:[^\]\\]|\\.)*\])+\/[gimsuy]*/g, '$1RE');
    for (const m of code.matchAll(/(?<![\w.$])([A-Za-z_]\w*)\s*\(/g))
      assert.ok(known.has(m[1]) || GLOBALS.has(m[1]), `${f} calls ${m[1]}, which it neither defines nor takes from the kit`);
  }
});

t('news preferences: the shell keeps only well-formed, bounded values (v0.2.13)', () => {
  const shell = read('web/shell.js');
  assert.match(shell, /case 'feed\.news':[^\n]*store\.set\('news', newsPrefs\(/, 'saved through newsPrefs');
  assert.match(shell, /news: store\.get\('news', null\)/, 'handed back on init');
  const newsPrefs = new Function(fnSrc(shell, 'newsPrefs') + '; return newsPrefs;')();
  const many = Array.from({ length: 150 }, (_, i) => `s${i}.com`);
  const p = newsPrefs({ followsOnly: 'yes', sort: 'evil', hidden: ['ok.com', 'Bad Site', '<x>', 7, ...many], trusted: 'x', read: ['abcdefgh', 'no', 'x'.repeat(65)], seen: 1e12 });
  assert.equal(p.followsOnly, false); assert.equal(p.sort, 'top');
  assert.equal(p.hidden.length, 100); assert.ok(p.hidden.every((d) => /^[a-z0-9.-]{1,80}$/.test(d)));
  assert.deepEqual(p.trusted, []); assert.deepEqual(p.read, ['abcdefgh']); assert.equal(p.seen, 0);
  assert.deepEqual(newsPrefs({ followsOnly: true, sort: 'latest', seen: 1700000000.7 }), { followsOnly: true, sort: 'latest', hidden: [], trusted: [], read: [], seen: 1700000000 });
});
t('news preferences: hidden sites go, follows-only filters, trusted sites get the rank flag (v0.2.13)', () => {
  const core = read('web/napplet.js');
  const mk = (S) => new Function('S', fnSrc(core, 'storyPrefs') + '; return storyPrefs;')(S);
  const list = () => [{ domain: 'a.com', inCircle: 1, f: {} }, { domain: 'b.com', inCircle: 0, f: {} }, { domain: 'c.com', inCircle: 2, f: {} }];
  const S = { news: { hidden: ['c.com'], trusted: ['a.com'], followsOnly: false } };
  const out = mk(S)(list());
  assert.deepEqual(out.map((c) => c.domain), ['a.com', 'b.com']); assert.equal(out[0].f.t, 1); assert.equal(out[1].f.t, 0);
  S.news.followsOnly = true;
  assert.deepEqual(mk(S)(list()).map((c) => c.domain), ['a.com']);
  const news = read('web/sec-news.js'), today = read('web/sec-today.js');
  for (const x of ["'Top'", "'Latest'", "'Most discussed'", "'Follows only'", "' new since your last visit'"]) assert.ok(news.includes(x), `News has ${x}`);
  assert.match(news, /by: 'domain'/, 'News caps each domain, not each display name');
  assert.match(today, /storyPrefs\(/, 'Today honours the same preferences');
  assert.match(core, /' more'/, 'a story card offers the other comments');
  assert.match(core, /Also covered by/, 'the panel lists the other outlets');
});
t('your picture opens a menu with your profile, settings and sign out; pictures and mentions open profiles (v0.2.18)', () => {
  const core = read('web/napplet.js'), menu = fnSrc(core, 'meMenu');
  assert.match(core, /'aria-label': 'Your menu'[^\n]*\}, meMenu\)/, 'the top-right picture opens it');
  for (const x of [/'Your profile', function \(\) \{ person\(me\)/, /'Your signal and settings', function \(\) \{ go\('signal'\)/, /'Sign out', function \(\) \{ tell\('feed\.logout'\)/]) assert.match(menu, x);
  assert.match(read('web/shell.js'), /case 'feed\.logout'/, 'the shell signs you out');
  assert.match(core, /closest\('\.av\.pk'\)[^\n]*person\(a\.dataset\.pk\)/, 'a picture opens the profile');
  assert.match(core, /who\(pk, null, '@'\)/, 'a mention opens the profile');
  assert.match(read('web/sec-person.js'), /p\.site/, 'the profile shows the website');
});
t('every kind of card can be shared: repost, quote or copy a link from its own bar (ADR-0011)', () => {
  const core = read('web/napplet.js'), share = read('web/sec-share.js'), sh2 = read('web/shell.js');
  const bar = core.slice(core.indexOf('function shareActs'), core.indexOf('function zapsOf'));
  for (const x of ['Repost', 'Quote post', 'Copy link', 'Copy Nostr address']) assert.ok(bar.includes(`'${x}'`), x);
  for (const [, f] of bar.matchAll(/', '(repost|compose|link|addr)'/g)) assert.match(share, new RegExp(`${f}: ${f}`), `the bar can call ${f}`);
  assert.ok(!/K\.menu|aria-haspopup/.test(share + bar), 'no menu in the way');
  assert.match(core, /icon\('reply'\), h\('span', \{ class: 'w' \}, ' Reply'\)/, 'Reply has a speech bubble');
  assert.match(share, /if \(S\.reposted\[it\.id\]\) return/, 'a double tap reposts once');
  for (const f of ['web/sec-read.js', 'web/sec-watch.js', 'web/napplet.js']) assert.match(read(f), /(shareActs|cActs)\(/, `${f} has a share button`);
  assert.match(bar, /m\[what\]\(it, redraw \|\| function/); assert.match(share, /function compose\(it, draw, was\)/); assert.match(share, /compose\(it, null, o\)/, 'the quote box starts empty: the bar\'s second value is never its text');
  assert.match(core, /share: 1/, 'the share code loads on first use');
  assert.match(sh2, /'feed\.share'/, 'the shell asks the node for the link');
  assert.match(sh2, /KINDS = [^\n]*16/, 'the shell signs reposts of articles, videos and pictures');
  const rx = sh2.match(/case 'feed\.copy':[^]{0,260}/)[0];
  assert.match(rx, /https:/, 'https links only');
  assert.doesNotMatch(readNap(), /navigator\.clipboard|njump/, 'the sandboxed page neither writes the clipboard nor builds links');
});
t('a full profile fills the right-hand column (v0.2.19)', () => {
  const p = read('web/sec-person.js');
  for (const x of ['m.follows', 'm.knownPks', 'banner']) assert.ok(p.includes(x), x);
  assert.match(p, /Full profile/, 'phones get a button for it');
});
t('Caddy is reloaded only when its site file changed; served scripts lose their comment lines (ADR-0010)', () => {
  assert.match(sh, /cmp -s "\$SITE_BACKUP" "\$SITE_FILE"/);
  assert.ok(sh.indexOf('SITE_CHANGED=1') < sh.indexOf('rollback() {'), 'known before anything can be rolled back');
  const reloads = sh.split('\n').filter((l) => /^[^#]*systemctl reload caddy/.test(l));
  assert.equal(reloads.length, 2); for (const l of reloads) assert.match(l, /\$SITE_CHANGED/);
  const strip = sh.match(/^sed -i '([^']+)' "\$RELEASE_DIR"\/web\/\{([^}]+)\}\.js$/m);
  assert.deepEqual([strip[1], strip[2]], ['/^ *\\/\\/ /d', 'napplet,rank,shell,signer,wallet,podpay,sec-*'], 'the size test measures the same files');
  for (const f of WEB_JS.filter((x) => SHIPPED.test(x))) {
    const js = shipped(f); assert.doesNotMatch(js, /^ *\/\/ /m);
    cp.execFileSync(process.execPath, ['--check', '-'], { input: js });
  }
});

t('no text is smaller than 13 pixels (ADR-0017)', () => {
  for (const f of ['web/hibiki.css', 'web/napplet.css', 'web/shell.css', 'web/index.html', 'web/napplet.html', 'web/shell.js', 'web/wallet.js', 'web/signer.js', ...NAP_FILES])
    for (const [all, px] of read(f).matchAll(/font(?:-size)?:[^;}'"]*?\b(\d+(?:\.\d+)?)px/g)) assert.ok(Number(px) >= 13, `${f}: ${all}`);
});
t('keys never publish or pay, and stay out of the way while you type (ADR-0017)', () => {
  const core = read('web/napplet.js'), keys = fnSrc(core, 'keys');
  assert.doesNotMatch(keys, /zap|like|propose|rpc\(/i);
  assert.match(keys, /e\.ctrlKey \|\| e\.metaKey \|\| e\.altKey/); assert.match(keys, /TEXTAREA\|INPUT/); assert.match(keys, /querySelector\('\.modal'\)/);
  assert.match(core, /if \(!stay && panelOpen\(\) && held\(V\.panel\)\) return;/, 'Escape never closes over a half-written reply');
  assert.match(core, /drafts\[k\] = em; if \(was && was\.text\) em\.back\(was\);/, 'moving to another post keeps the words, by key or by mouse (ADR-0018)');
  assert.doesNotMatch(readNap(), /['> ][Tt]ap (to|the|a|any)\b/, 'the words fit a computer');
});

console.log(`\n${passed} passed`);
