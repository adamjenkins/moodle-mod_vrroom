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
 * The room composer's walk floor and safety pass, for the browser's preview: the room kit's rules
 * (room-kit/tools/safety.py) ported to a composition of kit parts. The server works out the same result itself in
 * \mod_vrroom\local\composer\composer_walk (classes/local/composer/composer_walk.php); the two must agree exactly, and
 * the shared fixtures in tests/fixtures/composer hold them to it. Change one, change both.
 *
 * Every grid cell is addressed by integer indices (i along x, k along z) and its centre is
 * origin + (index + 0.5) * CELL, so the browser and the server compute the same numbers in the same order.
 *
 * This module imports nothing, so the node tests run it directly.
 *
 * @module     mod_vrroom/composer_walk
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Grid cell size (m). */
export const CELL = 0.05;
/** The walker's body radius (m): walkable floor stays this far from anything in the band. */
export const CLEAR = 0.3;
/** The body band above the floor (m). */
export const BAND = [0.3, 1.9];
/** Headroom (m). */
export const HEAD = 1.9;

/** Tolerance for comparisons (m). */
const EPS = 1e-9;
/** The squared distance at or below which a cell is too close to an obstacle. */
const LIMIT2 = (CLEAR + EPS) * (CLEAR + EPS);

/**
 * A finite number, or a fallback.
 *
 * @param {*} value
 * @param {number} fallback
 * @returns {number}
 */
const num = (value, fallback) => {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : fallback;
    }
    if (typeof value === 'string' && value.trim() !== '') {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }
    return fallback;
};

/**
 * The y of a part's level.
 *
 * @param {Object} doc The composition.
 * @param {Object} part
 * @returns {number}
 */
const levelY = (doc, part) => {
    const levels = Array.isArray(doc.levels) ? doc.levels : [];
    const level = levels[Math.trunc(num(part.level, 0))];
    return level ? num(level.y, 0) : 0;
};

/**
 * A part's plan size [w, d] after its rotation, and its height: the catalogue's size, with w and d from the part
 * where the catalogue lets that dimension be resized, each at least 0.01 m (as composer_parts-lazy.js sizeOf()).
 *
 * @param {Object} part
 * @param {Object} spec The part type's catalogue entry.
 * @returns {number[]} [w, h, d] in plan (rot 90 and 270 swap w and d)
 */
const planSize = (part, spec) => {
    const size = spec.size;
    const resizable = Array.isArray(spec.resizable) ? spec.resizable : [];
    let w = Math.max(0.01, resizable.includes('w') ? num(part.w, num(size[0], 0)) : num(size[0], 0));
    let d = Math.max(0.01, resizable.includes('d') ? num(part.d, num(size[2], 0)) : num(size[2], 0));
    const h = Math.max(0.01, num(size[1], 0));
    // Snapped to a quarter turn as the geometry builder (composer_parts-lazy.js yawOf()) does.
    const rot = (((Math.floor(num(part.rot, 0) / 90 + 0.5) * 90) % 360) + 360) % 360;
    if (rot === 90 || rot === 270) {
        [w, d] = [d, w];
    }
    return [w, h, d];
};

/**
 * The floors of a composition: one plan rectangle per floor part.
 *
 * @param {Object} doc The composition (composer.json).
 * @param {Object} [catalogue] The parts catalogue (for a floor's default size).
 * @returns {Array<{y: number, min: number[], max: number[], part: number}>}
 */
export const floors = (doc, catalogue) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const spec = (catalogue && catalogue.parts && catalogue.parts.floor) || {size: [4, 0.1, 4], resizable: ['w', 'd']};
    const out = [];
    parts.forEach((part, index) => {
        if (!part || part.type !== 'floor') {
            return;
        }
        const [w, , d] = planSize(part, spec);
        const x = num(part.x, 0);
        const z = num(part.z, 0);
        if (w <= 0 || d <= 0) {
            return;
        }
        out.push({y: levelY(doc, part), min: [x - w / 2, z - d / 2], max: [x + w / 2, z + d / 2], part: index});
    });
    return out;
};

/**
 * The boxes of one wall, split around its openings. As in the geometry builder (composer_parts-lazy.js wallPieces()), the
 * wall's ends reach half its thickness past its grid points, and an opening with no 'at' is in the middle.
 *
 * @param {Object} part The wall part.
 * @param {number} index The part's index.
 * @param {number} y The level's y.
 * @param {Object} wallspec The catalogue's wall block.
 * @returns {Array<{min: number[], max: number[], part: number}>}
 */
const wallBoxes = (part, index, y, wallspec) => {
    const t = num(wallspec.thickness, 0.15);
    const h = num(part.h, num(wallspec.height, 2.6));
    const door = wallspec.door || {width: 0.9, height: 2.1};
    const win = wallspec.window || {width: 1.2, height: 1.0, sill: 0.9};
    const x1 = num(part.x1, 0);
    const z1 = num(part.z1, 0);
    const x2 = num(part.x2, 0);
    const z2 = num(part.z2, 0);
    const out = [];
    if (x1 !== x2 && z1 !== z2) {
        // Not axis-aligned (the document check refuses it): block its whole plan box.
        out.push({min: [Math.min(x1, x2) - t / 2, y, Math.min(z1, z2) - t / 2],
            max: [Math.max(x1, x2) + t / 2, y + h, Math.max(z1, z2) + t / 2], part: index});
        return out;
    }
    const alongx = z1 === z2;
    const length = alongx ? Math.abs(x2 - x1) : Math.abs(z2 - z1);
    if (length <= 0 || h <= 0) {
        return out;
    }
    const ahead = alongx ? x2 >= x1 : z2 >= z1;
    const sign = ahead ? 1 : -1;
    /**
     * A box from a to b along the wall (distances from its first end), y from lo to hi above the level.
     *
     * @param {number} a
     * @param {number} b
     * @param {number} lo
     * @param {number} hi
     */
    const add = (a, b, lo, hi) => {
        if (b - a <= EPS || hi - lo <= EPS) {
            return;
        }
        if (alongx) {
            const p = x1 + sign * a;
            const q = x1 + sign * b;
            out.push({min: [Math.min(p, q), y + lo, z1 - t / 2], max: [Math.max(p, q), y + hi, z1 + t / 2], part: index});
        } else {
            const p = z1 + sign * a;
            const q = z1 + sign * b;
            out.push({min: [x1 - t / 2, y + lo, Math.min(p, q)], max: [x1 + t / 2, y + hi, Math.max(p, q)], part: index});
        }
    };
    const openings = (Array.isArray(part.openings) ? part.openings : [])
        .filter((o) => o && (o.kind === 'door' || o.kind === 'window'))
        .map((o) => {
            const width = o.kind === 'door' ? num(door.width, 0.9) : num(win.width, 1.2);
            const at = num(o.at, length / 2);
            return {kind: o.kind, a: Math.max(0, at - width / 2), b: Math.min(length, at + width / 2)};
        })
        .filter((o) => o.b > o.a)
        .sort((p, q) => (p.a - q.a) || (p.b - q.b));
    let cursor = -t / 2;
    openings.forEach((o) => {
        const a = Math.max(o.a, cursor);
        add(cursor, a, 0, h);
        if (o.b > a) {
            if (o.kind === 'door') {
                add(a, o.b, Math.min(num(door.height, 2.1), h), h);
            } else {
                const sill = num(win.sill, 0.9);
                add(a, o.b, 0, Math.min(sill, h));
                add(a, o.b, Math.min(sill + num(win.height, 1.0), h), h);
            }
        }
        cursor = Math.max(cursor, o.b);
    });
    add(cursor, length + t / 2, 0, h);
    return out;
};

/**
 * The obstacle boxes of a composition: every part whose catalogue entry says obstacle, as axis-aligned world boxes.
 * Walls are split around their openings. A part hung at a height (a sign, a screen: 'centre' in the catalogue) is a box
 * centred there, so it blocks only when it hangs in the body band, as in the room kit's safety pass.
 *
 * @param {Object} doc The composition (composer.json).
 * @param {Object} catalogue The parts catalogue (environments/composer/catalogue.json).
 * @returns {Array<{min: number[], max: number[], part: number}>}
 */
export const obstacles = (doc, catalogue) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const specs = (catalogue && catalogue.parts) || {};
    const wallspec = (catalogue && catalogue.wall) || {};
    const out = [];
    parts.forEach((part, index) => {
        if (!part || typeof part.type !== 'string' || !Object.prototype.hasOwnProperty.call(specs, part.type)) {
            return;
        }
        const spec = specs[part.type];
        if (!spec || spec.obstacle !== true) {
            return;
        }
        const y = levelY(doc, part);
        if (part.type === 'wall') {
            out.push(...wallBoxes(part, index, y, wallspec));
            return;
        }
        const [w, h, d] = planSize(part, spec);
        if (w <= 0 || d <= 0 || h <= 0) {
            return;
        }
        const x = num(part.x, 0);
        const z = num(part.z, 0);
        const bottom = typeof spec.centre === 'number' ? y + spec.centre - h / 2 : y;
        out.push({min: [x - w / 2, bottom, z - d / 2], max: [x + w / 2, bottom + h, z + d / 2], part: index});
    });
    return out;
};

/**
 * Round to two decimals, the same way as the server (half away from zero).
 *
 * @param {number} v
 * @returns {number}
 */
const round2 = (v) => (v < 0 ? -1 : 1) * Math.floor(Math.abs(v) * 100 + 0.5) / 100;

/**
 * The grid cell index of a coordinate.
 *
 * @param {number} v The coordinate.
 * @param {number} origin The grid's origin on that axis.
 * @returns {number}
 */
const cellOf = (v, origin) => Math.floor((v - origin) / CELL + EPS);

/**
 * Work out the walk floor: the floor cells clear of every obstacle in the body band, flood-filled from the start.
 *
 * @param {Array} floorlist floors() of the composition.
 * @param {Array} boxes obstacles() of the composition.
 * @param {number[]|null} start The start's position [x, y, z] (or [x, z]).
 * @returns {Object} {cell, origin: [x0, z0], cols, rows, reached: Uint8Array (row-major, k * cols + i), reachedCount,
 *     freeCount, problems: [{code: 'startblocked'} | {code: 'unreached', cells, centre: [x, z]}]}
 */
export const computeWalk = (floorlist, boxes, start) => {
    const result = {cell: CELL, origin: [0, 0], cols: 0, rows: 0, reached: new Uint8Array(0), reachedCount: 0,
        freeCount: 0, problems: []};
    if (!floorlist.length) {
        result.problems.push({code: 'startblocked'});
        return result;
    }
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    floorlist.forEach((f) => {
        x0 = Math.min(x0, f.min[0]);
        z0 = Math.min(z0, f.min[1]);
        x1 = Math.max(x1, f.max[0]);
        z1 = Math.max(z1, f.max[1]);
    });
    const cols = Math.max(0, Math.ceil((x1 - x0) / CELL - EPS));
    const rows = Math.max(0, Math.ceil((z1 - z0) / CELL - EPS));
    const n = cols * rows;
    result.origin = [x0, z0];
    result.cols = cols;
    result.rows = rows;
    // 1 = floor, 0 = no floor; then 2 = blocked.
    const state = new Uint8Array(n);
    const level = new Float64Array(n);
    floorlist.forEach((f) => {
        const ia = Math.max(0, Math.floor((f.min[0] - x0) / CELL) - 1);
        const ib = Math.min(cols - 1, Math.ceil((f.max[0] - x0) / CELL) + 1);
        const ka = Math.max(0, Math.floor((f.min[1] - z0) / CELL) - 1);
        const kb = Math.min(rows - 1, Math.ceil((f.max[1] - z0) / CELL) + 1);
        for (let k = ka; k <= kb; k++) {
            const cz = z0 + (k + 0.5) * CELL;
            if (cz < f.min[1] - EPS || cz > f.max[1] + EPS) {
                continue;
            }
            for (let i = ia; i <= ib; i++) {
                const cx = x0 + (i + 0.5) * CELL;
                const c = k * cols + i;
                if (state[c] === 0 && cx >= f.min[0] - EPS && cx <= f.max[0] + EPS) {
                    state[c] = 1;
                    level[c] = f.y;
                }
            }
        }
    });
    boxes.forEach((b) => {
        const ia = Math.max(0, Math.floor((b.min[0] - CLEAR - x0) / CELL) - 1);
        const ib = Math.min(cols - 1, Math.ceil((b.max[0] + CLEAR - x0) / CELL) + 1);
        const ka = Math.max(0, Math.floor((b.min[2] - CLEAR - z0) / CELL) - 1);
        const kb = Math.min(rows - 1, Math.ceil((b.max[2] + CLEAR - z0) / CELL) + 1);
        for (let k = ka; k <= kb; k++) {
            const cz = z0 + (k + 0.5) * CELL;
            const dz = Math.max(b.min[2] - cz, 0, cz - b.max[2]);
            for (let i = ia; i <= ib; i++) {
                const c = k * cols + i;
                if (state[c] !== 1) {
                    continue;
                }
                const y = level[c];
                if (!(b.max[1] > y + BAND[0] + EPS && b.min[1] < y + BAND[1] - EPS)) {
                    continue;
                }
                const cx = x0 + (i + 0.5) * CELL;
                const dx = Math.max(b.min[0] - cx, 0, cx - b.max[0]);
                if (dx * dx + dz * dz <= LIMIT2) {
                    state[c] = 2;
                }
            }
        }
    });
    let free = 0;
    for (let c = 0; c < n; c++) {
        if (state[c] === 1) {
            free++;
        }
    }
    result.freeCount = free;
    // 0 = not visited; 1 = reached; 2 = in an unreached component already reported.
    const seen = new Uint8Array(n);
    /**
     * Flood-fill (4-neighbour, iterative) the free cells from one cell, marking them with a value.
     *
     * @param {number} from The first cell.
     * @param {number} mark The value to mark them with.
     * @returns {{count: number, sx: number, sz: number}} The cells marked and the sums of their centres.
     */
    const fill = (from, mark) => {
        const stack = [from];
        seen[from] = mark;
        let count = 0;
        let sx = 0;
        let sz = 0;
        while (stack.length) {
            const c = stack.pop();
            const i = c % cols;
            const k = (c - i) / cols;
            count++;
            sx += x0 + (i + 0.5) * CELL;
            sz += z0 + (k + 0.5) * CELL;
            const next = [];
            if (i > 0) {
                next.push(c - 1);
            }
            if (i < cols - 1) {
                next.push(c + 1);
            }
            if (k > 0) {
                next.push(c - cols);
            }
            if (k < rows - 1) {
                next.push(c + cols);
            }
            next.forEach((m) => {
                if (state[m] === 1 && seen[m] === 0) {
                    seen[m] = mark;
                    stack.push(m);
                }
            });
        }
        return {count, sx, sz};
    };
    let startcell = -1;
    if (Array.isArray(start) && start.length >= 2) {
        const sx = num(start[0], NaN);
        const sz = num(start.length >= 3 ? start[2] : start[1], NaN);
        if (Number.isFinite(sx) && Number.isFinite(sz)) {
            const i = cellOf(sx, x0);
            const k = cellOf(sz, z0);
            if (i >= 0 && i < cols && k >= 0 && k < rows && state[k * cols + i] === 1) {
                startcell = k * cols + i;
            }
        }
    }
    const reached = new Uint8Array(n);
    if (startcell < 0) {
        // Nothing can be reached: the whole floor is unreached, and only the blocked start is reported.
        result.reached = reached;
        result.problems.push({code: 'startblocked'});
        return result;
    }
    result.reachedCount = fill(startcell, 1).count;
    for (let c = 0; c < n; c++) {
        if (seen[c] === 1) {
            reached[c] = 1;
        }
    }
    for (let c = 0; c < n; c++) {
        if (state[c] === 1 && seen[c] === 0) {
            const part = fill(c, 2);
            result.problems.push({code: 'unreached', cells: part.count,
                centre: [round2(part.sx / part.count), round2(part.sz / part.count)]});
        }
    }
    result.reached = reached;
    return result;
};

/**
 * Whether a cell of a result is reached.
 *
 * @param {Object} result computeWalk()'s result.
 * @param {number} c The cell's index.
 * @returns {boolean}
 */
const isReached = (result, c) => {
    const r = result.reached;
    return typeof r === 'string' ? r.charAt(c) === '1' : r[c] === 1;
};

/**
 * The walk floor as a mesh: each row's runs of reached cells as one quad (two triangles, counter-clockwise seen from
 * above, so their normals point up).
 *
 * @param {Object} result computeWalk()'s result.
 * @param {number} y The level's y.
 * @returns {{positions: Float32Array, normals: Float32Array, indices: Uint32Array}}
 */
export const walkMesh = (result, y) => {
    const positions = [];
    const indices = [];
    const {cols, rows} = result;
    const [x0, z0] = result.origin;
    const cell = result.cell || CELL;
    for (let k = 0; k < rows; k++) {
        let i = 0;
        while (i < cols) {
            if (!isReached(result, k * cols + i)) {
                i++;
                continue;
            }
            const a = i;
            while (i < cols && isReached(result, k * cols + i)) {
                i++;
            }
            const xa = x0 + a * cell;
            const xb = x0 + i * cell;
            const za = z0 + k * cell;
            const zb = z0 + (k + 1) * cell;
            const base = positions.length / 3;
            positions.push(xa, y, za, xb, y, za, xb, y, zb, xa, y, zb);
            indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
        }
    }
    const normals = new Float32Array(positions.length);
    for (let v = 1; v < normals.length; v += 3) {
        normals[v] = 1;
    }
    return {positions: new Float32Array(positions), normals, indices: new Uint32Array(indices)};
};

/**
 * Whether a plan point is on a reached cell.
 *
 * @param {Object} result computeWalk()'s result.
 * @param {number} x
 * @param {number} z
 * @returns {boolean}
 */
const onReached = (result, x, z) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
        return false;
    }
    const i = cellOf(x, result.origin[0]);
    const k = cellOf(z, result.origin[1]);
    if (i < 0 || i >= result.cols || k < 0 || k >= result.rows) {
        return false;
    }
    return isReached(result, k * result.cols + i);
};

/**
 * The named places that are not on reached floor: the start, spots, the PA, each seat's approach point and each
 * zone's centre. Screens hang on walls and are not checked.
 *
 * @param {Object} result computeWalk()'s result.
 * @param {Array} places The composition's places.
 * @returns {Array<{code: string, name: string}>}
 */
export const placeProblems = (result, places) => {
    const out = [];
    (Array.isArray(places) ? places : []).forEach((place) => {
        if (!place || typeof place !== 'object') {
            return;
        }
        let point = null;
        if (place.kind === 'start' || place.kind === 'spot' || place.kind === 'pa') {
            point = place.position;
        } else if (place.kind === 'seat') {
            point = Array.isArray(place.approach) ? place.approach : place.position;
        } else if (place.kind === 'zone') {
            if (Array.isArray(place.min) && Array.isArray(place.max) && place.min.length >= 3 && place.max.length >= 3) {
                point = [(num(place.min[0], NaN) + num(place.max[0], NaN)) / 2, 0,
                    (num(place.min[2], NaN) + num(place.max[2], NaN)) / 2];
            }
        } else {
            return;
        }
        const ok = Array.isArray(point) && point.length >= 3 && onReached(result, num(point[0], NaN), num(point[2], NaN));
        if (!ok) {
            out.push({code: 'placeunreached', name: String(place.name ?? '')});
        }
    });
    return out;
};
