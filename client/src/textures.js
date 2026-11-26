// The town's surfaces: one 1024x1536 atlas of 4x6 cells, drawn here at load (no image files to fetch). Each cell tiles seamlessly. The
// red channel is detail (128 = the vertex colour as it is, darker or lighter round it), the green channel a mask of mortar or grout
// (mixed toward a light grey, so bricks keep their colour and the joints between them don't take it). townMaterial (world.js) picks a
// cell per vertex (the kit's aCell) and maps it from the world position, by the face's direction: no UVs anywhere.
// (The lawn isn't in here: CELL.GRASS is worked out in the shader, the same way the ground itself is, so a hill of it meets the ground
// without a seam. Nor is water: world.js draws the sea, the pond and the fountain with their own slow shimmer.)
import { T } from './engine.js';

export const CELL = { BRICK: 1, SIDING: 2, SHINGLE: 3, ASPHALT: 4, CONCRETE: 5, PLANKS: 6, STONE: 7, STUCCO: 8, LOGS: 9, TILE: 10, CARPET: 11, METAL: 12, PAVERS: 13, SAND: 14, GLASS: 15,
    DIRT: 16, STRAW: 17, LEAF: 18, GRAVEL: 19, ROCK: 20, GRASS: 30 };
export const COLS = 4, ROWS = 6;
// studs per repeat of each cell (index 0: no texture)
export const CELL_SCALE = [1, 4.8, 4.8, 6.4, 14, 6, 6, 7.2, 9, 4.4, 5, 5, 5, 8, 11, 4, 9, 4.5, 6, 6, 12, 1, 1, 1];

const N = 256;
// periodic value noise on an n x n lattice (wraps at the cell's edge)
function hash(i, j, s) { let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function noise(x, y, n, s) {
    const fx = x / N * n, fy = y / N * n, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
    const a = hash(i % n, j % n, s), b = hash((i + 1) % n, j % n, s), c = hash(i % n, (j + 1) % n, s), d = hash((i + 1) % n, (j + 1) % n, s);
    const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}
const fbm = (x, y, s) => noise(x, y, 8, s) * 0.5 + noise(x, y, 16, s + 1) * 0.3 + noise(x, y, 32, s + 2) * 0.2;
const clamp8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

// each cell: f(x, y) -> [detail 0..1 (0.5 neutral), mask 0..1]
const DRAW = {
    // 8 courses of bricks, 4 a course, every other course half a brick along; each brick its own tone
    [CELL.BRICK]: (x, y) => {
        const row = Math.floor(y / 32), off = row % 2 ? 32 : 0, col = Math.floor(((x + off) % N) / 64);
        const bx = (x + off) % 64, by = y % 32, m = bx < 4 || by < 4;
        const tone = 0.42 + hash(col, row, 3) * 0.16 + (fbm(x, y, 5) - 0.5) * 0.12;
        return m ? [0.5 + (fbm(x, y, 9) - 0.5) * 0.15, 1] : [tone + (by > 27 ? -0.05 : by < 7 ? 0.03 : 0), 0];
    },
    // six lapped boards: each lighter at its top, a shadow line under the board above
    [CELL.SIDING]: (x, y) => {
        const by = y % 43, g = (fbm(x * 0.25, y * 4, 11) - 0.5) * 0.05;
        return [0.56 - by / 43 * 0.1 + (by > 39 ? -0.22 : 0) + g, 0];
    },
    // rows of shingles, staggered, each a little different, a dark gap under each row
    [CELL.SHINGLE]: (x, y) => {
        const row = Math.floor(y / 32), off = row % 2 ? 16 : 0, col = Math.floor(((x + off) % N) / 32), bx = (x + off) % 32, by = y % 32;
        const tone = 0.4 + hash(col, row, 21) * 0.2 + (fbm(x, y, 22) - 0.5) * 0.1;
        return [bx < 2 ? 0.28 : by > 28 ? 0.24 : tone - by / 32 * 0.06, 0];
    },
    // asphalt: grainy, lighter stones in it, darker worn patches
    [CELL.ASPHALT]: (x, y) => {
        const g = fbm(x, y, 31), sp = hash(x, y, 33) > 0.94 ? 0.12 : hash(x, y, 34) < 0.05 ? -0.1 : 0;
        return [0.48 + (g - 0.5) * 0.22 + (noise(x, y, 4, 35) - 0.5) * 0.12 + sp, 0];
    },
    // a concrete slab: mottled, its joint at the edges
    [CELL.CONCRETE]: (x, y) => {
        const e = Math.min(x, y, N - 1 - x, N - 1 - y);
        return [e < 3 ? 0.3 : 0.5 + (fbm(x, y, 41) - 0.5) * 0.14 + (hash(x, y, 42) - 0.5) * 0.04, 0];
    },
    // planks: 8 boards, grain along them, butt joints here and there
    [CELL.PLANKS]: (x, y) => {
        const row = Math.floor(y / 32), by = y % 32, jx = Math.floor(hash(row, 0, 51) * N), j = Math.abs(x - jx) < 2;
        const grain = (noise(x * 0.12, y * 3, 64, 52) - 0.5) * 0.16 + (hash(row, 1, 53) - 0.5) * 0.14;
        return [by < 2 || j ? 0.26 : 0.5 + grain, 0];
    },
    // cut stone: four courses, blocks of different lengths, each its own tone, mortar between
    [CELL.STONE]: (x, y) => {
        const row = Math.floor(y / 64), by = y % 64;
        const cuts = [0, 64 + (hash(row, 7, 61) * 40 | 0), 160 + (hash(row, 8, 61) * 40 | 0), N];
        let k = 0; while (x >= cuts[k + 1]) k++;
        const m = by < 5 || x - cuts[k] < 5;
        return m ? [0.5, 1] : [0.44 + hash(k, row, 62) * 0.14 + (fbm(x, y, 63) - 0.5) * 0.18, 0];
    },
    // plaster: soft mottling
    [CELL.STUCCO]: (x, y) => [0.5 + (fbm(x, y, 71) - 0.5) * 0.12 + (hash(x, y, 72) - 0.5) * 0.05, 0],
    // logs: four round logs, lit along the middle, dark where they meet, grain along them
    [CELL.LOGS]: (x, y) => {
        const by = (y % 64) / 64, r = Math.sin(by * Math.PI);
        return [0.24 + r * 0.32 + (noise(x * 0.1, y * 2, 64, 81) - 0.5) * 0.12, 0];
    },
    // floor tiles: 2 x 2, grout lines
    [CELL.TILE]: (x, y) => {
        const m = x % 128 < 4 || y % 128 < 4;
        return m ? [0.5, 1] : [0.52 + (fbm(x, y, 91) - 0.5) * 0.06 + (hash(Math.floor(x / 128), Math.floor(y / 128), 92) - 0.5) * 0.06, 0];
    },
    // carpet: a fine weave
    [CELL.CARPET]: (x, y) => [0.5 + (hash(x, y, 101) - 0.5) * 0.14 + ((x + y) % 4 < 2 ? 0.02 : -0.02), 0],
    // corrugated metal: ribs across it
    [CELL.METAL]: (x, y) => [0.5 + Math.sin(x / N * Math.PI * 2 * 8) * 0.12 + (fbm(x, y, 111) - 0.5) * 0.06, 0],
    // paving stones: running bond, grout between
    [CELL.PAVERS]: (x, y) => {
        const row = Math.floor(y / 64), off = row % 2 ? 64 : 0, col = Math.floor(((x + off) % N) / 128), bx = (x + off) % 128, by = y % 64;
        const m = bx < 4 || by < 4;
        return m ? [0.45, 1] : [0.46 + hash(col, row, 121) * 0.1 + (fbm(x, y, 122) - 0.5) * 0.1, 0];
    },
    // sand: fine grains, the wind's soft ripples across it, a shell's fleck here and there
    [CELL.SAND]: (x, y) => [0.5 + (fbm(x, y, 131) - 0.5) * 0.1 + (hash(x, y, 132) - 0.5) * 0.07 + Math.sin((y + Math.sin(x / N * Math.PI * 4) * 9) / N * Math.PI * 2 * 9) * 0.022 + (hash(x >> 1, y >> 1, 133) > 0.994 ? 0.1 : 0), 0],
    // a dirt path: trodden earth, mottled, small stones in it
    [CELL.DIRT]: (x, y) => [0.5 + (fbm(x, y, 141) - 0.5) * 0.26 + (noise(x, y, 4, 142) - 0.5) * 0.1 + (hash(x >> 1, y >> 1, 143) > 0.975 ? 0.13 : hash(x, y, 144) < 0.05 ? -0.09 : 0), 0],
    // straw: strands lying every way, pale ones and shadows between them
    [CELL.STRAW]: (x, y) => {
        const a = noise(x, y * 24, 8, 151) - 0.5, b = noise(x * 24, y, 8, 152) - 0.5, c = noise((x + y) * 12, x - y + N, 8, 153) - 0.5;
        return [0.5 + Math.max(a, b, c) * 0.42 - 0.07 + (fbm(x, y, 154) - 0.5) * 0.1, 0];
    },
    // leaves: clumps of them, lit tops, dark gaps where you see into the hedge
    [CELL.LEAF]: (x, y) => {
        const c = noise(x, y, 16, 161), d = noise(x, y, 32, 162), e = noise(x, y, 64, 163);
        return [0.5 + (c - 0.5) * 0.3 + (d - 0.5) * 0.24 + (e - 0.5) * 0.14 - (d < 0.3 ? 0.1 : 0) + (e > 0.8 ? 0.07 : 0), 0];
    },
    // gravel: small stones of different greys packed together
    [CELL.GRAVEL]: (x, y) => [0.42 + hash(x >> 2, y >> 2, 171) * 0.2 + ((x & 3) === 0 || (y & 3) === 0 ? -0.05 : 0) + (fbm(x, y, 172) - 0.5) * 0.1, 0],
    // rock: weathered, veined, a crack here and there
    [CELL.ROCK]: (x, y) => { const v = noise(x, y, 8, 181); return [0.5 + (fbm(x, y, 182) - 0.5) * 0.3 + (Math.abs(v - 0.5) < 0.018 ? -0.16 : 0) + (noise(x, y, 4, 183) - 0.5) * 0.12, 0]; },
    // glass: darker up top, a pale streak across it
    [CELL.GLASS]: (x, y) => { const d = Math.abs(((x - y * 0.6) % N + N) % N - 90); return [0.4 + y / N * 0.16 + (d < 18 ? 0.12 * (1 - d / 18) : 0), 0]; },
};

let atlas = null;
export function townAtlas() {
    if (atlas) return atlas;
    const cv = document.createElement('canvas');
    cv.width = N * COLS; cv.height = N * ROWS;
    const ctx = cv.getContext('2d');
    for (let i = 0; i < COLS * ROWS; i++) {
        const f = DRAW[i], img = ctx.createImageData(N, N), d = img.data;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const [v, m] = f ? f(x, y) : [0.5, 0], o = (y * N + x) * 4;
            d[o] = clamp8(v * 255); d[o + 1] = clamp8(m * 255); d[o + 2] = 0; d[o + 3] = 255;
        }
        ctx.putImageData(img, (i % COLS) * N, Math.floor(i / COLS) * N);
    }
    atlas = new T.CanvasTexture(cv);
    atlas.colorSpace = T.NoColorSpace;
    atlas.anisotropy = 4;
    atlas.minFilter = T.LinearMipmapLinearFilter;
    atlas.generateMipmaps = true;
    return atlas;
}

// the shader's half: picks the cell's scale, maps it by the face's direction (walls: across and up; roofs: along the slope; what lies on
// the ground, the cells from SAND on: flat from above, whichever way a hill or a beach tilts), samples it with its own derivatives (no seam
// where it wraps) and lays it over the colour
const scaleOf = (() => { let g = ''; for (let i = 1; i < CELL_SCALE.length - 1; i++) g += 'ci < ' + (i + 0.5).toFixed(1) + ' ? ' + CELL_SCALE[i].toFixed(2) + ' : '; return g + CELL_SCALE[CELL_SCALE.length - 1].toFixed(2); })();
export const ATLAS_GLSL = `
if (vCell > 0.5) {
    float ci = floor(vCell + 0.5);
    float sc = ${scaleOf};
    vec3 an = abs(vON);
    vec2 p;
    if (an.y > max(an.x, an.z)) {
        vec2 hd = vON.xz; float hl = length(hd);
        if (hl > 0.15 && ci < 13.5) { hd /= hl; p = vec2(dot(vWP.xz, vec2(-hd.y, hd.x)), dot(vWP.xz, hd)); } else p = vWP.xz;
    } else if (an.x > an.z) p = vec2(vWP.z, -vWP.y); else p = vec2(vWP.x, -vWP.y);
    p /= sc;
    const vec2 CS = vec2(${(1 / COLS).toFixed(6)}, ${(1 / ROWS).toFixed(6)});
    vec2 co = vec2(mod(ci, ${COLS.toFixed(1)}), floor(ci / ${COLS.toFixed(1)})) * CS;
    const float INS = 0.0025;
    vec2 f = INS + fract(p) * (CS - 2.0 * INS);
    vec2 tuv = vec2(co.x + f.x, 1.0 - co.y - f.y);
    vec4 tx = textureGrad(uAtlas, tuv, dFdx(p) * (CS - 0.005), dFdy(p) * (CS - 0.005));
    float det = tx.r * 2.0;
    diffuseColor.rgb = mix(diffuseColor.rgb * det, vec3(0.74, 0.72, 0.69) * (0.75 + 0.5 * tx.r), tx.g);
}
`;
