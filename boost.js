// Makes the games run smoothly on tablets: simpler far-away shapes, cheaper paint and shadows, fewer dots, no surprise loading.
// Only runs inside the app (#app=1). Loaded right after three.js, before the game.
(() => {
  const q = new URLSearchParams(location.hash.slice(1)); if (q.get('app') === null || q.get('boost') === 'off') return;
  const run = document.currentScript.dataset.run !== undefined, KEY = 'goofy:speed:' + location.pathname.split('/').at(-2), RATIO = [1.25, 1, .85, .7], real = devicePixelRatio;
  let level = 1; try { level = Math.min(3, Math.max(1, +(q.get('level') ?? localStorage.getItem(KEY)) || 1)); } catch {}
  const ratio = () => Math.min(real, RATIO[level]); Object.defineProperty(window, 'devicePixelRatio', { get: ratio, configurable: true }); window.BOOST = true;

  // fewer triangles: points that are close together become one; sharp edges stay sharp
  // loose parts of a shape (a button, a nose, an eye): small ones are left exactly as they are
  function parts(g) {
    const p = g.attributes.position, ix = g.index, N = p.count, up = new Uint32Array(N), seen = new Map(), find = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
    for (let i = 0; i < N; i++) { const k = p.getX(i).toFixed(4) + ',' + p.getY(i).toFixed(4) + ',' + p.getZ(i).toFixed(4), j = seen.get(k); if (j === undefined) seen.set(k, i); up[i] = j ?? i; }
    const M = ix ? ix.count : N, at = i => ix ? ix.getX(i) : i; for (let i = 0; i < M; i += 3) { const a = find(at(i)); up[find(at(i + 1))] = a; up[find(at(i + 2))] = find(a); }
    const id = new Uint32Array(N), box = new Map(); for (let i = 0; i < N; i++) { const a = id[i] = find(i); let b = box.get(a); if (!b) box.set(a, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]); const q = [p.getX(i), p.getY(i), p.getZ(i)]; for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k]); b[k + 3] = Math.max(b[k + 3], q[k]); } }
    for (let i = 0; i < M; i += 3) box.get(id[at(i)])[6]++; const size = new Map(); for (const [a, b] of box) size.set(a, [Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]), b[6]]); return { id, size };
  }
  function cluster(g, cells, pt) {
    const p = g.attributes.position, n = g.attributes.normal, N = p.count, ix = g.index; g.computeBoundingBox(); const b = g.boundingBox, s = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) / cells || 1, cell = new Map(), keys = new Map(), of = new Uint32Array(N), where = [], sum = [], first = [], nor = [];
    for (let i = 0; i < N; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), part = pt.size.get(pt.id[i]), c = pt.size.size > 1 && part[1] >= 24 && part[0] < s * 6 ? 'v' + i : pt.id[i] + ':' + (Math.floor((x - b.min.x) / s) + 2048 * (Math.floor((y - b.min.y) / s) + 2048 * Math.floor((z - b.min.z) / s))); let ci = cell.get(c); if (ci === undefined) { cell.set(c, ci = sum.length); sum.push([0, 0, 0, 0]); } const q = sum[ci]; q[0] += x; q[1] += y; q[2] += z; q[3]++; const nx = n ? n.getX(i) : 0, ny = n ? n.getY(i) : 0, nz = n ? n.getZ(i) : 0, k = ci * 64 + (Math.round(nx * 1.3) + 1) * 16 + (Math.round(ny * 1.3) + 1) * 4 + Math.round(nz * 1.3) + 1; let v = keys.get(k); if (v === undefined) { keys.set(k, v = first.length); first.push(i); where.push(ci); nor.push([0, 0, 0]); } nor[v][0] += nx; nor[v][1] += ny; nor[v][2] += nz; of[i] = v; }
    const out = [], M = ix ? ix.count : N; for (let i = 0; i < M; i += 3) { const a = of[ix ? ix.getX(i) : i], c = of[ix ? ix.getX(i + 1) : i + 1], d = of[ix ? ix.getX(i + 2) : i + 2]; if (where[a] !== where[c] && where[c] !== where[d] && where[a] !== where[d]) out.push(a, c, d); } return { out, first, where, sum, nor };
  }
  const slim = new Map();
  function simplify(g, keep) {
    if (slim.has(g)) return slim.get(g); if (!g.attributes.position) return g; let r = g; const at = Object.entries(g.attributes), tris = (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3;
    if (tris >= 150 && !g.groups.length && !Object.keys(g.morphAttributes).length && g.drawRange.count === Infinity && !at.some(([, a]) => a.isInstancedBufferAttribute || a.isInterleavedBufferAttribute || a.usage !== THREE.StaticDrawUsage)) {
      const pt = parts(g); let lo = 4, hi = 160, best; for (let i = 0; i < 7; i++) { const c = (lo + hi) / 2, t = cluster(g, c, pt); if (t.out.length / 3 > tris * keep) hi = c; else { lo = c; best = t; } }
      if (best && best.out.length / 3 > tris * keep * .4) { r = new THREE.BufferGeometry(); const V = best.first.length; for (const [name, a] of at) { const arr = new a.array.constructor(V * a.itemSize); for (let v = 0; v < V; v++) for (let k = 0; k < a.itemSize; k++) arr[v * a.itemSize + k] = a.array[best.first[v] * a.itemSize + k]; r.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized)); }
        const P = new Float32Array(V * 3), Q = new Float32Array(V * 3); for (let v = 0; v < V; v++) { const s = best.sum[best.where[v]], n = best.nor[v], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) { P[v * 3 + k] = s[k] / s[3]; Q[v * 3 + k] = n[k] / l; } } r.setAttribute('position', new THREE.BufferAttribute(P, 3)); if (g.attributes.normal) r.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); r.setIndex(best.out); if (g.boundingSphere) r.boundingSphere = g.boundingSphere.clone(); }
    } slim.set(g, r); slim.set(r, r); return r;
  }

  const paint = new WeakSet(); let gl, scene, cam, list = [], count = 0, suns = [], todo = [];
  const cheap = m => { if (!m || paint.has(m)) return; paint.add(m); if (m.isMeshPhysicalMaterial) { if (m.clearcoat) m.clearcoat = 0; if (m.sheen) m.sheen = 0; if (m.iridescence) m.iridescence = 0; if (m.transmission) { m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, .45); } } };
  function scan() {
    list = []; suns = []; todo = []; for (const root of scene.children) { if (root.isLight) { if (root.castShadow || root.userData.sun) { root.userData.sun = 1; suns.push(root); } continue; } const ms = []; root.traverse(o => { if (!o.isMesh) return; [].concat(o.material).forEach(cheap); if (!o.isSkinnedMesh && (o.isInstancedMesh || run)) { const keep = o.isInstancedMesh ? .5 : root.children.length > 4 ? .65 : .4; if (count === 1 || slim.has(o.geometry)) o.geometry = simplify(o.geometry, keep); else todo.push([o, keep]); } if (run) o.userData.was ??= [o.layers.mask, o.castShadow]; ms.push(o); }); if (run && ms.length && !ms.some(o => o.isInstancedMesh)) list.push([root, ms, -1]); }
  }
  function shadows() { for (const l of suns) { const size = level > 1 ? 512 : 1024; l.castShadow = level < 3; if (l.shadow.mapSize.x > size) { l.shadow.mapSize.set(size, size); l.shadow.map?.dispose(); l.shadow.map = null; } } }
  THREE.Scene.prototype.onBeforeRender = function (r, s, c) {
    if (!c || r.getRenderTarget()) return; gl = r; cam = c; if (scene !== s) { scene = s; count = 0; }
    if (count++ % 90 === 0) { scan(); if (count === 1) { if (r.shadowMap.type === THREE.PCFSoftShadowMap) r.shadowMap.type = THREE.PCFShadowMap; shadows(); } }
    for (let k = 0; todo.length && k < 1;) { const [o, keep] = todo.pop(); if (!slim.has(o.geometry)) k++; o.geometry = simplify(o.geometry, keep); }   // during a run: one new shape at a time, so nothing stutters
    if (count === 3) setTimeout(() => { try { gl.compile(scene, cam); scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.map) gl.initTexture(m.map); }); } catch {} }, 0);   // get every paint ready now, not in the middle of a run
    if (run) for (const e of list) { const z = e[0].position.z, far = z < -52 ? 1 : z > c.position.z + 9 ? 2 : 0; if (far === e[2]) continue; e[2] = far; for (const o of e[1]) { const [mask, cast] = o.userData.was; o.castShadow = far ? false : cast; o.layers.mask = far === 2 ? 0 : mask; } }   // no shadows far away, nothing behind you
  };

  // still slow? go down one step, and remember it for next time
  let n = 0, sum = 0, last = 0, wait = 0; const playing = () => !document.querySelector('.screen.show'), tick = t => { requestAnimationFrame(tick); const d = t - last; last = t; if (!gl || !playing() || d > 300) { n = sum = 0; wait = 40; return; } if (wait-- > 0) return; sum += d; if (++n < 60) return; const avg = sum / n; n = sum = 0; if (avg > 20.5 && level < 3 && q.get('level') === null) { level++; try { localStorage.setItem(KEY, level); } catch {} gl.setPixelRatio(ratio()); shadows(); dispatchEvent(new Event('resize')); wait = 60; } }; requestAnimationFrame(tick);
})();
