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
 * The shape of the eye's coats, iris and ciliary body, in mm: lines from the axis outward, to be turned round it.
 *
 * Where: `from` is the way round the axis, in radians from straight up; `side` is 1 on the side of the nose, -1 on the side of the
 * temple. Along a coat a place is given in degrees seen from the middle of the globe: 0 is the front, 180 the back pole.
 * The measured thicknesses are from dev-docs phenomena/facts/17-eye.md; between two of them the line is smooth.
 *
 * @module     vrroomsim_phenomena/eye/shape
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The globe: where its middle is behind the front of the cornea, and its outside. It is a little longer towards the back. */
const MIDDLE = 13.03;
const OUTSIDE = 12;
const BACK = 12.38;

/** The faces of the cornea: [behind the front, radius, conic]; half its width and half its height; its thickness at the edge. */
const CORNEA = {front: [0, 7.8, -0.25], back: [0.55, 6.5, -0.25], wide: 6, high: 5.5, edge: 0.7};

/** From the edge of the cornea to the front end of the retina: midway between nose (5.75) and temple (6.5), and what is less. */
const ORA = {way: 6.125, aside: 0.375};

/** Thicknesses: [degrees, mm]. */
const SCLERA = [[34, 0.5], [59, 0.43], [90, 0.42], [159, 0.86], [180, 0.94]];
const CHOROID = [[156, 0.15], [180, 0.29]];
const RETINA = [[60, 0.08], [90, 0.2], [166, 0.28], [176.4, 0.32], [179.2, 0.18]];

/** The ciliary body with its ridges, and the muscle in it: [degrees, mm]. */
const BODY = [[33, 0.35], [34, 0.65], [35, 1.05], [36, 1.42], [37.5, 1.25], [39.5, 0.85], [41.5, 0.52], [44, 0.38], [49.5, 0.26],
    [55, 0.17], [60, 0.12]];
const MUSCLE = [[33, 0.22], [34.5, 0.5], [36, 0.58], [38.5, 0.53], [44, 0.28], [49.5, 0.14], [55, 0.03]];
const EDGE = 36;

/** The iris: [part of the way from the pupil to its root, mm]; where its root is. */
const IRIS = [[0, 0.5], [0.07, 0.72], [0.5, 0.52], [0.93, 0.42], [1, 0.28]];
const ROOT = {r: 6.1, z: 3.62};

/** Between iris and lens, between a clear filling and its wall, how thick the dark in the pupil and its outline are drawn. */
const GAP = 0.1;
const FREE = 0.03;
const DARK = 0.02;

const DEGREE = Math.PI / 180;

const smooth = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/**
 * A value between measured places.
 *
 * @param {Array} list [[place, value], ...]
 * @param {number} at
 * @returns {number}
 */
const between = (list, at) => {
    const next = list.findIndex(([x]) => x > at);
    if (next < 1) {
        return list[next ? list.length - 1 : 0][1];
    }
    const [[from, a], [to, b]] = [list[next - 1], list[next]];
    return a + (b - a) * smooth((at - from) / (to - from));
};

/**
 * Where a face of the cornea or lens is, this far from the axis.
 *
 * @param {number} r
 * @param {Array} of [behind the front of the cornea, radius, conic]
 * @returns {number}
 */
const face = (r, of) => {
    const [at, radius, conic] = of;
    return at + r * r / (radius * (1 + Math.sqrt(1 - (1 + conic) * r * r / (radius * radius))));
};

/**
 * How far from the axis the edge of the cornea is: it is wider than high.
 *
 * @param {number} from
 * @returns {number}
 */
export const edge = (from) => CORNEA.wide * CORNEA.high /
    Math.hypot(CORNEA.high * Math.sin(from), CORNEA.wide * Math.cos(from));

/**
 * A place in the wall of the globe.
 *
 * @param {number} at Degrees.
 * @param {number} deep How deep under the outside.
 * @param {number} from
 * @returns {Array} [r, z]
 */
const wall = (at, deep, from) => {
    const [sin, cos] = [Math.sin(at * DEGREE), Math.cos(at * DEGREE)];
    let [r, z] = [OUTSIDE * sin, MIDDLE - (at > 90 ? BACK : OUTSIDE) * cos];
    if (at < 60) {
        // Above and below, the white comes further in over the clear part: it bends to meet the cornea.
        const rim = edge(from);
        z += (face(rim, CORNEA.front) - MIDDLE + Math.sqrt(OUTSIDE ** 2 - rim ** 2)) * smooth((8 - r) / (8 - rim));
    }
    const [x, y] = [r, z - MIDDLE];
    const long = Math.hypot(x, y);
    return [r - deep * x / long, z - deep * y / long];
};

/**
 * Where the wall meets the cornea, in degrees.
 *
 * @param {number} from
 * @returns {number}
 */
const limbus = (from) => Math.asin(edge(from) / OUTSIDE) / DEGREE;

/**
 * Where the retina ends in front, in degrees.
 *
 * @param {number} from
 * @param {number} side
 * @returns {number}
 */
export const ora = (from, side) => limbus(from) + (ORA.way - side * ORA.aside * Math.sin(from)) / OUTSIDE / DEGREE;

const deep = {
    sclera: (at, from) => {
        const start = limbus(from);
        // As thick as the cornea where they meet.
        return at < start + 5 ? CORNEA.edge + (0.5 - CORNEA.edge) * smooth((at - start) / 5) : between(SCLERA, at);
    },
    choroid: (at) => between(CHOROID, at),
    retina: (at) => between(RETINA, at),
};

/** The inside of each coat. */
const inside = {
    sclera: (at, from) => wall(at, deep.sclera(at, from), from),
    choroid: (at, from) => wall(at, deep.sclera(at, from) + deep.choroid(at), from),
    retina: (at, from, lift = 0) => wall(at, deep.sclera(at, from) + deep.choroid(at) + deep.retina(at) + lift, from),
};

/** The front of the vitreous: hollow this far out, from there on without a fold to where the retina ends. */
const HOLLOW = {r: 4.8, z: 7.4, bent: 0.045};
const outward = (x, r, z) => {
    const [wide, from] = [r - HOLLOW.r, HOLLOW.z - HOLLOW.bent * HOLLOW.r ** 2];
    const [k, steep] = [(x - HOLLOW.r) / wide, -2 * HOLLOW.bent * HOLLOW.r * wide];
    return from + (z - from) * smooth(k) + steep * k * (1 - k) ** 2;
};

/** From the back pole forward: close together in the pit of the fovea. */
const STEPS = [180, 179.6, 179.2, 178.7, 178.1, 177.5, 176.9, 176.4, 175.2, 173, 170, 166, 162, 158, 153.5, 149,
    144.5, 140, 135.5, 131, 126.5, 122, 117.5, 113, 108.5, 104, 99.5, 95, 90, 87.5, 85, 82.5, 80, 77.5, 75,
    72.5, 70, 67.8, 65.8, 63.8, 61.9];

/**
 * A coat from the back pole to where it ends.
 *
 * @param {number} end Degrees.
 * @param {Function} of (degrees) to [r, z]
 * @returns {Array}
 */
const coat = (end, of) => [...STEPS.map((at) => (at > 90 ? at : end + (at - 60) / 30 * (90 - end))), end + 1.5, end].map(of);

/** How many points the line of a coat has. */
export const COAT = STEPS.length + 2;

/** Points along the cornea, the iris, the ciliary body and the muscle. */
export const COUNT = {cornea: 16, iris: 10, body: 13, muscle: 10, dark: 5, edge: 2, aqueous: 18, fovea: 9};

const line = (count, of) => Array.from({length: count}, (_, i) => of(i / (count - 1)));

/**
 * The back of the cornea, which ends on one line with the inside of the sclera.
 *
 * @param {number} k 0 in the middle to 1 at the edge
 * @param {number} from
 * @returns {Array} [r, z]
 */
const behind = (k, from) => {
    const [r, z] = inside.sclera(limbus(from), from);
    return [r * k, face(r * k, CORNEA.back) + (z - face(r, CORNEA.back)) * smooth((k - 0.5) / 0.5)];
};

/**
 * What does not move.
 *
 * @param {number} side
 * @returns {Object} {id: [front, back]}, each a function of `from` to [[r, z], ...]
 */
export const still = (side) => ({
    sclera: [(from) => coat(limbus(from), (at) => inside.sclera(at, from)),
        (from) => coat(limbus(from), (at) => wall(at, 0, from))],
    choroid: [(from) => coat(ora(from, side), (at) => inside.choroid(at, from)),
        (from) => coat(ora(from, side), (at) => inside.sclera(at, from))],
    retina: [(from) => coat(ora(from, side), (at) => inside.retina(at, from)),
        (from) => coat(ora(from, side), (at) => inside.choroid(at, from))],
    fovea: [() => STEPS.slice(0, COUNT.fovea).map((at) => inside.retina(Math.max(at, 176.4), 0, 0.02)),
        () => STEPS.slice(0, COUNT.fovea).map((at) => inside.retina(Math.max(at, 176.4), 0, -0.03))],
    cornea: [(from) => line(COUNT.cornea, (k) => [edge(from) * k, face(edge(from) * k, CORNEA.front)]),
        (from) => line(COUNT.cornea, (k) => behind(k, from))],
    vitreous: [(from) => {
        const [r, z] = inside.retina(ora(from, side), from, FREE);
        return line(COAT, (k) => {
            // Hollow where the lens lies in it.
            const x = r * k;
            return [x, x < HOLLOW.r ? HOLLOW.z - HOLLOW.bent * x * x : outward(x, r, z)];
        });
    }, (from) => coat(ora(from, side), (at) => inside.retina(at, from, FREE))],
});

/**
 * The inner face of the ciliary body.
 *
 * @param {number} at Degrees.
 * @param {number} from
 * @param {number} ring Half the width of the ring.
 * @returns {Array} [r, z]
 */
export const ciliary = (at, from, ring) => {
    const first = wall(EDGE, deep.sclera(EDGE, from) + between(BODY, EDGE), from)[0];
    const [r, z] = wall(at, deep.sclera(at, from) + between(BODY, at), from);
    // Contracted, the muscle draws the ridged part in, most at its innermost edge.
    return [r + (ring - first) * (at < EDGE ? smooth((at - 32) / 4) : smooth((44 - at) / 8)), z];
};

/** How far the valleys between the ridges stand back from them: [degrees, mm]. */
const VALLEYS = [[33.5, 0], [35, 0.3], [36, 0.5], [38, 0.5], [41, 0.12], [42.5, 0]];

export const valley = (at) => between(VALLEYS, at);

/** Where the points of the ciliary body are, in degrees; three more follow, the last where the retina begins. */
export const ALONG = [33, 33.6, 34.3, 35, 36, 37.5, 39.5, 41.5, 44, 49.5, 52, 55, 60];

/**
 * The front of the aqueous humour: along the back of the cornea, then along the sclera into the corner at the root of the iris.
 *
 * @param {number} from
 * @returns {Array} [[r, z], ...]
 */
const chamber = (from) => [...line(COUNT.aqueous - 3, (k) => behind(k * 0.985, from)).map(([r, z]) => [r, z + FREE]),
    ...[0.4, 0.7, 1].map((k) => wall(limbus(from) + (32.6 - limbus(from)) * k,
        deep.sclera(limbus(from) + (32.6 - limbus(from)) * k, from) + FREE, from))];

/** The clear front of the eye where it is cut: an outline [[z, y], ...] that all of the cornea and the aqueous humour lie in. */
export const opening = () => {
    const up = line(24, (k) => [face(CORNEA.high * k, CORNEA.front) - 0.05, CORNEA.high * k]);
    return [...up.slice(1).reverse().map(([z, y]) => [z, -y]), ...up, [ROOT.z, ROOT.r], [ROOT.z, -ROOT.r]];
};

/**
 * What moves.
 *
 * @param {Object} s The model's state.
 * @param {number} side
 * @returns {Object} {id: [front, back]}
 */
export const moving = (s, side) => {
    const lens = [s.lens.front.at, s.lens.front.radius, s.lens.front.conic];
    const [hole, ring] = [s.pupil / 2, s.lens.ring / 2];
    const rest = face(Math.min(3, hole), lens) - GAP;
    // The back of the iris, then its front.
    const back = (k) => [hole + (ROOT.r - hole) * k, rest + (ROOT.z - rest) * k * k];
    const front = (k) => [back(k)[0], back(k)[1] - between(IRIS, k)];
    const irisat = [0, 0.03, 0.07, 0.15, 0.28, 0.42, 0.57, 0.72, 0.93, 1];
    const places = (end) => ALONG.slice(0, 10).concat([(49.5 + end) / 2, end - 1.2, end]);
    const inner = (at, from) => ciliary(at, from, ring);
    const muscle = (at, from) => {
        const [body, bare] = [inner(at, from), wall(at, deep.sclera(at, from) + between(BODY, at), from)];
        const [r, z] = wall(at, deep.sclera(at, from) + between(MUSCLE, at), from);
        return [r + body[0] - bare[0], z];
    };
    // Just off the sclera, so that the two never share a face.
    const under = (at, from) => wall(at, deep.sclera(at, from) + FREE, from);
    const fibres = [33, 34, 35, 36, 38, 40.5, 44, 48, 52, 55];
    const pupil = (lift) => () => line(COUNT.dark, (k) => [(hole + 0.05) * k, face(Math.min(3, (hole + 0.05) * k), lens) - lift]);
    return {
        // At its root the front reaches to where muscle and sclera meet.
        iris: [(from) => [...irisat.slice(0, -1).map(front), under(33, from)], () => irisat.map(back)],
        body: [(from) => places(ora(from, side)).map((at) => (at > 55 ? under(at, from) : muscle(at, from))),
            (from) => places(ora(from, side)).map((at) => inner(at, from))],
        muscle: [(from) => fibres.map((at) => under(at, from)), (from) => fibres.map((at) => muscle(at, from))],
        dark: [pupil(0.03 + DARK), pupil(0.03)],
        // A dark line round the opening, just inside the iris.
        edge: [0, 0.12].map((on) => () => [[hole - DARK * 2, front(0)[1] + on], [hole - DARK / 4, front(0)[1] + on]]),
        aqueous: [(from) => chamber(from), (from) => chamber(from).map(([r, z], i, all) => {
            if (r < hole) {
                return [r, face(r, lens) - 0.08];
            }
            const k = Math.min(1, (r - hole) / (ROOT.r - 0.02 - hole));
            // Its last point is in the corner where iris, muscle and sclera meet.
            return i === all.length - 1 ? [r - DARK, z + DARK] : [Math.min(r, ROOT.r - 0.02), front(k)[1] - FREE];
        })],
    };
};

/**
 * A place on the retina, opposite of how the eye looks.
 *
 * @param {number} h From the axis.
 * @param {number} lift In front of it.
 * @returns {number} z
 */
export const floor = (h, lift = 0) => {
    let [low, high] = [90, 180];
    for (let i = 0; i < 30; i++) {
        const at = (low + high) / 2;
        [low, high] = inside.retina(at, 0, lift)[0] > h ? [at, high] : [low, at];
    }
    return inside.retina(low, 0, lift)[1];
};

/** The middle of the globe on the axis, and how far the outside of its back is from it. */
export const GLOBE = {middle: MIDDLE, back: BACK};
