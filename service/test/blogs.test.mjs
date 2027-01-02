import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { findBlogs, findSites } from '../src/blogs.ts';

const f = pathToFileURL(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blogs-')), 'b.gz'));
fs.writeFileSync(f, zlib.gzipSync(['Notes\thttps://a.example/feed\tA log\tpottery kiln', 'Pottery Days\thttps://b.example/feed\tClay and café life\tglaze', 'Cart\thttps://c.example/feed\tShopping\t'].join('\n') + '\n'));

test('a blog is found by its name, description or subjects, best first', async () => {
  const r = await findBlogs('Pottery', undefined, f);
  assert.deepEqual(r.list.map((b) => b.name), ['Pottery Days', 'Notes']); assert.equal(r.n, 2);
  assert.equal((await findBlogs('cafe glaze', undefined, f)).n, 1, 'accents do not matter and every word must match');
  assert.equal((await findBlogs('art', undefined, f)).n, 0, 'a word inside another does not count');
  assert.equal((await findBlogs('(((', undefined, f)).n, 0);
  assert.equal((await findBlogs('pottery', (u) => u.includes('b.example'), f)).n, 1, 'one you follow is left out');
});

test('sites keep the directory order; silent ones, repeats and search pages go', async () => {
  const now = Date.now(), site = (u, o = {}) => ({ feedId: 'feed/' + u, title: u, website: 'http://www.x.example/blog', lastUpdated: now, velocity: 2.4, ...o });
  const body = { results: [site('http://z.example/feed'), site('http://a.example/feed'), site('http://z.example/feed'), site('http://old.example/feed', { lastUpdated: now - 200 * 86400000 }), site('http://star.example/feed', { lastUpdated: 0, featured: true }), site('http://news.google.com/news?q=x'), site('javascript:alert(1)')] };
  let asked = ''; const l = await findSites('clay & fire', undefined, async (u) => { asked = u; return { body: Buffer.from(JSON.stringify(body)) }; });
  assert.deepEqual(l.map((s) => s.u), ['https://z.example/feed', 'https://a.example/feed', 'https://star.example/feed']);
  assert.ok(asked.endsWith('query=clay%20%26%20fire')); assert.equal(l[0].h, 'x.example'); assert.equal(l[0].w, 'https://www.x.example/blog'); assert.equal(l[0].week, 2);
});
