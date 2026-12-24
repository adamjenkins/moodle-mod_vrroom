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
 * The numbers of the eye: how it focuses, how wide its pupil is, where the image falls.
 *
 * Lengths in mm, powers in dioptres. Along the axis z runs from the front of the cornea to the retina, x to the person's right,
 * y up.
 * The optics are the Arizona eye model (dev-docs phenomena/facts/17-eye.md); the ring and the width of the lens are measured.
 *
 * @module     vrroomsim_phenomena/eye/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'near', min: 15, max: 100, step: 5, start: 25},
    {id: 'light', min: 0, max: 2, step: 1, start: 1},
    {id: 'focus', min: 0, max: 1, step: 1, start: 1},
];

/** Seconds of one round: far, near, far again, light and dark, a spot across the blind spot. */
const ROUND = 28;

/** The three brightnesses, in cd/m2, as their power of ten. */
const LIGHTS = [0, 2, 4];

/** What the pupil looks at: a field 60 degrees across, in square degrees. */
const FIELD = 2827;

/**
 * The person's age, and mm the pupil narrows for each dioptre of focusing (it varies widely). That was measured on pupils 4 to 7 mm
 * wide: narrower ones are left as they are.
 */
const AGE = 20;
const NARROWS = 0.45;
const MEASURED = 4;

/** The narrowest pupil, in mm. */
const LEAST = 2;

/** The cornea and what is behind it. */
const CORNEA = {front: 7.8, back: 6.5, thick: 0.55, conic: -0.25, index: 1.377};
const AQUEOUS = 1.337;
const VITREOUS = 1.336;
const VITREOUSLENGTH = 16.713;
const RETINA = 13.4;

/** As far out from the axis as the faces of the lens follow their formula; from there a round edge closes it. */
const FACES = 1.8;

/**
 * The edge is round with this radius (mm), and its widest place lies so far back, as part of the thickness, a little more for each
 * dioptre: drawn after the measured outline of whole lenses.
 */
const EDGE = {radius: 0.85, at: 0.41, more: 0.003};

/** The optic disc from the middle of the fovea, and the part of it that is blind whichever way its longer side lies. */
const DISC = {aside: 4.5, up: 0.8, across: 1.75};

const smooth = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/**
 * A value that goes from one stop to the next, smoothly.
 *
 * @param {number} at
 * @param {Array} stops [[at, value], ...]
 * @returns {number}
 */
const track = (at, stops) => {
    const next = stops.findIndex(([t]) => t > at);
    if (next < 1) {
        return stops[next ? stops.length - 1 : 0][1];
    }
    const [[from, a], [to, b]] = [stops[next - 1], stops[next]];
    return a + (b - a) * smooth((at - from) / (to - from));
};

/**
 * The lens and the ring round it when the eye is focused this near.
 *
 * @param {number} a Accommodation, in dioptres.
 * @returns {Object}
 */
export const lens = (a) => {
    const [width, ring] = [9.42 - 0.075 * a, 11.84 - 0.105 * a];
    return {
        front: {at: CORNEA.thick + 2.97 - 0.04 * a, radius: 12 - 0.4 * a, conic: -7.518749 + 1.28572 * a},
        back: {at: CORNEA.thick + 2.97 + 3.767, radius: 5.224557 - 0.2 * a, conic: -1.353971 - 0.431762 * a},
        thick: 3.767 + 0.04 * a,
        index: 1.42 + 0.00256 * a - 0.00022 * a * a,
        width, ring,
        gap: (ring - width) / 2,
    };
};

/**
 * How far a face lies behind its pole, this far out from the axis.
 *
 * @param {number} h How far out, in mm.
 * @param {Object} face {radius, conic}
 * @returns {number}
 */
const sag = (h, face) => h * h / (face.radius * (1 + Math.sqrt(1 - (1 + face.conic) * h * h / (face.radius * face.radius))));

/**
 * How steep a face is there.
 *
 * @param {number} h How far out, in mm.
 * @param {Object} face {radius, conic}
 * @returns {number}
 */
const slope = (h, face) => h / (face.radius * Math.sqrt(1 - (1 + face.conic) * h * h / (face.radius * face.radius)));

/**
 * How sharply a face is bent there: the change of slope().
 *
 * @param {number} h How far out, in mm.
 * @param {Object} face {radius, conic}
 * @returns {number}
 */
const bend = (h, face) => 1 / (face.radius * Math.pow(1 - (1 + face.conic) * h * h / (face.radius * face.radius), 1.5));

/**
 * The round edge of one side of the lens: a line that begins as the face ends, as steep and as bent, and closes with a round end.
 *
 * With x the way in from the widest place and y the way from its plane, y squared is 2 R x + a x^2 + b x^3 + c x^4.
 *
 * @param {number} pole From that plane to the pole of the face.
 * @param {Object} face {radius, conic}
 * @param {number} wide The way in where the face ends.
 * @returns {Function} x to y
 */
const rim = (pole, face, wide) => {
    const [y, steep, bent] = [pole - sag(FACES, face), slope(FACES, face), -bend(FACES, face)];
    // What is left for the last three terms to give: value, slope and change of slope, in units of the way.
    const p = y * y - 2 * EDGE.radius * wide;
    const q = (2 * y * steep - 2 * EDGE.radius) * wide;
    const r = (2 * steep * steep + 2 * y * bent) * wide * wide;
    const [a, b, c] = [6 * p - 3 * q + r / 2, -8 * p + 5 * q - r, 3 * p - 2 * q + r / 2];
    return (x) => {
        const k = x / wide;
        return Math.sqrt(Math.max(0, 2 * EDGE.radius * x + k * k * (a + k * (b + k * c))));
    };
};

/**
 * The outline of the lens, from the front pole over the edge to the back pole.
 *
 * @param {number} a Accommodation, in dioptres.
 * @param {number} steps Points on each face, and on each half of the edge.
 * @returns {Array} [[out from the axis, z], ...]
 */
export const outline = (a, steps = 9) => {
    const {front, back, width} = lens(a);
    const edge = width / 2;
    const middle = front.at + (EDGE.at + EDGE.more * a) * (back.at - front.at);
    const face = (one, way) => Array.from({length: steps}, (_, i) => {
        const h = FACES * i / steps;
        return [h, one.at + way * sag(h, one)];
    });
    const side = (one, way) => {
        const y = rim(Math.abs(one.at - middle), one, edge - FACES);
        // Closer together where it is rounder.
        return Array.from({length: steps}, (_, i) => (edge - FACES) * (1 - i / steps) ** 2)
            .map((x) => [edge - x, middle - way * y(x)]);
    };
    return [...face(front, 1), ...side(front, 1), [edge, middle], ...side(back, -1).reverse(), ...face(back, -1).reverse()];
};

/**
 * The four faces light goes through: [radius, index behind it, way to the next].
 *
 * @param {number} a Accommodation, in dioptres.
 * @returns {Array}
 */
const faces = (a) => {
    const l = lens(a);
    return [[CORNEA.front, CORNEA.index, CORNEA.thick], [CORNEA.back, AQUEOUS, l.front.at - CORNEA.thick],
        [l.front.radius, l.index, l.thick], [-l.back.radius, VITREOUS, 0]];
};

/**
 * A ray near the axis through some of the faces.
 *
 * @param {Array} through
 * @param {number} y How far from the axis it arrives.
 * @param {number} u How steep it arrives.
 * @param {number} n The index it comes from.
 * @returns {Object} {y, u, n, heights} behind the last face
 */
const trace = (through, y, u, n = 1) => through.reduce((ray, [radius, index, way]) => {
    const bent = (ray.n * ray.u - ray.y * (index - ray.n) / radius) / index;
    return {y: ray.y + way * bent, u: bent, n: index, heights: [...ray.heights, ray.y]};
}, {y, u, n, heights: []});

/**
 * What some faces do to light together, in dioptres.
 *
 * @param {Array} through The faces.
 * @param {number} n The index light comes from.
 * @returns {number}
 */
const strength = (through, n = 1) => {
    const ray = trace(through, 1, 0, n);
    return -1000 * ray.n * ray.u;
};

/**
 * The eye focused for one distance, looking at a thing at another.
 *
 * @param {number} a Accommodation, in dioptres.
 * @param {number} thing One over the distance of the thing in metres; 0 is far away.
 * @returns {Object} {power, cornea, lens (dioptres), image, retina (mm behind the lens),
 *     behind (mm the image lies behind the retina)}
 */
export const optics = (a, thing) => {
    const all = faces(a);
    const ray = trace(all, 1, thing / 1000);
    const image = -ray.y / ray.u;
    return {power: strength(all), cornea: strength(all.slice(0, 2)), lens: strength(all.slice(2), AQUEOUS),
        image, retina: VITREOUSLENGTH, behind: image - VITREOUSLENGTH};
};

/** How high the thing looks, from its middle to its top, as a slope: 5 degrees. */
const HIGH = Math.tan(5 * Math.PI / 180);

/**
 * How far in front of its vertex the retina is, this far out from the axis.
 *
 * @param {number} h
 * @returns {number}
 */
const retina = (h) => VITREOUSLENGTH - sag(h, {radius: RETINA, conic: 0});

/**
 * A line of light from an end of the thing through the pupil.
 *
 * @param {number} a Accommodation, in dioptres.
 * @param {number} thing One over the distance of the thing in metres.
 * @param {number} end 1 for its top, -1 for its foot.
 * @param {number} pass How far above the axis it goes through the pupil, in mm.
 * @returns {Object} {points: [[z, y], ...] at the four faces and on the retina, focus: [z, y] where all from this end meet,
 *     steep: how much it rises for each mm on its way to the cornea}
 */
export const beam = (a, thing, end, pass) => {
    const l = lens(a);
    const through = (y) => trace(faces(a), y, y * thing / 1000 - end * HIGH);
    // Where a line crosses the pupil follows evenly from where it meets the cornea.
    const [none, one] = [through(0).heights[2], through(1).heights[2]];
    const y0 = (pass - none) / (one - none);
    const {y, u, heights} = through(y0);
    const at = [[0, CORNEA.front, CORNEA.conic, 1], [CORNEA.thick, CORNEA.back, CORNEA.conic, 1],
        [l.front.at, l.front.radius, l.front.conic, 1], [l.back.at, l.back.radius, l.back.conic, -1]];
    const far = retina(y + u * VITREOUSLENGTH);
    const image = optics(a, thing).image;
    return {
        points: [...heights.map((h, i) => [at[i][0] + at[i][3] * sag(h, {radius: at[i][1], conic: at[i][2]}), h]),
            [l.back.at + far, y + u * far]],
        focus: [l.back.at + image, y + u * image],
        steep: y0 * thing / 1000 - end * HIGH,
    };
};

/**
 * How wide the pupil is.
 *
 * @param {number} light In cd/m2.
 * @param {number} a Accommodation, in dioptres: looking near narrows a wide pupil too.
 * @param {number} age
 * @returns {number} mm
 */
export const pupil = (light, a = 0, age = AGE) => {
    const f = Math.pow(light * FIELD / 846, 0.41);
    const wide = 7.75 - 5.75 * f / (f + 2);
    const looking = Math.min(8, Math.max(LEAST, wide + (age - 28.58) * (0.021323 - 0.0095623 * wide)));
    return looking - Math.max(0, Math.min(NARROWS * a, looking - MEASURED));
};

/**
 * How long the eye is, from the front of the cornea to the retina.
 *
 * @param {number} a Accommodation, in dioptres.
 * @returns {number}
 */
export const long = (a) => lens(a).back.at + VITREOUSLENGTH;

/**
 * Where the image of a far thing falls.
 *
 * @param {number} right How far to the person's right the thing stands, in degrees.
 * @param {number} up How far up.
 * @returns {Object} {x, y} mm from the middle of the fovea
 */
export const falls = (right, up) => {
    const [size, turn] = [1000 / optics(0, 0).power, Math.PI / 180];
    return {x: -size * Math.tan(right * turn) + 0, y: -size * Math.tan(up * turn) + 0};
};

/**
 * The middle of the optic disc, from the middle of the fovea.
 *
 * @param {string} side Which eye: 'right' or 'left'.
 * @returns {Object} {x, y} mm; the nose is on the left of a right eye
 */
export const disc = (side = 'right') => ({x: side === 'left' ? DISC.aside : -DISC.aside, y: DISC.up});

/**
 * A line of light from a small far light at the side, through the middle of the pupil.
 *
 * @param {number} right How far to the person's right it stands, in degrees.
 * @param {number} up How far up.
 * @param {number} a Accommodation, in dioptres.
 * @returns {Object} {points: [{x, y, z}, ...] at the four faces and on the retina,
 *     steep: {x, y} for each mm on its way to the cornea}
 */
export const aside = (right, up, a) => {
    const turn = Math.PI / 180;
    const one = beam(a, 0, 1, 0);
    // Near the axis all follows evenly from how steep it comes.
    const [x, y] = [right, up].map((angle) => -Math.tan(angle * turn));
    const reach = one.points.map(([, h]) => -h / HIGH);
    const all = faces(a);
    const l = lens(a);
    const poles = [0, all[0][2], l.front.at, l.back.at, long(a)];
    return {points: reach.map((k, i) => ({x: k * x + 0, y: k * y + 0, z: poles[i]})), steep: {x, y}};
};

/** Which way a far thing stands when its image falls on the middle of the disc of the right eye: {right, up} in degrees. */
const toDisc = () => {
    const [{x, y}, size] = [disc(), 1000 / optics(0, 0).power];
    return {right: Math.atan(-x / size) * 180 / Math.PI, up: Math.atan(-y / size) * 180 / Math.PI};
};

export const rate = () => 1 / ROUND;

// Only what happens with these settings: an eye that cannot focus does not, and light that is there already does not come.
export const moments = (v) => Object.assign({far: 0.05, unfocused: 0.21}, v.focus ? {contracts: 0.305, sharp: 0.41} : {},
    v.light < 2 ? {bright: 0.61} : {}, v.light > 0 ? {dim: 0.72} : {}, {blindspot: 0.94});

/**
 * How long what a moment's title says goes on: then the object, the light or the muscle changes.
 *
 * @returns {Object} In turns.
 */
export const lasts = () => ({far: 0.039, unfocused: 0.039, contracts: 0.035, sharp: 0.039,
    bright: 0.03, dim: 0.05, blindspot: 0.018});

export const state = (turn, v) => {
    const at = turn - Math.floor(turn);
    const thing = 100 / v.near;
    const comes = track(at, [[0.09, 0], [0.18, 1], [0.45, 1], [0.53, 0]]);
    const focused = v.focus ? track(at, [[0.25, 0], [0.36, 1], [0.45, 1], [0.53, 0]]) : 0;
    const own = LIGHTS[v.light];
    // Light and dark come while the eye looks far, so that nothing else changes the pupil.
    const light = Math.pow(10, track(at, [[0.55, own], [0.58, LIGHTS[2]], [0.64, LIGHTS[2]], [0.68, LIGHTS[0]],
        [0.77, LIGHTS[0]], [0.81, own]]));
    const a = focused * thing;
    const see = optics(a, comes * thing);
    const wide = pupil(light, a);
    // A small light goes by at the side, on the temple's side of the right eye.
    const side = toDisc();
    const spot = {shown: at >= 0.88 && at < 1, right: side.right + (at - 0.94) / 0.06 * 9, up: side.up};
    const image = falls(spot.right, spot.up);
    const {x, y} = disc();
    // From the top of the thing and from its foot, through both edges and the middle of the pupil.
    const beams = [1, -1].map((end) => [-1, 0, 1].map((k) => beam(a, comes * thing, end, k * wide / 2)));
    const middle = (one) => one[1].points[4][1];
    return {
        a, light, comes, thing: comes * thing, near: thing,
        lens: lens(a), outline: outline(a), optics: see, pupil: wide,
        // 1: as tight as they are when the eye rests. Only that they slacken is known, not by how much.
        tension: (lens(a).gap - lens(10).gap) / (lens(0).gap - lens(10).gap),
        beams, picture: {top: middle(beams[0]), foot: middle(beams[1]),
            blur: Math.abs(beams[0][0].points[4][1] - beams[0][2].points[4][1])},
        // From dim to bright: 0 to 1.
        lit: Math.log10(light) / LIGHTS[2],
        spot: Object.assign(spot, {image, line: aside(spot.right, spot.up, a),
            seen: spot.shown && Math.hypot(image.x - x, image.y - y) > DISC.across / 2}),
    };
};

/** Nearer to the retina than this the image counts as sharp: the model's own error is up to 0.026 mm. */
const SHARP = 0.03;

export const measure = (s) => ({
    object: Number(s.comes > 0) + Number(s.comes >= 1),
    muscle: s.a > 0 ? 1 : 0,
    zonules: s.a > 0 ? 1 : 0,
    eyepower: s.optics.power,
    corneapower: s.optics.cornea,
    lenspower: s.optics.lens,
    pupil: s.pupil,
    image: Math.abs(s.optics.behind) < SHARP ? 0 : 1,
    spot: s.spot.shown ? 2 - Number(s.spot.seen) : 0,
});
