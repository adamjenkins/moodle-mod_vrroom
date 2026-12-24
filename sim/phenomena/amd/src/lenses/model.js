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
 * The numbers of a thin lens: where the image of an arrow is, how large, and which way three rays go.
 *
 * Lengths in cm, from the middle of the lens; light goes from left to right, up is up. A real image has a distance above 0, on
 * the far side; a virtual one below 0, on the object's side (dev-docs phenomena/facts/20-lenses.md).
 *
 * @module     vrroomsim_phenomena/lenses/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'lens', min: 0, max: 1, step: 1, start: 0},
    {id: 'focal', min: 8, max: 15, step: 1, start: 10},
    {id: 'walk', min: 0, max: 1, step: 1, start: 1},
    {id: 'distance', min: 4, max: 75, step: 0.5, start: 30},
    {id: 'screen', min: 5, max: 60, step: 0.5, start: 20},
    {id: 'cover', min: 0, max: 1, step: 1, start: 0},
    {id: 'follow', min: 0, max: 1, step: 1, start: 1},
];

/** The arrow's height and the lens's radius, cm; the glass's refractive index (crown glass, green light). */
export const ARROW = 1.5;
export const RADIUS = 3.5;
export const GLASS = 1.519;
/** The lens where it is thinnest, cm. */
const THIN = 0.15;

/** The arrow's walk along the bench: where it stops, in focal lengths, and how long it stands and goes (s). */
const STOPS = [['far', 5], ['same', 2], ['nearer', 1.5], ['focus', 1], ['inside', 0.5]];
const STAND = 3;
const GO = 2;
const ROUND = STOPS.length * (STAND + GO);

const smooth = (k) => k * k * (3 - 2 * k);

/**
 * The lens's focal length with its sign: below 0 for a diverging one.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
export const focal = (v) => (v.lens ? -v.focal : v.focal);

/**
 * How far away the image is.
 *
 * @param {number} from The object's distance.
 * @param {number} f
 * @returns {number|null} null: no image, the rays leave the lens parallel
 */
export const image = (from, f) => (from === f ? null : f * from / (from - f));

/**
 * How many times larger the image is; below 0: upside down.
 *
 * @param {number} from
 * @param {number} f
 * @returns {number|null}
 */
export const magnification = (from, f) => (from === f ? null : -image(from, f) / from);

/**
 * A ray's slope behind the lens, which bends it once, at its middle plane.
 *
 * @param {number} slope Before the lens.
 * @param {number} y Where it meets the lens.
 * @param {number} f
 * @returns {number}
 */
export const bent = (slope, y, f) => slope - y / f;

/**
 * The three rays from the arrow's tip.
 *
 * @param {number} from The object's distance.
 * @param {number} f
 * @param {number} height The arrow's.
 * @returns {Array} [{id, y (where it meets the lens), before, after (slopes)}]; without the third when it never meets the lens
 */
export const rays = (from, f, height) => {
    const list = [
        // Parallel to the axis, then through the far focal point (or as if from the near one).
        {id: 'parallel', y: height, before: 0},
        // Through the middle, not bent.
        {id: 'middle', y: 0, before: -height / from},
    ];
    if (from !== f) {
        // Through the near focal point (or aimed at the far one), then parallel to the axis.
        const before = -height / (from - f);
        list.push({id: 'focal', y: height + before * from, before});
    }
    return list.map((ray) => Object.assign(ray, {after: bent(ray.before, ray.y, f)}));
};

/**
 * The width of the spot that the light of one point makes on a screen.
 *
 * @param {number} screen Its distance.
 * @param {number|null} at The image's distance.
 * @param {number} width The lens's.
 * @returns {number}
 */
export const spot = (screen, at, width) => (at === null ? width : width * Math.abs(1 - screen / at));

/**
 * The focal length of a lens in air.
 *
 * @param {number} n The glass's refractive index.
 * @param {number} r1 The first face's radius, above 0 when it bulges toward the object.
 * @param {number} r2 The second face's.
 * @returns {number}
 */
export const lensmaker = (n, r1, r2) => 1 / ((n - 1) * (1 / r1 - 1 / r2));

/**
 * The radius of both faces of a lens that is alike on both sides.
 *
 * @param {number} f
 * @returns {number} below 0 for a lens thinner in the middle
 */
export const face = (f) => 2 * (GLASS - 1) * f;

/**
 * How thick the lens is, at a distance from its middle.
 *
 * @param {number} f
 * @param {number} r cm, up to RADIUS
 * @returns {number} cm
 */
export const thickness = (f, r) => {
    const round = Math.abs(face(f));
    const [here, edge] = [r, RADIUS].map((x) => round - Math.sqrt(round * round - x * x));
    return THIN + 2 * (f > 0 ? edge - here : here);
};

/**
 * Where the arrow is on its walk, in focal lengths.
 *
 * @param {number} t s
 * @returns {number}
 */
const walked = (t) => {
    const i = Math.min(STOPS.length - 1, Math.floor(t / (STAND + GO)));
    const k = (t - i * (STAND + GO) - STAND) / GO;
    const [here, next] = [STOPS[i][1], STOPS[(i + 1) % STOPS.length][1]];
    return k <= 0 ? here : here + (next - here) * smooth(Math.min(1, k));
};

/** The arrow is cut into small squares, so many up its height; the screen shows the light of each. */
const CELLS = 16;
const CELL = ARROW / CELLS;

/**
 * Whether a place belongs to the arrow, as it is drawn: shaft, head and the flag at one side.
 *
 * @param {number} up In heights of the arrow, as the next.
 * @param {number} side
 * @returns {boolean}
 */
const inside = (up, side) => (up <= 0.72 && Math.abs(side) <= 0.09)
    || (up > 0.72 && Math.abs(side) <= 0.24 * (1 - up) / 0.28) || (up >= 0.38 && up <= 0.62 && side > 0 && side <= 0.34);

/** The middles of the squares: [up, to the side]. */
const POINTS = Array.from({length: CELLS}, (_, i) => (i + 0.5) / CELLS).flatMap((up) =>
    Array.from({length: CELLS + 1}, (_, k) => k / CELLS - 0.5).filter((side) => inside(up, side)).map((side) => [up, side]));

/** The least half width of a square's light, cm; and the arrow's distance at which its image, as large as it, is fully bright. */
const LEAST = 0.06;
const FULL = 20;

/**
 * How bright the screen is: each square of the arrow lights a square where the image is sharp, else a round spot.
 *
 * The lens takes in the more light the nearer the arrow is (one over the distance squared); the wider that is spread, the fainter.
 *
 * @param {Object} s What state() gives (from, drawn, spread).
 * @param {Object} v The settings (cover).
 * @param {number[]} list The places to ask for, up and to the side alike (cm from the axis), from the lowest on, equally spaced.
 * @returns {number[]} One for each place up and to the side: list.length lines of list.length, from the lowest on; at most 1
 */
export const brightness = (s, v, list) => {
    // A run of equal light is written down as its two ends, one behind the other, and summed up afterwards.
    const row = list.length + 1;
    const [all, left] = [0, 1].map(() => new Float64Array(list.length * row));
    const spread = Math.abs(s.spread) * RADIUS;
    // Small squares are widened by whole ones, so that as many lie over each other everywhere.
    const small = Math.abs(s.drawn) * CELL / 2;
    const half = small * Math.ceil(LEAST / small);
    const sharp = spread <= half;
    const wide = sharp ? half : spread;
    const each = (FULL / s.from) ** 2 * CELL ** 2 / (sharp ? 4 * half ** 2 : Math.PI * spread ** 2);
    // Beyond the image, light from below is above.
    const turned = s.spread < 0 ? -1 : 1;
    const step = list[1] - list[0];
    const [first, last] = [(x) => Math.max(0, Math.ceil((x - list[0]) / step)),
        (x) => Math.min(list.length - 1, Math.ceil((x - list[0]) / step) - 1)];
    POINTS.forEach(([up, side]) => {
        const [y, z] = [up * s.drawn * ARROW, side * s.drawn * ARROW];
        for (let i = first(y - wide); i <= last(y + wide); i++) {
            const high = list[i] - y;
            const across = sharp ? half : Math.sqrt(Math.max(0, wide * wide - high * high));
            // Where the light of a place is not spread, half of it is still there.
            const rest = sharp ? 0.5 : Number(high * turned <= 0);
            const share = v.cover ? each * rest : each;
            const [from, to] = [i * row + first(z - across), i * row + last(z + across) + 1];
            if (to > from) {
                all[from] += each;
                all[to] -= each;
                left[from] += share;
                left[to] -= share;
            }
        }
    });
    // No brighter than sharp; and so much of that as the lens lets through.
    const lit = new Array(list.length ** 2);
    for (let i = 0; i < list.length; i++) {
        let [full, open] = [0, 0];
        for (let k = 0; k < list.length; k++) {
            full += all[i * row + k];
            open += left[i * row + k];
            lit[i * list.length + k] = full > 1e-9 ? Math.min(1, full) * open / full : 0;
        }
    }
    return lit;
};

export const rate = () => 1 / ROUND;

export const moments = (v) => {
    if (!v.walk) {
        return {placed: 0};
    }
    const at = (i) => (i * (STAND + GO) + STAND / 2) / ROUND;
    return v.lens ? {diverging: at(1)} : Object.fromEntries(STOPS.map(([id], i) => [id, at(i)]));
};

/**
 * Who moves the arrow by hand ends its walk; who moves the screen, that it goes with the image.
 *
 * @param {Object} next
 * @param {Object} before
 * @returns {Object}
 */
export const limit = (next, before) => Object.assign({}, next, next.distance === before.distance ? {} : {walk: 0},
    next.screen === before.screen ? {} : {follow: 0});

/**
 * Where the screen is: where it was put, or at the image, as far as the bench goes. A virtual image is no place for a screen.
 *
 * @param {number|null} at The image's distance.
 * @param {Object} v
 * @returns {number}
 */
const screened = (at, v) => {
    const {min, max} = PARAMS.find((p) => p.id === 'screen');
    if (!v.follow || v.lens) {
        return v.screen;
    }
    return at === null || at < 0 ? max : Math.min(max, Math.max(min, at));
};

export const state = (turn, v) => {
    const f = focal(v);
    const from = v.walk ? walked((turn - Math.floor(turn)) * ROUND) * v.focal : v.distance;
    const at = image(from, f);
    const times = magnification(from, f);
    const screen = screened(at, v);
    const list = rays(from, f, ARROW);
    if (v.cover) {
        // One more through the half that is left.
        const y = -0.6 * RADIUS;
        list.push({id: 'lower', y, before: (y - ARROW) / from, after: bent((y - ARROW) / from, y, f)});
    }
    return {
        f, from, at, times,
        height: times === null ? null : times * ARROW,
        // A ray that passes beside the lens, or meets its covered half, is no light behind it.
        rays: list.map((ray) => Object.assign(ray, {
            meets: Math.abs(ray.y) <= RADIUS,
            through: Math.abs(ray.y) <= RADIUS && !(v.cover && ray.y > 0),
        })),
        // On the screen: how many times larger the arrow's middle rays draw it, and how wide the light of one point is there, in
        // widths of the lens (below 0: what came through the lens above is below).
        drawn: -screen / from,
        spread: at === null ? 1 : 1 - screen / at,
        spot: spot(screen, at, 2 * RADIUS),
        screen,
        light: v.cover ? 0.5 : 1,
        face: face(f),
    };
};

/**
 * What kind of image it is.
 *
 * @param {Object} s What state() gives.
 * @returns {number} 0 none; real and upside down: 1 smaller, 2 as large, 3 larger; virtual and upright: 4 larger, 5 smaller
 */
const kind = (s) => {
    if (s.at === null) {
        return 0;
    }
    const size = Math.abs(s.times);
    if (s.at < 0) {
        return size > 1 ? 4 : 5;
    }
    // Smaller, as large, larger.
    return 2 + (Math.abs(size - 1) < 1e-9 ? 0 : Math.sign(size - 1));
};

export const measure = (s) => ({
    kind: kind(s),
    object: s.from,
    image: s.at,
    times: s.times,
    height: s.height,
    screen: s.screen,
    spot: s.spot * 10,
    light: s.at === null ? null : s.light * 100,
    power: 100 / s.f,
});
