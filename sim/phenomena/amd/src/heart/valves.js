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
 * The heart's four valves and their chords, as numbers: leaflets on their ring, open by a share from 0 (shut) to 1.
 *
 * All in millimetres. A leaflet is a sheet of strips from its hinge on the ring to its free edge. Each strip keeps its length
 * while it opens and shuts: only its direction turns, piece by piece. Shut, the edges of neighbouring leaflets lie on one common
 * line, so there is no gap between them. What the drawing simplifies: sideways the sheets widen as they open (in life they
 * unfold).
 *
 * @module     vrroomsim_phenomena/heart/valves
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const RAD = Math.PI / 180;

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => {
    const l = size(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** @var {number} Pieces of a strip from hinge to edge. */
const ROWS = 9;

/**
 * The two valves between atrium and ventricle. Angles go round the ring from the side of the aortic valve (ring.e0) towards
 * ring.e1. `line`: where neighbouring leaflets meet, [how far along ring.e0, along ring.e1] in shares of the ring's radius there.
 * tent: how deep below the ring they meet; meet: over what height; lean: how far an open leaflet leans inwards (degrees at its
 * hinge, at its edge); close: by how much more while the ventricle is still emptied and its thick wall stands close by.
 */
export const INFLOW = {
    mitral: {
        thick: 1.1, tent: 5, meet: [2.4, 1], lean: [38, 10],
        leaves: [
            {id: 'anterior', from: -58, to: 58, strips: 20, path: ['a', 'middle', 'b']},
            {id: 'posterior', from: 58, to: 302, strips: 34, path: ['b', 'middle', 'a']},
        ],
        line: {a: {at: -58, share: 0.8}, b: {at: 58, share: 0.8}, middle: {at: 180, share: 0.44}},
    },
    tricuspid: {
        thick: 0.9, tent: 5, meet: [2.4, 1], lean: [38, 19], close: 15,
        sharp: true,
        leaves: [
            {id: 'anterior', from: 15, to: 163, strips: 26, path: ['as', 'middle', 'ap']},
            {id: 'posterior', from: 163, to: 253, strips: 18, path: ['ap', 'middle', 'ps']},
            {id: 'septal', from: 253, to: 375, strips: 22, path: ['ps', 'middle', 'as']},
        ],
        line: {
            as: {at: 15, share: 0.76}, ap: {at: 163, share: 0.76}, ps: {at: 253, share: 0.76}, middle: {at: 300, share: 0.12},
        },
    },
};

/**
 * The two arterial valves (02-heart-motion.md M59, M62, M64, M65): heights above the ring, in millimetres. The lung trunk leans to
 * the side where its right and left cusp meet (0 degrees) and its wall opens into the branches there: that corner hangs
 * lower than the other two, where the wall still is.
 */
export const OUTFLOW = {
    aortic: {thick: 0.8, post: 17.9, wide: 13.6, edge: 8.9, meet: 3.1, open: 9.2},
    pulmonary: {thick: 0.7, post: 17.5, wide: 14.2, edge: 7, meet: 2.3, open: 12.4, low: {'0': 12}},
};

/**
 * A point on the ring.
 *
 * @param {Object} ring {m, n, e0, e1, points}: middle, direction of the flow, the two directions across, points evenly by angle.
 * @param {number} angle Degrees.
 * @returns {number[]}
 */
export const onRing = (ring, angle) => {
    const count = ring.points.length;
    const at = ((angle % 360 + 360) % 360) / 360 * count;
    const i = Math.floor(at);
    return mix(ring.points[i % count], ring.points[(i + 1) % count], at - i);
};

/**
 * A line of points as equal pieces: their directions, and how long one is.
 *
 * @param {number[][]} line
 * @returns {{turns: number[][], step: number}}
 */
const pieces = (line) => {
    const along = [0];
    for (let i = 1; i < line.length; i++) {
        along.push(along[i - 1] + size(sub(line[i], line[i - 1])));
    }
    const all = along[along.length - 1];
    const even = [];
    for (let k = 0, i = 1; k <= ROWS; k++) {
        const want = all * k / ROWS;
        while (i < line.length - 1 && along[i] < want) {
            i++;
        }
        even.push(mix(line[i - 1], line[i], Math.min(1, (want - along[i - 1]) / (along[i] - along[i - 1] || 1))));
    }
    return {
        turns: even.slice(1).map((p, k) => sub(p, even[k])),
        step: all / ROWS,
    };
};

const bend = (a, b, c, steps) => Array.from({length: steps + 1}, (x, i) => {
    const k = i / steps;
    return mix(mix(a, b, k), mix(b, c, k), k);
});

/**
 * A leaflet as strips.
 *
 * @param {string} id
 * @param {Object[]} strips {hinge, shut: points from the hinge to the edge, open: directions for each piece}
 * @param {number} thick
 * @returns {Object} {id, strips, thick}
 */
const leaflet = (id, strips, thick) => ({id, thick, strips: strips.map(({hinge, shut, open}) => {
    const {turns, step} = pieces(shut);
    return {hinge, turns, step, open, length: step * ROWS};
})});

/**
 * The leaflets of a valve between atrium and ventricle.
 *
 * @param {Object} spec One of INFLOW.
 * @param {Object} ring
 * @param {number} emptied 1 while the ventricle is emptied, 0 when it has filled.
 * @returns {Object[]}
 */
export const inflow = (spec, ring, emptied = 0) => {
    const flat = (p) => add(p, ring.n, -dot(sub(p, ring.m), ring.n));
    const at = {};
    Object.entries(spec.line).forEach(([id, {at: angle, share}]) => {
        at[id] = mix(ring.m, flat(onRing(ring, angle)), share);
    });
    return spec.leaves.map(({id, from, to, strips, path}) => {
        const [a, b, c] = path.map((name) => at[name]);
        // Through the middle point itself, rounded.
        const over = add(b, sub(b, mix(a, c, 0.5)));
        const made = [];
        for (let i = 0; i <= strips; i++) {
            const u = i / strips;
            const hinge = onRing(ring, from + (to - from) * u);
            const s = 1 - Math.abs(2 * u - 1);
            let line;
            if (spec.sharp) {
                // Three leaflets: along one meeting line to the middle, and out along the next.
                line = u < 0.5 ? mix(a, b, u * 2) : mix(b, c, u * 2 - 1);
            } else {
                line = mix(mix(a, over, u), mix(over, c, u), u);
            }
            const tent = spec.tent * (0.45 + 0.55 * Math.sqrt(s));
            const meet = spec.meet[1] + (spec.meet[0] - spec.meet[1]) * Math.sqrt(s);
            const touch = add(line, ring.n, tent);
            const inward = unit(sub(flat(line), flat(hinge)));
            const shut = bend(hinge, add(mix(hinge, touch, 0.55), ring.n, 0.6), touch, 12).concat([add(touch, ring.n, meet)]);
            const open = Array.from({length: ROWS}, (x, k) => {
                const lean = (spec.lean[0] + (spec.lean[1] - spec.lean[0]) * Math.min(1, k / (ROWS - 1) * 1.4)
                    + (spec.close || 0) * emptied) * RAD;
                return add([ring.n[0] * Math.cos(lean), ring.n[1] * Math.cos(lean), ring.n[2] * Math.cos(lean)], inward,
                    Math.sin(lean));
            });
            made.push({hinge, shut, open});
        }
        return leaflet(id, made, spec.thick);
    });
};

/**
 * The three cusps of an arterial valve. Their hinges are three arches that stand on the ring; shut, the cusps meet on the
 * three planes between them.
 *
 * @param {Object} spec One of OUTFLOW.
 * @param {Object} ring n: with the flow, up the artery. cusps: {id: angle of its middle in degrees}
 * @returns {Object[]}
 */
export const outflow = (spec, ring) => {
    const foot = ring.points.reduce((sum, p) => sum + size(sub(p, ring.m)), 0) / ring.points.length;
    // The artery above its ring, where it is known: its middle line bends, and the cusps hang on its own inner wall.
    const tall = (h) => {
        const y = Math.max(0, Math.min(ring.wall.line.length - 1.001, h / ring.wall.step));
        return [Math.floor(y), y - Math.floor(y), y * ring.wall.step];
    };
    const level = (h) => {
        const {m, n, e0, e1} = ring;
        if (!ring.wall) {
            return {c: add(m, n, h), e0, e1, n};
        }
        const [j, k, up] = tall(h);
        const [x, y] = mix(ring.wall.line[j], ring.wall.line[j + 1], k);
        return {c: add(add(add(m, e0, x), e1, y), n, up), e0, e1, n};
    };
    const place = (r, angle, h) => {
        const {c, e0, e1} = level(h);
        return add(add(c, e0, r * Math.cos(angle * RAD)), e1, r * Math.sin(angle * RAD));
    };
    const wallAt = (angle, h) => {
        if (!ring.wall) {
            return spec.wide;
        }
        const [j, k] = tall(h);
        const count = ring.wall.wide[0].length;
        const a = ((angle % 360 + 360) % 360) / 360 * count;
        const i = Math.floor(a);
        const row = (l) => l[i % count] + (l[(i + 1) % count] - l[i % count]) * (a - i);
        return row(ring.wall.wide[j]) * (1 - k) + row(ring.wall.wide[j + 1]) * k - 0.3;
    };
    const STRIPS = 20;
    return Object.entries(ring.cusps).map(([id, middle]) => {
        const made = [];
        for (let i = 0; i <= STRIPS; i++) {
            const u = 2 * i / STRIPS - 1;
            const side = Math.abs(u);
            const plane = middle + 60 * Math.sign(u || 1);
            const post = (spec.low && spec.low[(plane + 360) % 360]) || spec.post;
            const up = post * Math.pow(side, 2.2);
            const wall = ring.wall ? wallAt(middle + 60 * u, up)
                : foot + (spec.wide - foot) * Math.min(1, up / spec.post * 1.2) + 1.2 * Math.sin(Math.PI * side);
            const hinge = place(wall, middle + 60 * u, up);
            // The free edge: from the top of the arch down to the middle.
            const out = wallAt(plane, post) * Math.pow(side, 1.15);
            const edge = place(out, plane, spec.edge + (post - spec.edge) * Math.pow(side, 1.3));
            const meet = spec.meet * (1 - Math.pow(side, 3)) * (1 + 0.5 * Math.sin(Math.PI * side));
            const touch = add(edge, level(spec.edge).n, -meet);
            const belly = add(mix(hinge, touch, 0.5), ring.n, -1.6 * (1 - side));
            const shut = bend(hinge, belly, touch, 12).concat([edge]);
            const upward = place(spec.open, middle + 60 * u, up + spec.edge + spec.meet);
            const lean = unit(sub(upward, hinge));
            const open = Array.from({length: ROWS}, (x, k) => unit(mix(lean, level(up + spec.edge).n, k / (ROWS - 1) * 0.6)));
            made.push({hinge, shut, open});
        }
        return leaflet(id, made, spec.thick);
    });
};

/**
 * The points of a leaflet's sheet, open by a share.
 *
 * @param {Object} leaf
 * @param {number} share 0 shut, 1 open.
 * @returns {number[][][]} Strip by strip, from hinge to edge.
 */
export const sheet = (leaf, share) => leaf.strips.map(({hinge, turns, step, open}) => {
    const line = [hinge];
    for (let k = 0; k < ROWS; k++) {
        const turn = unit(mix(unit(turns[k]), open[k], share));
        // Shut, a corner between two pieces may cut across: there the piece keeps the length it has.
        const long = size(turns[k]) + (step - size(turns[k])) * share;
        line.push(add(line[k], turn, long));
    }
    return line;
});

/**
 * How many points body() writes for a leaflet with so many strips.
 *
 * @param {number} strips
 * @returns {number}
 */
export const bodySize = (strips) => strips * (ROWS + 1) * 2;

/**
 * A sheet with its thickness: a closed body.
 *
 * @param {number[][][]} points From sheet().
 * @param {number} thick
 * @param {Float32Array} to Where the points go, from `first` on (counted in points).
 * @param {number} first
 */
export const body = (points, thick, to, first) => {
    const across = points.length;
    const down = ROWS + 1;
    const half = across * down;
    for (let i = 0; i < across; i++) {
        for (let k = 0; k < down; k++) {
            const wide = sub(points[Math.min(across - 1, i + 1)][k], points[Math.max(0, i - 1)][k]);
            const long = sub(points[i][Math.min(ROWS, k + 1)], points[i][Math.max(0, k - 1)]);
            const n = unit(cross(wide, long));
            // Thinner towards the free edge, as leaflets are drawn in the anatomy books; the thickness given is the hinge's.
            const t = thick / 2 * (1 - 0.35 * k / ROWS);
            const a = (first + i * down + k) * 3;
            const b = a + half * 3;
            for (let m = 0; m < 3; m++) {
                to[a + m] = points[i][k][m] + n[m] * t;
                to[b + m] = points[i][k][m] - n[m] * t;
            }
        }
    }
};

/**
 * The corners that go with body().
 *
 * @param {number} strips
 * @param {number} first
 * @returns {number[]}
 */
export const bodyCorners = (strips, first) => {
    const down = ROWS + 1;
    const half = strips * down;
    const at = (i, k, back) => first + i * down + k + (back ? half : 0);
    const corners = [];
    const face = (a, b, c, d) => corners.push(a, b, c, a, c, d);
    for (let i = 0; i < strips - 1; i++) {
        for (let k = 0; k < ROWS; k++) {
            face(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1));
            face(at(i, k, 1), at(i, k + 1, 1), at(i + 1, k + 1, 1), at(i + 1, k, 1));
        }
        face(at(i, 0), at(i, 0, 1), at(i + 1, 0, 1), at(i + 1, 0));
        face(at(i, ROWS), at(i + 1, ROWS), at(i + 1, ROWS, 1), at(i, ROWS, 1));
    }
    for (let k = 0; k < ROWS; k++) {
        face(at(0, k), at(0, k + 1), at(0, k + 1, 1), at(0, k, 1));
        face(at(strips - 1, k), at(strips - 1, k, 1), at(strips - 1, k + 1, 1), at(strips - 1, k + 1));
    }
    return corners;
};

/**
 * The chords: from the tip of a papillary muscle to a leaflet's edge (row: ROWS) or its underside.
 * [papillary muscle, which of its heads, leaflet, share of the way along the leaflet, share of the way down the strip, half its
 * thickness]
 *
 * Ten from each muscle of the mitral valve (measured: 11.7 and 9.6 on average) and 5, 3 and 2 for the tricuspid valve (4.7, 2.7 and
 * 1.8); how they spread over the leaflets is chosen.
 */
export const CHORDS = {
    mitral: [
        ['al', 0, 'anterior', 0.06, 1, 0.35], ['al', 0, 'anterior', 0.15, 1, 0.35], ['al', 0, 'anterior', 0.24, 1, 0.35],
        ['al', 0, 'anterior', 0.33, 0.62, 0.7], ['al', 0, 'anterior', 0.42, 1, 0.35],
        ['al', 0, 'posterior', 0.95, 1, 0.35], ['al', 0, 'posterior', 0.86, 1, 0.35], ['al', 0, 'posterior', 0.77, 1, 0.35],
        ['al', 0, 'posterior', 0.68, 0.7, 0.45], ['al', 0, 'posterior', 0.58, 1, 0.35],
        ['pm', 0, 'anterior', 0.94, 1, 0.35], ['pm', 0, 'anterior', 0.85, 1, 0.35], ['pm', 1, 'anterior', 0.76, 1, 0.35],
        ['pm', 0, 'anterior', 0.67, 0.62, 0.7], ['pm', 1, 'anterior', 0.58, 1, 0.35],
        ['pm', 0, 'posterior', 0.05, 1, 0.35], ['pm', 1, 'posterior', 0.14, 1, 0.35], ['pm', 1, 'posterior', 0.24, 1, 0.35],
        ['pm', 1, 'posterior', 0.35, 0.7, 0.45], ['pm', 1, 'posterior', 0.46, 1, 0.35],
    ],
    tricuspid: [
        ['ra', 0, 'anterior', 0.45, 1, 0.35], ['ra', 0, 'anterior', 0.6, 1, 0.35], ['ra', 0, 'anterior', 0.75, 1, 0.35],
        ['ra', 0, 'anterior', 0.9, 1, 0.35], ['ra', 0, 'posterior', 0.15, 1, 0.35],
        ['rp', 0, 'posterior', 0.5, 1, 0.35], ['rp', 0, 'posterior', 0.8, 1, 0.35], ['rp', 0, 'septal', 0.15, 1, 0.35],
        ['rs', 0, 'septal', 0.92, 1, 0.35], ['rs', 0, 'anterior', 0.12, 1, 0.35],
        // The septal leaflet's own go straight to the septum.
        ['rw', 0, 'septal', 0.35, 1, 0.35], ['rw', 1, 'septal', 0.55, 1, 0.35], ['rw', 2, 'septal', 0.75, 1, 0.35],
    ],
};

/** @var {number} Pieces of a drawn chord, and corners round it. */
export const CHORD = {steps: 8, round: 5};

/**
 * Where a chord ends on a sheet; each main chord splits into two ends.
 *
 * @param {number[][][]} points From sheet().
 * @param {number} along
 * @param {number} down
 * @returns {number[][]}
 */
export const chordEnds = (points, along, down) => [-0.028, 0.028].map((aside) => {
    const x = Math.max(0, Math.min(1, along + aside)) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(x));
    const y = down * ROWS;
    const k = Math.min(ROWS - 1, Math.floor(y));
    return mix(mix(points[i][k], points[i][k + 1], y - k), mix(points[i + 1][k], points[i + 1][k + 1], y - k), x - i);
});

/**
 * The line of a chord of a given length between two points: straight when it is tight, bowed aside by what is over.
 *
 * @param {number[]} from
 * @param {number[]} to
 * @param {number} long
 * @param {number[]} aside Which way it bows.
 * @returns {number[][]}
 */
export const chordLine = (from, to, long, aside) => {
    const straight = size(sub(to, from));
    const dir = unit(sub(to, from));
    const bow = unit(add(aside, dir, -dot(aside, dir)));
    // A flat bow of height h is longer by 8/3 h^2 / d; the drawn one is measured and mended once.
    let high = Math.sqrt(Math.max(0, long - straight) * straight * 0.375);
    const line = (h) => Array.from({length: CHORD.steps + 1}, (x, i) => {
        const k = i / CHORD.steps;
        return add(mix(from, to, k), bow, h * 4 * k * (1 - k));
    });
    const length = (points) => points.slice(1).reduce((sum, p, i) => sum + size(sub(p, points[i])), 0);
    for (let i = 0; i < 3 && high > 0.01; i++) {
        high *= Math.sqrt(Math.max(0, long - straight) / Math.max(1e-6, length(line(high)) - straight));
    }
    return line(high);
};

/**
 * A round, closed rod along a line.
 *
 * @param {number[][]} line
 * @param {number} r
 * @param {Float32Array} to
 * @param {number} first
 */
export const rod = (line, r, to, first) => {
    const dir = unit(sub(line[line.length - 1], line[0]));
    const a = unit(cross(dir, Math.abs(dir[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]));
    const b = cross(dir, a);
    line.forEach((p, i) => {
        for (let k = 0; k < CHORD.round; k++) {
            const turn = k / CHORD.round * 2 * Math.PI;
            const q = add(add(p, a, r * Math.cos(turn)), b, r * Math.sin(turn));
            to.set(q, (first + i * CHORD.round + k) * 3);
        }
    });
};

/**
 * The corners that go with rod().
 *
 * @param {number} first
 * @returns {number[]}
 */
export const rodCorners = (first) => {
    const corners = [];
    const n = CHORD.round;
    for (let i = 0; i < CHORD.steps; i++) {
        for (let k = 0; k < n; k++) {
            const a = first + i * n + k;
            const b = first + i * n + (k + 1) % n;
            corners.push(a, b, b + n, a, b + n, a + n);
        }
    }
    const last = first + CHORD.steps * n;
    for (let k = 1; k < n - 1; k++) {
        corners.push(first, first + k + 1, first + k, last, last + k, last + k + 1);
    }
    return corners;
};
