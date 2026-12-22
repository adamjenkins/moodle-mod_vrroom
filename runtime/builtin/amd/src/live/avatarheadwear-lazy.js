// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Hats and headwear, and glasses and other eyewear, of the avatar.
 *
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports nothing):
 * - APPEARANCE: {key: {values, default, groups}} (hat: the whole list in the designer's order, keeping
 *   every old value; eyewear and eyewearcolor are new keys). An old document with glasses: true and
 *   no eyewear wears 'classic' (the first version's glasses, drawn here).
 * - COVER: {hat: 'crown'|'full'|'band'} how each hat covers the hair (default 'crown').
 * - buildHat(kit, style, shape, {accent, body (materials), fit}) → {group, top (m above the head
 *   centre, before fit)} or null to let avatarmodel draw the style its first way ('pirate', a model).
 * - buildEyewear(kit, style, shape, {colour (an eyewearcolor value or '#rrggbb'), look}) → THREE.Group
 *   (hidden while the webcam shows), or null.
 *
 * Every hat is made of shells and lofts fitted to the head shape (kit.headPoint), so it follows every
 * head shape: a band ring at a level height round the head, crowns lofted up from it, brims grown out
 * of it, and small parts placed on it. All parts of one finish (cloth, plastic, shiny, metal) are merged
 * into one mesh with vertex colours, so a hat is two or three draw calls (a part that sways, the pirate
 * hat's feather or the fez's tassel, is a mesh of its own, turned each frame); natural colours, the accent
 * colour or the body colour are baked into the vertex colours. A hat worn on top ('crown') stays outside
 * 1.07 head sizes above its band, where the hair module presses the hair in; the band is at the height
 * where that pressing starts. 'full' hats (hijab, turban, pagri, head wrap, scrub cap) show no hair.
 *
 * Eyewear sits in front of the face screen (z = -screenFrame(shape).c) with a frame that wraps a
 * little round the face and never comes closer to the screen than a few millimetres; its arms run
 * back along the head and over the ears.
 *
 * @module     vrroomruntime_builtin/live/avatarheadwear-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const PI = Math.PI;
const TAU = PI * 2;

/**
 * Clamp to 0..1.
 *
 * @param {number} v Value.
 * @returns {number}
 */
const sat = (v) => Math.max(0, Math.min(1, v));

/**
 * Smooth step from a to b (a may be greater than b).
 *
 * @param {number} a Start.
 * @param {number} b End.
 * @param {number} v Value.
 * @returns {number} 0..1
 */
const smooth = (a, b, v) => {
    const t = sat((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};

/**
 * A repeatable pseudo-random number 0..1 from a number.
 *
 * @param {number} n Seed.
 * @returns {number}
 */
const hash = (n) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};

/**
 * The unit direction at an azimuth (0 the front, -Z; pi/2 the +X side) and a polar angle (0 the crown).
 *
 * @param {number} a Azimuth.
 * @param {number} th Polar angle.
 * @returns {number[]} [x, y, z]
 */
const dirOf = (a, th) => [Math.sin(a) * Math.sin(th), Math.cos(th), -Math.cos(a) * Math.sin(th)];

/**
 * Evenly spaced values.
 *
 * @param {number} count How many.
 * @param {number} from First.
 * @param {number} to Last (or the end of a loop when loop is true).
 * @param {boolean} loop Leave the last one out (a closed loop).
 * @returns {number[]}
 */
const steps = (count, from, to, loop = false) => {
    const list = [];
    const span = loop ? count : count - 1;
    for (let i = 0; i < count; i++) {
        list.push(from + (to - from) * i / Math.max(1, span));
    }
    return list;
};

/**
 * Smallest difference of two angles.
 *
 * @param {number} a Angle.
 * @param {number} b Angle.
 * @returns {number} 0..pi
 */
const angleGap = (a, b) => {
    const d = Math.abs(((a - b) % TAU + TAU) % TAU);
    return Math.min(d, TAU - d);
};

/** Vector helpers. */
const V = Object.freeze({
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => {
        const l = Math.hypot(a[0], a[1], a[2]) || 1;
        return [a[0] / l, a[1] / l, a[2] / l];
    },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
});

/**
 * Describe a key: its values in the designer's order, the default and each value's group.
 *
 * @param {Array} groups [[group, [values...]], ...] in the designer's order.
 * @param {string} fallback The default value.
 * @returns {Object} {values, default, groups: {value: group}}
 */
const describe = (groups, fallback) => {
    const values = [];
    const byvalue = {};
    groups.forEach(([group, list]) => list.forEach((value) => {
        values.push(value);
        byvalue[value] = group;
    }));
    return Object.freeze({values: Object.freeze(values), 'default': fallback, groups: Object.freeze(byvalue)});
};

/** Frame colours of the eyewear: name → [hex, finish]. 'dark' is the first version's frame. */
const FRAME_COLOURS = Object.freeze({
    dark: ['#202326', 'plastic'],
    black: ['#0b0b0d', 'plastic'],
    white: ['#f1f1ee', 'plastic'],
    clear: ['#d6e2ea', 'clear'],
    tortoise: ['#5a3418', 'tortoise'],
    gold: ['#d6ad48', 'metal'],
    silver: ['#c3c8cf', 'metal'],
    gunmetal: ['#4a4f57', 'metal'],
    red: ['#c62828', 'plastic'],
    blue: ['#1f5fbf', 'plastic'],
    green: ['#2e7d4f', 'plastic'],
    pink: ['#e77fa8', 'plastic'],
    purple: ['#7b52c0', 'plastic'],
});

/** Appearance keys drawn here: key → {values, default, groups}. */
export const APPEARANCE = Object.freeze({
    hat: describe([
        ['none', ['none']],
        ['everyday', ['cap', 'beanie', 'sunhat', 'bucket', 'flatcap', 'beret', 'bandana', 'headphones']],
        ['smart', ['fedora', 'bowler', 'tophat', 'cowboy']],
        ['tradition', ['hijab', 'turban', 'pagri', 'kufi', 'fez', 'kippah', 'headwrap']],
        ['work', ['hardhat', 'firehelmet', 'pilotcap', 'policecap', 'security', 'chef', 'scrubcap', 'porter']],
        ['history', ['linencap', 'peakedcap', 'smallhat', 'schoolcap', 'towel']],
        ['celebration', ['graduation', 'party', 'crown', 'flowercrown']],
        ['costume', ['wizard', 'tricorne', 'piratehat', 'pirate']],
    ], 'none'),
    eyewear: describe([
        ['none', ['none']],
        ['glasses', ['classic', 'round', 'rectangle', 'cateye', 'halfrim', 'thick', 'halfmoon']],
        ['sun', ['aviator', 'sunsquare', 'sunround', 'sunwrap', 'heart']],
        ['sport', ['safety', 'ski']],
        ['costume', ['monocle', 'eyepatch']],
    ], 'none'),
    eyewearcolor: describe([
        ['plain', ['dark', 'black', 'white', 'clear']],
        ['pattern', ['tortoise']],
        ['metal', ['gold', 'silver', 'gunmetal']],
        ['colour', ['red', 'blue', 'green', 'pink', 'purple']],
    ], 'dark'),
});

/** How each hat covers the hair ('crown' a hat on top, 'full' no hair shows). */
export const COVER = Object.freeze({
    cap: 'crown', beanie: 'crown', sunhat: 'crown', bucket: 'crown', flatcap: 'crown', beret: 'crown',
    bandana: 'crown', headphones: 'crown', fedora: 'crown', bowler: 'crown', tophat: 'crown', cowboy: 'crown',
    hijab: 'full', turban: 'full', pagri: 'full', kufi: 'crown', kippah: 'crown', headwrap: 'full', hardhat: 'crown',
    firehelmet: 'crown', pilotcap: 'crown', policecap: 'crown', security: 'crown', chef: 'crown', scrubcap: 'full',
    porter: 'crown', graduation: 'crown', party: 'crown', crown: 'crown', flowercrown: 'crown', wizard: 'crown',
    tricorne: 'crown', piratehat: 'crown', fez: 'crown', linencap: 'crown', peakedcap: 'crown', smallhat: 'crown',
    schoolcap: 'crown', towel: 'band',
});

/** The finishes a hat or eyewear part may have: material settings (with vertex colours). */
const FINISHES = Object.freeze({
    cloth: {roughness: 0.88, metalness: 0},
    plastic: {roughness: 0.4, metalness: 0.05},
    shiny: {roughness: 0.32, metalness: 0.35},
    metal: {roughness: 0.3, metalness: 0.55},
    lens: {roughness: 0.12, metalness: 0.45},
    glass: {roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.28, depthWrite: false},
    clear: {roughness: 0.2, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false},
});

/** Shell scale of the hat band ring (head sizes). */
const BAND_SCALE = 1.1;

/**
 * Half the width of the face screen across (m), measured round its curve.
 *
 * @param {Object} kit The kit.
 * @param {Object} frame screenFrame().
 * @returns {number}
 */
const screenHalf = (kit, frame) => {
    const half = kit.consts.SCREEN_WIDTH / 2;
    if (frame.flat) {
        return half;
    }
    let length = 0;
    let px = 0;
    let pz = frame.c;
    for (let i = 1; i <= 96; i++) {
        const t = PI / 2 * i / 96;
        const nx = frame.a * Math.sin(t);
        const nz = frame.c * Math.cos(t);
        length += Math.hypot(nx - px, nz - pz);
        px = nx;
        pz = nz;
        if (length >= half) {
            break;
        }
    }
    return px;
};

/**
 * The building context of one hat or eyewear on one head shape.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} shape Head shape.
 * @returns {Object}
 */
const context = (kit, shape) => {
    const THREE = kit.THREE;
    const ext = kit.headExtent(shape);
    const frame = kit.screenFrame(shape);
    const C = {
        kit: kit,
        THREE: THREE,
        shape: shape,
        ext: ext,
        frame: frame,
        parts: [],
        rings: new Map(),
        // The band height: where the hair module starts pressing the hair in, above the face screen.
        Y: Math.max(0.054, ext.top * 0.43),
    };
    C.sp = (a, th, s) => kit.headPoint(shape, ...dirOf(a, th), s);
    C.hp = (d, s) => kit.headPoint(shape, d[0], d[1], d[2], s);
    C.thetaAt = (a, y, s) => {
        let lo = 0;
        let hi = PI;
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2;
            if (C.sp(a, mid, s)[1] > y) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        return (lo + hi) / 2;
    };
    C.ringAt = (a, y, s) => C.sp(a, C.thetaAt(a, y, s), s);
    C.colour = (hex) => new THREE.Color(hex);
    C.halfx = screenHalf(kit, frame);
    return C;
};

/**
 * The z of the face screen's front at a distance across (m, negative: in front of the head).
 *
 * @param {Object} C Context.
 * @param {number} x Across (m).
 * @returns {number}
 */
const screenZ = (C, x) => {
    if (C.frame.flat) {
        return -C.frame.c;
    }
    return -C.frame.c * Math.sqrt(Math.max(0, 1 - (x / C.frame.a) ** 2));
};

/**
 * Keep a point that is in front of the face screen at least a margin in front of it.
 *
 * @param {Object} C Context.
 * @param {number[]} p Point.
 * @param {number} margin Margin (m).
 * @returns {number[]} The point, moved forwards if needed.
 */
const clearScreen = (C, p, margin = 0.004) => {
    const top = C.kit.consts.SCREEN_Y + C.kit.consts.SCREEN_HEIGHT / 2;
    const bottom = C.kit.consts.SCREEN_Y - C.kit.consts.SCREEN_HEIGHT / 2;
    if (p[2] < 0 && Math.abs(p[0]) < C.halfx + 0.008 && p[1] < top + margin && p[1] > bottom - margin) {
        return [p[0], p[1], Math.min(p[2], screenZ(C, p[0]) - margin)];
    }
    return p;
};

/**
 * A geometry from a grid of points: rows of columns, joined to the next row and column.
 *
 * @param {Object} THREE three.js.
 * @param {number[][][]} rows Rows of [x, y, z].
 * @param {boolean} wrapc The last column joins the first.
 * @param {boolean} wrapr The last row joins the first.
 * @param {Array|null} colours Rows of [r, g, b] (linear), or null.
 * @returns {Object} THREE.BufferGeometry
 */
const grid = (THREE, rows, wrapc, wrapr, colours) => {
    const nr = rows.length;
    const nc = rows[0].length;
    const positions = new Float32Array(nr * nc * 3);
    rows.forEach((row, r) => row.forEach((p, c) => positions.set(p, (r * nc + c) * 3)));
    const index = [];
    const cols = wrapc ? nc : nc - 1;
    const rws = wrapr ? nr : nr - 1;
    for (let r = 0; r < rws; r++) {
        for (let c = 0; c < cols; c++) {
            const a = r * nc + c;
            const b = r * nc + (c + 1) % nc;
            const d = ((r + 1) % nr) * nc + c;
            const e = ((r + 1) % nr) * nc + (c + 1) % nc;
            index.push(a, d, b, b, d, e);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(index);
    if (colours) {
        const flat = new Float32Array(nr * nc * 3);
        colours.forEach((row, r) => row.forEach((c, i) => flat.set(c, (r * nc + i) * 3)));
        geometry.setAttribute('color', new THREE.BufferAttribute(flat, 3));
    }
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * A colour as [r, g, b] (linear) from a THREE.Color, an array or a hex string.
 *
 * @param {Object} C Context.
 * @param {*} c Colour.
 * @returns {number[]}
 */
const rgb = (C, c) => {
    if (Array.isArray(c)) {
        return c;
    }
    const color = typeof c === 'string' ? C.colour(c) : c;
    return [color.r, color.g, color.b];
};

/**
 * A colour made lighter or darker.
 *
 * @param {number[]} c [r, g, b].
 * @param {number} k Factor.
 * @returns {number[]}
 */
const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Mix two colours.
 *
 * @param {number[]} a [r, g, b].
 * @param {number[]} b [r, g, b].
 * @param {number} t 0 (a) .. 1 (b).
 * @returns {number[]}
 */
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/**
 * Add a geometry to the hat or eyewear.
 *
 * @param {Object} C Context.
 * @param {Object} geometry THREE.BufferGeometry (with or without a colour attribute).
 * @param {*} colour Colour of the whole part (when it has no colour attribute), or (p) → colour.
 * @param {string} kind Finish (FINISHES).
 * @returns {Object} The geometry.
 */
const add = (C, geometry, colour, kind = 'cloth') => {
    C.parts.push({geometry: geometry, colour: colour, kind: kind});
    return geometry;
};

/**
 * A surface: points fn(u, v) over values us (columns) and vs (rows), added to the hat.
 *
 * @param {Object} C Context.
 * @param {number[]} us Column values.
 * @param {number[]} vs Row values.
 * @param {Function} fn (u, v, i, j) → [x, y, z].
 * @param {Object} options {wrap (columns loop), wraprows, colour ((u, v, p, i, j) → colour), kind}
 * @returns {Object} The geometry.
 */
const surface = (C, us, vs, fn, options = {}) => {
    const rows = vs.map((v, j) => us.map((u, i) => fn(u, v, i, j)));
    const colour = options.colour;
    const colours = colour ? rows.map((row, j) => row.map((p, i) => rgb(C, colour(us[i], vs[j], p, i, j)))) : null;
    return add(C, grid(C.THREE, rows, !!options.wrap, !!options.wraprows, colours), null, options.kind || 'cloth');
};

/**
 * Merge the parts by finish into one mesh per finish, in a group.
 *
 * @param {Object} C Context.
 * @param {Object} tweak {finish: material settings} to change a finish for this item.
 * @returns {{group: Object, top: number}}
 */
const finish = (C, tweak = {}) => {
    const THREE = C.THREE;
    const kinds = new Map();
    C.parts.forEach((part) => {
        if (!kinds.has(part.kind)) {
            kinds.set(part.kind, []);
        }
        kinds.get(part.kind).push(part);
    });
    const group = new THREE.Group();
    let top = 0;
    let triangles = 0;
    kinds.forEach((parts, kind) => {
        let vertices = 0;
        let indices = 0;
        parts.forEach(({geometry}) => {
            if (!geometry.attributes.normal) {
                geometry.computeVertexNormals();
            }
            vertices += geometry.attributes.position.count;
            indices += geometry.index ? geometry.index.count : geometry.attributes.position.count;
        });
        const positions = new Float32Array(vertices * 3);
        const normals = new Float32Array(vertices * 3);
        const colours = new Float32Array(vertices * 3);
        const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
        let v = 0;
        let i = 0;
        parts.forEach(({geometry, colour}) => {
            const pos = geometry.attributes.position;
            const nor = geometry.attributes.normal;
            const col = geometry.attributes.color;
            const fixed = colour && typeof colour !== 'function' ? rgb(C, colour) : null;
            for (let k = 0; k < pos.count; k++) {
                const p = [pos.getX(k), pos.getY(k), pos.getZ(k)];
                positions.set(p, (v + k) * 3);
                normals.set([nor.getX(k), nor.getY(k), nor.getZ(k)], (v + k) * 3);
                let c = fixed;
                if (col) {
                    c = [col.getX(k), col.getY(k), col.getZ(k)];
                } else if (typeof colour === 'function') {
                    c = rgb(C, colour(p));
                }
                colours.set(c || [1, 1, 1], (v + k) * 3);
                top = Math.max(top, p[1]);
            }
            if (geometry.index) {
                for (let k = 0; k < geometry.index.count; k++) {
                    index[i++] = geometry.index.getX(k) + v;
                }
            } else {
                for (let k = 0; k < pos.count; k++) {
                    index[i++] = v + k;
                }
            }
            v += pos.count;
            geometry.dispose();
        });
        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        merged.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        merged.setIndex(new THREE.BufferAttribute(index, 1));
        merged.computeBoundingSphere();
        triangles += indices / 3;
        const settings = Object.assign({vertexColors: true, side: THREE.DoubleSide}, FINISHES[kind] || FINISHES.cloth,
            tweak[kind] || {});
        const mesh = new THREE.Mesh(C.kit.bg(merged), C.kit.bm(new THREE.MeshStandardMaterial(settings)));
        mesh.name = kind;
        group.add(mesh);
    });
    group.userData.triangles = triangles;
    group.userData.drawcalls = kinds.size;
    return {group: group, top: top};
};

/**
 * A tube along a path, with an elliptical cross-section.
 *
 * @param {Object} C Context.
 * @param {number[][]} points Path.
 * @param {Object} options {closed, r, rn (radius towards ref), rb (radius across), ref ([x, y, z]), sides}
 * @returns {Object} THREE.BufferGeometry
 */
const tube = (C, points, options = {}) => {
    const closed = !!options.closed;
    const rn = options.rn || options.r || 0.003;
    const rb = options.rb || rn;
    const ref = options.ref || [0, 1, 0];
    const sides = options.sides || 5;
    const n = points.length;
    const rows = points.map((p, i) => {
        const prev = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
        const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
        const t = V.norm(V.sub(next, prev));
        let nrm = V.sub(ref, V.mul(t, V.dot(ref, t)));
        if (V.len(nrm) < 1e-5) {
            nrm = Math.abs(t[0]) < 0.9 ? V.cross(t, [1, 0, 0]) : V.cross(t, [0, 1, 0]);
        }
        nrm = V.norm(nrm);
        const b = V.cross(t, nrm);
        const row = [];
        for (let k = 0; k < sides; k++) {
            const f = TAU * k / sides;
            row.push(V.add(p, V.add(V.mul(nrm, Math.cos(f) * rn), V.mul(b, Math.sin(f) * rb))));
        }
        return row;
    });
    return grid(C.THREE, rows, true, closed, null);
};

/**
 * A smooth path through points (Catmull-Rom).
 *
 * @param {Object} C Context.
 * @param {number[][]} points Control points.
 * @param {number} count Points out.
 * @returns {number[][]}
 */
const smoothPath = (C, points, count) => {
    const THREE = C.THREE;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
    return curve.getPoints(count - 1).map((v) => [v.x, v.y, v.z]);
};

/**
 * A flat fan: a centre joined to an outline (a lens, a patch, a badge).
 *
 * @param {Object} C Context.
 * @param {number[]} centre Centre.
 * @param {number[][]} outline Closed outline.
 * @returns {Object} THREE.BufferGeometry
 */
const fan = (C, centre, outline) => {
    const THREE = C.THREE;
    const positions = new Float32Array((outline.length + 1) * 3);
    positions.set(centre, 0);
    outline.forEach((p, i) => positions.set(p, (i + 1) * 3));
    const index = [];
    for (let i = 0; i < outline.length; i++) {
        index.push(0, 1 + i, 1 + (i + 1) % outline.length);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * A small solid placed, turned and scaled (a ball, a button, a petal).
 *
 * @param {Object} C Context.
 * @param {Object} geometry THREE.BufferGeometry made at the origin.
 * @param {number[]} at Position.
 * @param {number[]|null} up The direction its +Y should point, or null.
 * @param {number[]} scale [x, y, z].
 * @returns {Object} The geometry.
 */
const placed = (C, geometry, at, up = null, scale = [1, 1, 1]) => {
    geometry.deleteAttribute('uv');
    return C.kit.placeGeometry(geometry, at, up ? C.kit.turnTo([0, 1, 0], up) : null, scale);
};

/**
 * The band ring of a hat: points round the head at a level height on a shell, and an elliptical ring
 * of the same size (the upper parts of crowns blend to it, so tall crowns are oval on every head).
 *
 * @param {Object} C Context.
 * @param {number} n Columns.
 * @param {number} y Height (m).
 * @param {number} s Shell scale.
 * @returns {Object[]} [{a, p, e}]
 */
const bandRing = (C, n, y = C.Y, s = BAND_SCALE) => {
    const key = n + ':' + y + ':' + s;
    if (C.rings.has(key)) {
        return C.rings.get(key);
    }
    const front = -C.ringAt(0, y, s)[2];
    const back = C.ringAt(PI, y, s)[2];
    const side = (C.ringAt(PI / 2, y, s)[0] - C.ringAt(-PI / 2, y, s)[0]) / 2;
    const ring = steps(n, -PI, PI, true).map((a) => {
        const p = C.ringAt(a, y, s);
        const c = Math.cos(a);
        return {a: a, p: p, e: [side * Math.sin(a), y, c > 0 ? -front * c : -back * c]};
    });
    C.rings.set(key, ring);
    return ring;
};

/**
 * Tilt a point round a horizontal axis through the band centre, more the higher it is.
 *
 * @param {number[]} p Point.
 * @param {number} pivot Band height.
 * @param {Object} tilt {angle, axis 'x'|'z', from, to (heights above the band where the tilt grows)}
 * @returns {number[]}
 */
const tiltPoint = (p, pivot, tilt) => {
    const w = smooth(pivot + (tilt.from || 0), pivot + (tilt.to || 0.04), p[1]);
    const angle = tilt.angle * w;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const y = p[1] - pivot;
    if (tilt.axis === 'x') {
        return [p[0], pivot + y * c - p[2] * s, y * s + p[2] * c];
    }
    return [p[0] * c - y * s, pivot + p[0] * s + y * c, p[2]];
};

/**
 * A crown lofted up from the band ring: rows {k (size against the band), y, r (0 the head's shape,
 * 1 an ellipse)}, with optional changes per azimuth.
 *
 * @param {Object} C Context.
 * @param {Object[]} rows Rows from the band up.
 * @param {Object} options {n, y, s, kf ((a, j, row) → k factor), yf ((a, j, row, x, z) → dy), colour ((a, j, p, i)
 *     → colour), kind, tilt (tiltPoint())}
 * @returns {Object} The geometry.
 */
const crown = (C, rows, options = {}) => {
    const ring = bandRing(C, options.n || 36, options.y || C.Y, options.s || BAND_SCALE);
    const pivot = options.y || C.Y;
    return surface(C, ring.map((_, i) => i), rows.map((_, j) => j), (i, j) => {
        const e = ring[i];
        const row = rows[j];
        const k = row.k * (options.kf ? options.kf(e.a, j, row) : 1);
        const base = V.lerp(e.p, e.e, row.r || 0);
        let p = [base[0] * k, row.y, base[2] * k];
        if (options.yf) {
            p[1] += options.yf(e.a, j, row, p[0], p[2]);
        }
        if (options.tilt) {
            p = tiltPoint(p, pivot, options.tilt);
        }
        return p;
    }, {wrap: true, kind: options.kind, colour: options.colour ? (i, j, p) => options.colour(ring[i].a, j, p, i) : null});
};

/**
 * A brim grown out of a ring round the head: a thin closed profile (top, rounded edge, underside).
 *
 * @param {Object} C Context.
 * @param {Object} options {n | us (azimuths, not a loop), base ((a) → point; else the ring at y, s), w ((a) → width),
 *     curl ((a, t) → dy, t 0 at the band .. 1 at the edge), th (thickness), rows (top fractions),
 *     colour ((a, side, t) → colour), kind}
 */
const brim = (C, options) => {
    const wrap = !options.us;
    const us = options.us || steps(options.n || 36, -PI, PI, true);
    const e = (options.th || 0.005) / 2;
    const base = options.base || ((a) => C.ringAt(a, options.y || C.Y, options.s || BAND_SCALE));
    const bases = us.map((a) => {
        const p = base(a);
        const l = Math.hypot(p[0], p[2]) || 1;
        return {p: p, o: [p[0] / l, 0, p[2] / l]};
    });
    const tops = options.rows || [0, 0.3, 0.6, 0.85];
    const profile = [
        ...tops.map((t) => ({t: t, h: e, side: 'top'})),
        {t: 1, h: e * 0.6, side: 'edge', round: true},
        {t: 1, h: -e * 0.6, side: 'edge', round: true},
        ...tops.slice().reverse().map((t) => ({t: t, h: -e, side: 'bottom'})),
    ];
    surface(C, us.map((_, i) => i), profile.map((_, j) => j), (i, j) => {
        const a = us[i];
        const w = Math.max(0.001, options.w(a));
        const row = profile[j];
        const r = row.round ? w - e * 0.4 : Math.min(w * row.t, w - e);
        const b = bases[i];
        const dy = options.curl ? options.curl(a, Math.min(1, r / w)) : 0;
        return [b.p[0] + b.o[0] * r, b.p[1] + dy + row.h, b.p[2] + b.o[2] * r];
    }, {wrap: wrap, kind: options.kind, colour: options.colour ? (i, j) => options.colour(us[i], profile[j].side,
        profile[j].t) : null});
};

/**
 * A dome on the head: a shell from the crown down to an edge.
 *
 * @param {Object} C Context.
 * @param {Object} options {n, m, s ((a, th) → scale, or a number), edge ((a) → edge height y, or a number),
 *     mod ((p, a, th, t) → p), colour ((a, t, p, i, j) → colour), kind}
 * @returns {Object} The geometry.
 */
const dome = (C, options) => {
    const n = options.n || 32;
    const m = options.m || 7;
    const sfn = typeof options.s === 'function' ? options.s : () => options.s || BAND_SCALE;
    const efn = typeof options.edge === 'function' ? options.edge : () => (options.edge === undefined ? C.Y : options.edge);
    const us = steps(n, -PI, PI, true);
    const edges = us.map((a) => C.thetaAt(a, efn(a), sfn(a, PI * 0.45)));
    return surface(C, us.map((_, i) => i), steps(m + 1, 0, 1), (i, t) => {
        const a = us[i];
        const th = edges[i] * Math.pow(t, 0.85);
        let p = C.sp(a, th, sfn(a, th));
        if (options.mod) {
            p = options.mod(p, a, th, t);
        }
        return p;
    }, {wrap: true, kind: options.kind, colour: options.colour ? (i, t, p, ii, j) => options.colour(us[i], t, p, ii, j) : null});
};

/**
 * A ribbon band round a crown (a hat band) between two heights at a size against the band ring.
 *
 * @param {Object} C Context.
 * @param {number} y0 Bottom (m).
 * @param {number} y1 Top (m).
 * @param {number} k Size against the band ring.
 * @param {*} colour Colour.
 * @param {Object} options {n, r (ellipse blend), kind}
 */
const ribbon = (C, y0, y1, k, colour, options = {}) => {
    crown(C, [{k: k - 0.012, y: y0 - 0.001, r: options.r}, {k: k, y: y0, r: options.r}, {k: k, y: y1, r: options.r},
        {k: k - 0.012, y: y1 + 0.001, r: options.r}], {n: options.n || 36, colour: () => colour, kind: options.kind});
};

/**
 * A star outline (flat, in the XY plane).
 *
 * @param {number} points How many points.
 * @param {number} outer Outer radius.
 * @param {number} inner Inner radius.
 * @returns {number[][]}
 */
const starOutline = (points, outer, inner) => {
    const list = [];
    for (let i = 0; i < points * 2; i++) {
        const r = i % 2 ? inner : outer;
        const f = PI / 2 + PI * i / points;
        list.push([Math.cos(f) * r, Math.sin(f) * r, 0]);
    }
    return list;
};

/**
 * Place a flat outline (made in the XY plane, facing +Z) on a point, facing a direction, its middle raised.
 *
 * @param {Object} C Context.
 * @param {number[][]} outline Outline.
 * @param {number[]} at Position.
 * @param {number[]} facing Direction it faces.
 * @param {number} depth How far the middle stands out (m).
 * @returns {Object} THREE.BufferGeometry
 */
const badge = (C, outline, at, facing, depth = 0.002) => {
    const geometry = fan(C, [0, 0, depth], outline);
    return C.kit.placeGeometry(geometry, at, C.kit.turnTo([0, 0, 1], facing), [1, 1, 1]);
};

/**
 * The colours of a hat: its accent and body colours as [r, g, b].
 *
 * @param {Object} C Context.
 * @param {Object} options buildHat() options.
 * @returns {{accent: number[], body: number[]}}
 */
const hatColours = (C, options) => ({
    accent: options.accent && options.accent.color ? rgb(C, options.accent.color) : rgb(C, '#757575'),
    body: options.body && options.body.color ? rgb(C, options.body.color) : rgb(C, '#1e88e5'),
});

/**
 * A peak (visor) at the front of the band, for caps.
 *
 * @param {Object} C Context.
 * @param {Object} o {span (half the azimuth span), w (width at the front), drop (slope), arch, colour,
 *     under (underside colour), kind, y, s, th}
 */
const peak = (C, o) => {
    const span = o.span || 1.15;
    brim(C, {us: steps(17, -span, span), y: o.y || C.Y - 0.002, s: o.s || BAND_SCALE, th: o.th || 0.006, kind: o.kind,
        w: (a) => o.w * Math.pow(Math.max(0, 1 - (a / span) ** 2), 0.55) + 0.002,
        curl: (a, t) => -(o.drop || 0.14) * t * o.w - (o.arch || 0.012) * (a / span) ** 2 * t,
        colour: (a, side) => (side === 'bottom' ? o.under || shade(o.colour, 0.6) : o.colour)});
};

/**
 * A baseball cap: six panels with stitched seams, a top button and a curved peak.
 *
 * @param {Object} C Context.
 * @param {number[]} colour Colour.
 * @param {Object} extra {badge (colour of a shield badge on the front), under (peak underside)}
 */
const baseballCap = (C, colour, extra = {}) => {
    const seams = [0, PI / 3, 2 * PI / 3, PI, -PI / 3, -2 * PI / 3];
    dome(C, {n: 36, m: 8, s: (a, th) => 1.1 + 0.018 * Math.max(0, Math.cos(a)) * Math.sin(th * 1.6),
        colour: (a, t) => {
            const seam = seams.some((s) => angleGap(a, s) < 0.05) && t > 0.15;
            // eslint-disable-next-line no-nested-ternary
            return seam ? shade(colour, 0.72) : (t > 0.96 ? shade(colour, 0.85) : colour);
        }});
    const top = C.sp(0, 0, 1.1);
    add(C, placed(C, new C.THREE.SphereGeometry(0.011, 8, 4), [0, top[1] + 0.001, 0], null, [1, 0.45, 1]), colour);
    peak(C, {w: 0.082, colour: colour, under: extra.under || shade(colour, 0.55), drop: 0.16});
    if (extra.badge) {
        const at = C.ringAt(0, C.Y + 0.034, 1.125);
        const outline = [[0, 0.016, 0], [0.013, 0.012, 0], [0.013, -0.002, 0], [0.007, -0.012, 0], [0, -0.017, 0],
            [-0.007, -0.012, 0], [-0.013, -0.002, 0], [-0.013, 0.012, 0]];
        add(C, badge(C, outline, [at[0], at[1], at[2] - 0.002], [0, 0.35, -1], 0.002), extra.badge, 'metal');
    }
};

/**
 * A peaked uniform cap (pilot, police): a band, a crown that flares out to a flat top lifted at the front,
 * a shiny peak and a badge on the band.
 *
 * @param {Object} C Context.
 * @param {Object} o {crown, band, flare, lift, peak, braid, badge ((at) → void)}
 */
const peakedCap = (C, o) => {
    const Y = C.Y;
    const f = o.flare || 1.24;
    crown(C, [
        {k: 1.0, y: Y - 0.004}, {k: 1.0, y: Y + 0.036}, {k: 1.06, y: Y + 0.052, r: 0.4},
        {k: f - 0.02, y: Y + 0.072, r: 0.9}, {k: f, y: Y + 0.082, r: 1}, {k: f - 0.04, y: Y + 0.09, r: 1},
        {k: f * 0.75, y: Y + 0.094, r: 1}, {k: f * 0.35, y: Y + 0.096, r: 1}, {k: 0, y: Y + 0.096, r: 1},
    ], {n: 40, yf: (a, j) => (j >= 2 ? (o.lift || 0.02) * Math.max(0, Math.cos(a)) ** 2 * Math.min(1, (j - 1) / 3) : 0),
        // eslint-disable-next-line no-nested-ternary
        colour: (a, j) => (j <= 1 ? o.band : (j === 4 || j === 5 ? shade(o.crown, 1.12) : o.crown))});
    peak(C, {w: 0.062, colour: o.peak, under: shade(o.peak, 0.8), drop: 0.42, span: 1.25, kind: 'shiny', y: Y - 0.002,
        s: 1.11, th: 0.005});
    if (o.braid) {
        add(C, tube(C, steps(15, -1.05, 1.05).map((a) => C.ringAt(a, Y + 0.004, 1.125)), {r: 0.0026, sides: 4}), o.braid,
            'shiny');
        [-1.05, 1.05].forEach((a) => add(C, placed(C, new C.THREE.SphereGeometry(0.005, 6, 4), C.ringAt(a, Y + 0.004, 1.13)),
            o.braid, 'shiny'));
    }
    if (o.badge) {
        const front = C.ringAt(0, Y, BAND_SCALE);
        o.badge([0, Y + 0.022, front[2] * 1.014 - 0.002]);
    }
};

/**
 * A wrapped turban: a base shell (the under layer) and bands of cloth on it, each a tilted loop round the
 * head (theta = c + k sin(azimuth), lower at the back), alternating their tilt so the layers cross at the
 * front; later bands lie on top. Every band is rounded across (raised in the middle) and shaded darker at
 * its edges, so the layers read as folds. Nothing comes lower than the edge: just above the face screen at
 * the front, over the top of the ears at the sides, the nape at the back.
 *
 * @param {Object} C Context.
 * @param {number[]} c Colour.
 * @param {Object} o {s (shell), lift (height above the crown), front (share of the lift away from the front),
 *     wide, deep (stretch across and front to back), back (how much lower the wraps run at the back), w (band
 *     width, radians), raise (band thickness, head sizes), n (columns), bands ([c, k] from the bottom up)}
 */
const wrapped = (C, c, o) => {
    const Y = C.Y;
    const edge = (a) => Y - 0.002 + 0.012 * Math.min(1, Math.abs(a) / 0.6) - 0.022 * (1 - Math.cos(a)) * 0.5 -
        0.115 * Math.max(0, -Math.cos(a)) ** 1.2;
    const point = (a, th, s) => {
        const p = C.sp(a, th, s);
        const lift = o.lift * smooth(1.35, 0.15, th) * (o.front + (1 - o.front) * Math.max(0, Math.cos(a)));
        return [p[0] * o.wide, p[1] * 0.95 + lift, p[2] * o.deep];
    };
    dome(C, {n: 32, m: 7, edge: edge, s: o.s, mod: (p, a, th) => point(a, th, o.s), colour: () => shade(c, 0.66)});
    const as = steps(o.n, -PI, PI, true);
    const lowest = as.map((a) => C.thetaAt(a, edge(a), o.s));
    o.bands.forEach(([centre, k], i) => {
        surface(C, as.map((_, n) => n), [-1, -0.45, 0.45, 1], (n, u) => {
            const a = as[n];
            const th = Math.max(0.06, Math.min(lowest[n], centre + k * Math.sin(a) + o.back * (1 - Math.cos(a)) / 2 +
                u * o.w / 2));
            return point(a, th, o.s + 0.006 + 0.004 * i + o.raise * Math.sqrt(Math.max(0, 1 - u * u)));
        }, {wrap: true, colour: (n, u) => shade(c, 0.74 + 0.3 * (1 - u * u))});
    });
};

/**
 * A cocked hat (a tricorne): a round crown and a brim turned up into flaps between corners that stay low,
 * edged with gold.
 *
 * @param {Object} C Context.
 * @param {Object} o {corners (azimuths), width (how far a corner spreads, radians), L ((a, c) → brim length,
 *     c 1 at a corner), beta ((c, t) → angle up from level, t 0 at the band .. 1 at the edge), felt, gold}
 * @returns {Function} (a, t) → a point of the brim.
 */
const cocked = (C, o) => {
    const Y = C.Y;
    crown(C, [{k: 1.0, y: Y}, {k: 0.98, y: Y + 0.045}, {k: 0.9, y: Y + 0.078, r: 1}, {k: 0.7, y: Y + 0.096, r: 1},
        {k: 0.35, y: Y + 0.104, r: 1}, {k: 0, y: Y + 0.106, r: 1}], {n: 36, colour: () => o.felt});
    const corner = (a) => Math.max(...o.corners.map((c) => Math.exp(-((angleGap(a, c) / o.width) ** 2))));
    const us = steps(48, -PI, PI, true);
    const brimPoint = (a, t) => {
        const p = C.ringAt(a, Y, BAND_SCALE);
        const l = Math.hypot(p[0], p[2]);
        const out = [p[0] / l, 0, p[2] / l];
        const c = corner(a);
        const L = o.L(a, c);
        const beta = o.beta(c, t);
        const r = L * t * Math.cos(beta);
        return [p[0] + out[0] * r, Y + L * t * Math.sin(beta) - 0.004, p[2] + out[2] * r];
    };
    surface(C, us, steps(6, 0, 1), brimPoint, {wrap: true, colour: (a, t) => shade(o.felt, 1 - 0.15 * t)});
    add(C, tube(C, us.map((a) => brimPoint(a, 1)), {closed: true, r: 0.0028, sides: 4}), o.gold, 'metal');
    return brimPoint;
};

/**
 * An ellipse outline in a decal's plane.
 *
 * @param {number} cu Centre across (m).
 * @param {number} cv Centre up (m).
 * @param {number} ru Radius across.
 * @param {number} rv Radius up.
 * @param {number} count Points.
 * @returns {number[][]} [[u, v]]
 */
const oval = (cu, cv, ru, rv, count) => steps(count, 0, TAU, true).map((f) => [cu + Math.cos(f) * ru, cv + Math.sin(f) * rv]);

/**
 * A skull and crossbones drawn with flat outlines (white on dark), about 7 cm across at size 1: the
 * bones crossed behind the lower half of the skull, round eye sockets, a nose and teeth.
 *
 * @param {Object} C Context.
 * @param {number} k Size.
 * @returns {Object[]} [{outline [[u, v]], colour, layer}], u across (to the viewer's right), v up, centred.
 */
const skullAndBones = (C, k) => {
    const bone = rgb(C, '#e6dcc2');
    const skull = rgb(C, '#f5f0e2');
    const dark = rgb(C, '#141211');
    const list = [];
    const at = (pts) => pts.map(([u, v]) => [u * k, v * k]);
    [1, -1].forEach((side) => {
        const f = 0.62 * side;
        const d = [Math.cos(f), Math.sin(f)];
        const n = [-d[1], d[0]];
        const c = [0, -0.007];
        const half = 0.032;
        const w = 0.0028;
        const end = (s) => [c[0] + d[0] * half * s, c[1] + d[1] * half * s];
        const a = end(-1);
        const b = end(1);
        list.push({outline: at([[a[0] + n[0] * w, a[1] + n[1] * w], [b[0] + n[0] * w, b[1] + n[1] * w],
            [b[0] - n[0] * w, b[1] - n[1] * w], [a[0] - n[0] * w, a[1] - n[1] * w]]), colour: bone, layer: 0});
        [a, b].forEach((e, i) => [1, -1].forEach((m) => {
            const out = i ? 0.0016 : -0.0016;
            list.push({outline: at(oval(e[0] + n[0] * m * 0.0031 + d[0] * out, e[1] + n[1] * m * 0.0031 + d[1] * out,
                0.0041, 0.0041, 8)), colour: bone, layer: 0});
        }));
    });
    list.push({outline: at(oval(0, 0.007, 0.0155, 0.0145, 20)), colour: skull, layer: 1});
    list.push({outline: at([[-0.0098, 0.0005], [0.0098, 0.0005], [0.0092, -0.0085], [0.0062, -0.0128], [-0.0062, -0.0128],
        [-0.0092, -0.0085]]), colour: skull, layer: 1});
    [-1, 1].forEach((s) => list.push({outline: at(oval(0.0062 * s, 0.0042, 0.0047, 0.0043, 10)), colour: dark, layer: 2}));
    list.push({outline: at([[0, -0.0008], [0.0023, -0.0058], [-0.0023, -0.0058]]), colour: dark, layer: 2});
    [-0.0047, -0.0016, 0.0016, 0.0047].forEach((u) => list.push({outline: at([[u - 0.0006, -0.0074], [u + 0.0006, -0.0074],
        [u + 0.0006, -0.0124], [u - 0.0006, -0.0124]]), colour: dark, layer: 2}));
    return list;
};

/**
 * A decal: flat outlines laid on a surface of the hat, a little in front of it (higher layers further out).
 *
 * @param {Object} C Context.
 * @param {Function} at (u, v) → the point of the surface under the decal point (u across, v up, m).
 * @param {Object[]} shapes [{outline [[u, v]], colour, layer}]
 */
const decal = (C, at, shapes) => {
    const e = 0.0006;
    const lifted = (u, v, h) => {
        const p = at(u, v);
        let n = V.norm(V.cross(V.sub(at(u + e, v), at(u - e, v)), V.sub(at(u, v + e), at(u, v - e))));
        if (V.dot(n, [p[0], 0, p[2]]) < 0) {
            n = V.mul(n, -1);
        }
        return V.add(p, V.mul(n, h));
    };
    shapes.forEach((shape) => {
        const h = 0.0014 + 0.0007 * (shape.layer || 0);
        const cu = shape.outline.reduce((t, p) => t + p[0], 0) / shape.outline.length;
        const cv = shape.outline.reduce((t, p) => t + p[1], 0) / shape.outline.length;
        add(C, fan(C, lifted(cu, cv, h), shape.outline.map(([u, v]) => lifted(u, v, h))), shape.colour);
    });
};

/**
 * A plume: a long curved feather along a smooth spine, its vane widest past the middle and pointed at the
 * tip, with ragged edges, a pale quill down the middle and the vane cupped a little. It is a part of its
 * own ('feather', which sways: swing()).
 *
 * @param {Object} C Context.
 * @param {number[][]} points Spine control points from the root to the tip.
 * @param {Object} o {w (half width at the widest), colour, quill (colour), twist (radians the vane turns
 *     towards across), across ([x, y, z] the side the vane faces), rows}
 * @returns {number[]} The root.
 */
const plume = (C, points, o) => {
    const spine = smoothPath(C, points, o.rows || 22);
    const n = spine.length;
    const across = o.across || [1, 0, 0];
    const vs = [-1, -0.62, -0.07, 0, 0.07, 0.62, 1];
    const frames = spine.map((p, i) => {
        const t = V.norm(V.sub(spine[Math.min(n - 1, i + 1)], spine[Math.max(0, i - 1)]));
        const flat = V.norm(V.cross(t, across));
        const side = V.norm(V.add(V.mul(flat, Math.cos(o.twist || 0)), V.mul(across, Math.sin(o.twist || 0))));
        return {side: side, normal: V.norm(V.cross(t, side))};
    });
    surface(C, spine.map((_, i) => i), vs, (i, v) => {
        const s = i / (n - 1);
        const hw = o.w * Math.pow(Math.sin(PI * Math.pow(s, 1.36)), 0.7) + 0.0012;
        const ragged = Math.abs(v) === 1 && i % 2 && s > 0.12 && s < 0.94 ? 0.78 : 1;
        const f = frames[i];
        return V.add(spine[i], V.add(V.mul(f.side, hw * v * ragged), V.mul(f.normal, -0.3 * hw * v * v)));
    }, {kind: 'feather', colour: (i, v) => {
        if (v === 0) {
            return o.quill;
        }
        const s = i / (n - 1);
        const base = shade(o.colour, 0.7 + 0.3 * smooth(0, 0.25, s));
        return Math.abs(v) === 1 ? shade(mix(base, [1, 1, 1], 0.12), i % 2 ? 0.86 : 1.06) : base;
    }});
    return spine[0];
};

/**
 * Let a part of a hat sway (the pirate hat's feather, the fez's tassel): its mesh turns round a pivot each
 * frame, on a damped spring towards a lean against the head's movement plus a slow idle sway. The work
 * is a few sums per frame in the mesh's onBeforeRender (once per frame, both eyes of a headset share it).
 *
 * @param {Object} C Context.
 * @param {Object} mesh The part's mesh (in the hat group).
 * @param {Object} o {pivot, gain (lean per m/s), bob (lean per m/s up), max (largest lean), idle (sway),
 *     period (s), k (spring), d (damping)}
 */
const swing = (C, mesh, o) => {
    const THREE = C.THREE;
    mesh.geometry.translate(-o.pivot[0], -o.pivot[1], -o.pivot[2]);
    mesh.geometry.computeBoundingSphere();
    mesh.position.set(o.pivot[0], o.pivot[1], o.pivot[2]);
    const at = new THREE.Vector3();
    const was = new THREE.Vector3();
    const v = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const size = new THREE.Vector3();
    const s = {t: null, x: 0, z: 0, vx: 0, vz: 0};
    const limit = (x) => Math.max(-o.max, Math.min(o.max, x));
    mesh.onBeforeRender = () => {
        const now = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
        const parent = mesh.parent;
        if (now === s.t || !parent) {
            return;
        }
        const dt = s.t === null ? 0 : Math.min(0.1, Math.max(0, (now - s.t) / 1000));
        s.t = now;
        parent.matrixWorld.decompose(at, turn, size);
        if (dt > 0) {
            v.subVectors(at, was).divideScalar(dt).applyQuaternion(turn.invert());
        } else {
            v.set(0, 0, 0);
        }
        was.copy(at);
        const wobble = TAU * now / 1000 / o.period;
        const tx = limit(-v.z * o.gain + v.y * o.bob) + o.idle * Math.sin(wobble);
        const tz = limit(v.x * o.gain) + o.idle * 0.6 * Math.sin(wobble * 0.73 + 1);
        if (dt > 0) {
            s.vx += ((tx - s.x) * o.k - s.vx * o.d) * dt;
            s.vz += ((tz - s.z) * o.k - s.vz * o.d) * dt;
            s.x += s.vx * dt;
            s.z += s.vz * dt;
        } else {
            s.x = tx;
            s.z = tz;
        }
        mesh.rotation.set(s.x, 0, s.z);
        mesh.updateMatrix();
        mesh.matrixWorld.multiplyMatrices(parent.matrixWorld, mesh.matrix);
    };
};

/**
 * The rows of a low crown, stretched upwards where the head (with the hair pressed in under the hat) is taller than it.
 *
 * @param {Object} C Context.
 * @param {Object[]} rows crown() rows.
 * @param {number} spare How far the lowest part of the top lies under the last row (m).
 * @returns {Object[]} The rows.
 */
const overHead = (C, rows, spare) => {
    const high = rows[rows.length - 1].y - C.Y - spare;
    const f = Math.max(1, (C.ext.top * 1.09 + 0.004 - C.Y) / high);
    return rows.map((row) => Object.assign({}, row, {y: C.Y + (row.y - C.Y) * f}));
};

/**
 * A plain cap of cloth with a short shiny peak, a strap over it and a button at each end of the strap.
 *
 * @param {Object} C Context.
 * @param {Object} o {rows (crown() rows), band (colour of the first two rows), cloth (colour), leather (peak and strap),
 *     button (colour), w (peak width), drop (peak slope), lift (how much the front of the top stands up)}
 */
const clothCap = (C, o) => {
    const Y = C.Y;
    crown(C, overHead(C, o.rows, o.lift), {n: 40, yf: (a, j, row) => (j >= 3 ? o.lift * Math.cos(a) * row.k : 0),
        colour: (a, j) => (j <= 1 ? o.band : shade(o.cloth, j === 2 ? 0.8 : 1))});
    peak(C, {w: o.w, colour: o.leather, under: shade(o.leather, 0.8), drop: o.drop, span: 1.1, kind: 'shiny', y: Y - 0.002,
        s: 1.11, th: 0.005});
    add(C, tube(C, steps(15, -1.1, 1.1).map((a) => C.ringAt(a, Y + 0.004, 1.125)), {r: 0.0024, sides: 4}), o.leather,
        'shiny');
    [-1.1, 1.1].forEach((a) => add(C, placed(C, new C.THREE.SphereGeometry(0.005, 6, 4), C.ringAt(a, Y + 0.004, 1.13)),
        o.button, 'shiny'));
};

/**
 * The hats: id → builder (C, colours) that adds its parts to the context, and may return material tweaks.
 */
const HATS = {
    /**
     * Baseball cap (the first version's cap, remodelled): accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    cap: (C, col) => baseballCap(C, col.accent),

    /**
     * Security cap: a black baseball cap with a silver shield badge.
     *
     * @param {Object} C Context.
     */
    security: (C) => baseballCap(C, rgb(C, '#1b1d22'), {badge: rgb(C, '#cfd3d8'), under: rgb(C, '#101114')}),

    /**
     * Beanie: a knitted dome with ribs, a turned-up ribbed cuff and a bobble, in the accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    beanie: (C, col) => {
        const c = col.accent;
        const Y = C.Y;
        dome(C, {n: 32, m: 8, edge: Y + 0.03, s: (a, th) => 1.1 + 0.03 * smooth(0.9, 0, th),
            colour: (a, t, p, i) => shade(c, i % 2 ? 0.9 : 1)});
        const as = steps(48, -PI, PI, true);
        const rows = [[Y + 0.036, 1.1], [Y + 0.036, 1.145], [Y + 0.026, 1.16], [Y + 0.004, 1.16], [Y - 0.004, 1.15],
            [Y - 0.006, 1.11]];
        surface(C, as, rows, (a, row) => C.ringAt(a, row[0], row[1]), {wrap: true, colour: (a, row, p, i) =>
            shade(c, i % 2 ? 0.78 : 0.97)});
        const top = C.sp(0, 0, 1.13)[1];
        [[0, 0.03, 0, 0.03], [0.012, 0.024, 0.006, 0.022], [-0.011, 0.026, -0.006, 0.022]].forEach(([x, y, z, r], k) => {
            add(C, placed(C, new C.THREE.IcosahedronGeometry(r, 1), [x, top + y, z]), shade(c, 1.05 - 0.07 * k));
        });
    },

    /**
     * Sun hat (remodelled): a woven straw crown and a wide, gently wavy brim, with an accent ribbon and bow.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    sunhat: (C, col) => {
        const straw = rgb(C, '#dcc287');
        const Y = C.Y;
        const weave = (p, k) => shade(straw, (0.93 + 0.1 * hash(Math.round(p[0] * 400) + 7 * Math.round(p[2] * 400))) * k);
        crown(C, [{k: 1.0, y: Y}, {k: 1.0, y: Y + 0.03}, {k: 0.97, y: Y + 0.058, r: 0.6}, {k: 0.82, y: Y + 0.08, r: 1},
            {k: 0.55, y: Y + 0.093, r: 1}, {k: 0.22, y: Y + 0.098, r: 1}, {k: 0, y: Y + 0.099, r: 1}],
        {n: 32, s: 1.12, colour: (a, j, p) => weave(p, j % 2 ? 0.94 : 1.03)});
        ribbon(C, Y + 0.002, Y + 0.024, 1.012, col.accent, {n: 32});
        brim(C, {n: 34, s: 1.12, w: () => 0.118, th: 0.005, rows: [0, 0.3, 0.6, 0.85],
            curl: (a, t) => -0.034 * t * t + 0.011 * Math.sin(3 * a + 0.6) * t * t,
            colour: (a, side, t) => shade(straw, (side === 'bottom' ? 0.82 : 1) * (Math.round(t * 8) % 2 ? 0.93 : 1.03))});
        const back = C.ringAt(PI * 0.82, Y + 0.013, 1.14);
        [-1, 1].forEach((s) => add(C, placed(C, new C.THREE.SphereGeometry(0.014, 6, 4),
            [back[0] + s * 0.012, back[1], back[2] + 0.004], null, [1, 0.55, 0.4]), col.accent));
        [-1, 1].forEach((s) => add(C, placed(C, new C.THREE.CylinderGeometry(0.005, 0.007, 0.04, 5),
            [back[0] + s * 0.006, back[1] - 0.022, back[2] + 0.008], [s * 0.3, 1, -0.2]), shade(col.accent, 0.9)));
    },

    /**
     * Bucket hat: a soft crown and a sloping, stitched brim, in the accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    bucket: (C, col) => {
        const c = col.accent;
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y}, {k: 0.97, y: Y + 0.05}, {k: 0.93, y: Y + 0.078, r: 0.6}, {k: 0.84, y: Y + 0.09, r: 1},
            {k: 0.5, y: Y + 0.097, r: 1}, {k: 0, y: Y + 0.099, r: 1}], {n: 32, colour: (a, j) => shade(c, j === 3 ? 0.85 : 1)});
        brim(C, {n: 36, w: () => 0.058, th: 0.005, rows: [0, 0.25, 0.5, 0.75],
            curl: (a, t) => -0.026 * t - 0.004 * Math.sin(2 * a) * t,
            colour: (a, side, t) => shade(c, (side === 'bottom' ? 0.75 : 1) * (t > 0.2 && Math.round(t * 4) % 2 ? 0.86 : 1))});
    },

    /**
     * Flat cap: a tweed crown pulled forward over a short peak.
     *
     * @param {Object} C Context.
     */
    flatcap: (C) => {
        const tweed = rgb(C, '#76695a');
        dome(C, {n: 32, m: 8, s: (a, th) => 1.11 + 0.02 * Math.sin(th),
            mod: (p, a, th) => {
                const f = Math.max(0, Math.cos(a)) ** 2 * smooth(0.25, 1.1, th);
                return [p[0] * (1 + 0.06 * f), p[1] - 0.016 * f, p[2] * (1 + 0.3 * f)];
            },
            colour: (a, t, p, i, j) => shade(tweed, 0.86 + 0.2 * hash(i * 13 + j * 7) - ((i + j) % 2) * 0.05)});
        peak(C, {w: 0.04, colour: tweed, under: shade(tweed, 0.6), drop: 0.22, span: 1.0, y: C.Y - 0.01, s: 1.12});
        const front = C.sp(0, 0.6, 1.12);
        add(C, placed(C, new C.THREE.SphereGeometry(0.006, 6, 4), [0, front[1] - 0.004, front[2] * 1.25], [0, 0.3, -1],
            [1, 0.5, 1]), shade(tweed, 0.8));
    },

    /**
     * Beret: a soft flat round of felt, tilted to one side, on a piped headband, with a little stalk.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    beret: (C, col) => {
        const c = col.accent;
        const Y = C.Y;
        const tilt = {angle: 0.22, axis: 'z', from: 0.004, to: 0.04};
        crown(C, [{k: 1.0, y: Y - 0.002}, {k: 1.02, y: Y + 0.01}, {k: 1.2, y: Y + 0.035, r: 0.7},
            {k: 1.31, y: Y + 0.058, r: 1}, {k: 1.3, y: Y + 0.072, r: 1}, {k: 1.12, y: Y + 0.088, r: 1},
            {k: 0.72, y: Y + 0.098, r: 1}, {k: 0.3, y: Y + 0.102, r: 1}, {k: 0, y: Y + 0.103, r: 1}],
        {n: 36, tilt: tilt, colour: (a, j) => (j <= 1 ? shade(c, 0.7) : shade(c, j === 4 ? 1.06 : 1))});
        const top = tiltPoint([0, Y + 0.103, 0], Y, tilt);
        add(C, placed(C, new C.THREE.CylinderGeometry(0.0025, 0.004, 0.014, 5), [top[0] - 0.002, top[1] + 0.006, 0],
            [-0.3, 1, 0]), shade(c, 0.8));
    },

    /**
     * Bandana: a cloth tied over the head, with a dot print and a hemmed border, a knot and two tails.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    bandana: (C, col) => {
        const c = col.accent;
        const light = mix(c, [0.95, 0.95, 0.92], 0.85);
        dome(C, {n: 40, m: 9, s: (a, th) => 1.095 + 0.008 * Math.sin(a * 5 + th * 3),
            edge: (a) => C.Y - 0.004 * (1 - Math.cos(a)),
            // eslint-disable-next-line no-nested-ternary
            colour: (a, t, p, i, j) => (j === 9 ? light : ((i + 2 * (j % 2)) % 4 === 0 && j > 1 && j < 8 ? light : c))});
        const back = C.ringAt(PI, C.Y - 0.004, 1.13);
        add(C, placed(C, new C.THREE.IcosahedronGeometry(0.016, 1), [back[0], back[1], back[2] + 0.006], null,
            [1.2, 0.85, 0.8]), shade(c, 0.9));
        [-1, 1].forEach((s) => {
            const root = [back[0] + s * 0.008, back[1] - 0.006, back[2] + 0.01];
            surface(C, [0, 1], steps(5, 0, 1), (u, v) => [root[0] + s * (0.028 * v) + (u - 0.5) * 0.026 * (1 - 0.8 * v),
                root[1] - 0.07 * v, root[2] + 0.02 * v + 0.006 * Math.sin(v * 3)], {colour: (u, v) => (v > 0.8 ? light : c)});
        });
    },

    /**
     * Headphones: a padded band over the top and two cups over the ears; the outer caps in the accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    headphones: (C, col) => {
        const dark = rgb(C, '#2a2c31');
        const ext = C.ext;
        const path = steps(17, -1.38, 1.38).map((t) => C.hp([Math.sin(t), Math.cos(t), 0.02], 1.2));
        add(C, tube(C, path, {rn: 0.012, rb: 0.006, ref: [0, 0, 1], sides: 6}), dark, 'shiny');
        add(C, tube(C, path.slice(2, 15).map((p) => V.mul(p, 0.965)), {rn: 0.009, rb: 0.005, ref: [0, 0, 1], sides: 5}),
            rgb(C, '#46484e'), 'shiny');
        [-1, 1].forEach((s) => {
            const x = s * (ext.side * 1.12 + 0.012);
            add(C, placed(C, new C.THREE.CylinderGeometry(0.039, 0.036, 0.026, 14, 1), [x + s * 0.006, -0.008, 0.008], [s, 0, 0],
                [1, 1, 1.15]), dark, 'shiny');
            add(C, placed(C, new C.THREE.CylinderGeometry(0.03, 0.032, 0.006, 14, 1), [x + s * 0.021, -0.008, 0.008], [s, 0, 0],
                [1, 1, 1.15]), col.accent, 'shiny');
            add(C, placed(C, new C.THREE.TorusGeometry(0.031, 0.009, 5, 14).rotateY(PI / 2), [x - s * 0.007, -0.008, 0.008],
                null, [1, 1, 1.15]), rgb(C, '#17181b'), 'shiny');
            const end = path[s < 0 ? 0 : path.length - 1];
            add(C, tube(C, [end, [x + s * 0.004, 0.034, 0.008]], {rn: 0.004, rb: 0.007, sides: 4}), rgb(C, '#8d9096'),
                'shiny');
        });
    },

    /**
     * Fedora: a soft felt crown that tapers, with a deep crease from front to back and the front pinched in on
     * both sides (a teardrop from above, two humps from the front), a wide contrasting band (accent) with a bow,
     * and a medium brim snapped down at the front and turned up at the back.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    fedora: (C, col) => {
        const felt = rgb(C, '#5c554e');
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y}, {k: 0.975, y: Y + 0.05}, {k: 0.93, y: Y + 0.09, r: 0.5}, {k: 0.87, y: Y + 0.113, r: 1},
            {k: 0.77, y: Y + 0.123, r: 1}, {k: 0.58, y: Y + 0.124, r: 1}, {k: 0.36, y: Y + 0.12, r: 1},
            {k: 0.15, y: Y + 0.117, r: 1}, {k: 0, y: Y + 0.117, r: 1}],
        {n: 40, kf: (a, j) => 1 - 0.22 * smooth(1, 4, j) * Math.exp(-(((Math.abs(a) - 0.62) / 0.34) ** 2)),
            yf: (a, j, row, x, z) => (j >= 3 ? -0.042 * smooth(2, 4, j) * Math.exp(-((x / 0.03) ** 2)) *
                (0.7 + 0.3 * sat(-z / 0.08)) : 0),
            colour: (a, j, p) => shade(felt, j >= 4 ? 0.82 + 0.18 * Math.min(1, Math.abs(p[0]) / 0.03) : 1)});
        ribbon(C, Y + 0.002, Y + 0.03, 1.008, col.accent, {n: 40});
        const side = C.ringAt(-PI / 2, Y + 0.016, 1.12);
        [[0, 0.012], [0.016, 0.01]].forEach(([dz, r]) => add(C, placed(C, new C.THREE.SphereGeometry(r, 6, 4),
            [side[0] - 0.003, side[1], side[2] + dz], null, [0.35, 0.8, 1]), shade(col.accent, 0.9)));
        brim(C, {n: 40, w: (a) => 0.062 - 0.006 * Math.max(0, -Math.cos(a)), th: 0.005,
            curl: (a, t) => -0.032 * Math.pow(t, 1.6) * Math.max(0, Math.cos(a)) ** 2 +
                0.03 * t * t * Math.max(0, -Math.cos(a)) ** 2 + 0.012 * t * t * Math.sin(a) ** 2,
            colour: (a, side) => shade(felt, side === 'bottom' ? 0.78 : 1)});
    },

    /**
     * Bowler: a round, hard dome with a ribbon and a narrow brim rolled up at the sides.
     *
     * @param {Object} C Context.
     */
    bowler: (C) => {
        const black = rgb(C, '#232120');
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y}, {k: 1.0, y: Y + 0.02}, {k: 0.98, y: Y + 0.052, r: 0.5}, {k: 0.9, y: Y + 0.084, r: 1},
            {k: 0.72, y: Y + 0.104, r: 1}, {k: 0.45, y: Y + 0.116, r: 1}, {k: 0, y: Y + 0.12, r: 1}],
        {n: 36, colour: () => black});
        ribbon(C, Y + 0.002, Y + 0.02, 1.012, rgb(C, '#131211'), {n: 36});
        brim(C, {n: 36, w: () => 0.044, th: 0.008, curl: (a, t) => 0.03 * t * t * Math.sin(a) ** 2 - 0.006 * t * Math.cos(a) ** 2,
            colour: () => black});
    },

    /**
     * Top hat: a tall crown, slightly waisted, with an accent band and a brim curled up at the sides.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    tophat: (C, col) => {
        const black = rgb(C, '#1b1a1a');
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y}, {k: 0.975, y: Y + 0.05, r: 0.4}, {k: 0.99, y: Y + 0.13, r: 1}, {k: 1.02, y: Y + 0.17, r: 1},
            {k: 1.0, y: Y + 0.177, r: 1}, {k: 0.7, y: Y + 0.179, r: 1}, {k: 0, y: Y + 0.18, r: 1}],
        {n: 36, colour: (a, j) => shade(black, j === 3 ? 1.5 : 1)});
        ribbon(C, Y + 0.002, Y + 0.034, 1.0, col.accent, {n: 36, r: 0.15});
        brim(C, {n: 36, w: () => 0.05, th: 0.006,
            curl: (a, t) => 0.024 * t * t * Math.sin(a) ** 2 - 0.007 * t * t * Math.cos(a) ** 2, colour: () => black});
    },

    /**
     * Cowboy hat: a tall felt crown with a deep crease down the middle and the front pinched, a leather band
     * with a silver concho, and a wide brim curled up hard at the sides and dipped at the front and back.
     *
     * @param {Object} C Context.
     */
    cowboy: (C) => {
        const felt = rgb(C, '#a87b4f');
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y}, {k: 0.975, y: Y + 0.06}, {k: 0.94, y: Y + 0.106, r: 0.5}, {k: 0.87, y: Y + 0.134, r: 1},
            {k: 0.66, y: Y + 0.143, r: 1}, {k: 0.38, y: Y + 0.138, r: 1}, {k: 0, y: Y + 0.132, r: 1}],
        {n: 40, kf: (a, j) => 1 - 0.12 * smooth(1, 3, j) * Math.exp(-(((Math.abs(a) - PI / 2) / 0.5) ** 2)) -
            0.13 * smooth(1, 3, j) * Math.exp(-(((Math.abs(a) - 0.5) / 0.28) ** 2)),
        yf: (a, j, row, x) => (j >= 3 ? -0.04 * Math.exp(-((x / 0.03) ** 2)) * smooth(2, 4, j) : 0),
        colour: (a, j, p) => shade(felt, j >= 4 ? 0.84 + 0.16 * Math.min(1, Math.abs(p[0]) / 0.03) : 1)});
        ribbon(C, Y + 0.002, Y + 0.02, 1.012, rgb(C, '#4e2f1a'), {n: 40});
        add(C, placed(C, new C.THREE.CylinderGeometry(0.008, 0.008, 0.003, 8), V.add(C.ringAt(-PI / 2, Y + 0.011, 1.125),
            [-0.001, 0, 0]), [-1, 0, 0]), rgb(C, '#c9ccd1'));
        brim(C, {n: 40, w: (a) => 0.1 - 0.008 * Math.sin(a) ** 2, th: 0.006, rows: [0, 0.25, 0.5, 0.75],
            curl: (a, t) => 0.088 * Math.pow(t, 2.2) * Math.sin(a) ** 2 - 0.022 * t * Math.cos(a) ** 2,
            colour: (a, side) => shade(felt, side === 'bottom' ? 0.8 : 1)});
    },

    /**
     * Hijab: a scarf that covers the hair, the ears and the neck, framing the face, and drapes over the
     * shoulders, with a rolled hem at the face and soft folds; accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    hijab: (C, col) => {
        const c = col.accent;
        const n = 32;
        const phis = steps(n, 0, TAU, true);
        const edge = (phi) => {
            const ay = Math.sin(phi) > 0 ? 0.47 : 0.8;
            return 1 / Math.sqrt((Math.cos(phi) / 0.8) ** 2 + (Math.sin(phi) / ay) ** 2);
        };
        const hood = (phi, psi, extra = 0) => {
            const d = [Math.sin(psi) * Math.cos(phi), Math.sin(psi) * Math.sin(phi), -Math.cos(psi)];
            const ear = 0.04 * Math.exp(-(((d[1] + 0.05) / 0.35) ** 2)) * d[0] * d[0];
            return clearScreen(C, C.hp(d, 1.12 + ear + extra), 0.006);
        };
        surface(C, phis.map((_, i) => i), steps(11, 0, 1), (i, t) => {
            const e = edge(phis[i]);
            return hood(phis[i], e + (PI - e) * t);
        }, {wrap: true, colour: (i, t) => shade(c, 0.9 + 0.1 * Math.sin(phis[i] * 6 + t * 5) * (1 - t))});
        add(C, tube(C, phis.map((phi) => hood(phi, edge(phi) + 0.02, 0.006)), {closed: true, r: 0.0055, sides: 4,
            ref: [0, 0, -1]}), shade(c, 1.06));
        // The drape: from inside the hood round the neck, down over the shoulders.
        const as = steps(n, -PI, PI, true);
        surface(C, as.map((_, i) => i), steps(7, 0, 1), (i, t) => {
            const a = as[i];
            const f = Math.max(0, Math.cos(a));
            const ytop = -0.045 - 0.065 * f * f;
            const ybot = -0.235 - 0.03 * f;
            const top = C.ringAt(a, ytop, 1.12);
            const r0 = Math.hypot(top[0], top[2]) - 0.004;
            const rz = Math.cos(a) > 0 ? 0.16 : 0.17;
            const r1 = 1 / Math.sqrt((Math.sin(a) / 0.205) ** 2 + (Math.cos(a) / rz) ** 2);
            const r = (r0 + (r1 - r0) * Math.pow(t, 1.25)) * (1 + 0.035 * Math.sin(7 * a) * t);
            return [Math.sin(a) * r, ytop + (ybot - ytop) * t, -Math.cos(a) * r];
        }, {wrap: true, colour: (i, t) => shade(c, 0.9 + 0.12 * Math.sin(7 * as[i] + 1.2) * t)});
    },

    /**
     * Turban (dastar): neat, tall layers of cloth wrapped in tilted loops that cross at the front, rising
     * to a peak above the forehead; covers all the hair; accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    turban: (C, col) => wrapped(C, col.accent, {s: 1.17, lift: 0.055, front: 0.55, wide: 1.03, deep: 1.07, back: 0.9,
        w: 0.24, raise: 0.02, n: 28, bands: [[1.1, 0.3], [0.92, -0.3], [0.74, 0.3], [0.56, -0.3], [0.4, 0.26]]}),

    /**
     * Pagri: a fuller, softer turban of broad, gently tilted wraps, wider than it is tall; covers all the
     * hair; accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    pagri: (C, col) => wrapped(C, col.accent, {s: 1.21, lift: 0.03, front: 0.85, wide: 1.1, deep: 1.08, back: 0.75,
        w: 0.3, raise: 0.03, n: 26, bands: [[1.1, 0.14], [0.94, -0.14], [0.78, 0.14], [0.62, -0.14], [0.46, 0.12],
            [0.3, -0.1]]}),

    /**
     * Kufi: a short rounded cap with an embroidered band and a crochet pattern on the top.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    kufi: (C, col) => {
        const white = rgb(C, '#f0ece1');
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y - 0.004}, {k: 1.0, y: Y + 0.012}, {k: 1.0, y: Y + 0.026}, {k: 0.995, y: Y + 0.048, r: 0.5},
            {k: 0.96, y: Y + 0.064, r: 1}, {k: 0.84, y: Y + 0.076, r: 1}, {k: 0.55, y: Y + 0.084, r: 1},
            {k: 0.25, y: Y + 0.087, r: 1}, {k: 0, y: Y + 0.088, r: 1}],
        {n: 48, colour: (a, j, p, i) => {
            if (j >= 1 && j <= 2) {
                return i % 4 < 2 ? col.accent : mix(col.accent, white, 0.55);
            }
            return shade(white, (i + j) % 2 ? 0.88 : 1);
        }});
    },

    /**
     * Fez: a truncated cone of deep red felt sitting on the crown (its base about three quarters of the head's
     * width, its flat top clearly smaller), tipped a little back, and a black tassel on a cord from the middle
     * of the top, over the edge, hanging from a third of the way down the side; the tassel sways.
     *
     * @param {Object} C Context.
     * @returns {Object} Material tweaks.
     */
    fez: (C) => {
        const red = rgb(C, '#8e1a20');
        const black = rgb(C, '#161414');
        const S = 1.08;
        // The base: the height where the ring on the shell is three quarters of the head's widest.
        const want = 0.75 * C.sp(PI / 2, PI / 2, 1)[0];
        let lo = C.Y;
        let hi = C.ext.top;
        for (let k = 0; k < 20; k++) {
            const mid = (lo + hi) / 2;
            if (C.ringAt(PI / 2, mid, S)[0] > want) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        const Y = lo;
        const H = 0.1;
        const tilt = {angle: 0.12, axis: 'x', from: -0.01, to: 0};
        const n = 40;
        crown(C, [{k: 0.94, y: Y - 0.014}, {k: 1.0, y: Y}, {k: 0.89, y: Y + H / 2, r: 0.6}, {k: 0.785, y: Y + H - 0.004, r: 1},
            {k: 0.77, y: Y + H, r: 1}, {k: 0.45, y: Y + H, r: 1}, {k: 0, y: Y + H, r: 1}],
        {n: n, y: Y, s: S, tilt: tilt, colour: (a, j) => shade(red, j >= 4 ? 0.86 : 0.94 + 0.06 * Math.cos(a))});
        const ring = bandRing(C, n, Y, S);
        const i = 9;
        const wall = (k, y, r) => {
            const b = V.lerp(ring[i].p, ring[i].e, r);
            return tiltPoint([b[0] * k, y, b[2] * k], Y, tilt);
        };
        const top = tiltPoint([0, Y + H + 0.002, 0], Y, tilt);
        add(C, placed(C, new C.THREE.SphereGeometry(0.0065, 8, 4), top, null, [1, 0.5, 1]), black);
        const edge = wall(0.8, Y + H - 0.003, 1);
        const cord = [top, ...[0.3, 0.55, 0.76].map((k) => wall(k, Y + H + 0.0025, 1)), edge];
        add(C, tube(C, cord, {r: 0.0018, sides: 4}), black);
        const down = V.norm(V.sub(wall(0.89, Y + H / 2, 0.6), wall(0.785, Y + H - 0.004, 1)));
        const out = V.norm([edge[0], 0, edge[2]]);
        const knot = V.add(V.add(edge, V.mul(down, H / 3)), V.mul(out, 0.007));
        add(C, tube(C, [edge, V.add(V.add(edge, V.mul(down, H / 6)), V.mul(out, 0.005)), knot], {r: 0.0018, sides: 4}),
            black, 'tassel');
        add(C, placed(C, new C.THREE.SphereGeometry(0.0075, 8, 5), knot), black, 'tassel');
        const tassel = V.add(V.add(knot, V.mul(down, 0.031)), V.mul(out, 0.012));
        add(C, placed(C, new C.THREE.CylinderGeometry(0.0055, 0.019, 0.055, 16, 1, true), tassel, V.mul(down, -1)),
            (p) => shade(black, 0.75 + 0.6 * hash(Math.round(p[0] * 4000) * 7 + Math.round(p[2] * 4000))), 'tassel');
        C.swings.push({kind: 'tassel', pivot: edge, gain: 0.35, bob: 0.2, max: 0.5, idle: 0.03, period: 2.2, k: 45, d: 5});
        return {tassel: {roughness: 0.95}};
    },

    /**
     * Kippah: a small round cap on the crown with a woven border.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    kippah: (C, col) => {
        const top = C.ext.top;
        dome(C, {n: 28, m: 6, s: 1.09, edge: top * 1.09 * Math.cos(0.74),
            // eslint-disable-next-line no-nested-ternary
            colour: (a, t, p, i) => (t > 0.8 ? (i % 2 ? [0.9, 0.9, 0.88] : col.accent) : shade(col.accent, 0.72 + 0.1 * t))});
    },

    /**
     * Head wrap: a tall, sculpted wrap of printed cloth rising up and back, with a fan of folds on top;
     * covers all the hair; accent colour with a gold pattern.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    headwrap: (C, col) => {
        const c = col.accent;
        const gold = rgb(C, '#e9b13a');
        const Y = C.Y;
        const lift = (a, th) => 0.26 * smooth(1.15, 0.1, th) * (0.55 + 0.45 * Math.max(0, -Math.cos(a - 0.3)));
        const ridge = (a, th) => Math.sin(11 * (th + 0.35 * Math.sin(a)));
        dome(C, {n: 40, m: 14, edge: (a) => Y + 0.004 - 0.02 * (1 - Math.cos(a)) - 0.065 * Math.max(0, -Math.cos(a)) ** 1.3,
            s: (a, th) => 1.15 + lift(a, th) + 0.016 * ridge(a, th),
            colour: (a, t, p) => {
                const th = Math.acos(Math.max(-1, Math.min(1, p[1] / (V.len(p) || 1))));
                const stripe = Math.sin(11 * (th + 0.35 * Math.sin(a)) + 1.2);
                return shade(stripe > 0.55 ? gold : c, 0.82 + 0.2 * (ridge(a, th) * 0.5 + 0.5));
            }});
        const crest = C.sp(0.35, 0.35, 1.38);
        [-0.5, 0, 0.5].forEach((f, k) => add(C, placed(C, new C.THREE.SphereGeometry(0.03, 7, 4),
            [crest[0] + f * 0.03, crest[1] + 0.012, crest[2] + 0.01 * k], [f, 1, -0.4], [0.35, 1, 0.75]),
        k === 1 ? shade(gold, 0.95) : shade(c, 0.95)));
    },

    /**
     * Hard hat: a shiny shell with a raised centre ridge and a brim that is a peak at the front.
     *
     * @param {Object} C Context.
     */
    hardhat: (C) => {
        const yellow = rgb(C, '#f3b80a');
        const Y = C.Y - 0.004;
        const s = (a, th) => 1.18 + 0.03 * Math.exp(-((Math.sin(a) * Math.sin(th) / 0.09) ** 2)) * smooth(0.05, 0.25, th) +
            0.015 * Math.cos(th);
        dome(C, {n: 36, m: 9, s: s, edge: Y, kind: 'plastic', colour: () => yellow});
        brim(C, {n: 36, base: (a) => C.ringAt(a, Y, s(a, PI / 2)), w: (a) => 0.016 + 0.032 * Math.max(0, Math.cos(a)) ** 3,
            curl: (a, t) => -0.012 * t, th: 0.006, kind: 'plastic',
            colour: (a, side) => shade(yellow, side === 'bottom' ? 0.75 : 1)});
    },

    /**
     * Firefighter's helmet: a red helmet with combs, a long sweeping back brim and a brass front shield.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    firehelmet: (C, col) => {
        const red = rgb(C, '#b52019');
        const Y = C.Y - 0.004;
        const s = (a, th) => 1.18 + 0.022 * Math.pow(Math.abs(Math.cos(2 * a)), 14) * smooth(0.05, 0.4, th) *
            smooth(1.3, 0.6, th) + 0.03 * Math.exp(-((Math.sin(a) * Math.sin(th) / 0.07) ** 2)) * smooth(0.05, 0.2, th);
        dome(C, {n: 36, m: 9, s: s, edge: Y, kind: 'plastic', colour: (a, t) => shade(red, 0.95 + 0.08 * t)});
        brim(C, {n: 36, base: (a) => C.ringAt(a, Y, s(a, PI / 2)), w: (a) => 0.022 + 0.05 * smooth(1.2, PI, Math.abs(a)),
            curl: (a, t) => -0.012 * t - 0.045 * t * t * smooth(1.4, PI, Math.abs(a)), th: 0.007, kind: 'plastic',
            colour: (a, side) => shade(red, side === 'bottom' ? 0.6 : 1)});
        const outline = [];
        for (let i = 0; i < 16; i++) {
            const f = TAU * i / 16;
            const r = 0.03 * (1 + 0.15 * Math.cos(f * 2));
            outline.push([Math.cos(f) * r * 0.95, Math.sin(f) * r * (Math.sin(f) < 0 ? 1.05 : 0.95), 0]);
        }
        const front = C.ringAt(0, Y + 0.035, 1.2);
        const facing = V.norm([0, 0.45, -1]);
        add(C, badge(C, outline, [0, front[1] + 0.004, front[2] - 0.008], facing, 0.003), rgb(C, '#d2a24a'), 'metal');
        add(C, badge(C, starOutline(6, 0.014, 0.008), [0, front[1] + 0.006, front[2] - 0.013], facing, 0.002), col.accent,
            'metal');
    },

    /**
     * Pilot's cap: navy, with a black band, a gold braid, a winged gold badge and a shiny peak.
     *
     * @param {Object} C Context.
     */
    pilotcap: (C) => {
        const gold = rgb(C, '#d9ad45');
        peakedCap(C, {crown: rgb(C, '#1c2544'), band: rgb(C, '#121317'), peak: rgb(C, '#111214'), braid: gold, flare: 1.24,
            lift: 0.022, badge: (at) => {
                const facing = [0, 0.1, -1];
                add(C, badge(C, starOutline(8, 0.009, 0.006), at, facing, 0.003), gold, 'shiny');
                [-1, 1].forEach((s) => {
                    const wing = [];
                    for (let i = 0; i < 10; i++) {
                        const t = i / 9;
                        wing.push([s * (0.007 + 0.026 * t), 0.004 + 0.008 * t - 0.002 * t * t, 0]);
                    }
                    for (let i = 9; i >= 0; i--) {
                        const t = i / 9;
                        wing.push([s * (0.007 + 0.026 * t), -0.004 + 0.011 * t * t, 0]);
                    }
                    add(C, badge(C, wing, [at[0], at[1], at[2] + 0.001], facing, 0.0015), gold, 'shiny');
                });
            }});
    },

    /**
     * Police cap: dark, with a black and white chequered band, a shiny peak and a silver star badge.
     *
     * @param {Object} C Context.
     */
    policecap: (C) => {
        const silver = rgb(C, '#d3d7dc');
        peakedCap(C, {crown: rgb(C, '#16181e'), band: rgb(C, '#16181e'), peak: rgb(C, '#0e0f12'), flare: 1.18, lift: 0.016,
            badge: (at) => add(C, badge(C, starOutline(8, 0.015, 0.01), [at[0], at[1] + 0.004, at[2] - 0.002], [0, 0.1, -1],
                0.003), silver, 'shiny')});
        // The chequered band: separate squares, each its own colour.
        const n = 44;
        const as = steps(n + 1, -PI, PI);
        const rows = [C.Y + 0.001, C.Y + 0.0165, C.Y + 0.032];
        for (let j = 0; j < 2; j++) {
            for (let i = 0; i < n; i++) {
                const q = [[as[i], rows[j]], [as[i + 1], rows[j]], [as[i + 1], rows[j + 1]], [as[i], rows[j + 1]]].map(([a, y]) => {
                    const p = C.ringAt(a, C.Y, BAND_SCALE);
                    return [p[0] * 1.012, y, p[2] * 1.012];
                });
                add(C, grid(C.THREE, [[q[0], q[1]], [q[3], q[2]]], false, false, null),
                    (i + j) % 2 ? rgb(C, '#f1f1ee') : rgb(C, '#101114'));
            }
        }
    },

    /**
     * Chef's toque: a tall white pleated hat on a straight band.
     *
     * @param {Object} C Context.
     */
    chef: (C) => {
        const white = rgb(C, '#f6f5f0');
        const Y = C.Y;
        crown(C, [{k: 1.0, y: Y - 0.004}, {k: 1.0, y: Y + 0.05}, {k: 1.05, y: Y + 0.062}, {k: 1.2, y: Y + 0.1, r: 0.6},
            {k: 1.31, y: Y + 0.14, r: 1}, {k: 1.33, y: Y + 0.175, r: 1}, {k: 1.24, y: Y + 0.2, r: 1},
            {k: 0.95, y: Y + 0.215, r: 1}, {k: 0.5, y: Y + 0.222, r: 1}, {k: 0, y: Y + 0.223, r: 1}],
        {n: 56, kf: (a, j) => (j >= 3 && j <= 7 ? 1 + 0.032 * Math.abs(Math.sin(7 * a)) : 1),
            colour: (a, j) => (j <= 1 ? shade(white, 0.93) : shade(white, 0.9 + 0.1 * Math.abs(Math.sin(7 * a))))});
    },

    /**
     * Scrub cap: a snug theatre cap in the body colour (matching scrubs), covering the hair, tied at the nape.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    scrubcap: (C, col) => {
        const c = col.body;
        const Y = C.Y;
        const edge = (a) => 0.026 + (Y - 0.026) * Math.max(0, Math.cos(a)) - 0.085 * Math.max(0, -Math.cos(a)) ** 1.5;
        dome(C, {n: 32, m: 9, s: (a, th) => 1.07 + 0.012 * Math.sin(th * 2), edge: edge,
            colour: (a, t) => shade(c, t > 0.88 ? 0.82 : 1)});
        const back = C.ringAt(PI, edge(PI) + 0.012, 1.1);
        add(C, placed(C, new C.THREE.IcosahedronGeometry(0.011, 1), back, null, [1.3, 0.8, 0.8]), shade(c, 0.85));
        [-1, 1].forEach((s) => add(C, placed(C, new C.THREE.CylinderGeometry(0.006, 0.004, 0.05, 5),
            [back[0] + s * 0.012, back[1] - 0.024, back[2] + 0.004], [s * 0.35, 1, -0.15], [1, 1, 0.35]), shade(c, 0.85)));
    },

    /**
     * Porter's pillbox: a round cap in the body colour with gold piping and a gold button, worn tilted.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    porter: (C, col) => {
        const c = col.body;
        const gold = rgb(C, '#d6aa44');
        const Y = C.Y;
        const tilt = {angle: 0.12, axis: 'z', from: 0.0, to: 0.04};
        crown(C, [{k: 1.0, y: Y - 0.004}, {k: 0.995, y: Y + 0.03, r: 0.6}, {k: 0.99, y: Y + 0.082, r: 1},
            {k: 0.95, y: Y + 0.09, r: 1}, {k: 0.5, y: Y + 0.092, r: 1}, {k: 0, y: Y + 0.092, r: 1}],
        {n: 36, tilt: tilt, colour: () => c});
        const ring = bandRing(C, 36);
        [[Y + 0.004, 1.004, 0.6 * 0.15], [Y + 0.086, 0.985, 1]].forEach(([y, k, r]) => add(C, tube(C, ring.map((e) => {
            const p = V.lerp(e.p, e.e, r);
            return tiltPoint([p[0] * k, y, p[2] * k], Y, tilt);
        }), {closed: true, r: 0.003, sides: 4}), gold, 'shiny'));
        const top = tiltPoint([0, Y + 0.094, 0], Y, tilt);
        add(C, placed(C, new C.THREE.SphereGeometry(0.008, 8, 4), top, null, [1, 0.6, 1]), gold, 'shiny');
    },

    // Linen cap: a white cap of the 17th to 19th centuries, gathered into a soft crown, with a narrow frill.
    /**
     * Linen cap: over the top of the ears at the sides and above the nape at the back, so that a low bun shows under it.
     *
     * @param {Object} C Context.
     */
    linencap: (C) => {
        const white = rgb(C, '#f5f2ea');
        const edge = (a) => C.Y + 0.018 - 0.074 * smooth(0.45, 1.5, Math.abs(a)) + 0.016 * smooth(1.9, 2.7, Math.abs(a));
        const fold = (a) => Math.cos(20 * a);
        dome(C, {n: 80, m: 11, edge: edge, s: 1.12,
            // The cloth swells out just above the edge, more at the back, and its gathers fade towards the top.
            mod: (p, a, th, t) => {
                const swell = smooth(1, 0.72, t);
                const k = 1 + swell * (0.12 + 0.018 * fold(a) * smooth(0.1, 0.6, t));
                return [p[0] * k, p[1] * k, p[2] * k + 0.03 * swell * smooth(0, 0.5, t) * Math.max(0, -Math.cos(a))];
            },
            colour: (a, t) => shade(white, t > 0.97 ? 0.74 : 0.92 + 0.08 * fold(a) * smooth(0.1, 0.6, t))});
        surface(C, steps(192, -PI, PI, true), [0, 0.4, 1], (a, t) => {
            const p = C.ringAt(a, edge(a), 1.122);
            const r = 1 + (0.016 * t + 0.004 * t * Math.sin(32 * a)) / Math.hypot(p[0], p[2]);
            return [p[0] * r, p[1] + 0.001 - 0.024 * t, p[2] * r];
        }, {wrap: true, colour: (a, t) => shade(white, 0.88 + 0.08 * t + 0.07 * t * Math.sin(32 * a))});
    },

    // Peaked cap: the plain dark cap of a porter or a driver about 1890, with an accent band and a leather peak.
    /**
     * Peaked cap: a low, nearly straight crown with a flat top; no badge.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    peakedcap: (C, col) => {
        const Y = C.Y;
        clothCap(C, {cloth: rgb(C, '#1f2636'), band: col.accent, leather: rgb(C, '#15130f'),
            button: rgb(C, '#8a7a55'), w: 0.046, drop: 0.4, lift: 0.004,
            rows: [{k: 1.0, y: Y - 0.004}, {k: 1.0, y: Y + 0.03}, {k: 1.012, y: Y + 0.032},
                {k: 1.05, y: Y + 0.05, r: 0.5}, {k: 1.07, y: Y + 0.068, r: 1}, {k: 1.03, y: Y + 0.077, r: 1},
                {k: 0.7, y: Y + 0.082, r: 1}, {k: 0, y: Y + 0.083, r: 1}]});
    },

    // Small hat: a woman's small felt hat of the 1940s, worn a little to one side, with a narrow ribbon.
    /**
     * Small hat: a low creased crown and a narrow brim turned up on the higher side; the ribbon is a darker accent.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    smallhat: (C, col) => {
        const felt = col.accent;
        const dark = shade(felt, 0.36);
        const Y = C.Y;
        const first = C.parts.length;
        crown(C, overHead(C, [{k: 1.0, y: Y}, {k: 0.96, y: Y + 0.028}, {k: 0.87, y: Y + 0.052, r: 0.6},
            {k: 0.75, y: Y + 0.067, r: 1}, {k: 0.6, y: Y + 0.075, r: 1}, {k: 0.4, y: Y + 0.079, r: 1},
            {k: 0.2, y: Y + 0.08, r: 1}, {k: 0, y: Y + 0.08, r: 1}], 0.007),
        {n: 40, yf: (a, j, row, x) => (j >= 3 ? -0.004 * Math.exp(-((x / 0.024) ** 2)) : 0),
            colour: (a, j, p) => shade(felt, j >= 4 ? 0.9 + 0.1 * Math.min(1, Math.abs(p[0]) / 0.03) : 1)});
        ribbon(C, Y + 0.002, Y + 0.021, 1.01, dark, {n: 40});
        brim(C, {n: 40, w: (a) => 0.019 + 0.012 * Math.max(0, Math.cos(a)), th: 0.005,
            curl: (a, t) => 0.022 * t * t * Math.max(0, Math.sin(a)) + 0.008 * t * t * Math.max(0, -Math.cos(a)) -
                0.006 * t * Math.max(0, Math.cos(a)),
            colour: (a, side) => shade(felt, side === 'bottom' ? 0.78 : 1)});
        const bow = C.ringAt(-0.6, Y + 0.016, 1.14);
        const out = V.norm([bow[0], 0, bow[2]]);
        const along = [-out[2], 0, out[0]];
        [-1, 1].forEach((s) => add(C, placed(C, new C.THREE.SphereGeometry(0.019, 8, 5),
            V.add(bow, V.add(V.mul(along, s * 0.018), [0, 0.005, 0])), V.add(V.mul(along, s), [0, 0.35, 0]),
            [0.6, 1, 0.6]), dark));
        add(C, placed(C, new C.THREE.SphereGeometry(0.006, 6, 4), V.add(bow, V.mul(out, 0.003))), shade(dark, 0.8));
        // The whole hat leans to one side; it is lifted so that the low side stays above the pressed-in hair's edge.
        const lean = new C.THREE.Matrix4().makeTranslation(0, Y + 0.016, 0)
            .multiply(new C.THREE.Matrix4().makeRotationZ(0.15))
            .multiply(new C.THREE.Matrix4().makeTranslation(0, -Y, 0));
        C.parts.slice(first).forEach((part) => part.geometry.applyMatrix4(lean));
    },

    // School cap: a Japanese schoolboy's round black cap of the 1950s, with a short shiny peak and a plain button.
    /**
     * School cap: an upright band and a wide, round, soft top; no crest.
     *
     * @param {Object} C Context.
     */
    schoolcap: (C) => {
        const Y = C.Y;
        const cloth = rgb(C, '#1d1f29');
        clothCap(C, {cloth: cloth, band: shade(cloth, 0.8), leather: rgb(C, '#0d0d10'), button: rgb(C, '#b39a55'), w: 0.044,
            drop: 0.36, lift: 0.002, rows: [{k: 1.0, y: Y - 0.004}, {k: 1.0, y: Y + 0.028}, {k: 1.01, y: Y + 0.03},
                {k: 1.08, y: Y + 0.036, r: 0.5}, {k: 1.13, y: Y + 0.047, r: 1}, {k: 1.13, y: Y + 0.06, r: 1},
                {k: 1.07, y: Y + 0.073, r: 1}, {k: 0.93, y: Y + 0.084, r: 1}, {k: 0.7, y: Y + 0.092, r: 1},
                {k: 0.4, y: Y + 0.097, r: 1}, {k: 0, y: Y + 0.099, r: 1}]});
        const front = C.ringAt(0, Y, BAND_SCALE);
        add(C, placed(C, new C.THREE.SphereGeometry(0.008, 10, 6), [0, Y + 0.017, front[2] - 0.001], [0, 0, -1],
            [1, 0.5, 1]), rgb(C, '#b39a55'), 'shiny');
    },

    // Towel: a white cotton towel folded to a band and tied round the head, with a thin blue stripe.
    /**
     * Towel: the hair shows above it; the knot sits at the front, a little to one side, with two short ends standing up.
     *
     * @param {Object} C Context.
     */
    towel: (C) => {
        const white = rgb(C, '#f4f2ec');
        const blue = rgb(C, '#3f6ea8');
        const low = (a) => C.Y - 0.002 - 0.014 * (1 - Math.cos(a));
        // Height up the band, how far it stands off the head (head sizes), colour.
        const rows = [[0, 1.08, shade(white, 0.7)], [0.001, 1.13, shade(white, 0.88)], [0.009, 1.155, white],
            [0.0125, 1.155, white], [0.0125, 1.155, blue], [0.0165, 1.152, blue], [0.0165, 1.152, white],
            [0.022, 1.138, shade(white, 0.74)], [0.025, 1.152, white], [0.034, 1.145, white],
            [0.037, 1.12, shade(white, 0.85)], [0.036, 1.05, shade(white, 0.7)]];
        // The band is twisted: its folds run slantwise round it.
        const twist = (a, row) => Math.sin(15 * a + row[0] * 130);
        surface(C, steps(96, -PI, PI, true), rows, (a, row) => C.ringAt(a, low(a) + row[0] * 1.1 + 0.002 * Math.sin(15 * a),
            row[1] + 0.018 * twist(a, row)), {wrap: true, colour: (a, row) => shade(row[2], 0.9 + 0.1 * twist(a, row))});
        const at = 0.42;
        const knot = C.ringAt(at, low(at) + 0.019, 1.18);
        const out = V.norm([knot[0], 0, knot[2]]);
        const along = [-out[2], 0, out[0]];
        add(C, placed(C, new C.THREE.SphereGeometry(0.019, 10, 7), knot, [along[0], 0.5, along[2]], [0.85, 1.1, 0.8]),
            shade(white, 0.93));
        [-1, 1].forEach((s) => surface(C, [-1, -0.4, 0.4, 1], [0, 0.3, 0.6, 0.7, 0.7, 0.8, 0.8, 1], (u, v) => {
            const wide = u * (0.009 + 0.01 * v);
            const p = V.add(knot, V.mul(along, s * (0.01 + 0.03 * v) - s * wide * 0.7));
            return V.add([p[0], p[1] + 0.004 + 0.018 * v + wide * 0.7, p[2]], V.mul(out, 0.004 + 0.008 * Math.sin(v * 2.6) -
                0.004 * u * u));
        }, {colour: (u, v, p, i, j) => (j === 4 || j === 5 ? blue : shade(white, 0.88 + 0.12 * v))}));
    },

    /**
     * Graduation cap (mortarboard): a skull cap, a square board, and a tassel on a cord in the accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    graduation: (C, col) => {
        const black = rgb(C, '#1a1a1d');
        dome(C, {n: 32, m: 7, s: 1.1, colour: () => black});
        const y = C.ext.top * 1.1 + 0.002;
        add(C, placed(C, new C.THREE.BoxGeometry(0.27, 0.008, 0.27), [0, y + 0.004, 0.005]), black);
        add(C, placed(C, new C.THREE.CylinderGeometry(0.008, 0.008, 0.004, 8), [0, y + 0.01, 0.005]), col.accent);
        const cord = smoothPath(C, [[0, y + 0.011, 0.005], [0.07, y + 0.011, -0.02], [0.132, y + 0.01, -0.03],
            [0.138, y - 0.03, -0.03], [0.139, y - 0.05, -0.03]], 10);
        add(C, tube(C, cord, {r: 0.0018, sides: 4}), col.accent);
        add(C, placed(C, new C.THREE.CylinderGeometry(0.004, 0.011, 0.04, 8), [0.139, y - 0.07, -0.03]), col.accent);
    },

    /**
     * Party hat: a striped cone with a rolled rim and a bobble, worn at a jaunty angle.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    party: (C, col) => {
        const white = rgb(C, '#f7f4ec');
        const r0 = 0.068;
        const base = Math.sqrt(Math.max(0, (C.ext.top * 1.07) ** 2 - r0 * r0)) + 0.002;
        const tilt = {angle: -0.18, axis: 'z', from: -0.2, to: -0.1};
        const height = 0.19;
        surface(C, steps(30, 0, TAU, true), steps(11, 0, 1), (a, t) => tiltPoint([Math.sin(a) * r0 * (1 - t) + 0.008,
            base + height * t, -Math.cos(a) * r0 * (1 - t)], base, tilt),
        {wrap: true, colour: (a, t) => (((a / TAU * 3 + t * 2.2) % 1) < 0.5 ? col.accent : white)});
        add(C, tube(C, steps(30, 0, TAU, true).map((a) => tiltPoint([Math.sin(a) * r0 + 0.008, base, -Math.cos(a) * r0], base,
            tilt)), {closed: true, r: 0.004, sides: 4}), white);
        const tip = tiltPoint([0.008, base + height + 0.012, 0], base, tilt);
        [[0, 0, 0, 0.02], [0.01, -0.006, 0.006, 0.016], [-0.009, -0.004, -0.006, 0.016]].forEach(([x, y, z, r], k) =>
            add(C, placed(C, new C.THREE.IcosahedronGeometry(r, 1), [tip[0] + x, tip[1] + y, tip[2] + z]),
                k ? [1, 0.75, 0.12] : white));
    },

    /**
     * Crown: a gold band with eight points tipped with balls, gems in the accent colour, and a velvet cap.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     * @returns {Object} Material tweaks.
     */
    crown: (C, col) => {
        const gold = rgb(C, '#f3c84e');
        const Y = C.Y;
        const points = 8;
        const tip = (a) => {
            const f = ((a + PI) / TAU * points) % 1;
            return Math.pow(1 - 2 * Math.min(f, 1 - f), 1.6);
        };
        const rows = [{k: 0.985, y: Y - 0.002}, {k: 1.015, y: Y - 0.002}, {k: 1.02, y: Y + 0.03}, {k: 1.035, y: Y + 0.03, t: 1},
            {k: 1.0, y: Y + 0.03, t: 1}, {k: 0.985, y: Y + 0.03}];
        crown(C, rows, {n: 48, kind: 'metal', yf: (a, j, row) => (row.t ? 0.052 * tip(a) : 0),
            colour: (a, j) => shade(gold, j === 2 ? 1.12 : 1)});
        for (let k = 0; k < points; k++) {
            const a = -PI + TAU * k / points;
            const p = C.ringAt(a, Y, BAND_SCALE);
            add(C, placed(C, new C.THREE.SphereGeometry(0.0075, 6, 4), [p[0] * 1.03, Y + 0.088, p[2] * 1.03]), gold, 'metal');
            add(C, placed(C, new C.THREE.OctahedronGeometry(0.008, 0), [p[0] * 1.045, Y + 0.014, p[2] * 1.045], null,
                [1, 1.3, 1]), k % 2 ? col.accent : mix(col.accent, [1, 1, 1], 0.6), 'metal');
        }
        dome(C, {n: 24, m: 5, s: (a, th) => 1.085 + 0.1 * smooth(0.9, 0, th), edge: Y + 0.012, colour: (a, t) =>
            shade(rgb(C, '#7d1530'), 0.85 + 0.2 * t)});
        return {metal: {metalness: 0.12, roughness: 0.4}};
    },

    /**
     * Flower crown: a green vine round the head with flowers of five colours and leaves.
     *
     * @param {Object} C Context.
     */
    flowercrown: (C) => {
        const y = C.Y + 0.006;
        const green = rgb(C, '#4f8d3c');
        const vine = steps(36, -PI, PI, true).map((a, i) => C.ringAt(a, y + 0.003 * Math.sin(i * 1.7), 1.12));
        add(C, tube(C, vine, {closed: true, r: 0.004, sides: 4}), green);
        const colours = ['#f48fb1', '#fffdf6', '#ffb26b', '#c99be0', '#fff07a', '#f06292', '#fffdf6'].map((h) => rgb(C, h));
        const count = 7;
        for (let k = 0; k < count; k++) {
            const a = -PI + TAU * (k + 0.5) / count + PI / count;
            const p = C.ringAt(a, y, 1.17);
            const out = V.norm([p[0], 0.25, p[2]]);
            const side = V.norm(V.cross(out, [0, 1, 0]));
            const up = V.cross(side, out);
            const size = 0.9 + 0.25 * hash(k);
            for (let q = 0; q < 5; q++) {
                const f = TAU * q / 5 + k;
                const dir = V.add(V.mul(side, Math.cos(f)), V.mul(up, Math.sin(f)));
                add(C, placed(C, new C.THREE.SphereGeometry(1, 5, 3), V.add(p, V.mul(dir, 0.015 * size)), dir,
                    [0.01 * size, 0.016 * size, 0.0055 * size]), colours[k]);
            }
            add(C, placed(C, new C.THREE.SphereGeometry(0.008 * size, 5, 3), V.add(p, V.mul(out, 0.004))), rgb(C, '#f2a81d'));
        }
        for (let k = 0; k < 10; k++) {
            const a = -PI + TAU * (k + 0.2) / 10;
            const p = C.ringAt(a, y - 0.002, 1.13);
            const along = V.norm([Math.cos(a), (k % 2 ? 0.5 : -0.5), Math.sin(a)]);
            add(C, placed(C, new C.THREE.SphereGeometry(1, 5, 3), V.add(p, V.mul(along, 0.009)), along, [0.006, 0.014, 0.0025]),
                shade(green, 1.15));
        }
    },

    /**
     * Wizard's hat: a tall cone with a bent tip, a floppy brim and gold stars, in the accent colour.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    wizard: (C, col) => {
        const c = col.accent;
        const Y = C.Y;
        const H = 0.3;
        const bend = (t) => 0.11 * Math.pow(Math.max(0, t), 2.6);
        // Wide low down (it clears the hair on every head shape), narrowing to the tip.
        const size = (t) => (t > 0.99 ? 0 : Math.pow(1 - t, 0.62));
        const rows = steps(11, 0, 1).map((t) => ({k: size(t), y: Y + H * t, r: smooth(0.3, 0.7, t), t: t}));
        const cone = crown(C, rows, {n: 32, yf: (a, j, row) => -0.05 * Math.pow(row.t, 3),
            colour: (a, j) => shade(c, 0.92 + 0.08 * (j % 2))});
        // Bend the tip back.
        const pos = cone.attributes.position;
        for (let i = 0; i < pos.count; i++) {
            pos.setZ(i, pos.getZ(i) + bend((pos.getY(i) - Y) / H));
        }
        cone.computeVertexNormals();
        ribbon(C, Y + 0.002, Y + 0.022, 1.0, shade(c, 0.6), {n: 32});
        brim(C, {n: 32, w: () => 0.1, th: 0.005, rows: [0, 0.35, 0.7, 0.9],
            curl: (a, t) => -0.024 * t * t + 0.012 * Math.sin(2 * a + 0.4) * t * t,
            colour: (a, side) => shade(c, side === 'bottom' ? 0.7 : 1)});
        const star = rgb(C, '#ffd54a');
        [[0.5, 0.25], [-1.2, 0.35], [2.4, 0.3], [-2.6, 0.5], [1.4, 0.55], [0.1, 0.62]].forEach(([a, t]) => {
            const p = C.ringAt(a, Y, BAND_SCALE);
            const k = size(t) * 1.03;
            const y = Y + H * t - 0.05 * t ** 3;
            const at = [p[0] * k, y, p[2] * k + bend(t - 0.05 * t ** 3 / H)];
            add(C, badge(C, starOutline(5, 0.011, 0.0045), at, V.norm([p[0], 0.25, p[2]]), 0.001), star);
        });
    },

    /**
     * Tricorne: a black felt hat with the brim turned up into three corners, gold trim and an accent cockade.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     */
    tricorne: (C, col) => {
        const gold = rgb(C, '#d4a84a');
        const brimPoint = cocked(C, {corners: [0, TAU / 3, -TAU / 3], width: 0.36, felt: rgb(C, '#1f1b18'), gold: gold,
            L: (a, c) => 0.055 + 0.04 * c, beta: (c, t) => (1 - c) * 1.32 * smooth(0, 0.45, t) + 0.12});
        const at = brimPoint(-PI / 3, 0.62);
        const out = V.norm([at[0], 0, at[2]]);
        add(C, placed(C, new C.THREE.CylinderGeometry(0.019, 0.019, 0.003, 12), V.add(at, V.mul(out, 0.005)), out),
            col.accent);
        add(C, placed(C, new C.THREE.SphereGeometry(0.006, 6, 4), V.add(at, V.mul(out, 0.008)), out, [1, 0.6, 1]), gold,
            'metal');
    },

    /**
     * Pirate hat: a cocked hat with a tall flap turned up at the front, two corners at the front sides and one
     * at the back, gold trim, a skull and crossbones on the front flap (drawn here, white on the black felt)
     * and a big curved feather (accent, pale quill) rising from the right side and sweeping back; it sways.
     *
     * @param {Object} C Context.
     * @param {Object} col Colours.
     * @returns {Object} Material tweaks.
     */
    piratehat: (C, col) => {
        const gold = rgb(C, '#d4a84a');
        const Y = C.Y;
        const front = 0.05;
        const brimPoint = cocked(C, {corners: [PI, 1.15, -1.15], width: 0.32, felt: rgb(C, '#1b1816'), gold: gold,
            L: (a, c) => 0.046 + 0.026 * c + front * Math.exp(-((a / 0.6) ** 2)),
            beta: (c, t) => (1 - c) * 1.42 * smooth(0, 0.35, t) + 0.1});
        const ahead = C.ringAt(0, Y, BAND_SCALE);
        const R = Math.hypot(ahead[0], ahead[2]) + 0.012;
        const L = 0.046 + front;
        decal(C, (u, v) => brimPoint(-u / R, 0.55 + v / L), skullAndBones(C, 1.3));
        const root = C.ringAt(1.95, Y + 0.026, 1.13);
        const points = [[0, 0, 0], [0.014, 0.06, 0.0], [0.03, 0.125, 0.04], [0.034, 0.158, 0.11], [0.022, 0.146, 0.185],
            [0.004, 0.105, 0.235], [-0.01, 0.052, 0.256]].map((d) => V.add(root, d));
        const pivot = plume(C, points, {w: 0.03, colour: col.accent, quill: rgb(C, '#efe7d4'), twist: 1.05,
            across: V.norm([root[0], 0, root[2]])});
        add(C, placed(C, new C.THREE.SphereGeometry(0.0075, 8, 6), pivot, null, [1, 1.3, 1]), gold, 'metal');
        C.swings.push({kind: 'feather', pivot: pivot, gain: 0.16, bob: 0.25, max: 0.3, idle: 0.025, period: 2.8, k: 70, d: 8});
        return {feather: {roughness: 0.8}};
    },
};

/**
 * Build a hat on a head shape.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} style Hat value.
 * @param {string} shape Head shape.
 * @param {Object} options {accent, body (materials), fit}
 * @returns {{group: Object, top: number}|null} null for styles drawn by avatarmodel ('pirate').
 */
export const buildHat = (kit, style, shape, options = {}) => {
    const builder = Object.prototype.hasOwnProperty.call(HATS, style) ? HATS[style] : null;
    if (!builder || !kit || !kit.THREE) {
        return null;
    }
    const C = context(kit, shape);
    C.swings = [];
    const tweak = builder(C, hatColours(C, options || {})) || {};
    if (!C.parts.length) {
        return null;
    }
    const made = finish(C, tweak);
    C.swings.forEach((o) => {
        const mesh = made.group.getObjectByName(o.kind);
        if (mesh) {
            swing(C, mesh, o);
        }
    });
    return made;
};

// Eyewear.

/**
 * An outline of a lens round its centre, in 'outward' coordinates (+x towards the temple).
 *
 * @param {number} w Half width.
 * @param {number} h Half height.
 * @param {number} p Superellipse power (2 an ellipse, larger more square).
 * @param {number} count Points.
 * @param {Function|null} warp (x, y) → [x, y], or null.
 * @returns {number[][]} [[x, y]]
 */
const superellipse = (w, h, p, count, warp = null) => {
    const list = [];
    for (let i = 0; i < count; i++) {
        const t = TAU * i / count;
        const c = Math.cos(t);
        const s = Math.sin(t);
        let x = w * Math.sign(c) * Math.pow(Math.abs(c), 2 / p);
        let y = h * Math.sign(s) * Math.pow(Math.abs(s), 2 / p);
        if (warp) {
            [x, y] = warp(x, y);
        }
        list.push([x, y]);
    }
    return list;
};

/**
 * The lens shapes: style → {outline (count) → [[x, y]] (outward), r (rim width), rn (rim depth), dy (lens centre
 * below the eye), lens (lens colour or none), bridge ('keyhole'|'double'|'low'), top (browline: a thick top)}.
 */
const LENSES = {
    classic: {outline: (n) => superellipse(0.026, 0.026, 2, n), r: 0.0035, rn: 0.004},
    round: {outline: (n) => superellipse(0.023, 0.023, 2, n), r: 0.0018, rn: 0.002, bridge: 'keyhole'},
    rectangle: {outline: (n) => superellipse(0.029, 0.016, 5, n), r: 0.0028, rn: 0.004},
    cateye: {outline: (n) => superellipse(0.027, 0.018, 3, n, (x, y) => [x * (1 + 0.08 * smooth(0, 0.02, y)),
        y + (y > 0 ? 0.01 : 0.003) * smooth(-0.005, 0.027, x) * smooth(-0.02, 0.015, y)]), r: 0.0034, rn: 0.004},
    halfrim: {outline: (n) => superellipse(0.028, 0.018, 3.4, n), r: 0.0012, rn: 0.0014, top: true},
    thick: {outline: (n) => superellipse(0.029, 0.021, 4, n), r: 0.0058, rn: 0.005},
    halfmoon: {outline: (n) => superellipse(0.022, 0.012, 2.4, n, (x, y) => [x, y > 0 ? y * 0.15 : y]), r: 0.0018, rn: 0.002,
        dy: 0.016, bridge: 'low'},
    aviator: {outline: (n) => superellipse(0.03, 0.023, 2.4, n, (x, y) => [x, y > 0 ? y * 0.8 : y * (1 + 0.38 *
        smooth(0.03, -0.03, x))]), r: 0.0018, rn: 0.002, lens: '#33473c', bridge: 'double'},
    sunsquare: {outline: (n) => superellipse(0.029, 0.02, 4, n, (x, y) => [x * (1 + 0.12 * y / 0.02), y]), r: 0.005, rn: 0.005,
        lens: '#15191d'},
    sunround: {outline: (n) => superellipse(0.025, 0.025, 2, n), r: 0.0022, rn: 0.0024, lens: '#2b1d15', bridge: 'keyhole'},
    heart: {outline: (n) => {
        const list = [];
        for (let i = 0; i < n; i++) {
            const t = TAU * i / n;
            const x = 16 * Math.pow(Math.sin(t), 3);
            const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
            list.push([x * 0.0017, (y + 2) * 0.0017]);
        }
        return list;
    }, r: 0.0032, rn: 0.004, lens: '#9c1f47'},
};

/**
 * Place a lens outline at one eye: side -1 or 1; returns the points [x, y, z] of the front.
 *
 * @param {Object} E Eyewear context.
 * @param {number[][]} outline Outward outline.
 * @param {number} side -1 or 1.
 * @param {number} dy Lens centre below the eye.
 * @param {number} dz Offset back (m).
 * @returns {number[][]}
 */
const atEye = (E, outline, side, dy = 0, dz = 0) => {
    const list = outline.map(([x, y]) => {
        const gx = side * (E.x + x);
        return [gx, E.y - dy + y, E.z(gx) + dz];
    });
    return side < 0 ? list.reverse() : list;
};

/**
 * The arm of a pair of glasses: from a hinge back along the head and over the ear.
 *
 * @param {Object} E Eyewear context.
 * @param {number[]} hinge Hinge point.
 * @param {number} side -1 or 1.
 */
const arm = (E, hinge, side) => {
    const C = E.C;
    const y = hinge[1];
    const points = [hinge, [hinge[0] + side * 0.005, y, hinge[2] + 0.008]];
    [[0.95, 0], [1.2, 0.004], [1.42, 0.012], [1.6, 0.016], [1.78, 0.006], [1.95, -0.02]].forEach(([a, dy]) => {
        const p = C.ringAt(side * a, y + dy, 1.07);
        const l = Math.hypot(p[0], p[2]);
        points.push([p[0] + p[0] / l * 0.002, p[1], p[2] + p[2] / l * 0.002]);
    });
    add(C, tube(C, smoothPath(C, points, 14), {rn: 0.0022, rb: 0.0014, sides: 4}), E.colour, E.kind);
};

/**
 * A one-piece shield lens across both eyes (sport sunglasses, safety glasses).
 *
 * @param {Object} E Eyewear context.
 * @param {Object} o {w, h, lens, kind, bar, sides}
 */
const shield = (E, o) => {
    const C = E.C;
    E.wrap = C.frame.flat ? 1.0 : 3.4;
    const outline = superellipse(o.w, o.h, 3.4, 32, (x, y) => [x, y < 0 && Math.abs(x) < 0.018 ? y * (0.35 + 0.65 *
        Math.abs(x) / 0.018) : y]);
    const pts = outline.map(([x, y]) => [x, E.y + 0.002 + y, E.z(x)]);
    add(C, fan(C, [0, E.y + 0.002, E.zf - 0.002], pts), rgb(C, o.lens), o.kind);
    add(C, tube(C, pts, {closed: true, r: 0.0014, ref: [0, 0, -1], sides: 3}), E.colour, E.kind);
    if (o.bar) {
        const top = outline.filter(([, y]) => y > o.h * 0.55).map(([x, y]) => [x, E.y + 0.002 + y, E.z(x)]);
        add(C, tube(C, top, {rn: 0.004, rb: 0.003, ref: [0, 0, -1], sides: 4}), E.colour, E.kind);
    }
    [-1, 1].forEach((side) => {
        const hx = side * (o.w - 0.002);
        arm(E, [hx, E.y + 0.01, E.z(hx) + 0.002], side);
        if (o.sides) {
            // A small clear side shield behind the hinge, edged in the frame colour.
            const back = C.ringAt(side * 1.0, E.y + 0.004, 1.09);
            const q = [[hx, E.y + 0.014, E.z(hx) + 0.002], [back[0], E.y + 0.012, back[2]], [back[0], E.y - 0.006, back[2]],
                [hx, E.y - 0.012, E.z(hx) + 0.002]];
            add(C, grid(C.THREE, [[q[0], q[1]], [q[3], q[2]]], false, false, null), rgb(C, o.lens), o.kind);
            add(C, tube(C, [q[1], q[2], q[3]], {r: 0.0012, sides: 3}), E.colour, E.kind);
        }
    });
};

/**
 * The eyewear builders: style → (E, style) adding the parts.
 */
const EYEWEAR = {
    /**
     * Glasses and sunglasses with two lenses (LENSES).
     *
     * @param {Object} E Eyewear context.
     * @param {string} style Style.
     */
    framed: (E, style) => {
        const C = E.C;
        const spec = LENSES[style];
        const outline = spec.outline(20);
        const dy = spec.dy || 0;
        let inner = 0;
        let outer = 0;
        let topY = -1;
        outline.forEach(([x, y]) => {
            inner = Math.min(inner, x);
            outer = Math.max(outer, x);
            topY = Math.max(topY, y);
        });
        [-1, 1].forEach((side) => {
            const front = atEye(E, outline, side, dy);
            if (spec.top) {
                // Browline: a thick top, a fine wire below.
                const upper = atEye(E, outline.filter(([, y]) => y >= -0.004), side, dy);
                add(C, tube(C, upper, {rn: 0.0035, rb: 0.0042, ref: [0, 0, -1], sides: 5}), E.colour, E.kind);
                add(C, tube(C, front, {closed: true, rn: spec.rn, rb: spec.r, ref: [0, 0, -1], sides: 4}),
                    rgb(C, '#b9bec5'), E.kind);
            } else {
                add(C, tube(C, front, {closed: true, rn: spec.rn, rb: spec.r, ref: [0, 0, -1], sides: 5}), E.colour, E.kind);
            }
            if (spec.lens) {
                const lens = atEye(E, outline.map(([x, y]) => [x * 0.96, y * 0.96]), side, dy, 0.0008);
                add(C, fan(C, [side * E.x, E.y - dy, E.z(side * E.x) + 0.0012], lens), rgb(C, spec.lens), 'lens');
            }
            const hx = side * (E.x + outer + spec.r * 0.6);
            arm(E, [hx, E.y - dy + Math.min(topY * 0.55, 0.008), E.z(hx) + 0.002], side);
        });
        // The bridge between the lenses.
        const ix = E.x + inner;
        const by = E.y - dy;
        let path = [[-ix - 0.001, by + 0.004, E.z(ix)], [0, by + 0.008, E.zf - 0.001], [ix + 0.001, by + 0.004, E.z(ix)]];
        if (spec.bridge === 'keyhole') {
            path = [[-ix, by + 0.002, E.z(ix)], [-0.006, by + 0.011, E.zf], [0.006, by + 0.011, E.zf], [ix, by + 0.002, E.z(ix)]];
        } else if (spec.bridge === 'low') {
            path = [[-ix, by - 0.002, E.z(ix)], [0, by + 0.004, E.zf], [ix, by - 0.002, E.z(ix)]];
        }
        add(C, tube(C, smoothPath(C, path, 7), {r: Math.max(0.0018, spec.r * 0.7), sides: 4}), E.colour, E.kind);
        if (spec.bridge === 'double') {
            const ty = E.y + topY * 0.85;
            add(C, tube(C, smoothPath(C, [[-E.x, ty, E.z(E.x)], [0, ty + 0.002, E.zf], [E.x, ty, E.z(E.x)]], 9),
                {r: 0.0017, sides: 4}), E.colour, E.kind);
        }
    },

    /**
     * Sport sunglasses: one wrapped shield lens across both eyes with a top bar.
     *
     * @param {Object} E Eyewear context.
     */
    sunwrap: (E) => shield(E, {w: 0.088, h: 0.024, lens: '#1a2733', kind: 'lens', bar: true}),

    /**
     * Safety glasses: a clear wrapped shield with side shields and a top bar.
     *
     * @param {Object} E Eyewear context.
     */
    safety: (E) => shield(E, {w: 0.09, h: 0.027, lens: '#dbeef5', kind: 'glass', bar: true, sides: true}),

    /**
     * Ski goggles: a big mirrored lens in a padded frame, on a strap round the head.
     *
     * @param {Object} E Eyewear context.
     */
    ski: (E) => {
        const C = E.C;
        E.zf -= 0.004;
        E.wrap = C.frame.flat ? 1.2 : 3.2;
        const outline = superellipse(0.088, 0.034, 3, 32, (x, y) => [x, y < 0 && Math.abs(x) < 0.02 ? y * (0.55 +
            0.45 * Math.abs(x) / 0.02) : y]);
        const front = outline.map(([x, y]) => [x, E.y + 0.004 + y, E.z(x)]);
        add(C, tube(C, front, {closed: true, rn: 0.008, rb: 0.007, ref: [0, 0, -1], sides: 5}), E.colour, E.kind);
        add(C, fan(C, [0, E.y + 0.004, E.zf - 0.003], outline.map(([x, y]) => [x * 0.97, E.y + 0.004 + y * 0.95, E.z(x) - 0.002])),
            rgb(C, '#ff8a3a'), 'lens');
        const strap = steps(25, 1.0, TAU - 1.0).map((a) => C.ringAt(a, E.y + 0.006, 1.11));
        add(C, tube(C, [V.add(front[0], [0.004, 0, 0.006]), ...strap, V.add(front[16], [-0.004, 0, 0.006])],
            {rn: 0.013, rb: 0.0018, sides: 4}), E.colour, E.kind);
    },

    /**
     * Monocle: one fine round lens at one eye, on a thin chain.
     *
     * @param {Object} E Eyewear context.
     */
    monocle: (E) => {
        const C = E.C;
        const front = atEye(E, superellipse(0.021, 0.021, 2, 20), 1);
        add(C, tube(C, front, {closed: true, rn: 0.003, rb: 0.0026, ref: [0, 0, -1], sides: 5}), E.colour, E.kind);
        add(C, fan(C, [E.x, E.y, E.z(E.x) + 0.001], front.map((p) => [p[0], p[1], p[2] + 0.001])), rgb(C, '#cfe6f2'), 'glass');
        const start = [E.x + 0.019, E.y - 0.01, E.z(E.x + 0.019)];
        const side = C.ringAt(1.2, -0.11, 1.12);
        add(C, tube(C, smoothPath(C, [start, [start[0] + 0.012, start[1] - 0.04, start[2] + 0.004],
            [side[0], -0.1, side[2] - 0.01], [side[0] * 0.9, -0.165, side[2] * 0.9]], 12), {r: 0.0011, sides: 3}),
            E.colour, E.kind);
    },

    /**
     * Eye patch: a domed patch over one eye on a strap round the head that passes above the face.
     *
     * @param {Object} E Eyewear context.
     */
    eyepatch: (E) => {
        const C = E.C;
        const outline = superellipse(0.027, 0.022, 2.6, 20);
        const zf = -(C.frame.c + 0.007);
        const z = (x) => Math.min(zf + E.wrap * x * x, screenZ(C, x) - 0.005);
        const pts = outline.map(([x, y]) => [E.x + x, E.y + y, z(E.x + x)]);
        add(C, fan(C, [E.x, E.y, z(E.x) - 0.005], pts), E.colour, E.kind);
        add(C, tube(C, pts, {closed: true, r: 0.0022, ref: [0, 0, -1], sides: 4}), E.colour, E.kind);
        const strap = steps(48, -PI, PI, true).map((a) => {
            const y = 0.06 - 0.03 * Math.sin(a) - 0.008 * Math.cos(a);
            return clearScreen(C, C.ringAt(a, y, 1.08), 0.005);
        });
        add(C, tube(C, strap, {closed: true, rn: 0.0045, rb: 0.0015, sides: 4}), E.colour, E.kind);
    },
};

/**
 * Build eyewear on a head shape.
 *
 * @param {Object} kit The avatarmodel kit.
 * @param {string} style Eyewear value.
 * @param {string} shape Head shape.
 * @param {Object} options {colour (an eyewearcolor value or '#rrggbb'), look}
 * @returns {Object|null} THREE.Group, or null.
 */
export const buildEyewear = (kit, style, shape, options = {}) => {
    if (!kit || !kit.THREE || !style || style === 'none') {
        return null;
    }
    // eslint-disable-next-line no-nested-ternary
    const builder = Object.prototype.hasOwnProperty.call(EYEWEAR, style) ? EYEWEAR[style] :
        (Object.prototype.hasOwnProperty.call(LENSES, style) ? EYEWEAR.framed : null);
    if (!builder) {
        return null;
    }
    const C = context(kit, shape);
    const value = (options && options.colour) || '';
    // eslint-disable-next-line no-nested-ternary
    const named = Object.prototype.hasOwnProperty.call(FRAME_COLOURS, value) ? FRAME_COLOURS[value] :
        (/^#[0-9a-f]{6}$/i.test(value) ? [value, 'plastic'] : FRAME_COLOURS.dark);
    const base = rgb(C, named[0]);
    const tortoise = named[1] === 'tortoise';
    const E = {
        C: C,
        x: kit.consts.EYE_X,
        y: kit.consts.EYE_Y,
        zf: -(C.frame.c + 0.01),
        wrap: C.frame.flat ? 0.7 : 2.2,
        colour: tortoise ? (p) => mix(base, rgb(C, '#c58a3c'), smooth(0.55, 0.8, hash(Math.round(p[0] * 900) * 3 +
            Math.round(p[1] * 900) * 7))) : base,
        kind: tortoise ? 'plastic' : named[1],
    };
    E.z = (x) => Math.min(E.zf + E.wrap * x * x, screenZ(C, x) - 0.008);
    builder(E, style);
    return finish(C, {}).group;
};
