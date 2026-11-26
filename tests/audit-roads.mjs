// What stands in the road? Builds the town in the dev page (client/dev-world.html), then sweeps every drive with horizontal rays through
// everything that is DRAWN (every mesh of the scene, not just the solids): the van's two drives (shared/town.js ROUTES) across the van's width
// + 0.6 and its length at heights 0.5..7.5 every ~1 stud, and the town's four lanes (4.5 off each road's middle) for the townsfolk's cars
// (2.4 wide, 2.4 high). Prints every cluster of drawn triangles the sweep touches, with where it is. Exit code 1 when anything is found.
//   node tests/audit-roads.mjs        (OUT_DIR / VITE_PORT as in look-world.mjs)
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
const freePort = () => new Promise((res) => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
process.env.VITE_PORT ||= String(await freePort());
process.env.OUT_DIR ||= path.join(os.tmpdir(), 'paw-haven-audit');
const { startVite, stopAll, launch, open, sleep } = await import('./lib.mjs');

await startVite();
const b = await launch();
let bad = 0;
try {
    const page = await open(b, 'http://localhost:5761/dev-world.html', { w: 800, h: 450, q: 'low' });
    await page.waitForFunction(() => window.__dw && window.__dw.ready, { timeout: 180000, polling: 200 });
    await sleep(500);
    const res = await page.evaluate(() => {
        const { scene, T, TW } = window.__dw;
        window.__dw.gate('town', 1); window.__dw.gate('lot', 1); window.__dw.kennel(true);
        scene.updateMatrixWorld(true);
        // ----- every drawn triangle, in world space (a grid of 8-stud cells over x z) -----
        const CS = 8, tris = [], tags = [], grid = new Map();
        const v = new T.Vector3(), m4 = new T.Matrix4();
        let skippedBig = 0;
        const addTri = (a, b2, c, tag) => {
            const minx = Math.min(a.x, b2.x, c.x), maxx = Math.max(a.x, b2.x, c.x), minz = Math.min(a.z, b2.z, c.z), maxz = Math.max(a.z, b2.z, c.z), maxy = Math.max(a.y, b2.y, c.y);
            if (maxx - minx > 300 || maxz - minz > 300) { skippedBig++; return; }
            if (maxy < 0.12) return; // the ground, the roads' paint
            const id = tris.length;
            tris.push([a.x, a.y, a.z, b2.x, b2.y, b2.z, c.x, c.y, c.z]); tags.push(tag);
            for (let i = Math.floor(minx / CS); i <= Math.floor(maxx / CS); i++) for (let j = Math.floor(minz / CS); j <= Math.floor(maxz / CS); j++) { const k = i + ',' + j; let l = grid.get(k); if (!l) { l = []; grid.set(k, l); } l.push(id); }
        };
        const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3();
        let nm = 0;
        scene.traverse((o) => {
            if (!o.isMesh || !o.visible) return;
            const g = o.geometry; if (!g || !g.attributes.position) return;
            const key = o.material && o.material.customProgramCacheKey ? o.material.customProgramCacheKey() : '';
            if (/water|sky|gull|grass|ground/.test(key) || (o.material && o.material.isMeshBasicMaterial && !o.material.map && o.frustumCulled === false)) return;
            const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, tag = nm++ + ':' + (o.isBatchedMesh ? 'batch' : o.isInstancedMesh ? 'inst' : 'mesh') + ':' + key;
            const col = g.attributes.color;
            const mats = [];
            if (o.isInstancedMesh) for (let i = 0; i < o.instanceMatrix.count; i++) { o.getMatrixAt(i, m4); mats.push(m4.clone().premultiply(o.matrixWorld)); }
            else mats.push(o.matrixWorld);
            for (const M of mats) for (let t = 0; t < n; t += 3) {
                const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
                A.fromBufferAttribute(pos, i0).applyMatrix4(M); B.fromBufferAttribute(pos, i1).applyMatrix4(M); C.fromBufferAttribute(pos, i2).applyMatrix4(M);
                addTri(A, B, C, tag + (col ? ':' + [col.getX(i0), col.getY(i0), col.getZ(i0)].map((q) => Math.round(q * 255).toString(16).padStart(2, '0')).join('') : ''));
            }
        });
        // ----- one ray: from (ox, oy, oz) along (dx, dz) for len; the ids of the triangles it passes through (double-sided) -----
        const hitsOf = (ox, oy, oz, dx, dz, len, out) => {
            const seen = new Set();
            const x1 = ox + dx * len, z1 = oz + dz * len;
            const i0 = Math.floor(Math.min(ox, x1) / CS), i1 = Math.floor(Math.max(ox, x1) / CS), j0 = Math.floor(Math.min(oz, z1) / CS), j1 = Math.floor(Math.max(oz, z1) / CS);
            for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
                const l = grid.get(i + ',' + j); if (!l) continue;
                for (const id of l) {
                    if (seen.has(id)) continue; seen.add(id);
                    const t = tris[id];
                    // (Moller-Trumbore, the ray horizontal)
                    const e1x = t[3] - t[0], e1y = t[4] - t[1], e1z = t[5] - t[2], e2x = t[6] - t[0], e2y = t[7] - t[1], e2z = t[8] - t[2];
                    const px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y; // dir x e2, dir = (dx, 0, dz)
                    const det = e1x * px + e1y * py + e1z * pz;
                    if (Math.abs(det) < 1e-9) continue;
                    const inv = 1 / det, tx = ox - t[0], ty = oy - t[1], tz = oz - t[2];
                    const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
                    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
                    const w = (dx * qx + dz * qz) * inv; if (w < 0 || u + w > 1) continue;
                    const d = (e2x * qx + e2y * qy + e2z * qz) * inv; if (d < 0 || d > len) continue;
                    out.add(id);
                }
            }
            return out;
        };
        // ----- a sweep: points [x, z, heading (dx, dz)], width, the heights, the van's length -----
        const sweep = (pts, halfW, hs, len, name) => {
            const hit = new Map(); // tri id -> first point index
            const set = new Set();
            pts.forEach((p, k) => {
                const [x, z, dx, dz] = p, rx = dz, rz = -dx; // right-hand side
                const n = Math.max(1, Math.ceil(halfW * 2 / 0.8));
                for (let a = 0; a <= n; a++) {
                    const off = -halfW + 2 * halfW * a / n;
                    for (const y of hs) {
                        set.clear();
                        hitsOf(x + rx * off - dx * len / 2, y, z + rz * off - dz * len / 2, dx, dz, len, set);
                        for (const id of set) if (!hit.has(id)) hit.set(id, k);
                    }
                }
            });
            // cluster the triangles hit: neighbours within 2.5 studs of each other, the same mesh
            const ids = [...hit.keys()], parent = ids.map((_, i) => i), find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
            const cen = ids.map((id) => { const t = tris[id]; return [(t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3]; });
            for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (Math.abs(cen[i][0] - cen[j][0]) < 3 && Math.abs(cen[i][2] - cen[j][2]) < 3 && Math.abs(cen[i][1] - cen[j][1]) < 3) parent[find(i)] = find(j);
            const cl = new Map();
            ids.forEach((id, i) => { const r = find(i); let c = cl.get(r); if (!c) { c = { n: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], tags: new Set(), at: pts.length }; cl.set(r, c); } const t = tris[id]; c.n++; for (let q = 0; q < 3; q++) for (let a = 0; a < 3; a++) { c.min[a] = Math.min(c.min[a], t[q * 3 + a]); c.max[a] = Math.max(c.max[a], t[q * 3 + a]); } c.tags.add(tags[id].split(':').slice(1).join(':')); c.at = Math.min(c.at, hit.get(id)); });
            return [...cl.values()].map((c) => ({ sweep: name, at: pts[c.at].slice(0, 2).map((q) => Math.round(q * 10) / 10), n: c.n, min: c.min.map((q) => Math.round(q * 10) / 10), max: c.max.map((q) => Math.round(q * 10) / 10), what: [...c.tags].slice(0, 3).join(' | ') }));
        };
        const out = [];
        // the van's drives, a point every stud
        const heights = []; for (let y = 0.5; y <= 7.51; y += 1) heights.push(y);
        for (const dir of ['out', 'back']) {
            const R = TW.ROUTES[dir], P = [];
            for (let s = 0; s < R.len; s += 1) {
                let lo = 0, hi = R.n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (R.s[mid] <= s) lo = mid; else hi = mid; }
                const f = R.s[hi] > R.s[lo] ? (s - R.s[lo]) / (R.s[hi] - R.s[lo]) : 0, x = R.pts[lo][0] + (R.pts[hi][0] - R.pts[lo][0]) * f, z = R.pts[lo][1] + (R.pts[hi][1] - R.pts[lo][1]) * f, ry = R.ry[lo];
                P.push([x, z, Math.sin(ry), Math.cos(ry)]);
            }
            out.push(...sweep(P, (TW.VAN.w + 0.6) / 2, heights, TW.VAN.len, 'van ' + dir));
        }
        // the town's lanes: along each road, both lanes, both ways; cars 2.4 wide, 2.4 high, ~5 long
        const hs2 = [0.5, 1.0, 1.5, 2.0, 2.4, 3.0], E = 215;
        for (const v of TW.ROAD_LINES) for (const lane of [-4.5, 4.5]) for (const dir of [1, -1]) {
            const Px = [], Pz = [];
            for (let s = -E; s <= E; s += 1) { Px.push([v + lane, s * dir, 0, dir]); Pz.push([s * dir, v + lane, dir, 0]); }
            out.push(...sweep(Px, 1.5, hs2, 5, 'lane x ' + (v + lane) + (dir > 0 ? ' south' : ' north')));
            out.push(...sweep(Pz, 1.5, hs2, 5, 'lane z ' + (v + lane) + (dir > 0 ? ' east' : ' west')));
        }
        return { tris: tris.length, skippedBig, out };
    });
    console.log('triangles checked', res.tris, '(skipped huge ones:', res.skippedBig + ')');
    // (the same thing found by both ways of a lane is listed once)
    const seen = new Set();
    for (const r of res.out) {
        const k = r.min + '|' + r.max + '|' + r.what;
        if (seen.has(k)) continue; seen.add(k); bad++;
        console.log('  ' + r.sweep.padEnd(22), 'near', String(r.at).padEnd(16), 'box', JSON.stringify(r.min), JSON.stringify(r.max), r.n + ' tris', r.what.slice(0, 90));
    }
    console.log(bad ? 'FOUND ' + bad + ' things in the way' : 'nothing stands in the way of the van or the traffic');
    const errs = page.errors.concat(await page.evaluate(() => window.__dw.errors));
    if (errs.length) console.log('ERRORS:\n  ' + errs.join('\n  '));
} finally { await b.close(); stopAll(); }
process.exit(bad ? 1 : 0);
