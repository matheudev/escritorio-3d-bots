// Caminhos para os bots andarem: grade de ocupação (paredes e móveis bloqueiam) e A* com atalho por linha de visão.
// Só roda quando um bot muda de destino; custa milissegundos.

export class NavGrid {
  constructor(minX, minZ, maxX, maxZ, cell = 0.15) {
    this.minX = minX; this.minZ = minZ; this.cell = cell;
    this.w = Math.ceil((maxX - minX) / cell); this.h = Math.ceil((maxZ - minZ) / cell);
    this.blocked = new Uint8Array(this.w * this.h);
  }
  ix(x) { return Math.max(0, Math.min(this.w - 1, Math.floor((x - this.minX) / this.cell))); }
  iz(z) { return Math.max(0, Math.min(this.h - 1, Math.floor((z - this.minZ) / this.cell))); }
  center(i, j) { return [this.minX + (i + 0.5) * this.cell, this.minZ + (j + 0.5) * this.cell]; }
  /** Bloqueia um retângulo (x0..x1, z0..z1), aumentado por `pad`. */
  block(x0, z0, x1, z1, pad = 0.12) {
    const i0 = this.ix(Math.min(x0, x1) - pad), i1 = this.ix(Math.max(x0, x1) + pad);
    const j0 = this.iz(Math.min(z0, z1) - pad), j1 = this.iz(Math.max(z0, z1) + pad);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.blocked[j * this.w + i] = 1;
  }
  free(i, j) { return i >= 0 && j >= 0 && i < this.w && j < this.h && !this.blocked[j * this.w + i]; }
  /** Célula livre mais próxima (busca em anéis). */
  nearestFree(x, z) {
    const ci = this.ix(x), cj = this.iz(z);
    if (this.free(ci, cj)) return [ci, cj];
    for (let r = 1; r < 30; r++) {
      let best = null, bd = Infinity;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r || !this.free(ci + di, cj + dj)) continue;
        const d = di * di + dj * dj;
        if (d < bd) { bd = d; best = [ci + di, cj + dj]; }
      }
      if (best) return best;
    }
    return [ci, cj];
  }
  lineFree(a, b) {
    let [x0, y0] = a; const [x1, y1] = b;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      if (!this.free(x0, y0)) return false;
      if (x0 === x1 && y0 === y1) return true;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** Caminho de (ax,az) a (bx,bz) em pontos [x,z] do mundo, já com o ponto exato do fim. */
  path(ax, az, bx, bz) {
    const s = this.nearestFree(ax, az), t = this.nearestFree(bx, bz);
    const W = this.w, N = W * this.h;
    const g = new Float32Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const si = s[1] * W + s[0], ti = t[1] * W + t[0];
    const heap = [[0, si]];
    g[si] = 0;
    const hfun = (k) => { const i = k % W, j = (k / W) | 0; return Math.hypot(i - t[0], j - t[1]); };
    const push = (f, k) => { heap.push([f, k]); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
    let found = false;
    while (heap.length) {
      const [, k] = pop();
      if (closed[k]) continue;
      closed[k] = 1;
      if (k === ti) { found = true; break; }
      const i = k % W, j = (k / W) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = i + di, nj = j + dj;
        if (!this.free(ni, nj) || (di && dj && (!this.free(i + di, j) || !this.free(i, j + dj)))) continue;
        const nk = nj * W + ni;
        const ng = g[k] + (di && dj ? 1.4142 : 1);
        if (ng < g[nk]) { g[nk] = ng; came[nk] = k; push(ng + hfun(nk), nk); }
      }
    }
    const pts = [];
    if (found) { for (let k = ti; k !== -1; k = came[k]) pts.push([k % W, (k / W) | 0]); pts.reverse(); }
    else pts.push(s, t);
    // atalho: mantém só os pontos que quebram a linha de visão
    const out = [pts[0]];
    let anchor = 0;
    for (let n = 2; n < pts.length; n++) if (!this.lineFree(pts[anchor], pts[n])) { out.push(pts[n - 1]); anchor = n - 1; }
    if (pts.length > 1) out.push(pts[pts.length - 1]);
    const world = out.map(([i, j]) => this.center(i, j));
    world[0] = [ax, az];
    world.push([bx, bz]);
    return world;
  }
}
