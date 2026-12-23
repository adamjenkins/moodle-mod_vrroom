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
 * Birds made by script for the live rooms: a parrot, small songbirds and a hen, in the style of the
 * cat (live/creature-lazy.js) and with the same interface.
 *
 * - createCreature(THREE, {kind: 'parrot'|'songbird'|'hen', coat, seed, shadow, cull}) returns
 *   {group, setPose(pose), setState(name, options), setStill(on), update(now, force), setCoat(coat),
 *   move(name), status(), dispose()}. The origin is under the feet, on the floor or on a perch; it
 *   faces -Z.
 * - setPose({position, yaw, perch}): as the cat's; perch: true says that it stands on a perch: the
 *   parrot then sits upright with its tail hanging and its toes round the perch, a songbird grips.
 * - setState(name, options), names in STATES: stand, move/walk/trot/run (the steps follow the measured
 *   speed: a hen strides and holds its head still in the room between two thrusts, a songbird hops, a
 *   parrot waddles), stop, sit and lie (settled, fluffed), look ({target}, {posture: 'sit'}), preen
 *   and groom, peck (a parrot nibbles its foot), talk ({seconds} ends it by itself, {posture: 'sit'}),
 *   stretch (a wing and a leg), jump and fly: {target: [x, y, z]} flies there and lands, ignoring
 *   setPose() on the way, then onend(); fly without a target flaps where setPose() puts it.
 *   An unknown name is a stand (and gives false).
 * - setStill(true), for a visitor who wants less motion: shown only where it rests, at once, turning
 *   its head at most.
 *
 * Built as one mesh with vertex colours (one draw call; the soft shadow is a second), written on the
 * CPU from the pose, only when it was drawn since the last update. The trunk is rigid, a row of rings;
 * the neck runs from it to wherever the head is. A wing is a sheet of feathers with two known shapes:
 * folded, where every point lies on the trunk's own surface a little way out, and open; in between it
 * blends, so a folded wing can't stick into the body. A kind is a table of sizes and poses (SPECS).
 *
 * @module     vrroomruntime_builtin/live/bird-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The kinds of bird that can be made. */
export const KINDS = Object.freeze(['parrot', 'songbird', 'hen']);

/** Each kind's coats, in the order a picker should show them. */
export const COATS = Object.freeze({
    parrot: Object.freeze(['scarlet', 'bluegold', 'green', 'grey', 'white']),
    songbird: Object.freeze(['sparrow', 'robin', 'bluetit', 'canary']),
    hen: Object.freeze(['brown', 'white', 'black', 'speckled']),
});

/** What a bird can be told to do: the cat's states in the cat's order, then the birds' own. */
export const STATES = Object.freeze(['stand', 'move', 'walk', 'trot', 'run', 'stop', 'sit', 'lie', 'groom', 'look',
    'stretch', 'jump', 'preen', 'peck', 'talk', 'fly']);

/** States on the way from one place to another: not shown to whoever wants less motion. */
const MOVING = ['move', 'walk', 'trot', 'run', 'stop', 'jump', 'fly'];

/** What is shown of a restless state to whoever wants less motion. */
const CALM = Object.freeze({groom: 'stand', preen: 'stand', peck: 'stand', talk: 'stand', stretch: 'stand'});

/** Slower than this (m/s) a bird counts as being where it rests. */
const RESTING = 0.02;

/** Blend time into each state (s). */
const BLEND = Object.freeze({sit: 0.5, lie: 0.5, groom: 0.35, preen: 0.35, look: 0.2, stretch: 0.35, jump: 0.1, fly: 0.12});

/** A full turn (radians). */
const TAU = Math.PI * 2;

/** Every number a pose sets (metres in the group's frame, radians; see SPECS). */
const KEYS = ['bx', 'bh', 'bz', 'pitch', 'byaw', 'roll', 'hx', 'hy', 'hz', 'headyaw', 'headpitch', 'headroll', 'beak',
    'blink', 'fluff', 'tail', 'fan', 'wl', 'wr', 'flap', 'hand', 'lfx', 'lfy', 'lfz', 'lfa', 'rfx', 'rfy', 'rfz', 'rfa', 'grip'];

/**
 * A pose from the numbers that aren't nought.
 *
 * bx, bh, bz: the trunk's middle; pitch (nose up), byaw, roll: how the trunk lies; hx, hy, hz: the
 * middle of the head, with its own turn; beak, blink, fluff, fan (the tail's), grip: 0 to 1; tail: up
 * from the line of the trunk; wl, wr: how far each wing is open; flap: the wings' angle up; hand: the
 * outer wing's bend up; per foot its place on the floor and how far it tips toes down (a).
 *
 * @param {Object} over The numbers.
 * @returns {Object} Pose.
 */
const pose = (over) => {
    const out = {};
    KEYS.forEach((k) => {
        out[k] = over[k] || 0;
    });
    return out;
};

/**
 * The tables of the kinds. trunk: rings from the tail to the breast [z, half width, half height, middle
 * up] in the trunk's frame; neck: rings, and the size at the head [w, h]; head: half sizes and segments;
 * eye: place and size in head half sizes; leg: hip, bones, radii, the toes' angles from straight ahead;
 * wing: shoulder, half span, chord, feathers (arm, hand), where it lies when folded (z of the bend, of
 * the inner and the outer feather's tips); tail: length, width, feathers, how the lengths fall off,
 * upright (a hen's two leaning sheets); gait: ground share, step (m) at its speed (m/s) and its growth,
 * lift, hop; flight: speed (m/s), beats a second, stroke, height of the arc, pitch, wing's mean angle.
 */
const SPECS = Object.freeze({
    parrot: {
        trunk: [[0.108, 0.013, 0.011, 0], [0.095, 0.024, 0.021, 0], [0.07, 0.037, 0.035, 0], [0.04, 0.046, 0.046, -0.001],
            [0.005, 0.052, 0.054, -0.002], [-0.03, 0.053, 0.056, -0.002], [-0.06, 0.049, 0.051, 0]],
        around: 16, neck: {rings: 7, size: [0.031, 0.033]}, head: {half: [0.031, 0.034, 0.037], seg: [14, 9]},
        eye: {at: [0.86, 0.2, -0.36], size: 0.19, seg: [7, 5]},
        leg: {hip: [0.027, -0.024, 0.0], upper: 0.052, lower: 0.034, ankle: 0.008, rings: 5, around: 7,
            radii: [0.022, 0.012, 0.0062, 0.0058], toes: [-0.3, 0.3, 2.75, -2.75], toe: [0.034, 0.0052]},
        wing: {at: [0.036, 0.028, -0.05], span: 0.37, chord: 0.13, arm: 6, hand: 7, bend: -0.062, tips: [0.075, 0.15]},
        tail: {length: 0.21, width: 0.024, count: 9, fall: 0.5, spread: 0.8},
        stand: pose({bh: 0.108, pitch: 0.62, hy: 0.218, hz: -0.082, headpitch: -0.08, tail: 0.48,
            lfx: -0.027, lfz: -0.004, rfx: 0.027, rfz: -0.004}),
        perch: pose({bh: 0.115, bz: 0.004, pitch: 1.06, hy: 0.244, hz: -0.05, headpitch: -0.1, tail: -0.08, grip: 1,
            lfx: -0.025, rfx: 0.025}),
        settle: {bh: -0.02, hy: -0.034, hz: 0.006, tail: 0.06, fluff: 1},
        gait: {duty: 0.62, stride: 0.06, speed: 0.2, grow: 0.1, lift: 0.018, hop: 0, run: 0.9, wings: 0.25},
        flight: {speed: 2.6, beats: 5, stroke: 0.8, arc: 0.16, pitch: 0.16, mean: 0.16, tail: 0, head: [0, 0.02, -0.142]},
        preen: {breast: [0.018, -0.056, -0.012], wing: [0.05, -0.05, 0.03]},
    },
    songbird: {
        trunk: [[0.036, 0.0045, 0.004, 0.001], [0.028, 0.011, 0.0105, 0.001], [0.014, 0.017, 0.0175, 0],
            [-0.002, 0.0195, 0.0205, -0.0005], [-0.018, 0.0175, 0.0185, 0]],
        around: 9, neck: {rings: 4, size: [0.0125, 0.013]}, head: {half: [0.0135, 0.0138, 0.015], seg: [9, 6]},
        eye: {at: [0.82, 0.16, -0.44], size: 0.165, seg: [5, 4]},
        leg: {hip: [0.0085, -0.009, 0.003], upper: 0.021, lower: 0.021, ankle: 0.0022, rings: 3, around: 4,
            radii: [0.0068, 0.0014, 0.0013], toes: [-0.45, 0, 0.45, 3.14], toe: [0.012, 0.0013]},
        wing: {at: [0.012, 0.01, -0.016], span: 0.105, chord: 0.045, arm: 4, hand: 4, bend: -0.021, tips: [0.026, 0.046]},
        tail: {length: 0.05, width: 0.0095, count: 5, fall: 0.06, spread: 0.7},
        stand: pose({bh: 0.0425, pitch: 0.5, hy: 0.0735, hz: -0.0255, tail: 0.1,
            lfx: -0.0095, lfz: -0.002, rfx: 0.0095, rfz: -0.002}),
        perch: pose({bh: 0.042, pitch: 0.68, hy: 0.0745, hz: -0.0215, tail: 0.0, grip: 1, lfx: -0.009, rfx: 0.009}),
        settle: {bh: -0.012, hy: -0.016, hz: 0.002, tail: 0.12, fluff: 1},
        gait: {duty: 0.4, stride: 0.036, speed: 0.4, grow: 0.03, lift: 0.004, hop: 0.022, run: 1.2, wings: 0},
        flight: {speed: 3.2, beats: 11, stroke: 0.95, arc: 0.14, pitch: 0.2, mean: 0.15, tail: 0, head: [0, 0.007, -0.0405]},
        preen: {breast: [0.007, -0.019, -0.002], wing: [0.016, -0.012, 0.01]},
    },
    hen: {
        trunk: [[0.142, 0.016, 0.02, 0.058], [0.124, 0.036, 0.042, 0.046], [0.092, 0.06, 0.066, 0.026], [0.05, 0.076, 0.083, 0.008],
            [0.0, 0.083, 0.092, 0], [-0.05, 0.08, 0.088, 0.002], [-0.088, 0.066, 0.074, 0.014]],
        around: 16, neck: {rings: 8, size: [0.021, 0.022]}, head: {half: [0.0205, 0.0225, 0.0275], seg: [10, 7]},
        eye: {at: [0.86, 0.18, -0.3], size: 0.2, seg: [6, 5]},
        leg: {hip: [0.038, -0.036, 0.008], upper: 0.085, lower: 0.082, ankle: 0.01, rings: 5, around: 7,
            radii: [0.031, 0.017, 0.0075, 0.007], toes: [-0.5, 0, 0.5, 3.14], toe: [0.05, 0.0058]},
        wing: {at: [0.055, 0.045, -0.06], span: 0.33, chord: 0.155, arm: 6, hand: 6, bend: -0.078, tips: [0.085, 0.13]},
        tail: {length: 0.135, width: 0.045, count: 12, fall: 0.25, spread: 0.9, upright: true},
        stand: pose({bh: 0.205, pitch: 0.12, hy: 0.35, hz: -0.135, headpitch: -0.05, tail: 0.95,
            lfx: -0.042, lfz: -0.004, rfx: 0.042, rfz: -0.004}),
        perch: pose({bh: 0.19, pitch: 0.2, hy: 0.335, hz: -0.12, tail: 0.75, grip: 1, lfx: -0.04, rfx: 0.04}),
        settle: {bh: -0.108, hy: -0.135, hz: 0.025, fluff: 0.7},
        gait: {duty: 0.64, stride: 0.15, speed: 0.5, grow: 0.09, lift: 0.045, hop: 0, run: 1.3, wings: 0.22, bob: true},
        flight: {speed: 2.2, beats: 6.5, stroke: 0.9, arc: 0.1, pitch: 0.3, mean: 0.25, tail: 0.4, head: [0, 0.07, -0.205]},
        preen: {breast: [0.03, -0.12, -0.035], wing: [0.085, -0.115, 0.055]},
    },
});

/**
 * The coats. back, belly (and breast when it differs), crown, cheek (the face patch or the side of the
 * head), arm (the wing's shoulder), covert (its middle row), flight (its long feathers) and their tip,
 * tail and its tip, beak above and below, leg, iris; mark: where the head's pattern goes.
 */
const PALETTES = Object.freeze({
    scarlet: {back: '#c4242b', belly: '#cf2d30', crown: '#cc2a2e', cheek: '#f3ece2', arm: '#c4242b', covert: '#eab52c',
        flight: '#2459ae', tip: '#1c3f86', tail: '#bd2329', tailtip: '#2c62b5', beak: '#eadfca', low: '#2a2728', leg: '#4b4648',
        iris: '#eadf9a', mark: 'face'},
    bluegold: {back: '#1f78bd', belly: '#efb52a', crown: '#3f9a63', cheek: '#f4f0e6', arm: '#1f78bd', covert: '#2f8fd0',
        flight: '#1a5fa8', tip: '#17427f', tail: '#1c69b2', tailtip: '#174b8d', beak: '#26242a', low: '#26242a', leg: '#48454a',
        iris: '#e8e2b4', mark: 'face'},
    green: {back: '#3c9440', belly: '#6fb84a', crown: '#e2bd35', cheek: '#4da447', arm: '#cf3b30', covert: '#3f9a43',
        flight: '#2c7a3c', tip: '#28509b', tail: '#3b9040', tailtip: '#b4c544', beak: '#d9cba9', low: '#8a7f6c', leg: '#8b8278',
        iris: '#dd8a33', mark: 'cap'},
    grey: {back: '#8b9098', belly: '#b2b6bc', crown: '#a3a8af', cheek: '#eceae5', arm: '#8b9098', covert: '#7e838b',
        flight: '#5d626a', tip: '#464a52', tail: '#c8292f', tailtip: '#b5232a', beak: '#26262a', low: '#26262a', leg: '#5c5d63',
        iris: '#efe3a0', mark: 'face'},
    white: {back: '#f1eee6', belly: '#f8f5ee', crown: '#f1d054', cheek: '#f6ebd2', arm: '#f1eee6', covert: '#ebe7dd',
        flight: '#e2ddd1', tip: '#d3ccba', tail: '#ece8dd', tailtip: '#e4d9a8', beak: '#4a4a50', low: '#4a4a50', leg: '#6d6a6b',
        iris: '#3a2c26', mark: 'cap'},
    sparrow: {back: '#8a6443', belly: '#cfc3b2', crown: '#77675c', cheek: '#dcd3c5', arm: '#94603a', covert: '#c9a27a',
        flight: '#5d4633', tip: '#4a382a', tail: '#5f4a38', tailtip: '#4d3c2e', beak: '#4b423c', low: '#5f554d', leg: '#a77f66',
        iris: '#17130f', bib: '#2e2723', mark: 'bib'},
    robin: {back: '#7d6b4f', belly: '#e9e2d3', breast: '#dd6a2b', crown: '#7d6b4f', cheek: '#dd6a2b', arm: '#7a684d',
        covert: '#86735a', flight: '#64553f', tip: '#544733', tail: '#6b5a43', tailtip: '#5b4c38', beak: '#3a322b', low: '#51463c',
        leg: '#94674d', iris: '#17130f', mark: 'breast'},
    bluetit: {back: '#7f9a5b', belly: '#f0d24b', crown: '#3f86c8', cheek: '#f5f3ec', arm: '#4a8fcb', covert: '#dfe8ea',
        flight: '#3d74ad', tip: '#315d8d', tail: '#4584bd', tailtip: '#38699a', beak: '#33353b', low: '#33353b', leg: '#5e6b7c',
        iris: '#17130f', bib: '#26304a', mark: 'mask'},
    canary: {back: '#e6c033', belly: '#f7de63', crown: '#f0cd3f', cheek: '#f3d348', arm: '#e3bb2f', covert: '#edca45',
        flight: '#c79f2b', tip: '#ae8a2a', tail: '#d2aa2d', tailtip: '#bb952a', beak: '#e2ab8a', low: '#e2ab8a', leg: '#d49c80',
        iris: '#17130f', mark: 'none'},
    brown: {back: '#9c5325', belly: '#c07c40', crown: '#b9692f', cheek: '#c8463a', arm: '#97501f', covert: '#8a4720',
        flight: '#74391a', tip: '#5b2d17', tail: '#4e2a1a', tailtip: '#33201a', beak: '#d8ac62', low: '#c79a55', leg: '#dba53f',
        iris: '#d9812a', mark: 'hen'},
    whitehen: {back: '#f0ece1', belly: '#f8f5ed', crown: '#f5f1e7', cheek: '#d23f38', arm: '#efeadf', covert: '#e6e0d2',
        flight: '#ddd6c6', tip: '#cfc7b4', tail: '#eae5d9', tailtip: '#d8d0bf', beak: '#e0b663', low: '#d2a659', leg: '#e3b04a',
        iris: '#d9812a', mark: 'hen'},
    black: {back: '#2a2b30', belly: '#35363b', crown: '#303137', cheek: '#c93a34', arm: '#2b2d34', covert: '#263c3b',
        flight: '#222329', tip: '#19191d', tail: '#1f3334', tailtip: '#18191d', beak: '#57504a', low: '#57504a', leg: '#5a5a5e',
        iris: '#d9812a', mark: 'hen'},
    speckled: {back: '#4c4d53', belly: '#6d6e72', crown: '#77787a', cheek: '#d03f37', arm: '#56575d', covert: '#5b5c62',
        flight: '#4b4c52', tip: '#5a5b60', tail: '#45464c', tailtip: '#54555a', beak: '#dbb165', low: '#caa05a', leg: '#dfab45',
        iris: '#d9812a', speckle: '#eceae4', mark: 'hen'},
});

/**
 * A number kept between two others.
 *
 * @param {number} v The number.
 * @param {number} lo Lowest.
 * @param {number} hi Highest.
 * @returns {number}
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Ease in and out between 0 and 1.
 *
 * @param {number} t Number.
 * @returns {number}
 */
const smooth = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
};

/**
 * Between two numbers.
 *
 * @param {number} a At 0.
 * @param {number} b At 1.
 * @param {number} t Where.
 * @returns {number}
 */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * A number from 0 to 1 that looks random and is always the same for the same n.
 *
 * @param {number} n Number.
 * @returns {number}
 */
const hash = (n) => {
    const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * A random number generator from a seed (Park and Miller's minimal standard).
 *
 * @param {string} seed Text.
 * @returns {Function} () → [0, 1)
 */
const random = (seed) => {
    let a = 1;
    for (let i = 0; i < seed.length; i++) {
        a = (a * 31 + seed.charCodeAt(i)) % 2147483646;
    }
    a++;
    return () => {
        a = (a * 16807) % 2147483647;
        return (a - 1) / 2147483646;
    };
};

/**
 * A pose between two.
 *
 * @param {Object} a Pose.
 * @param {Object} b Pose.
 * @param {number} t 0 gives a, 1 gives b.
 * @returns {Object} Pose.
 */
const mixPose = (a, b, t) => {
    const out = {};
    KEYS.forEach((k) => {
        out[k] = a[k] + (b[k] - a[k]) * t;
    });
    return out;
};

/**
 * The trunk's section at a place along it, never thinner than a share of its widest (for what lies on
 * it and runs on past its end).
 *
 * @param {Array} rows SPECS trunk.
 * @param {number} z Place.
 * @returns {number[]} [half width, half height, middle up]
 */
const section = (rows, z) => {
    let out = rows[0].slice(1);
    if (z <= rows[rows.length - 1][0]) {
        out = rows[rows.length - 1].slice(1);
    }
    for (let i = 1; i < rows.length; i++) {
        const [z0, ...a] = rows[i - 1];
        const [z1, ...b] = rows[i];
        if (z <= z0 && z > z1) {
            out = a.map((v, k) => lerp(v, b[k], (z0 - z) / (z0 - z1)));
        }
    }
    const wide = Math.max(...rows.map((r) => r[1]));
    return [Math.max(out[0], wide * 0.36), Math.max(out[1], wide * 0.36), out[2]];
};

/**
 * A closed tapering tube as triangles, for a beak.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number[][]} rows [y, z, half width, half height] from its root to its tip.
 * @param {number} around Faces round it.
 * @returns {Object} THREE.BufferGeometry
 */
const hornGeometry = (THREE, rows, around) => {
    const pos = [];
    const at = rows.map(([y, z, w, h], i) => {
        const [y0, z0] = rows[Math.max(0, i - 1)];
        const [y1, z1] = rows[Math.min(rows.length - 1, i + 1)];
        const l = Math.hypot(y1 - y0, z1 - z0) || 1;
        // Across the way it goes, in the middle plane: up at the root.
        const up = [-(z1 - z0) / l, (y1 - y0) / l];
        return Array.from({length: around}, (_, k) => {
            const a = (k / around) * TAU;
            return [Math.cos(a) * w, y + Math.sin(a) * h * up[0], z + Math.sin(a) * h * up[1]];
        });
    });
    for (let i = 1; i < at.length; i++) {
        for (let k = 0; k < around; k++) {
            const n = (k + 1) % around;
            pos.push(at[i - 1][k], at[i][n], at[i - 1][n], at[i - 1][k], at[i][k], at[i][n]);
        }
    }
    const end = rows[rows.length - 1];
    for (let k = 0; k < around; k++) {
        pos.push(at[at.length - 1][k], [0, end[0], end[1]], at[at.length - 1][(k + 1) % around]);
    }
    const flat = new THREE.BufferGeometry();
    flat.setAttribute('position', new THREE.Float32BufferAttribute(pos.flat(), 3));
    smoothNormals(THREE, flat);
    return flat;
};

/**
 * Give loose triangles normals shared by the corners that lie in the same place.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} flat THREE.BufferGeometry without an index.
 */
const smoothNormals = (THREE, flat) => {
    flat.computeVertexNormals();
    const p = flat.attributes.position;
    const n = flat.attributes.normal;
    const sums = new Map();
    const keys = [];
    for (let i = 0; i < p.count; i++) {
        const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e5)).join();
        const s = sums.get(key) || new THREE.Vector3();
        s.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)));
        sums.set(key, s);
        keys.push(key);
    }
    keys.forEach((key, i) => {
        const v = sums.get(key).clone().normalize();
        n.setXYZ(i, v.x, v.y, v.z);
    });
};

/**
 * A hen's comb: a toothed ridge along the middle of the head, thick below and sharp above.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Object} THREE.BufferGeometry in head half sizes.
 */
const combGeometry = (THREE) => {
    const low = [[-1.0, 0.4], [-0.5, 0.78], [0.0, 0.92], [0.5, 0.74], [1.0, 0.3]];
    const high = [[-1.35, 1.05], [-0.72, 1.62], [0.02, 1.85], [0.72, 1.6], [1.12, 0.95]];
    const pos = [];
    [-1, 1].forEach((side) => {
        const x = side * 0.2;
        const tri = (a, b, c) => (side > 0 ? pos.push(a, b, c) : pos.push(a, c, b));
        for (let i = 0; i < low.length - 1; i++) {
            const a = [x, low[i][1], -low[i][0]];
            const b = [x, low[i + 1][1], -low[i + 1][0]];
            const dip = [0, 0.25 * (low[i][1] + low[i + 1][1]) + 0.25 * (high[i][1] + high[i + 1][1]) + 0.12,
                -(low[i][0] + low[i + 1][0] + high[i][0] + high[i + 1][0]) / 4];
            tri(a, b, dip);
            tri(a, dip, [0, high[i][1], -high[i][0]]);
            tri(b, [0, high[i + 1][1], -high[i + 1][0]], dip);
        }
    });
    const flat = new THREE.BufferGeometry();
    flat.setAttribute('position', new THREE.Float32BufferAttribute(pos.flat(), 3));
    flat.computeVertexNormals();
    return flat;
};

// ---- Colours. ----
/**
 * The colour of a corner of the trunk or the neck.
 *
 * @param {Object} c Colours (THREE.Color each) with mark.
 * @param {number} u 0 at the tail, 1 at the head.
 * @param {number} e -1 below, 1 above.
 * @param {number} neck Where the neck starts (u).
 * @returns {Object} THREE.Color
 */
const trunkColour = (c, u, e, neck) => {
    const throat = u > neck;
    if (c.mark === 'bib' && u > neck + 0.1 && e < -0.55) {
        return c.bib;
    }
    if (c.mark === 'breast' && u > neck - 0.08 && e < 0.32) {
        return c.breast;
    }
    if (c.mark === 'mask' && throat) {
        if (e > 0.5) {
            return c.back;
        }
        return e < 0.1 ? c.bib.clone().lerp(c.belly, e < -0.5 ? 0 : 0.6) : c.cheek;
    }
    if (c.mark === 'hen' && throat) {
        return c.back.clone().lerp(c.crown, smooth((u - neck) / (1 - neck) * 1.4));
    }
    return c.belly.clone().lerp(c.back, smooth((e + 0.25) / 0.45));
};

/**
 * The colour of a point of the head.
 *
 * @param {Object} c Colours with mark.
 * @param {number[]} p Point on the unit sphere.
 * @returns {Object} THREE.Color
 */
const headColour = (c, [x, y, z]) => {
    const side = Math.abs(x);
    const face = side > 0.3 && y < 0.5 && y > -0.75 && z < 0.12;
    const marks = {
        face: () => (face ? c.cheek : null),
        cap: () => (y > 0.35 && z < 0.35 ? c.crown : c.cheek.clone().lerp(c.back, z > 0.3 ? 1 : 0)),
        bib: () => (y < -0.25 && z < -0.35 && c.bib) || (y < 0.2 && side > 0.3 && c.cheek),
        breast: () => (y < 0.55 && z < 0.1 ? c.cheek : null),
        mask: () => maskColour(c, side, y, z),
        hen: () => (side > 0.35 && y < 0.55 && z < 0.1 ? c.cheek : null),
    };
    return (marks[c.mark] && marks[c.mark]()) || c.crown;
};

/**
 * A blue tit's head: a blue cap, a white face, a dark line through the eye and a dark chin.
 *
 * @param {Object} c Colours.
 * @param {number} side Out from the middle.
 * @param {number} y Up.
 * @param {number} z Back.
 * @returns {Object} THREE.Color
 */
const maskColour = (c, side, y, z) => {
    if (y > 0.45) {
        return c.crown;
    }
    if (y > -0.1 && y < 0.4 && side > 0.2 && z > -0.3) {
        return c.bib;
    }
    return y < -0.6 && z < 0 ? c.bib : c.cheek;
};

/** Where each kind's head goes to peck, and how the trunk tips for it. */
const PECK = Object.freeze({
    hen: {bh: -0.012, pitch: -0.42, hy: 0.05, hz: -0.225, headpitch: -1.1},
    songbird: {bh: -0.004, pitch: -0.42, hy: 0.0275, hz: -0.046, headpitch: -1.05},
});

/** The beaks: rows [y, z, half width, half height] in head half sizes, above and below. */
const BEAKS = Object.freeze({
    parrot: {around: 8,
        top: [[0.2, -0.55, 0.52, 0.5], [0.16, -0.95, 0.46, 0.47], [-0.08, -1.24, 0.35, 0.37], [-0.45, -1.4, 0.21, 0.22],
            [-0.88, -1.36, 0.05, 0.05]],
        low: [[-0.38, -0.55, 0.42, 0.32], [-0.55, -0.85, 0.34, 0.27], [-0.6, -1.06, 0.2, 0.14]]},
    songbird: {around: 5,
        top: [[0.0, -0.8, 0.27, 0.22], [-0.07, -1.5, 0.03, 0.03]], low: [[-0.16, -0.78, 0.22, 0.15], [-0.11, -1.38, 0.03, 0.03]]},
    hen: {around: 6,
        top: [[0.08, -0.78, 0.34, 0.27], [0.02, -1.25, 0.21, 0.19], [-0.17, -1.62, 0.04, 0.04]],
        low: [[-0.17, -0.74, 0.28, 0.17], [-0.2, -1.36, 0.05, 0.05]]},
});

/**
 * Where the feathers of one wing lie, folded and open (the left wing is the mirror of it).
 *
 * folded: points in the trunk's frame, on its surface; open: [out from the shoulder, back, up] flat.
 *
 * @param {Object} S SPECS of the kind.
 * @returns {Object} {feathers: [{folded, open, row, f}], arm: {folded, open, cols, rows}}
 */
const wingShape = (S) => {
    const W = S.wing;
    const wide = Math.max(...S.trunk.map((r) => r[1]));
    const total = W.arm + W.hand;
    /**
     * A point on the trunk's surface.
     *
     * @param {number} z Along the trunk.
     * @param {number} phi Round it, from the top.
     * @param {number} lift Out from it, in the trunk's half widths.
     * @returns {number[]}
     */
    const on = (z, phi, lift) => {
        const [w, h, y] = section(S.trunk, z);
        return [Math.sin(phi) * (w + lift * wide), y + Math.cos(phi) * (h + lift * wide), z];
    };
    /**
     * The front edge of the open wing.
     *
     * @param {number} out Share of the half span.
     * @returns {number} Back (m).
     */
    const edge = (out) => -W.chord * 0.32 * Math.sin(Math.PI * clamp(out / 0.75, 0, 1));
    /**
     * How much of its height off the body a feather keeps: little at the wing's edges.
     *
     * @param {number} f 0 at the upper edge, 1 at the lower.
     * @returns {number}
     */
    const hem = (f) => 0.03 + 0.97 * smooth(Math.min(f, 1 - f) * 4);
    /**
     * One feather, or its covert.
     *
     * @param {number} i Which, from the body out.
     * @param {boolean} covert Whether it is the short one above it.
     * @returns {Object} {folded, open, covert, f}
     */
    const feather = (i, covert) => {
        const f = i / (total - 1);
        const arm = i < W.arm;
        const k = arm ? i / W.arm : (i - W.arm) / (W.hand - 1);
        const root = arm ? lerp(0.0, 0.4, k) : lerp(0.42, 0.62, k);
        const turn = arm ? lerp(-0.06, 0.14, k) : lerp(0.2, 1.22, k);
        const share = covert ? 0.5 : 1;
        const long = (arm ? W.chord * lerp(0.92, 0.96, k) : lerp(W.chord, W.span * 0.5, smooth(k * 1.3))) * share;
        const half = (arm ? 0.4 / W.arm : 0.085) * W.span * 0.68;
        const up = W.span * (covert ? 0.012 : 0) - i * W.span * 0.0016;
        const z0 = lerp(W.bend + (W.tips[0] - W.bend) * 0.3, W.bend + (W.tips[0] - W.bend) * 0.42, f);
        const z1 = lerp(W.tips[0], W.tips[1], f ** 1.4);
        // Closer to the body at the wing's upper and lower edge, so that nothing stands off there.
        const lift = (0.09 + 0.07 * (1 - f) + (covert ? 0.09 : 0)) * hem(f);
        const folded = [];
        const open = [];
        [[0, 0.85], [0.5, 1], [0.86, 0.8], [1, 0]].forEach(([t, w]) => {
            (w ? [-1, 1] : [0]).forEach((s) => {
                // A covert starts further back when folded, under the shoulder's edge.
                const down = covert ? lerp(0.16, 0.5, t) : t;
                const phi = lerp(lerp(0.36, 1.56, f), lerp(0.3, 1.0, f), down) + s * w * lerp(0.1, 0.075, t);
                folded.push(on(lerp(z0, z1, down), phi, lift));
                const across = s * w * half;
                open.push([root * W.span + Math.sin(turn) * long * t + Math.cos(turn) * across,
                    edge(root) + W.chord * 0.12 + Math.cos(turn) * long * t - Math.sin(turn) * across, up]);
            });
        });
        return {folded: folded, open: open, covert: covert, f: f};
    };
    const feathers = [];
    for (let i = 0; i < total; i++) {
        feathers.push(feather(i, false));
    }
    for (let i = 0; i < total - 1; i++) {
        feathers.push(feather(i, true));
    }
    const cols = Math.max(4, Math.round(total / 2) + 1);
    const arm = {folded: [], open: [], cols: cols, rows: 4};
    for (let c = 0; c < cols; c++) {
        const s = c / (cols - 1);
        const out = s * 0.66;
        const phi = lerp(0.24, 1.68, s);
        const h = hem(s);
        const len = W.tips[0] - W.bend;
        const z = W.bend + len * (s > 0.5 ? 0.3 : 0.12) * (2 * s - 1) ** 2;
        const e = edge(out);
        const taper = 1 - 0.6 * s;
        arm.folded.push(on(z + len * 0.12, phi, -0.1), on(z, phi, 0.02), on(z + len * 0.16, phi, 0.24 * h + 0.02),
            on(z + len * 0.42, phi, 0.3 * h + 0.01));
        arm.open.push([out * W.span, e + W.chord * 0.3 * taper, -W.span * 0.014], [out * W.span, e, 0],
            [out * W.span, e + W.chord * 0.14 * taper, W.span * 0.028 * taper],
            [out * W.span, e + W.chord * 0.42 * taper, W.span * 0.016]);
    }
    return {feathers: feathers, arm: arm};
};

/**
 * Where a point of an open wing is, the wing raised and bent at its wrist.
 *
 * @param {number[]} p [out, back, up] flat.
 * @param {number} span Half span (m).
 * @param {number} flap The wing's angle up.
 * @param {number} hand The outer wing's angle beyond that.
 * @returns {number[]} [out, up, back] from the shoulder.
 */
const raised = ([out, back, up], span, flap, hand) => {
    const wrist = 0.4 * span;
    const inner = Math.min(out, wrist);
    const outer = Math.max(0, out - wrist);
    const bend = flap + (outer > 0 ? hand : 0);
    return [inner * Math.cos(flap) + outer * Math.cos(bend) - up * Math.sin(bend),
        inner * Math.sin(flap) + outer * Math.sin(bend) + up * Math.cos(bend), back];
};

/**
 * The points of the tail's feathers in the trunk's frame.
 *
 * @param {Object} S SPECS of the kind.
 * @param {number} up The tail's angle up from the trunk's line.
 * @param {number} fan How far it is fanned out (0 to 1).
 * @param {Function} put (index, x, y, z) takes each point.
 */
const layTail = (S, up, fan, put) => {
    const L = S.tail;
    const root = S.trunk[0];
    const cu = Math.cos(up);
    const su = Math.sin(up);
    /**
     * One feather.
     *
     * @param {number} i Which.
     */
    const feather = (i) => {
        let n = i * 7;
        const q = L.upright ? Math.floor(i / 2) / (L.count / 2 - 1) : Math.abs((i / (L.count - 1)) * 2 - 1);
        const side = L.upright ? (i % 2) * 2 - 1 : Math.sign(i - (L.count - 1) / 2);
        const long = L.length * (L.upright ? 1 - 0.3 * Math.abs(q - 0.45) : 1 - L.fall * q ** 1.3);
        const turn = L.upright ? (q - 0.4) * L.spread * (0.85 + 0.4 * fan) : side * q * L.spread * 0.5 * (0.14 + fan);
        [[0, 0.7], [0.5, 1], [0.86, 0.75], [1, 0]].forEach(([t, w]) => {
            (w ? [-1, 1] : [0]).forEach((s) => {
                const along = long * t;
                const across = s * w * L.width * 0.5;
                if (L.upright) {
                    const a = up + turn;
                    put(n, side * (0.026 * (1 - 0.75 * t) + 0.0012 * i),
                        root[3] + along * Math.sin(a) + across * Math.cos(a) - 0.012,
                        root[0] - 0.022 + along * Math.cos(a) - across * Math.sin(a));
                } else {
                    const x = Math.sin(turn) * along + Math.cos(turn) * across;
                    const back = Math.cos(turn) * along - Math.sin(turn) * across;
                    const y = -Math.abs(x) * 0.3 - q * L.width * 0.1;
                    put(n, x, root[3] + back * su + y * cu, root[0] - L.width * 0.4 + back * cu - y * su);
                }
                n++;
            });
        });
    };
    for (let i = 0; i < L.count; i++) {
        feather(i);
    }
};

/**
 * How far a bird has got on its way through the air: across evenly, slower at the end; up first when it
 * flies up, down last when it flies down, with an arc over it.
 *
 * @param {Object} j The flight.
 * @param {number} tau 0 to 1.
 * @returns {number[]} [share across, height above the start (m)]
 */
const flightAt = (j, tau) => {
    const s = 0.55 * tau + 0.45 * smooth(tau);
    const climb = j.rise > 0 ? 1 - (1 - s) ** 2 : s * s;
    return [s, j.rise * climb + 4 * j.arc * s * (1 - s)];
};

/**
 * Create one bird.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {kind, coat (one of COATS[kind]; default from the seed), seed (text: the size
 *     within 4%, when it blinks and looks about), shadow (false: none), cull (false: write the mesh every
 *     update even when not seen)}
 * @returns {Object} See the module's note.
 */
export const createCreature = (THREE, options = {}) => {
    const kind = KINDS.includes(options.kind) ? options.kind : KINDS[0];
    const S = SPECS[kind];
    const seed = String(options.seed === undefined ? 'bird' : options.seed);
    const rnd = random(seed);
    let coatname = COATS[kind].includes(options.coat) ? options.coat : COATS[kind][Math.floor(rnd() * COATS[kind].length)];
    const size = 1 + (rnd() - 0.5) * 0.08;
    const luck = Math.floor(rnd() * 1000);
    const cull = options.cull !== false;
    const group = new THREE.Group();
    group.name = 'creature-' + kind;
    const inner = new THREE.Group();
    inner.scale.setScalar(size);
    group.add(inner);

    // ---- The mesh: every part's triangles in one buffer. ----
    const parts = [];
    let corners = 0;

    /**
     * Add a part with a shape of its own, placed by a matrix.
     *
     * @param {Object} geometry THREE.BufferGeometry (disposed here).
     * @param {Function} colour (point) → THREE.Color.
     * @param {boolean} crisp One colour a face.
     * @returns {Object} The part: set its matrix.
     */
    const rigid = (geometry, colour, crisp = false) => {
        const flat = geometry.index ? geometry.toNonIndexed() : geometry;
        const part = {type: 'rigid', start: corners, count: flat.attributes.position.count, colour: colour, crisp: crisp,
            pos: Float32Array.from(flat.attributes.position.array), nrm: Float32Array.from(flat.attributes.normal.array),
            matrix: new THREE.Matrix4(), normal: new THREE.Matrix3()};
        flat.dispose();
        geometry.dispose();
        corners += part.count;
        parts.push(part);
        return part;
    };

    /**
     * Add a part made of points that move, with its triangles.
     *
     * @param {number} points How many points.
     * @param {number[]} tris Three point numbers a triangle.
     * @param {Function} colour (point number, triangle) → THREE.Color.
     * @param {boolean} round Whether its corners share their normals.
     * @returns {Object} The part: fill its pts.
     */
    const sheet = (points, tris, colour, round) => {
        const part = {type: 'sheet', start: corners, count: tris.length, tris: Uint16Array.from(tris), colour: colour,
            round: round, pts: new Float32Array(points * 3), sums: new Float32Array(points * 3)};
        corners += part.count;
        parts.push(part);
        return part;
    };

    /**
     * Triangles of a tube of rings of points, with a pole at each end that is asked for.
     *
     * @param {number} rings How many rings.
     * @param {number} around Points a ring.
     * @param {boolean} first Whether point rings*around closes the first ring.
     * @param {boolean} last Whether the point after it closes the last ring.
     * @returns {number[]}
     */
    const tubeTris = (rings, around, first, last) => {
        const out = [];
        for (let k = 0; k < around; k++) {
            const n = (k + 1) % around;
            for (let r = 0; r < rings - 1; r++) {
                const a = r * around;
                const b = a + around;
                out.push(a + k, b + n, a + n, a + k, b + k, b + n);
            }
            if (first) {
                out.push(k, n, rings * around);
            }
            if (last) {
                out.push((rings - 1) * around + k, rings * around + 1, (rings - 1) * around + n);
            }
        }
        return out;
    };

    let palette = {};
    const rings = S.trunk.length + S.neck.rings;
    const neckat = (S.trunk.length - 1) / (rings - 1);
    const trunk = sheet(rings * S.around + 1, tubeTris(rings, S.around, true, false), (p) => {
        const r = Math.min(rings - 1, Math.floor(p / S.around));
        const pole = p >= rings * S.around;
        const e = Math.sin(((p % S.around) / S.around) * TAU);
        const c = trunkColour(palette, pole ? 0 : r / (rings - 1), pole ? 0 : e, neckat).clone();
        const grain = hash(p + luck);
        if (palette.speckle && r % 2) {
            // Soft bars round the body, a little uneven.
            return c.lerp(palette.speckle, 0.35 + 0.3 * grain);
        }
        return c.multiplyScalar(1 + (grain - 0.5) * 0.12);
    }, true);
    const [hw, hh, hl] = S.head.half;
    const skull = rigid(new THREE.SphereGeometry(1, S.head.seg[0], S.head.seg[1]), (p) => headColour(palette, p));
    const horn = BEAKS[kind];
    const beaktop = rigid(hornGeometry(THREE, horn.top, horn.around), () => palette.beak);
    const beaklow = rigid(hornGeometry(THREE, horn.low, horn.around), () => palette.low);
    const eyes = [-1, 1].map((side) => rigid(new THREE.SphereGeometry(1, S.eye.seg[0], S.eye.seg[1]),
        (p) => (p[0] * side > 0.7 ? palette.pupil : palette.iris), true));
    const glints = [-1, 1].map(() => rigid(new THREE.OctahedronGeometry(1), () => palette.glint, true));
    const comb = kind === 'hen' ? rigid(combGeometry(THREE), () => palette.cheek, true) : null;
    const wattles = kind === 'hen' ? [-1, 1].map(() => rigid(new THREE.SphereGeometry(1, 6, 4), () => palette.cheek)) : [];

    const shape = wingShape(S);
    const wings = [-1, 1].map((side) => {
        const tris = [];
        shape.feathers.forEach((_, i) => {
            const a = i * 7;
            tris.push(a, a + 1, a + 3, a, a + 3, a + 2, a + 2, a + 3, a + 5, a + 2, a + 5, a + 4, a + 4, a + 5, a + 6);
        });
        const feathers = sheet(shape.feathers.length * 7, tris, (p) => {
            const f = shape.feathers[Math.floor(p / 7)];
            const row = p % 7 === 6 ? 3 : Math.floor((p % 7) / 2);
            const c = (f.covert ? palette.covert : palette.flight).clone();
            if (!f.covert) {
                c.lerp(palette.tip, row / 3);
            }
            if (palette.speckle && row % 2) {
                c.lerp(palette.speckle, 0.6);
            }
            const shade = p % 2 && p % 7 !== 6 ? 1.08 : 0.8;
            return c.multiplyScalar(shade * (0.94 + 0.12 * hash(p - (p % 7) + luck)));
        }, false);
        const {cols, rows} = shape.arm;
        const quads = [];
        for (let c = 0; c < cols - 1; c++) {
            for (let r = 0; r < rows - 1; r++) {
                const a = c * rows + r;
                quads.push(a, a + rows, a + rows + 1, a, a + rows + 1, a + 1);
            }
        }
        const arm = sheet(cols * rows, quads, (p) => palette.arm.clone().multiplyScalar(0.95 + 0.1 * hash(p + luck)), true);
        return {side: side, feathers: feathers, arm: arm};
    });
    const tail = sheet(S.tail.count * 7, Array.from({length: S.tail.count}, (_, i) => [0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4, 4, 5, 6]
        .map((v) => v + i * 7)).flat(), (p) => {
        const row = p % 7 === 6 ? 3 : Math.floor((p % 7) / 2);
        const c = palette.tail.clone().lerp(palette.speckle && row % 2 ? palette.speckle : palette.tailtip, (row / 3) ** 2);
        return c.multiplyScalar(p % 2 && p % 7 !== 6 ? 1.06 : 0.84);
    }, false);
    const LG = S.leg;
    const hock = LG.rings - 2;
    const legs = [-1, 1].map((side) => {
        const tube = sheet(LG.rings * LG.around, tubeTris(LG.rings, LG.around, false, false),
            (p) => (Math.floor(p / LG.around) < hock ? palette.belly : palette.leg), true);
        const tris = [];
        LG.toes.forEach((_, i) => {
            const a = i * 7;
            [0, 1, 2].forEach((k) => {
                const n = (k + 1) % 3;
                tris.push(a + k, a + 3 + n, a + n, a + k, a + 3 + k, a + 3 + n, a + 3 + k, a + 6, a + 3 + n);
            });
        });
        return {side: side, key: side < 0 ? 'lf' : 'rf', tube: tube,
            foot: sheet(LG.toes.length * 7, tris, () => palette.leg, true)};
    });

    const positions = new Float32Array(corners * 3);
    const normals = new Float32Array(corners * 3);
    const colours = new Float32Array(corners * 3);
    const geometry = new THREE.BufferGeometry();
    const posattr = new THREE.BufferAttribute(positions, 3);
    const nrmattr = new THREE.BufferAttribute(normals, 3);
    const colattr = new THREE.BufferAttribute(colours, 3);
    posattr.setUsage(THREE.DynamicDrawUsage);
    nrmattr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posattr);
    geometry.setAttribute('normal', nrmattr);
    geometry.setAttribute('color', colattr);
    // A fixed sphere round every pose, for culling.
    const reach = S.wing.span * 1.3 + 0.1;
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, S.stand.bh, 0), reach);
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-reach, -reach, -reach), new THREE.Vector3(reach, reach, reach));
    // Both sides: a feather is one sheet.
    const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide});
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'creature-body';
    let seen = false;
    let written = false;
    mesh.onBeforeRender = () => {
        seen = true;
    };
    inner.add(mesh);

    /**
     * A soft shadow under it: a disc fading to nothing at its rim.
     *
     * @returns {Object} THREE.Mesh
     */
    const makeShadow = () => {
        const seg = 20;
        const sp = [0, 0, 0];
        const sc = [0, 0, 0, 0.3];
        const index = [];
        [0.55, 1].forEach((r, i) => {
            for (let k = 0; k < seg; k++) {
                sp.push(Math.cos((k / seg) * TAU) * r, 0, Math.sin((k / seg) * TAU) * r);
                sc.push(0, 0, 0, i === 0 ? 0.2 : 0);
            }
        });
        for (let k = 0; k < seg; k++) {
            const k1 = (k + 1) % seg;
            index.push(0, 1 + k1, 1 + k, 1 + k, 1 + k1, 1 + seg + k1, 1 + k, 1 + seg + k1, 1 + seg + k);
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
        sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 4));
        sg.setIndex(index);
        const made = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false}));
        made.name = 'creature-shadow';
        made.renderOrder = 1;
        return made;
    };
    const shadow = options.shadow === false ? null : makeShadow();
    if (shadow) {
        inner.add(shadow);
    }

    /**
     * Colour every corner for a coat.
     *
     * @param {string} name One of COATS[kind].
     */
    const paint = (name) => {
        palette = {pupil: new THREE.Color('#100e10'), glint: new THREE.Color('#ffffff')};
        Object.entries(PALETTES[kind === 'hen' && name === 'white' ? 'whitehen' : name]).forEach(([key, value]) => {
            palette[key] = key === 'mark' ? value : new THREE.Color(value);
        });
        palette.breast = palette.breast || palette.belly;
        parts.forEach((part) => {
            for (let v = 0; v < part.count; v++) {
                let c;
                if (part.type === 'sheet') {
                    c = part.colour(part.tris[v], Math.floor(v / 3));
                } else {
                    const face = v - (v % 3);
                    const at = part.crisp ? [0, 1, 2].map((k) => (part.pos[face * 3 + k] + part.pos[face * 3 + 3 + k]
                        + part.pos[face * 3 + 6 + k]) / 3) : [part.pos[v * 3], part.pos[v * 3 + 1], part.pos[v * 3 + 2]];
                    c = part.colour(at);
                }
                colours.set([c.r, c.g, c.b], (part.start + v) * 3);
            }
        });
        colattr.needsUpdate = true;
    };
    paint(coatname);

    // ---- Writing the parts. ----
    /**
     * Write a rigid part's corners.
     *
     * @param {Object} part Part.
     */
    const writeRigid = (part) => {
        const e = part.matrix.elements;
        part.normal.getNormalMatrix(part.matrix);
        const n = part.normal.elements;
        for (let i = 0; i < part.count * 3; i += 3) {
            const o = part.start * 3 + i;
            const x = part.pos[i];
            const y = part.pos[i + 1];
            const z = part.pos[i + 2];
            positions[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
            positions[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
            positions[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
            const a = part.nrm[i];
            const b = part.nrm[i + 1];
            const c = part.nrm[i + 2];
            const nx = n[0] * a + n[3] * b + n[6] * c;
            const ny = n[1] * a + n[4] * b + n[7] * c;
            const nz = n[2] * a + n[5] * b + n[8] * c;
            const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            normals[o] = nx / l;
            normals[o + 1] = ny / l;
            normals[o + 2] = nz / l;
        }
    };

    /**
     * Write a sheet's corners, its normals from its triangles as they lie now.
     *
     * @param {Object} part Part.
     */
    const writeSheet = (part) => {
        const P = part.pts;
        const N = part.sums;
        N.fill(0);
        for (let v = 0; v < part.count; v += 3) {
            const a = part.tris[v] * 3;
            const b = part.tris[v + 1] * 3;
            const c = part.tris[v + 2] * 3;
            const ux = P[b] - P[a];
            const uy = P[b + 1] - P[a + 1];
            const uz = P[b + 2] - P[a + 2];
            const wx = P[c] - P[a];
            const wy = P[c + 1] - P[a + 1];
            const wz = P[c + 2] - P[a + 2];
            const nx = uy * wz - uz * wy;
            const ny = uz * wx - ux * wz;
            const nz = ux * wy - uy * wx;
            const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            for (let k = 0; k < 3; k++) {
                const p = part.tris[v + k] * 3;
                const o = (part.start + v + k) * 3;
                positions[o] = P[p];
                positions[o + 1] = P[p + 1];
                positions[o + 2] = P[p + 2];
                normals[o] = nx / l;
                normals[o + 1] = ny / l;
                normals[o + 2] = nz / l;
                N[p] += nx;
                N[p + 1] += ny;
                N[p + 2] += nz;
            }
        }
        for (let v = 0; part.round && v < part.count; v++) {
            const p = part.tris[v] * 3;
            const o = (part.start + v) * 3;
            const l = Math.sqrt(N[p] * N[p] + N[p + 1] * N[p + 1] + N[p + 2] * N[p + 2]);
            if (l > 0) {
                normals[o] = N[p] / l;
                normals[o + 1] = N[p + 1] / l;
                normals[o + 2] = N[p + 2] / l;
            }
        }
    };

    // ---- Laying the parts out for a pose. ----
    const bodym = new THREE.Matrix4();
    const headm = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    const vd = new THREE.Vector3();
    const ONE = new THREE.Vector3(1, 1, 1);

    /**
     * Put a point of the trunk's frame into a sheet.
     *
     * @param {Object} part Sheet.
     * @param {number} i Point number.
     * @param {number} x X.
     * @param {number} y Y.
     * @param {number} z Z.
     */
    const put = (part, i, x, y, z) => {
        const e = bodym.elements;
        part.pts[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        part.pts[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        part.pts[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    };

    /**
     * Lay a ring of points round a place on a line.
     *
     * @param {Object} part Sheet.
     * @param {number} first Its first point number.
     * @param {number} around How many points.
     * @param {Object} at THREE.Vector3 the middle.
     * @param {Object} along THREE.Vector3 the line's way (unit).
     * @param {Object} right THREE.Vector3 roughly to the right.
     * @param {number} w Half width.
     * @param {number} h Half height.
     */
    const ring = (part, first, around, at, along, right, w, h) => {
        vc.copy(right).addScaledVector(along, -along.dot(right));
        if (vc.lengthSq() < 1e-6) {
            vc.set(0, 0, 1);
        }
        vc.normalize();
        vd.crossVectors(vc, along);
        for (let k = 0; k < around; k++) {
            const a = (k / around) * TAU;
            const c = Math.cos(a) * w;
            const s = Math.sin(a) * h;
            part.pts[(first + k) * 3] = at.x + vc.x * c + vd.x * s;
            part.pts[(first + k) * 3 + 1] = at.y + vc.y * c + vd.y * s;
            part.pts[(first + k) * 3 + 2] = at.z + vc.z * c + vd.z * s;
        }
    };

    const right = new THREE.Vector3();
    const start = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    const skullat = new THREE.Vector3();
    const chord = new THREE.Vector3();

    /**
     * Lay the trunk's rings and the neck to the head.
     *
     * @param {Object} p Pose.
     * @param {number} puff How much the feathers stand out (1: as in the table).
     */
    const layTrunk = (p, puff) => {
        const A = S.around;
        const last = S.trunk.length - 1;
        S.trunk.forEach(([z, w, h, y], r) => {
            for (let k = 0; k < A; k++) {
                const a = (k / A) * TAU;
                put(trunk, r * A + k, Math.cos(a) * w * puff, y + Math.sin(a) * h * puff, z);
            }
        });
        put(trunk, rings * A, 0, S.trunk[0][3], S.trunk[0][0] + S.trunk[0][2] * 0.8);
        const [z, w, h, y] = S.trunk[last];
        const e = bodym.elements;
        right.set(e[0], e[1], e[2]);
        ahead.set(-e[8], -e[9], -e[10]);
        start.set(0, y, z).applyMatrix4(bodym);
        chord.subVectors(skullat, start);
        const far = Math.max(1e-4, chord.length());
        ahead.multiplyScalar(far * 0.9);
        chord.multiplyScalar(0.75);
        for (let r = 1; r <= S.neck.rings; r++) {
            const t = r / S.neck.rings;
            const t2 = t * t;
            const t3 = t2 * t;
            // A curve that leaves along the trunk and comes to the head from below.
            va.copy(start).multiplyScalar(2 * t3 - 3 * t2 + 1).addScaledVector(ahead, t3 - 2 * t2 + t)
                .addScaledVector(skullat, 3 * t2 - 2 * t3).addScaledVector(chord, t3 - t2);
            vb.copy(start).multiplyScalar(6 * t2 - 6 * t).addScaledVector(ahead, 3 * t2 - 4 * t + 1)
                .addScaledVector(skullat, 6 * t - 6 * t2).addScaledVector(chord, 3 * t2 - 2 * t).normalize();
            const k = 1 - (1 - t) ** 1.5;
            const puffed = lerp(puff, 1, t);
            ring(trunk, (last + r) * A, A, va, vb, right, lerp(w, S.neck.size[0], k) * puffed, lerp(h, S.neck.size[1], k) * puffed);
        }
    };

    /**
     * Place a part of the head.
     *
     * @param {Object} part Rigid part.
     * @param {number[]} at Place in head half sizes.
     * @param {number[]} sizes Sizes (m).
     * @param {number} tip Turn about the head's X.
     */
    const headPart = (part, at, sizes, tip = 0) => {
        quat.setFromEuler(euler.set(tip, 0, 0, 'XYZ'));
        local.compose(va.set(at[0] * hw, at[1] * hh, at[2] * hl), quat, vb.set(sizes[0], sizes[1], sizes[2]));
        part.matrix.multiplyMatrices(headm, local);
    };

    /**
     * Place the head's parts.
     *
     * @param {Object} p Pose.
     */
    const layHead = (p) => {
        const whole = [hw, hh, hl];
        headPart(skull, [0, 0, 0], whole);
        headPart(beaktop, [0, 0, 0], whole, 0.1 * p.beak);
        headPart(beaklow, [0, 0, 0], whole, (kind === 'parrot' ? -0.6 : -0.35) * p.beak);
        const E = S.eye;
        const r = E.size * hl;
        const lid = 1 - 0.88 * clamp(p.blink, 0, 1);
        [-1, 1].forEach((side, i) => {
            headPart(eyes[i], [side * E.at[0], E.at[1], E.at[2]], [r * 0.6, r * lid, r]);
            headPart(glints[i], [side * (E.at[0] + (0.5 * r) / hw), E.at[1] + ((0.42 * r) / hh) * lid, E.at[2] - (0.35 * r) / hl],
                [r * 0.2, r * 0.2 * lid, r * 0.2]);
        });
        if (comb) {
            headPart(comb, [0, 0, 0], whole);
            wattles.forEach((w, i) => headPart(w, [(i * 2 - 1) * 0.36, -1.0, -0.72], [hw * 0.24, hh * 0.52, hl * 0.32], -0.15));
        }
    };

    /**
     * Lay the wings: folded on the trunk, open, or between.
     *
     * @param {Object} p Pose.
     * @param {number} puff As layTrunk().
     */
    const layWings = (p, puff) => {
        const W = S.wing;
        wings.forEach((wing) => {
            const open = clamp(wing.side < 0 ? p.wl : p.wr, 0, 1);
            /**
             * Lay one point.
             *
             * @param {Object} part Sheet.
             * @param {number} i Point number.
             * @param {number[]} f Folded.
             * @param {number[]} o Open.
             */
            const lay = (part, i, f, o) => {
                let x = f[0] * puff;
                let y = f[1] * puff;
                let z = f[2];
                if (open > 0) {
                    const [out, up, back] = raised(o, W.span, p.flap, p.hand);
                    x = lerp(x, W.at[0] + out, open);
                    y = lerp(y, W.at[1] + up, open);
                    z = lerp(z, W.at[2] + back, open);
                }
                put(part, i, wing.side * x, y, z);
            };
            shape.feathers.forEach((f, i) => f.folded.forEach((q, k) => lay(wing.feathers, i * 7 + k, q, f.open[k])));
            shape.arm.folded.forEach((q, i) => lay(wing.arm, i, q, shape.arm.open[i]));
        });
    };

    const hip = new THREE.Vector3();
    const ankle = new THREE.Vector3();
    const knee = new THREE.Vector3();
    const above = new THREE.Vector3();
    const line = new THREE.Vector3();

    /**
     * Lay a leg from the hip to its foot, the joint bent backwards.
     *
     * @param {Object} leg Leg.
     * @param {Object} p Pose.
     */
    const layLeg = (leg, p) => {
        const tip = p[leg.key + 'a'];
        const [len, r] = LG.toe;
        const c = Math.cos(tip);
        const s = Math.sin(tip);
        const x0 = p[leg.key + 'x'];
        // Tipped toes don't go through the floor: the foot is that much higher.
        const y0 = p[leg.key + 'y'] + Math.abs(s) * len;
        const z0 = p[leg.key + 'z'];
        /**
         * Put a point of the foot's own frame.
         *
         * @param {number} i Point number.
         * @param {number} x X.
         * @param {number} y Y.
         * @param {number} z Z.
         */
        const foot = (i, x, y, z) => leg.foot.pts.set([x0 + x, y0 + y * c + z * s, z0 + z * c - y * s], i * 3);
        LG.toes.forEach((turn, i) => {
            const sx = Math.sin(turn);
            const cz = -Math.cos(turn);
            [[0, 1], [0.62, 0.85], [1, 0]].forEach(([t, w], row) => {
                const along = len * t * (1 - 0.3 * p.grip * t);
                const drop = p.grip * len * 0.75 * t ** 1.6;
                (w ? [[-r, 0], [r, 0], [0, 1.75 * r]] : [[0, 0.2 * r]]).forEach(([a, up], k) => foot(i * 7 + row * 3 + k,
                    sx * along - cz * a * w, up * (w || 1) - drop, cz * along + sx * a * w));
            });
        });
        hip.set(leg.side * LG.hip[0], LG.hip[1], LG.hip[2]);
        above.copy(hip).add(va.set(-leg.side * LG.hip[0] * 0.55, LG.radii[0] * 0.9, 0)).applyMatrix4(bodym);
        hip.applyMatrix4(bodym);
        ankle.set(x0, y0 + LG.ankle * c, z0 - LG.ankle * s);
        line.subVectors(ankle, hip);
        const d = clamp(line.length(), Math.abs(LG.upper - LG.lower) + 1e-4, (LG.upper + LG.lower) * 0.998);
        line.normalize();
        const part = (LG.upper ** 2 - LG.lower ** 2 + d * d) / (2 * d);
        const out = Math.sqrt(Math.max(0, LG.upper ** 2 - part * part));
        vb.set(0, 0.15, 1).addScaledVector(line, -(line.y * 0.15 + line.z)).normalize();
        knee.copy(hip).addScaledVector(line, part).addScaledVector(vb, out);
        const mids = LG.rings === 5 ? [above, hip, hip.clone().lerp(knee, 0.6), knee, ankle] : [above, knee, ankle];
        const radii = LG.rings === 5 ? [LG.radii[0] * 0.45, LG.radii[0], LG.radii[1], LG.radii[2], LG.radii[3]] : LG.radii;
        mids.forEach((m, i) => {
            const from = mids[Math.max(0, i - 1)];
            const to = mids[Math.min(mids.length - 1, i + 1)];
            line.subVectors(to, from).normalize();
            const wide = radii[i] * (i < hock ? 1 + 0.12 * p.fluff : 1);
            ring(leg.tube, i * LG.around, LG.around, m, line, vb.set(1, 0, 0), wide, wide * (i < hock ? 1.25 : 1));
        });
    };

    const where = {pos: [0, 0, 0], yaw: 0, shown: [0, 0, 0], last: null, vx: 0, vy: 0, vz: 0, speed: 0, placed: false, perch: 0,
        onperch: false};
    /** How high it is above the floor under it (m), in the air. */
    let height = 0;

    /**
     * Lay out and write everything for a pose.
     *
     * @param {Object} p Pose.
     */
    const build = (p) => {
        bodym.compose(va.set(p.bx, p.bh, p.bz), quat.setFromEuler(euler.set(p.pitch, p.byaw, p.roll, 'YXZ')), ONE);
        skullat.set(p.hx, p.hy, p.hz);
        headm.compose(skullat, quat.setFromEuler(euler.set(p.headpitch, p.headyaw, p.headroll, 'YXZ')), ONE);
        const puff = 1 + 0.09 * p.fluff;
        layTrunk(p, puff);
        layHead(p);
        layWings(p, puff);
        layTail(S, p.tail, clamp(p.fan, 0, 1), (i, x, y, z) => put(tail, i, x, y, z));
        legs.forEach((leg) => layLeg(leg, p));
        parts.forEach((part) => (part.type === 'sheet' ? writeSheet(part) : writeRigid(part)));
        posattr.needsUpdate = true;
        nrmattr.needsUpdate = true;
        if (shadow) {
            // On a perch there is no floor under it to fall on.
            shadow.visible = where.perch < 0.5;
            const fade = clamp(1 - height * 1.5, 0.12, 1);
            shadow.position.set(0, 0.003 - height / size, 0.01);
            shadow.scale.set(S.trunk[3][1] * 1.7 * fade, 1, S.trunk[0][0] * 1.7 * fade);
        }
    };

    // ---- State and motion. ----
    let still = false;
    let clock = null;
    let T = 0;
    // When the wings were last flapped on the spot (move 'flap'; s).
    let flapat = -Infinity;
    let current = {name: 'stand', opts: {}, t0: 0, length: Infinity};
    let from = null;
    let blendstart = 0;
    let blendtime = 0.25;
    let lastpose = S.stand;
    let flight = null;
    const gait = {phase: 0, moving: 0, speed: 0};

    /**
     * How it stands or sits: on the floor or on a perch, upright or settled.
     *
     * @param {number} settled 0 standing, 1 settled down.
     * @returns {Object} Pose.
     */
    const rest = (settled) => {
        const p = mixPose(S.stand, S.perch, where.perch);
        Object.entries(S.settle).forEach(([k, v]) => {
            p[k] += v * settled;
        });
        return p;
    };

    /**
     * A bird's quick looks about: the head holds still, then turns at once somewhere else.
     *
     * @param {number} every Seconds between two looks.
     * @param {number} what Which of its numbers (a different one for each use).
     * @returns {number} -1 to 1
     */
    const glance = (every, what) => {
        const x = T / every + hash(luck + what);
        const n = Math.floor(x);
        const turn = smooth(((x - n) * every) / 0.13);
        return lerp(hash(n - 1 + what * 57 + luck), hash(n + what * 57 + luck), turn) * 2 - 1;
    };

    /**
     * The small life of a bird that rests.
     *
     * @param {Object} p Pose, changed in place.
     * @param {number} wide How far it looks about (radians).
     * @returns {Object} The pose.
     */
    const idle = (p, wide) => {
        p.headyaw += wide * glance(1.7, 1);
        p.headpitch += 0.14 * glance(2.3, 2);
        p.headroll += 0.22 * Math.max(0, glance(3.1, 3) - 0.35) * Math.sign(glance(6.1, 4));
        const x = (T + hash(luck) * 4) % 3.9;
        p.blink = x < 0.14 ? Math.sin((x / 0.14) * Math.PI) : 0;
        if (!still) {
            p.fluff += 0.06 * Math.sin(T * TAU * 0.5);
            // A flick of the tail now and then.
            const flick = (T + hash(luck + 5) * 5) % 5.3;
            p.tail += flick < 0.5 ? 0.16 * Math.sin((flick / 0.5) * TAU) * (1 - flick / 0.5) : 0;
        }
        return p;
    };

    /**
     * Turn the head to a point of the parent's frame.
     *
     * @param {Object} p Pose, changed in place.
     * @param {number[]} target [x, y, z].
     */
    const lookAt = (p, target) => {
        const dx = target[0] - where.shown[0];
        const dz = target[2] - where.shown[2];
        const c = Math.cos(where.yaw);
        const s = Math.sin(where.yaw);
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        p.headyaw = clamp(Math.atan2(-lx, -lz), -1.9, 1.9);
        p.headpitch = clamp(Math.atan2(target[1] - where.shown[1] - p.hy, Math.hypot(lx, lz)), -0.9, 0.9);
    };

    /**
     * Its feathers put in order: the beak at the breast, then under each wing's shoulder.
     *
     * @param {number} t Seconds into it.
     * @returns {Object} Pose.
     */
    const preenPose = (t) => {
        const p = rest(0.25);
        const at = t % 7.5;
        const part = Math.floor(at / 2.5);
        const into = smooth((at % 2.5) / 0.35) * smooth((2.5 - (at % 2.5)) / 0.35);
        const nibble = Math.sin(T * TAU * 6) * into;
        const side = part === 1 ? 1 : -1;
        const [dx, dy, dz] = part === 0 ? S.preen.breast : S.preen.wing;
        p.hx += side * dx * into;
        p.hy += (dy + 0.04 * hh * nibble) * into;
        p.hz += dz * into;
        p.headyaw = (part === 0 ? 0.35 : -2.35 * side) * into;
        p.headpitch = (part === 0 ? -1.15 : -0.5) * into + 0.07 * nibble;
        p.beak = Math.max(0, nibble) * 0.3;
        p.fluff += 0.5 * into;
        p.blink = 0.35 * into;
        if (part > 0) {
            p[side > 0 ? 'wr' : 'wl'] = 0.1 * into;
            p.flap = -0.5;
        }
        return p;
    };

    /**
     * Picking at the ground (a hen scratches first), or a parrot at the toes it holds up.
     *
     * @param {number} t Seconds into it.
     * @returns {Object} Pose.
     */
    const peckPose = (t) => {
        const p = rest(0);
        if (kind === 'parrot') {
            const nibble = Math.sin(t * TAU * 3);
            const up = smooth(t / 0.6);
            const held = Object.assign({}, p, {rfx: 0.012, rfy: p.bh - 0.02, rfz: p.hz - 0.012, rfa: -0.75, bx: -0.012, roll: 0.1,
                hx: 0.004, hy: p.hy - 0.022, hz: p.hz - 0.004, headpitch: -0.7, headroll: 0.2});
            Object.assign(p, mixPose(p, held, up));
            p.beak = 0.3 + 0.25 * nibble;
            p.headpitch += 0.08 * nibble * up;
            return p;
        }
        const D = PECK[kind];
        const turn = Math.floor(t / 3.3);
        const at = t % 3.3;
        const rake = kind === 'hen' && at < 1.1 ? at / 1.1 : -1;
        // Down once at the start and again three times, half up in between.
        const pecks = at > 1.4 ? Math.abs(Math.sin(((at - 1.4) / 1.9) * Math.PI * 3)) ** 1.5 : 0;
        const down = rake >= 0 ? 0.45 : 0.55 + 0.45 * pecks;
        const low = mixPose(p, Object.assign({}, p, {bh: p.bh + D.bh, pitch: D.pitch, hy: D.hy, hz: D.hz, headpitch: D.headpitch,
            tail: p.tail + 0.2}), down);
        low.beak = pecks > 0.8 ? 0.5 : 0;
        if (rake >= 0) {
            const k = turn % 2 ? 'lf' : 'rf';
            const x = (rake * 2) % 1;
            const home = smooth((1 - x) / 0.2);
            // Forward through the air, then raked back over the ground, twice.
            low[k + 'z'] += x < 0.35 ? -0.05 * smooth(x / 0.35) : lerp(-0.05, 0.075, smooth((x - 0.35) / 0.4)) * home;
            low[k + 'y'] += x < 0.35 ? 0.05 * Math.sin((x / 0.35) * Math.PI) : 0.012 * smooth((x - 0.6) / 0.2) * home;
            low.headyaw += 0.25 * Math.sin(rake * TAU);
        }
        return low;
    };

    /**
     * Talking: the beak opens and shuts in syllables; a parrot nods with it.
     *
     * @param {number} t Seconds into it.
     * @param {Object} opts {posture}.
     * @returns {Object} Pose.
     */
    const talkPose = (t, opts) => {
        const p = idle(rest(opts.posture === 'sit' ? 1 : 0), 0.25);
        const word = Math.sin(t * TAU * 0.55) > -0.6 ? 1 : 0.15;
        const say = Math.max(0, Math.sin(t * TAU * 3.3) + 0.35 * Math.sin(t * TAU * 5.1)) * word;
        p.beak = clamp(say, 0, 1);
        if (kind === 'parrot') {
            p.hy += 0.008 * Math.sin(t * TAU * 1.65);
            p.headpitch += 0.16 * Math.sin(t * TAU * 1.65);
            p.fluff += 0.25;
        }
        return p;
    };

    /**
     * One wing and the leg under it stretched out, and back.
     *
     * @param {number} t Seconds into it.
     * @returns {Object} Pose.
     */
    const stretchPose = (t) => {
        const p = rest(0);
        const k = smooth(t / 0.8) * smooth((2.6 - t) / 0.7);
        p.wl = 0.85 * k;
        p.flap = -0.55 * k;
        p.hand = -0.2 * k;
        p.lfz += S.leg.lower * 0.9 * k;
        p.lfy += S.leg.lower * 0.25 * k;
        p.lfa = 0.8 * k;
        p.roll = -0.08 * k;
        p.bx += S.stand.rfx * 0.35 * k;
        p.fan = 0.6 * k;
        return p;
    };

    /**
     * Steps or hops at the speed it goes.
     *
     * @returns {Object} Pose.
     */
    const stepPose = () => {
        const G = S.gait;
        const p = rest(0);
        const v = gait.speed;
        const step = strideAt(v);
        const fast = smooth((v - G.run * 0.6) / (G.run * 0.6));
        let air = 0;
        ['lf', 'rf'].forEach((k, i) => {
            const at = (gait.phase + (G.hop ? 0 : i * 0.5)) % 1;
            if (at < G.duty) {
                p[k + 'z'] += step * (-0.5 + at / G.duty);
                return;
            }
            const q = (at - G.duty) / (1 - G.duty);
            const arc = Math.sin(Math.PI * q);
            p[k + 'z'] += step * (0.5 - smooth(q));
            p[k + 'y'] += G.lift * arc;
            p[k + 'a'] = (G.hop ? 0.35 : 0.75) * arc;
            air = arc;
        });
        const sway = Math.sin(TAU * (gait.phase + 0.05));
        if (G.hop) {
            const up = G.hop * air;
            ['bh', 'hy', 'lfy', 'rfy'].forEach((k) => {
                p[k] += up;
            });
            p.pitch -= 0.12 * air;
        } else {
            p.bh += 0.012 * S.stand.bh * Math.cos(TAU * 2 * gait.phase);
        }
        if (G.bob) {
            // The head stays where it is in the room while the body comes after it, then is thrown forward.
            const each = step / (2 * G.duty);
            const at = (gait.phase * 2 + 0.2) % 1;
            p.hz += at < 0.7 ? each * 0.7 * (-0.5 + at / 0.7) : each * 0.7 * (0.5 - smooth((at - 0.7) / 0.3));
            p.pitch -= 0.1 * fast;
            p.hz -= 0.03 * fast;
            p.hy -= 0.03 * fast;
        } else if (!G.hop) {
            p.roll = 0.13 * sway;
            p.bx += 0.007 * sway;
            p.hx += 0.004 * sway;
            p.byaw = 0.12 * Math.cos(TAU * gait.phase);
            p.headpitch += 0.05 * Math.sin(TAU * 2 * gait.phase);
        }
        p.wl = G.wings * fast;
        p.wr = p.wl;
        p.flap = 0.1 + 0.2 * Math.sin(TAU * 2 * gait.phase) * fast;
        return p;
    };

    /**
     * The step at a speed.
     *
     * @param {number} v m/s.
     * @returns {number} m a foot goes back while it is down.
     */
    const strideAt = (v) => clamp(S.gait.stride + S.gait.grow * (v - S.gait.speed), S.gait.stride * 0.6, S.gait.stride * 1.7);

    /**
     * In the air with its wings beating.
     *
     * @param {number} t Seconds since it took off.
     * @param {number} brake 0 on its way, 1 upright with the feet out to land.
     * @returns {Object} Pose.
     */
    const airPose = (t, brake) => {
        const F = S.flight;
        const p = rest(0);
        const beat = TAU * F.beats * t;
        p.pitch = lerp(F.pitch, 0.95, brake);
        // The head stays level in front while the body tips up.
        const c = Math.cos(p.pitch * 0.55);
        const s = Math.sin(p.pitch * 0.55);
        p.bz = 0;
        p.hx = 0;
        p.hy = p.bh + F.head[1] * c - F.head[2] * s;
        p.hz = F.head[1] * s + F.head[2] * c;
        p.headpitch = -0.12 * brake;
        p.tail = F.tail + 0.3 * brake;
        p.fan = lerp(0.35, 1, brake);
        p.grip = 0;
        p.flap = F.mean + F.stroke * Math.sin(beat);
        // The tips bend up as the wing goes down, and trail as it comes up, a little drawn in.
        p.hand = -0.45 * Math.cos(beat);
        p.wl = 1 - 0.12 * Math.max(0, Math.cos(beat));
        p.wr = p.wl;
        const tuck = 1 - smooth(brake * 1.3);
        ['lf', 'rf'].forEach((k) => {
            p[k + 'y'] = lerp(0.0, p.bh - S.trunk[3][2] * 1.05, tuck);
            p[k + 'z'] = lerp(-LG.lower * 0.45, LG.lower * 0.9, tuck);
            p[k + 'a'] = lerp(-0.25, 1.35, tuck);
        });
        return p;
    };

    /**
     * The pose of a flight to a target.
     *
     * @param {number} t Seconds into it.
     * @returns {Object} Pose.
     */
    const flightPose = (t) => {
        const j = flight;
        if (t < j.crouch) {
            const p = rest(0);
            const k = smooth(t / j.crouch);
            p.bh -= 0.16 * S.stand.bh * k;
            p.hy -= 0.16 * S.stand.bh * k;
            p.pitch -= 0.15 * k;
            p.wl = 0.75 * k;
            p.wr = p.wl;
            p.flap = 0.8 * k;
            return p;
        }
        if (t < j.crouch + j.air) {
            const tau = (t - j.crouch) / j.air;
            const lift = 1 - smooth((t - j.crouch) / 0.16);
            const brake = smooth((tau - 1) * j.air / 0.42 + 1);
            return airPose(t - j.crouch + 0.05, Math.max(brake, lift * 0.75));
        }
        const p = mixPose(airPose(j.air + 0.05, 1), rest(0), smooth((t - j.crouch - j.air) / j.land));
        return p;
    };

    /** What each state's pose is: (seconds into it, its options) → pose. Those not here stand. */
    const POSES = {
        sit: () => idle(rest(1), 0.6),
        lie: () => idle(rest(1), 0.35),
        look: (t, opts) => {
            const p = idle(rest(opts.posture === 'sit' || opts.posture === 'lie' ? 1 : 0), 1.25);
            p.hy += 0.05 * S.stand.bh;
            return p;
        },
        preen: preenPose,
        groom: preenPose,
        peck: peckPose,
        talk: talkPose,
        stretch: stretchPose,
        jump: (t) => (flight ? flightPose(t) : airPose(t, 0)),
        fly: (t) => (flight ? flightPose(t) : airPose(t, smooth((0.9 - where.speed) / 0.9) * 0.45)),
    };
    ['move', 'walk', 'trot', 'run'].forEach((name) => {
        POSES[name] = () => {
            const p = idle(rest(0), 0.6);
            return gait.moving > 0 ? mixPose(p, stepPose(), gait.moving) : p;
        };
    });

    /**
     * The pose the state wants now.
     *
     * @returns {Object} Pose.
     */
    const statePose = () => {
        const name = still && CALM[current.name] ? CALM[current.name] : current.name;
        const make = POSES[name];
        const p = make ? make(Math.max(0, T - current.t0), current.opts) : idle(rest(0), 0.6);
        if (Array.isArray(current.opts.target) && ['stand', 'sit', 'lie', 'look', 'talk'].includes(name)) {
            lookAt(p, current.opts.target);
        }
        const k = (T - flapat) / 1.3;
        if (!still && k >= 0 && k < 1 && !flight) {
            // Its wings beaten on the spot.
            const open = smooth(k / 0.15) * smooth((1 - k) / 0.2);
            p.wl = Math.max(p.wl, open);
            p.wr = Math.max(p.wr, open);
            p.flap = 0.35 + S.flight.stroke * 0.8 * Math.sin(TAU * S.flight.beats * (T - flapat));
            p.pitch += 0.2 * open;
        }
        return p;
    };

    /**
     * Whether the state goes on its own way to a place.
     *
     * @param {string} name State.
     * @param {Object} opts Its options.
     * @returns {boolean}
     */
    const flies = (name, opts) => name === 'jump' || (name === 'fly' && Array.isArray(opts.target));

    /**
     * Plan a flight.
     *
     * @param {number[]|undefined} target Where to (default: up and down again on the spot).
     * @returns {Object}
     */
    const planFlight = (target) => {
        const p0 = where.shown.slice();
        const p1 = Array.isArray(target) && target.length === 3 && target.every(Number.isFinite) ? target.slice() : p0.slice();
        const dx = p1[0] - p0[0];
        const dz = p1[2] - p0[2];
        const flat = Math.hypot(dx, dz);
        const rise = p1[1] - p0[1];
        const far = Math.hypot(flat, rise);
        return {p0: p0, p1: p1, rise: rise, yaw0: where.yaw, yaw1: flat > 0.02 ? Math.atan2(-dx, -dz) : where.yaw,
            arc: S.flight.arc * clamp(0.7 + flat * 0.4, 0.7, 2), crouch: 0.22, land: 0.3,
            air: clamp(0.4 + far / S.flight.speed, 0.5, 6)};
    };

    /**
     * Start a state.
     *
     * @param {string} asked One of STATES; anything else is a stand.
     * @param {Object} opts Its options.
     * @returns {boolean} False for a name it doesn't know.
     */
    const setState = (asked, opts) => {
        const known = STATES.includes(asked);
        const name = known ? asked : 'stand';
        const wanted = opts || {};
        const once = name === 'stop' || name === 'stretch' || flies(name, wanted);
        if (name === current.name && !once && !flight) {
            current.opts = wanted;
            return known;
        }
        from = lastpose;
        blendstart = T;
        blendtime = BLEND[name] || 0.25;
        flight = flies(name, wanted) ? planFlight(wanted.target) : null;
        let length = Infinity;
        if (flight) {
            length = flight.crouch + flight.air + flight.land;
            where.onperch = !!wanted.perch;
        } else if (name === 'stretch') {
            length = 2.6;
        } else if (name === 'stop') {
            length = 0.35;
        } else if (name === 'talk' && Number(wanted.seconds) > 0) {
            length = Number(wanted.seconds);
        }
        current = {name: name, opts: wanted, t0: T, length: length};
        return known;
    };

    /** End a state that ends by itself, and go on. */
    const finish = () => {
        const opts = current.opts;
        if (flight) {
            where.pos = flight.p1.slice();
            where.shown = flight.p1.slice();
            where.yaw = flight.yaw1;
            where.last = null;
            where.vx = 0;
            where.vy = 0;
            where.vz = 0;
            where.speed = 0;
        }
        setState(STATES.includes(opts.then) ? opts.then : 'stand', {});
        if (typeof opts.onend === 'function') {
            opts.onend();
        }
    };

    /**
     * Measure how fast it is moved.
     *
     * @param {number} dt Seconds.
     */
    const measure = (dt) => {
        const p = where.pos;
        if (where.last && dt > 0) {
            const raw = [0, 1, 2].map((k) => (p[k] - where.last[k]) / dt);
            const jumped = Math.hypot(raw[0], raw[1], raw[2]) > 12;
            const k = jumped ? 1 : 1 - Math.exp(-dt / 0.12);
            where.vx += ((jumped ? 0 : raw[0]) - where.vx) * k;
            where.vy += ((jumped ? 0 : raw[1]) - where.vy) * k;
            where.vz += ((jumped ? 0 : raw[2]) - where.vz) * k;
        }
        where.last = p.slice();
        where.speed = Math.hypot(where.vx, where.vz);
    };

    /**
     * Take the steps on.
     *
     * @param {number} dt Seconds.
     */
    const pace = (dt) => {
        const forced = ['walk', 'trot', 'run'].includes(current.name);
        let v = where.speed;
        if (forced && v < 0.05) {
            v = Number(current.opts.speed) > 0 ? Number(current.opts.speed)
                : S.gait.speed * ({trot: 1.7, run: 3}[current.name] || 1);
        }
        const active = forced || (current.name === 'move' && v > (gait.moving > 0 ? 0.03 : 0.06));
        gait.moving = clamp(gait.moving + (active ? dt : -dt) / 0.18, 0, 1);
        gait.speed = v;
        const ahead = where.vx * -Math.sin(where.yaw) + where.vz * -Math.cos(where.yaw);
        const way = where.speed > 0.05 && ahead < 0 ? -1 : 1;
        const beats = Math.min(7, (v * S.gait.duty) / strideAt(v));
        gait.phase = (gait.phase + way * dt * beats + 1) % 1;
    };

    /**
     * Where it is now, and which way it faces.
     *
     * @returns {number} Its yaw.
     */
    const place = () => {
        height = 0;
        if (!flight) {
            where.shown = where.pos.slice();
            if (current.name === 'fly') {
                // Shown flying where it is put: how far down the floor is isn't known, so a faint shadow.
                height = 0.6;
            }
            return where.yaw;
        }
        const j = flight;
        const t = T - current.t0;
        const turn = Math.atan2(Math.sin(j.yaw1 - j.yaw0), Math.cos(j.yaw1 - j.yaw0));
        const [s, up] = flightAt(j, clamp((t - j.crouch) / j.air, 0, 1));
        where.shown = [lerp(j.p0[0], j.p1[0], s), j.p0[1] + up, lerp(j.p0[2], j.p1[2], s)];
        height = Math.max(0, up - (s > 0.5 ? j.rise : 0));
        return j.yaw0 + turn * smooth(t / 0.3);
    };

    /**
     * Take the motion on and show it.
     *
     * @param {number} now Time (ms).
     * @param {boolean} force Write the mesh even if it was not seen since the last update.
     */
    const update = (now, force = false) => {
        if (!Number.isFinite(now)) {
            return;
        }
        const dt = clock === null ? 0 : clamp((now - clock) / 1000, 0, 0.1);
        T = now / 1000;
        if (clock === null) {
            current.t0 = T;
            blendstart = T - 10;
        }
        clock = now;
        measure(dt);
        pace(dt);
        const perched = where.onperch ? 1 : 0;
        where.perch = still || flight || dt === 0 ? perched : clamp(where.perch + (perched * 2 - 1) * dt / 0.35, 0, 1);
        if (T - current.t0 >= current.length) {
            finish();
        }
        const yaw = place();
        if (still && written && (MOVING.includes(current.name) || where.speed > RESTING)) {
            // On its way, and less motion is wanted: it stays shown where it rested last.
            return;
        }
        group.position.set(where.shown[0], where.shown[1], where.shown[2]);
        group.rotation.set(0, yaw, 0);
        let p = statePose();
        const w = still ? 1 : smooth((T - blendstart) / blendtime);
        if (from && w < 1) {
            p = mixPose(from, p, w);
        } else {
            from = null;
        }
        lastpose = p;
        if (force || !cull || seen || !written) {
            build(p);
            seen = false;
            written = true;
        }
    };

    return {
        /** @type {Object} THREE.Group: add it to the room. */
        group: group,

        /**
         * Say where it is.
         *
         * @param {Object} pose {position: [x, y, z] under its feet, yaw (radians), perch (true: it stands on a perch, false:
         *     on the floor; left out: as before)}
         */
        setPose(pose) {
            if (!pose || flight) {
                return;
            }
            if (Array.isArray(pose.position) && pose.position.length === 3 && pose.position.every(Number.isFinite)) {
                where.pos = pose.position.slice();
                if (!where.placed) {
                    where.placed = true;
                    where.shown = where.pos.slice();
                    group.position.set(where.pos[0], where.pos[1], where.pos[2]);
                }
            }
            if (Number.isFinite(pose.yaw)) {
                where.yaw = pose.yaw;
            }
            if (typeof pose.perch === 'boolean') {
                where.onperch = pose.perch;
            }
        },

        setState: setState,

        /**
         * Show it only where it rests, turning its head at most (for a visitor who wants less motion), or as it is.
         *
         * @param {boolean} on Whether less motion is wanted.
         */
        setStill(on) {
            still = !!on;
        },

        /**
         * Do something once: 'flap' (beat the wings on the spot), 'stretch', 'preen', 'peck' or 'talk'.
         *
         * @param {string} name Which.
         * @returns {boolean} False for one it doesn't know.
         */
        move(name) {
            if (name === 'flap') {
                flapat = T;
                return true;
            }
            return ['stretch', 'preen', 'peck', 'talk'].includes(name) && setState(name, {});
        },

        update: update,

        /**
         * Wear another coat.
         *
         * @param {string} name One of COATS[kind].
         * @returns {boolean} False for one it doesn't have.
         */
        setCoat(name) {
            if (!COATS[kind].includes(name)) {
                return false;
            }
            coatname = name;
            paint(name);
            return true;
        },

        /**
         * What it is doing and where it is.
         *
         * @returns {Object} {kind, state, coat, busy, position, speed, gait, triangles}
         */
        status() {
            return {kind: kind, state: current.name, coat: coatname, busy: current.length < Infinity,
                position: where.shown.slice(), speed: where.speed, gait: gait.moving > 0.5 ? 'walk' : null,
                triangles: corners / 3 + (shadow ? 60 : 0)};
        },

        /** Free everything it made. */
        dispose() {
            group.removeFromParent();
            geometry.dispose();
            material.dispose();
            if (shadow) {
                shadow.geometry.dispose();
                shadow.material.dispose();
            }
            parts.length = 0;
        },
    };
};
