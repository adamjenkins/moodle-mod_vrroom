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
 * Stage 2 (DESIGN-room-composer.md, "Module contracts, stage 2"): a room may have several levels joined by flights of
 * stairs. The walk floor is one grid with several layers: one per level that has a floor (its floors less the
 * stairwells of the flights that come up through it) and one per flight (a ramp from its foot to its head). A walker
 * steps from one layer to another where the two meet within STEPUP of each other, which joins a flight's foot to the
 * level it stands on and its head to the level it lands on. An upper level's open edges get railings.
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
/** The most a walker steps up or down between two layers (m). */
export const STEPUP = 0.2;
/** How deep the clear landing at each end of a flight must be (m). */
export const LANDING = 1.2;
/** A railing's thickness (m). */
export const RAIL_T = 0.05;
/** A railing's height above the surface it guards (m). */
export const RAIL_H = 1.0;
/** The going of every step (m). */
export const GOING = 0.3;
/** The highest riser allowed (m): a flight has ceil(rise / RISER) risers. */
export const RISER = 0.18;
/** A total rise that is refused (m): PLAYBOOK §5. */
export const EXACT_RISE = 1.2;
/** How thick a floor slab is (m), below its level's y. */
const SLAB = 0.1;

/** Tolerance for comparisons (m). */
const EPS = 1e-9;
/** Tolerance for comparing two computed coordinates (m). */
const NEAR = 1e-6;
/** The squared distance at or below which a cell is too close to an obstacle. */
const LIMIT2 = (CLEAR + EPS) * (CLEAR + EPS);
/** The forward direction [sin, cos] of each quarter turn, exact. */
const FORWARD = {"0": [0, 1], "90": [1, 0], "180": [0, -1], "270": [-1, 0]};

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
 * The level index of a part (its 'level', 0 when missing).
 *
 * @param {Object} part
 * @returns {number}
 */
const levelOf = (part) => Math.trunc(num(part.level, 0));

/**
 * The y of a level by its index, 0 when the composition does not have it.
 *
 * @param {Object} doc The composition.
 * @param {number} index The level's index.
 * @returns {number}
 */
const levelYAt = (doc, index) => {
    const levels = Array.isArray(doc.levels) ? doc.levels : [];
    const level = levels[index];
    return level ? num(level.y, 0) : 0;
};

/**
 * The y of a part's level.
 *
 * @param {Object} doc The composition.
 * @param {Object} part
 * @returns {number}
 */
const levelY = (doc, part) => levelYAt(doc, levelOf(part));

/**
 * A yaw snapped to a quarter turn, as the geometry builder (composer_parts-lazy.js yawOf()) does.
 *
 * @param {*} rot The yaw in degrees.
 * @returns {number} 0, 90, 180 or 270
 */
const quarter = (rot) => (((Math.floor(num(rot, 0) / 90 + 0.5) * 90) % 360) + 360) % 360;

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
    const rot = quarter(part.rot);
    if (rot === 90 || rot === 270) {
        [w, d] = [d, w];
    }
    return [w, h, d];
};

/**
 * The floors of a composition: one plan rectangle per floor part (stairwells are not cut out here; see surfaces()).
 *
 * @param {Object} doc The composition (composer.json).
 * @param {Object} [catalogue] The parts catalogue (for a floor's default size).
 * @returns {Array<{y: number, level: number, min: number[], max: number[], part: number}>}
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
        out.push({y: levelY(doc, part), level: levelOf(part), min: [x - w / 2, z - d / 2], max: [x + w / 2, z + d / 2],
            part: index});
    });
    return out;
};

/**
 * A plan rectangle less a hole: the rectangle itself (the same object) when they do not overlap, else up to four
 * pieces in this order: the band below the hole in z (full width), the band above it in z (full width), then the
 * pieces left and right of the hole in x (the hole's z span).
 *
 * @param {{min: number[], max: number[]}} rect
 * @param {{min: number[], max: number[]}} hole
 * @returns {Array<{min: number[], max: number[]}>}
 */
const cutRect = (rect, hole) => {
    if (hole.min[0] >= rect.max[0] - EPS || hole.max[0] <= rect.min[0] + EPS
            || hole.min[1] >= rect.max[1] - EPS || hole.max[1] <= rect.min[1] + EPS) {
        return [rect];
    }
    const out = [];
    const za = Math.max(rect.min[1], hole.min[1]);
    const zb = Math.min(rect.max[1], hole.max[1]);
    /**
     * Adds a piece when it has an area.
     *
     * @param {number} xa
     * @param {number} zaa
     * @param {number} xb
     * @param {number} zbb
     */
    const add = (xa, zaa, xb, zbb) => {
        if (xb - xa > EPS && zbb - zaa > EPS) {
            out.push({min: [xa, zaa], max: [xb, zbb]});
        }
    };
    add(rect.min[0], rect.min[1], rect.max[0], hole.min[1]);
    add(rect.min[0], hole.max[1], rect.max[0], rect.max[1]);
    add(rect.min[0], za, hole.min[0], zb);
    add(hole.max[0], za, rect.max[0], zb);
    return out;
};

/**
 * Plan rectangles less a list of holes, each hole cut from every piece in turn.
 *
 * @param {Array<{min: number[], max: number[]}>} rects
 * @param {Array<{min: number[], max: number[]}>} holes
 * @returns {Array<{min: number[], max: number[]}>}
 */
export const cutRects = (rects, holes) => {
    let out = rects;
    holes.forEach((hole) => {
        const next = [];
        out.forEach((rect) => {
            next.push(...cutRect(rect, hole));
        });
        out = next;
    });
    return out;
};

/**
 * The plan rectangle of a piece of a flight: from a to b metres along it from its foot edge, and from c to d metres
 * across it (across is the part's local x, (cos rot, -sin rot); 0 is the flight's centre line).
 *
 * @param {Object} flight A flight from flightOf().
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @param {number} d
 * @returns {{min: number[], max: number[]}}
 */
const flightRect = (flight, a, b, c, d) => {
    const [ax, az] = flight.axis;
    const px = az;
    const pz = 0 - ax;
    const xs = [];
    const zs = [];
    [a, b].forEach((s) => {
        [c, d].forEach((t) => {
            xs.push(flight.foot[0] + ax * s + px * t);
            zs.push(flight.foot[1] + az * s + pz * t);
        });
    });
    return {min: [Math.min(...xs), Math.min(...zs)], max: [Math.max(...xs), Math.max(...zs)]};
};

/**
 * One flight's numbers from a stairs part and the y of its two levels.
 *
 * @param {Object} part The stairs part {x, z, rot, w, level, to}.
 * @param {number} y0 The y of the level it stands on.
 * @param {number} y1 The y of the level it rises to (above y0).
 * @param {Object} [catalogue] The parts catalogue (for the default width).
 * @returns {Object|null} {level, to, x, z, rot, w, n, rise, going, len, foot: [x, z], head: [x, z], axis: [dx, dz],
 *     y0, y1, rect: {min, max}}; rise is one riser's height (the total is y1 - y0). Null when y1 is not above y0.
 */
export const flightOf = (part, y0, y1, catalogue) => {
    const total = y1 - y0;
    if (!(total > EPS)) {
        return null;
    }
    const spec = (catalogue && catalogue.parts && catalogue.parts.stairs) || {};
    const size = Array.isArray(spec.size) ? spec.size : [1.2, 0, 0];
    const w = Math.max(0.01, num(part.w, num(size[0], 1.2)));
    const n = Math.max(1, Math.ceil(total / RISER - EPS));
    const len = n * GOING;
    const rot = quarter(part.rot);
    const axis = FORWARD[rot].slice();
    const x = num(part.x, 0);
    const z = num(part.z, 0);
    const flight = {level: levelOf(part), to: Math.trunc(num(part.to, 0)), x, z, rot, w, n, rise: total / n,
        going: GOING, len, foot: [x - axis[0] * len / 2, z - axis[1] * len / 2],
        head: [x + axis[0] * len / 2, z + axis[1] * len / 2], axis, y0, y1};
    flight.rect = flightRect(flight, 0, len, -w / 2, w / 2);
    return flight;
};

/**
 * The flights of stairs of a composition, one per stairs part whose levels are good (both exist, 'to' above 'level').
 * A flight's index is its place among the composition's stairs parts (0 for the first stairs part, counting the bad
 * ones too), so its label is stairs_<index + 1>.
 *
 * @param {Object} doc The composition.
 * @param {Object} [catalogue] The parts catalogue.
 * @returns {Array<Object>} flightOf()'s records with index (as above) and part (the part's index) added.
 */
export const stairsOf = (doc, catalogue) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const levels = Array.isArray(doc.levels) ? doc.levels : [];
    const out = [];
    let ordinal = 0;
    parts.forEach((part, index) => {
        if (!part || part.type !== 'stairs') {
            return;
        }
        const i = ordinal++;
        const from = num(part.level, 0);
        const to = num(part.to, NaN);
        if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || !levels[from] || !levels[to]) {
            return;
        }
        const flight = flightOf(part, levelYAt(doc, from), levelYAt(doc, to), catalogue);
        if (flight) {
            out.push(Object.assign({index: i, part: index}, flight));
        }
    });
    return out;
};

/**
 * The step boxes of a flight: step i covers [i * going, (i + 1) * going] along it, its whole width, from the lower
 * level's y up to that step's top.
 *
 * @param {Object} flight A flight from stairsOf().
 * @returns {Array<{min: number[], max: number[]}>}
 */
export const stepBoxes = (flight) => {
    const out = [];
    for (let i = 0; i < flight.n; i++) {
        const r = flightRect(flight, i * flight.going, (i + 1) * flight.going, -flight.w / 2, flight.w / 2);
        out.push({min: [r.min[0], flight.y0, r.min[1]], max: [r.max[0], flight.y0 + (i + 1) * flight.rise, r.max[1]]});
    }
    return out;
};

/**
 * The walk surfaces of a composition: one per level that has a floor (its floors less the stairwells of the flights
 * that land on it), in level order, then one per flight, in stairsOf() order.
 *
 * @param {Object} doc The composition.
 * @param {Object} [catalogue] The parts catalogue.
 * @returns {Array<Object>} {id: 'level:<L>', kind: 'level', level, y, rects: [{min: [x, z], max: [x, z]}]} and
 *     {id: 'flight:<i>', kind: 'flight', index, part, level, to, y0, y1, foot, axis, len, w, rect: {min, max}}
 */
export const surfaces = (doc, catalogue) => {
    const flights = stairsOf(doc, catalogue);
    const bylevel = new Map();
    floors(doc, catalogue).forEach((f) => {
        if (!bylevel.has(f.level)) {
            bylevel.set(f.level, {y: f.y, rects: []});
        }
        bylevel.get(f.level).rects.push({min: f.min.slice(), max: f.max.slice()});
    });
    const out = [];
    [...bylevel.keys()].sort((a, b) => a - b).forEach((level) => {
        const entry = bylevel.get(level);
        const holes = flights.filter((f) => f.to === level).map((f) => f.rect);
        out.push({id: 'level:' + level, kind: 'level', level, y: entry.y, rects: cutRects(entry.rects, holes)});
    });
    flights.forEach((f) => {
        out.push({id: 'flight:' + f.index, kind: 'flight', index: f.index, part: f.part, level: f.level, to: f.to,
            y0: f.y0, y1: f.y1, foot: f.foot.slice(), axis: f.axis.slice(), len: f.len, w: f.w,
            rect: {min: f.rect.min.slice(), max: f.rect.max.slice()}});
    });
    return out;
};

/**
 * The grid over a list of plan rectangles: its origin at their least x and z, and enough cells to cover them.
 *
 * @param {Array<{min: number[], max: number[]}>} rects
 * @returns {{x0: number, z0: number, cols: number, rows: number}}
 */
const gridOf = (rects) => {
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    rects.forEach((r) => {
        x0 = Math.min(x0, r.min[0]);
        z0 = Math.min(z0, r.min[1]);
        x1 = Math.max(x1, r.max[0]);
        z1 = Math.max(z1, r.max[1]);
    });
    return {x0, z0, cols: Math.max(0, Math.ceil((x1 - x0) / CELL - EPS)), rows: Math.max(0, Math.ceil((z1 - z0) / CELL - EPS))};
};

/**
 * Calls fn(c) for every cell of a grid whose centre is inside a plan rectangle (edges included, within EPS).
 *
 * @param {{x0: number, z0: number, cols: number, rows: number}} grid
 * @param {{min: number[], max: number[]}} rect
 * @param {Function} fn Called with the cell's index (k * cols + i).
 */
const eachCellIn = (grid, rect, fn) => {
    const {x0, z0, cols, rows} = grid;
    const ia = Math.max(0, Math.floor((rect.min[0] - x0) / CELL) - 1);
    const ib = Math.min(cols - 1, Math.ceil((rect.max[0] - x0) / CELL) + 1);
    const ka = Math.max(0, Math.floor((rect.min[1] - z0) / CELL) - 1);
    const kb = Math.min(rows - 1, Math.ceil((rect.max[1] - z0) / CELL) + 1);
    for (let k = ka; k <= kb; k++) {
        const cz = z0 + (k + 0.5) * CELL;
        if (cz < rect.min[1] - EPS || cz > rect.max[1] + EPS) {
            continue;
        }
        for (let i = ia; i <= ib; i++) {
            const cx = x0 + (i + 0.5) * CELL;
            if (cx >= rect.min[0] - EPS && cx <= rect.max[0] + EPS) {
                fn(k * cols + i);
            }
        }
    }
};

/**
 * The railings along the open edges of one upper level: its rects on the CELL grid, every boundary run of cells as a
 * box RAIL_T deep just inside the edge and RAIL_H high, merged along runs, except where the edge is the head edge of a
 * flight landing on this level (within the flight's width).
 *
 * @param {Object} surface The level's surface from surfaces().
 * @param {Array<Object>} landing The flights whose 'to' is this level.
 * @returns {Array<{min: number[], max: number[], part: number, kind: string}>}
 */
const levelRails = (surface, landing) => { // eslint-disable-line complexity
    const out = [];
    if (!surface.rects.length) {
        return out;
    }
    const grid = gridOf(surface.rects);
    const {x0, z0, cols, rows} = grid;
    const y = surface.y;
    const occ = new Uint8Array(cols * rows);
    surface.rects.forEach((r) => eachCellIn(grid, r, (c) => {
        occ[c] = 1;
    }));
    /**
     * Whether a cell edge's midpoint lies on the head edge of a flight landing here.
     *
     * @param {number} mx The midpoint's x.
     * @param {number} mz The midpoint's z.
     * @param {boolean} alongx Whether the edge runs along x.
     * @returns {boolean}
     */
    const isHead = (mx, mz, alongx) => landing.some((f) => {
        if (alongx) {
            return f.axis[0] === 0 && Math.abs(mz - f.head[1]) < NEAR && Math.abs(mx - f.head[0]) <= f.w / 2 + EPS;
        }
        return f.axis[1] === 0 && Math.abs(mx - f.head[0]) < NEAR && Math.abs(mz - f.head[1]) <= f.w / 2 + EPS;
    });
    /**
     * Whether a cell is floor (false outside the grid).
     *
     * @param {number} i
     * @param {number} k
     * @returns {boolean}
     */
    const at = (i, k) => i >= 0 && i < cols && k >= 0 && k < rows && occ[k * cols + i] === 1;
    /**
     * The side of a boundary: 1 when the floor is on the far side (+), -1 when on the near side, 0 when no boundary.
     *
     * @param {boolean} near Whether the cell before the edge is floor.
     * @param {boolean} far Whether the cell after the edge is floor.
     * @returns {number}
     */
    const sideOf = (near, far) => {
        if (far && !near) {
            return 1;
        }
        if (near && !far) {
            return -1;
        }
        return 0;
    };
    // Edges along x: the lines z = z0 + k * CELL, runs along i.
    for (let k = 0; k <= rows; k++) {
        const line = z0 + k * CELL;
        let run = null;
        for (let i = 0; i <= cols; i++) {
            let side = i < cols ? sideOf(at(i, k - 1), at(i, k)) : 0;
            if (side !== 0 && isHead(x0 + (i + 0.5) * CELL, line, true)) {
                side = 0;
            }
            if (run && run.side !== side) {
                const lo = run.side === 1 ? line : line - RAIL_T;
                out.push({min: [x0 + run.a * CELL, y, lo], max: [x0 + i * CELL, y + RAIL_H, lo + RAIL_T], part: -1,
                    kind: 'rail'});
                run = null;
            }
            if (side !== 0 && !run) {
                run = {side, a: i};
            }
        }
    }
    // Edges along z: the lines x = x0 + i * CELL, runs along k.
    for (let i = 0; i <= cols; i++) {
        const line = x0 + i * CELL;
        let run = null;
        for (let k = 0; k <= rows; k++) {
            let side = k < rows ? sideOf(at(i - 1, k), at(i, k)) : 0;
            if (side !== 0 && isHead(line, z0 + (k + 0.5) * CELL, false)) {
                side = 0;
            }
            if (run && run.side !== side) {
                const lo = run.side === 1 ? line : line - RAIL_T;
                out.push({min: [lo, y, z0 + run.a * CELL], max: [lo + RAIL_T, y + RAIL_H, z0 + k * CELL], part: -1,
                    kind: 'rail'});
                run = null;
            }
            if (side !== 0 && !run) {
                run = {side, a: k};
            }
        }
    }
    return out;
};

/**
 * The railings of one flight: both long sides, one box per step over the step's length along, RAIL_T thick inside
 * the side, from that step's top to RAIL_H above it. The side at local -x comes first, then +x.
 *
 * @param {Object} flight A flight from stairsOf().
 * @returns {Array<{min: number[], max: number[], part: number, kind: string}>}
 */
export const flightRails = (flight) => {
    const out = [];
    const half = flight.w / 2;
    for (let i = 0; i < flight.n; i++) {
        const top = flight.y0 + (i + 1) * flight.rise;
        [[-half, -half + RAIL_T], [half - RAIL_T, half]].forEach(([c, d]) => {
            const r = flightRect(flight, i * flight.going, (i + 1) * flight.going, c, d);
            out.push({min: [r.min[0], top, r.min[1]], max: [r.max[0], top + RAIL_H, r.max[1]], part: flight.part,
                kind: 'rail'});
        });
    }
    return out;
};

/**
 * The railings of a composition: the open edges of every level above the ground (in level order, the edges along x
 * first, then those along z), then each flight's sides (in stairsOf() order). Railings are not parts; they are
 * obstacles to every surface and drawn with the material 'rail'.
 *
 * @param {Object} doc The composition.
 * @param {Object} [catalogue] The parts catalogue.
 * @returns {Array<{min: number[], max: number[], part: number, kind: string}>} part is -1 for a level's railing, the
 *     stairs part's index for a flight's
 */
export const railings = (doc, catalogue) => {
    const flights = stairsOf(doc, catalogue);
    const out = [];
    surfaces(doc, catalogue).forEach((s) => {
        if (s.kind === 'level' && s.level >= 1) {
            out.push(...levelRails(s, flights.filter((f) => f.to === s.level)));
        }
    });
    flights.forEach((f) => {
        out.push(...flightRails(f));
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
 * The obstacle boxes of a composition, in parts order and then the railings:
 * - every part whose catalogue entry says obstacle, as axis-aligned world boxes. Walls are split around their
 *   openings. A part hung at a height (a sign, a screen: 'centre' in the catalogue) is a box centred there, so it
 *   blocks only when it hangs in the body band, as in the room kit's safety pass;
 * - every floor as its slab (SLAB thick, its top at the level's y), less the stairwells of the flights that land on
 *   its level, owner 'level:<L>';
 * - every flight's step boxes, owner 'flight:<i>';
 * - the railings (no owner).
 * A box with an owner is not an obstacle to that surface itself; it is to every other surface.
 *
 * @param {Object} doc The composition (composer.json).
 * @param {Object} catalogue The parts catalogue (environments/composer/catalogue.json).
 * @returns {Array<{min: number[], max: number[], part: number, owner?: string, kind?: string}>}
 */
export const obstacles = (doc, catalogue) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const specs = (catalogue && catalogue.parts) || {};
    const wallspec = (catalogue && catalogue.wall) || {};
    const flights = stairsOf(doc, catalogue);
    const floorbypart = new Map();
    floors(doc, catalogue).forEach((f) => floorbypart.set(f.part, f));
    const out = [];
    parts.forEach((part, index) => {
        if (!part || typeof part.type !== 'string') {
            return;
        }
        if (part.type === 'floor') {
            const f = floorbypart.get(index);
            if (f) {
                const holes = flights.filter((g) => g.to === f.level).map((g) => g.rect);
                cutRects([{min: f.min, max: f.max}], holes).forEach((r) => {
                    out.push({min: [r.min[0], f.y - SLAB, r.min[1]], max: [r.max[0], f.y, r.max[1]], part: index,
                        owner: 'level:' + f.level});
                });
            }
            return;
        }
        if (part.type === 'stairs') {
            const flight = flights.find((g) => g.part === index);
            if (flight) {
                stepBoxes(flight).forEach((b) => {
                    out.push({min: b.min, max: b.max, part: index, owner: 'flight:' + flight.index});
                });
            }
            return;
        }
        let spec = null;
        if (part.type === 'prop') {
            // A prop's box: its size from its pack's props.json (stage 4b, catalogue.props), never its model; the same
            // rule as composer_walk::obstacles() with composer_document::part_spec().
            const prop = (Array.isArray(catalogue && catalogue.props) ? catalogue.props : []).find((q) => q && q.key === part.prop);
            spec = prop && Array.isArray(prop.size) ? {size: prop.size, obstacle: prop.obstacle !== false} : null;
        } else if (Object.prototype.hasOwnProperty.call(specs, part.type)) {
            spec = specs[part.type];
        }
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
    out.push(...railings(doc, catalogue));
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
 * A layer's y at a plan point: a level's y, or a flight's ramp y0 + (y1 - y0) * clamp(((p - foot) . axis) / len, 0, 1).
 *
 * @param {Object} layer A surface (or a result's layer).
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
export const layerY = (layer, x, z) => {
    if (layer.kind !== 'flight') {
        return layer.y;
    }
    const along = ((x - layer.foot[0]) * layer.axis[0] + (z - layer.foot[1]) * layer.axis[1]) / layer.len;
    return layer.y0 + (layer.y1 - layer.y0) * Math.min(1, Math.max(0, along));
};

/**
 * The surfaces to walk on, from surfaces() or, as stage 1 callers pass, from floors() (plain floor rectangles,
 * grouped into one level layer per level).
 *
 * @param {Array<Object>} list
 * @returns {Array<Object>} surfaces() records
 */
const asSurfaces = (list) => {
    const out = [];
    const bylevel = new Map();
    (Array.isArray(list) ? list : []).forEach((s) => {
        if (!s || typeof s !== 'object') {
            return;
        }
        if (s.kind === 'level' || s.kind === 'flight') {
            out.push(s);
            return;
        }
        if (Array.isArray(s.min) && Array.isArray(s.max)) {
            const level = Number.isInteger(s.level) ? s.level : 0;
            if (!bylevel.has(level)) {
                const layer = {id: 'level:' + level, kind: 'level', level, y: num(s.y, 0), rects: []};
                bylevel.set(level, layer);
                out.push(layer);
            }
            bylevel.get(level).rects.push({min: s.min, max: s.max});
        }
    });
    return out;
};

/**
 * Work out the walk floor: on every surface's layer, the cells clear of every obstacle in the body band, then a flood
 * fill from the start over free cells, stepping between layers where they meet within STEPUP.
 *
 * @param {Array} list surfaces() of the composition (floors() is accepted too, for one-level callers).
 * @param {Array} boxes obstacles() of the composition.
 * @param {number[]|null} start The start's position [x, y, z] (or [x, z], taken at y 0).
 * @returns {Object} {cell, origin: [x0, z0], cols, rows, layers: [{id, kind, level|to, y | y0, y1, foot, axis, len,
 *     reached: Uint8Array, free: Uint8Array}], reached: Uint8Array (any layer reached, row-major k * cols + i),
 *     reachedCount, freeCount (both summed over the layers), problems: [{code: 'startblocked'} | {code: 'unreached',
 *     cells, centre: [x, z], level}]}
 */
export const computeWalk = (list, boxes, start) => { // eslint-disable-line complexity
    const result = {cell: CELL, origin: [0, 0], cols: 0, rows: 0, layers: [], reached: new Uint8Array(0),
        reachedCount: 0, freeCount: 0, problems: []};
    const surfacelist = asSurfaces(list);
    if (!surfacelist.length) {
        result.problems.push({code: 'startblocked'});
        return result;
    }
    const extent = [];
    surfacelist.forEach((s) => {
        if (s.kind === 'flight') {
            extent.push(s.rect);
        } else {
            extent.push(...s.rects);
        }
    });
    if (!extent.length) {
        result.problems.push({code: 'startblocked'});
        return result;
    }
    const grid = gridOf(extent);
    const {x0, z0, cols, rows} = grid;
    const n = cols * rows;
    result.origin = [x0, z0];
    result.cols = cols;
    result.rows = rows;
    const nl = surfacelist.length;
    // Per layer: 1 = surface, 0 = not surface; then 2 = surface but blocked.
    const state = surfacelist.map(() => new Uint8Array(n));
    const ys = surfacelist.map(() => new Float64Array(n));
    surfacelist.forEach((s, li) => {
        const rects = s.kind === 'flight' ? [s.rect] : s.rects;
        rects.forEach((r) => eachCellIn(grid, r, (c) => {
            state[li][c] = 1;
        }));
    });
    // The floor under a flight is where the stair stands: not surface.
    surfacelist.forEach((f) => {
        if (f.kind !== 'flight') {
            return;
        }
        surfacelist.forEach((s, li) => {
            if (s.kind === 'level' && Math.abs(s.y - f.y0) < NEAR) {
                eachCellIn(grid, f.rect, (c) => {
                    state[li][c] = 0;
                });
            }
        });
    });
    surfacelist.forEach((s, li) => {
        for (let c = 0; c < n; c++) {
            if (state[li][c] === 1) {
                const i = c % cols;
                ys[li][c] = layerY(s, x0 + (i + 0.5) * CELL, z0 + ((c - i) / cols + 0.5) * CELL);
            }
        }
    });
    surfacelist.forEach((s, li) => {
        const st = state[li];
        const yl = ys[li];
        boxes.forEach((b) => {
            if (b.owner !== undefined && b.owner === s.id) {
                return;
            }
            const ia = Math.max(0, Math.floor((b.min[0] - CLEAR - x0) / CELL) - 1);
            const ib = Math.min(cols - 1, Math.ceil((b.max[0] + CLEAR - x0) / CELL) + 1);
            const ka = Math.max(0, Math.floor((b.min[2] - CLEAR - z0) / CELL) - 1);
            const kb = Math.min(rows - 1, Math.ceil((b.max[2] + CLEAR - z0) / CELL) + 1);
            for (let k = ka; k <= kb; k++) {
                const cz = z0 + (k + 0.5) * CELL;
                const dz = Math.max(b.min[2] - cz, 0, cz - b.max[2]);
                for (let i = ia; i <= ib; i++) {
                    const c = k * cols + i;
                    if (st[c] !== 1) {
                        continue;
                    }
                    const y = yl[c];
                    if (!(b.max[1] > y + BAND[0] + EPS && b.min[1] < y + BAND[1] - EPS)) {
                        continue;
                    }
                    const cx = x0 + (i + 0.5) * CELL;
                    const dx = Math.max(b.min[0] - cx, 0, cx - b.max[0]);
                    if (dx * dx + dz * dz <= LIMIT2) {
                        st[c] = 2;
                    }
                }
            }
        });
    });
    let free = 0;
    state.forEach((st) => {
        for (let c = 0; c < n; c++) {
            if (st[c] === 1) {
                free++;
            }
        }
    });
    result.freeCount = free;
    // Per layer and cell (li * n + c): 0 = not visited; 1 = reached; 2 = in an unreached component already reported.
    const seen = new Uint8Array(nl * n);
    /**
     * Flood-fill the free cells from one cell (4-neighbour in a layer, and to the same 4-neighbour position in another
     * layer where the two meet within STEPUP), marking them with a value.
     *
     * @param {number} from The first node (li * n + c).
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
            const node = stack.pop();
            const c = node % n;
            const li = (node - c) / n;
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
                if (state[li][m] === 1 && seen[li * n + m] === 0) {
                    seen[li * n + m] = mark;
                    stack.push(li * n + m);
                }
                for (let lj = 0; lj < nl; lj++) {
                    if (lj === li || state[lj][m] !== 1 || seen[lj * n + m] !== 0) {
                        continue;
                    }
                    // The other layer is not surface where this cell is (nor this layer where that one is).
                    if (state[lj][c] !== 0 || state[li][m] !== 0) {
                        continue;
                    }
                    if (Math.abs(ys[li][c] - ys[lj][m]) <= STEPUP + EPS) {
                        seen[lj * n + m] = mark;
                        stack.push(lj * n + m);
                    }
                }
            });
        }
        return {count, sx, sz};
    };
    let startnode = -1;
    if (Array.isArray(start) && start.length >= 2) {
        const sx = num(start[0], NaN);
        const sz = num(start.length >= 3 ? start[2] : start[1], NaN);
        const sy = start.length >= 3 ? num(start[1], NaN) : 0;
        if (Number.isFinite(sx) && Number.isFinite(sz) && Number.isFinite(sy)) {
            const i = cellOf(sx, x0);
            const k = cellOf(sz, z0);
            // The start's level: the layer whose y at the start is nearest the start's y (the first on a tie).
            let best = -1;
            let gap = Infinity;
            surfacelist.forEach((s, li) => {
                const g = Math.abs(layerY(s, sx, sz) - sy);
                if (g < gap - EPS) {
                    gap = g;
                    best = li;
                }
            });
            if (best >= 0 && i >= 0 && i < cols && k >= 0 && k < rows && state[best][k * cols + i] === 1) {
                startnode = best * n + k * cols + i;
            }
        }
    }
    /**
     * A layer of the result: the surface's id, kind and y data, with its free cells (and room for its reached cells).
     *
     * @param {Object} s The surface.
     * @param {number} li Its index.
     * @returns {Object}
     */
    const layerof = (s, li) => {
        const layer = {id: s.id, kind: s.kind, reached: new Uint8Array(n), free: new Uint8Array(n)};
        if (s.kind === 'flight') {
            Object.assign(layer, {index: s.index, level: s.level, to: s.to, y0: s.y0, y1: s.y1, foot: s.foot,
                axis: s.axis, len: s.len, rect: s.rect});
        } else {
            Object.assign(layer, {level: s.level, y: s.y});
        }
        for (let c = 0; c < n; c++) {
            if (state[li][c] === 1) {
                layer.free[c] = 1;
            }
        }
        return layer;
    };
    result.layers = surfacelist.map(layerof);
    const reached = new Uint8Array(n);
    result.reached = reached;
    if (startnode < 0) {
        // Nothing can be reached: the whole floor is unreached, and only the blocked start is reported.
        result.problems.push({code: 'startblocked'});
        return result;
    }
    result.reachedCount = fill(startnode, 1).count;
    for (let li = 0; li < nl; li++) {
        for (let c = 0; c < n; c++) {
            if (seen[li * n + c] === 1) {
                result.layers[li].reached[c] = 1;
                reached[c] = 1;
            }
        }
    }
    for (let li = 0; li < nl; li++) {
        const s = surfacelist[li];
        for (let c = 0; c < n; c++) {
            if (state[li][c] === 1 && seen[li * n + c] === 0) {
                const part = fill(li * n + c, 2);
                result.problems.push({code: 'unreached', cells: part.count,
                    centre: [round2(part.sx / part.count), round2(part.sz / part.count)],
                    level: s.kind === 'flight' ? s.to : s.level});
            }
        }
    }
    return result;
};

/**
 * Whether a cell of a layer (or of a stage 1 result's single reached grid) is reached.
 *
 * @param {Uint8Array|string} r The reached cells.
 * @param {number} c The cell's index.
 * @returns {boolean}
 */
const isReached = (r, c) => (typeof r === 'string' ? r.charAt(c) === '1' : r[c] === 1);

/**
 * The walk floor as a mesh: on every layer, each row's runs of reached cells as one quad (two triangles,
 * counter-clockwise seen from above, so their normals point up), each corner at the layer's y there (a flight's quads
 * slope with its ramp).
 *
 * @param {Object} result computeWalk()'s result.
 * @param {number} [y] Ignored (stage 1 passed the level's y); used only for a result without layers.
 * @returns {{positions: Float32Array, normals: Float32Array, indices: Uint32Array}}
 */
export const walkMesh = (result, y) => {
    const positions = [];
    const indices = [];
    const {cols, rows} = result;
    const [x0, z0] = result.origin;
    const cell = result.cell || CELL;
    const layers = Array.isArray(result.layers) && result.layers.length ? result.layers
        : [{kind: 'level', y: num(y, 0), reached: result.reached}];
    layers.forEach((layer) => {
        for (let k = 0; k < rows; k++) {
            let i = 0;
            while (i < cols) {
                if (!isReached(layer.reached, k * cols + i)) {
                    i++;
                    continue;
                }
                const a = i;
                while (i < cols && isReached(layer.reached, k * cols + i)) {
                    i++;
                }
                const xa = x0 + a * cell;
                const xb = x0 + i * cell;
                const za = z0 + k * cell;
                const zb = z0 + (k + 1) * cell;
                const base = positions.length / 3;
                positions.push(xa, layerY(layer, xa, za), za, xb, layerY(layer, xb, za), za,
                    xb, layerY(layer, xb, zb), zb, xa, layerY(layer, xa, zb), zb);
                indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
            }
        }
    });
    const normals = new Float32Array(positions.length);
    for (let v = 1; v < normals.length; v += 3) {
        normals[v] = 1;
    }
    return {positions: new Float32Array(positions), normals, indices: new Uint32Array(indices)};
};

/**
 * Whether a point is on reached floor: a reached cell of a layer whose y at the point is within STEPUP of the
 * point's y (a result without layers: any reached cell).
 *
 * @param {Object} result computeWalk()'s result.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {boolean}
 */
const onReached = (result, x, y, z) => {
    if (!Number.isFinite(x) || !Number.isFinite(z)) {
        return false;
    }
    const i = cellOf(x, result.origin[0]);
    const k = cellOf(z, result.origin[1]);
    if (i < 0 || i >= result.cols || k < 0 || k >= result.rows) {
        return false;
    }
    const c = k * result.cols + i;
    if (!Array.isArray(result.layers) || !result.layers.length) {
        return isReached(result.reached, c);
    }
    if (!Number.isFinite(y)) {
        return false;
    }
    return result.layers.some((layer) => isReached(layer.reached, c) && Math.abs(layerY(layer, x, z) - y) <= STEPUP + EPS);
};

/**
 * The named places that are not on reached floor: the start, spots, the PA, each seat's approach point and each
 * zone's centre (at the height of its min corner, its floor). Screens hang on walls and are not checked.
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
                point = [(num(place.min[0], NaN) + num(place.max[0], NaN)) / 2, num(place.min[1], NaN),
                    (num(place.min[2], NaN) + num(place.max[2], NaN)) / 2];
            }
        } else {
            return;
        }
        const ok = Array.isArray(point) && point.length >= 3
            && onReached(result, num(point[0], NaN), num(point[1], NaN), num(point[2], NaN));
        if (!ok) {
            out.push({code: 'placeunreached', name: String(place.name ?? '')});
        }
    });
    return out;
};

/**
 * Turns from a seat's facing, in degrees, where one may stand to sit: in front, then the front corners, then the
 * sides. Never behind (composer_document::BEHIND refuses an approach behind the seat).
 */
export const SEAT_TURNS = [0, 45, -45, 90, -90];

/** The nearest and farthest an approach point may be from its seat (m); the farthest is the registry's SEAT_REACH. */
export const SEAT_NEAR = 0.3;
export const SEAT_FAR = 0.8;

/** The step along each turn (m), and what a side costs against the front (m). */
export const SEAT_STEP = 0.05;
export const SEAT_SIDE = 0.15;

/**
 * Where one stands to sit on a seat (the owner's seat rule, 2026-12-15): along each of SEAT_TURNS from the seat's
 * facing, the nearest point from SEAT_NEAR to SEAT_FAR that is on reached floor; of those, the one whose distance, plus
 * SEAT_SIDE for a side, is least (the first turn on a tie). A chair pulled up to a table is reached from beside it.
 * The server's copy is composer_walk::seat_approach().
 *
 * @param {Object} result computeWalk()'s result.
 * @param {number[]} position The seat's position [x, y, z].
 * @param {number} yaw The way the seated person faces, in degrees.
 * @param {number} floorY The floor's height under the seat.
 * @returns {number[]|null} [x, y, z] (x and z to the millimetre), or null when no such point is reached.
 */
export const seatApproach = (result, position, yaw, floorY) => {
    let best = null;
    const steps = Math.round((SEAT_FAR - SEAT_NEAR) / SEAT_STEP);
    SEAT_TURNS.forEach((turn) => {
        const a = (yaw + turn) * Math.PI / 180;
        const [dx, dz] = [Math.sin(a), Math.cos(a)];
        for (let i = 0; i <= steps; i++) {
            const d = SEAT_NEAR + i * SEAT_STEP;
            const x = Math.round((num(position[0], NaN) + d * dx) * 1000) / 1000;
            const z = Math.round((num(position[2], NaN) + d * dz) * 1000) / 1000;
            if (onReached(result, x, floorY, z)) {
                const score = d + (Math.abs(turn) > 45 ? SEAT_SIDE : 0);
                if (!best || score < best.score - EPS) {
                    best = {score: score, point: [x, floorY, z]};
                }
                break;
            }
        }
    });
    return best ? best.point : null;
};

/**
 * The places with each seat whose approach point is not on reached floor given the best one there is
 * (seatApproach(), at the approach's own height), when there is one: a seat named before a table was pulled up, or a
 * chair moved after. Other places, and seats with nowhere better, are returned as they are. The server's copy is
 * composer_walk::settle_seats().
 *
 * @param {Object} result computeWalk()'s result.
 * @param {Array} places The composition's places.
 * @returns {Array} The places (a new array; a changed seat is a new object).
 */
export const settleSeats = (result, places) => (Array.isArray(places) ? places : []).map((place) => {
    if (!place || place.kind !== 'seat' || !Array.isArray(place.approach) || place.approach.length < 3
            || !Array.isArray(place.position) || place.position.length < 3) {
        return place;
    }
    const floorY = num(place.approach[1], NaN);
    if (onReached(result, num(place.approach[0], NaN), floorY, num(place.approach[2], NaN))) {
        return place;
    }
    const approach = seatApproach(result, place.position, num(place.yaw, 0), floorY);
    return approach ? Object.assign({}, place, {approach: approach}) : place;
});

/**
 * Whether every cell whose centre is inside a plan rectangle is a free cell of a layer (false when there is no such
 * cell, or one is outside the grid).
 *
 * @param {Object} result computeWalk()'s result.
 * @param {Object|undefined} layer The layer.
 * @param {{min: number[], max: number[]}} rect
 * @returns {boolean}
 */
const allFree = (result, layer, rect) => {
    if (!layer) {
        return false;
    }
    const [x0, z0] = result.origin;
    const ia = Math.ceil((rect.min[0] - EPS - x0) / CELL - 0.5);
    const ib = Math.floor((rect.max[0] + EPS - x0) / CELL - 0.5);
    const ka = Math.ceil((rect.min[1] - EPS - z0) / CELL - 0.5);
    const kb = Math.floor((rect.max[1] + EPS - z0) / CELL - 0.5);
    if (ia > ib || ka > kb) {
        return false;
    }
    for (let k = ka; k <= kb; k++) {
        for (let i = ia; i <= ib; i++) {
            if (i < 0 || i >= result.cols || k < 0 || k >= result.rows || layer.free[k * result.cols + i] !== 1) {
                return false;
            }
        }
    }
    return true;
};

/**
 * The problems of the composition's stairs, in parts order, each named stairs_<i + 1> by its place among the stairs
 * parts: 'stairbadlevels' (its 'to' is not above its 'level', or a level is missing; nothing else is checked then),
 * 'stairexact' (a total rise of exactly EXACT_RISE), and 'stairlanding' with end 'foot' or 'head' (the rectangle
 * LANDING deep beyond that end, as wide as the walk strip w - 2 * (CLEAR + RAIL_T), is not all free cells of the
 * level there). The server refuses a room with any of them.
 *
 * @param {Object} doc The composition.
 * @param {Object} catalogue The parts catalogue.
 * @param {Object} result computeWalk()'s result for the composition.
 * @returns {Array<{code: string, name: string, end?: string}>}
 */
export const stairProblems = (doc, catalogue, result) => {
    const parts = Array.isArray(doc.parts) ? doc.parts : [];
    const flights = stairsOf(doc, catalogue);
    const layers = Array.isArray(result && result.layers) ? result.layers : [];
    const out = [];
    let ordinal = 0;
    parts.forEach((part) => {
        if (!part || part.type !== 'stairs') {
            return;
        }
        const i = ordinal++;
        const name = 'stairs_' + (i + 1);
        const f = flights.find((g) => g.index === i);
        if (!f) {
            out.push({code: 'stairbadlevels', name});
            return;
        }
        if (Math.abs((f.y1 - f.y0) - EXACT_RISE) < EPS) {
            out.push({code: 'stairexact', name});
        }
        const strip = f.w - 2 * (CLEAR + RAIL_T);
        const ends = [['foot', f.level, -LANDING, 0], ['head', f.to, f.len, f.len + LANDING]];
        ends.forEach(([end, level, a, b]) => {
            const layer = layers.find((l) => l.id === 'level:' + level);
            const ok = strip > EPS && allFree(result, layer, flightRect(f, a, b, -strip / 2, strip / 2));
            if (!ok) {
                out.push({code: 'stairlanding', name, end});
            }
        });
    });
    return out;
};
