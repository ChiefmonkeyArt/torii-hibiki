// qr.ts — tells whether a picture holds a QR code, from its three corner
// squares, so a payment code never becomes a thumbnail (ADR-0029). It does not
// read the code. GPL-3.0-or-later.

/** `g` is one byte of brightness per pixel. */
export function hasQr(g: Uint8Array, w: number, h: number) {
  const dark = (x: number, y: number) => g[y * w + x] < 128;
  // A corner square reads dark 1, light 1, dark 3, light 1, dark 1 through its middle.
  const unit = (r: number[]) => { const u = (r[0] + r[1] + r[2] + r[3] + r[4]) / 7; return u >= 1.5 && [1, 1, 3, 1, 1].every((n, i) => Math.abs(r[i] - n * u) <= Math.max(1, n * u * 0.4)) ? u : 0; };
  const down = (x: number, y: number) => {
    const r = [0, 0, 0, 0, 0]; let a = y, b = y + 1;
    for (let k = 2; k >= 0; k--) while (a >= 0 && dark(x, a) === (k !== 1)) { r[k]++; a--; }
    for (let k = 2; k < 5; k++) while (b < h && dark(x, b) === (k !== 3)) { r[k]++; b++; }
    return unit(r);
  };
  const c: { x: number; y: number; u: number }[] = [];
  for (let y = 0; y < h && c.length < 60; y += 2) {
    const runs: number[] = [], ends: number[] = []; let n = 0;
    for (let x = 0; x < w; x++) { n++; if (x + 1 === w || dark(x, y) !== dark(x + 1, y)) { runs.push(n); ends.push(x + 1); n = 0; } }
    for (let i = dark(0, y) ? 0 : 1; i + 4 < runs.length; i += 2) {
      const u = unit(runs.slice(i, i + 5));
      if (!u) continue;
      const x = Math.round(ends[i + 2] - runs[i + 2] / 2), v = down(x, y);
      if (v && v / u < 1.5 && u / v < 1.5 && !c.some((f) => Math.abs(f.x - x) < u * 4 && Math.abs(f.y - y) < u * 4)) c.push({ x, y, u });
    }
  }
  // Three of them, alike in size, on the corners of an upright square that takes up
  // a good part of the picture. A small code inside a photo or artwork is fine.
  const like = (a: number, b: number, t: number) => Math.abs(a - b) <= t;
  return c.some((a) => c.some((b) => b.x - a.x > a.u * 12 && b.x - a.x + a.u * 7 > Math.min(w, h) * 0.3 && like(a.y, b.y, a.u * 3) && like(a.u, b.u, a.u * 0.4)
    && c.some((d) => like(d.x, a.x, a.u * 3) && like(d.y - a.y, b.x - a.x, a.u * 4) && like(a.u, d.u, a.u * 0.4))));
}
