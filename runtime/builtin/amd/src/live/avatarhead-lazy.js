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
 * Head shapes of the avatar beyond the first four (round, square, oval and heart are made in
 * live/avatarmodel-lazy; since 2026-11-28 their lower halves are a tenth shorter, as these are).
 *
 * Contract with live/avatarmodel-lazy (it imports this module; this module imports nothing):
 * - HEAD_SHAPES: the new shape names in the order the designer shows them (the first four are not listed).
 * - formFactor(ux, uy, uz): the face's form (chin, cheekbones, brow ...), applied by avatarmodel's headPoint() to
 *   every shape (unit direction; a factor of the radius).
 * - shapePoint(shape, x, y, z, scale): the point of the head's surface (m, head centre at the
 *   origin, front -Z, up +Y) in the direction (x, y, z), for a shell of size scale (1 = the head;
 *   hair is drawn at 1.03-1.1). Must be continuous and star-shaped from the centre, about the size
 *   of the round head (radius 0.12 m), so the hair, hats, glasses, ears, beard and the face screen
 *   follow it through avatarmodel's headPoint(). Return null for a shape it does not know.
 *
 * How the shapes are made: each is a radial surface, the point in a unit direction u being
 * u / g(u) × scale, where g is the gauge of a super-ellipsoid (a size function that grows
 * linearly along a ray, like a norm) whose half sizes and roundness depend on the direction:
 *
 *     g(u) = ((|x / A|^n + |z / C|^n)^(m / n) + |y / B|^m)^(1 / m)
 *
 * A (half width) changes with the height of the direction (a narrow brow, full cheeks, a wide or
 * a narrow jaw); B is the half height above or below the centre; C the depth to the front or the
 * back; n the roundness seen from above (2, an ellipse, over the whole front half, so the face
 * screen, which avatarmodel bends round an ellipse through the head's side and front extents,
 * always lies in front of the face; squarer at the back for the boxy shapes); m the roundness seen
 * from the front, above and below the centre (2 round, more is squarer, less is more pointed).
 * Every switch happens where its term is zero, so the surface is continuous; a radial surface is
 * star-shaped from the centre by construction.
 *
 * @module     vrroomruntime_builtin/live/avatarhead-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The new shapes: a (half width at the eyes), up and down (half height above and below the
 * centre; down about a tenth shorter than first made since 2026-11-28, so the chin under the
 * lowered mouth of the face layouts stays short), front and back (depth), mu and md (front-view
 * roundness above and below the centre), nb (top-view roundness at the back), brow (width change towards the
 * crown), cheek (fullness of the lower cheeks) and jaw (width change towards the chin), in m or as factors.
 */
const SPECS = Object.freeze({
    // Long: clearly narrower and taller than the oval (0.83 wide to tall; oval 0.9), gently flat sides, a narrow chin.
    'long': Object.freeze({a: 0.092, up: 0.15, down: 0.142, front: 0.112, back: 0.12, mu: 2.4, md: 2.3, nb: 2.2, brow: -0.02,
        cheek: 0, jaw: -0.1}),
    // Wide: broad and a little short, full all round.
    wide: Object.freeze({a: 0.136, up: 0.112, down: 0.1, front: 0.113, back: 0.12, mu: 2.2, md: 2.3, nb: 2.2, brow: 0,
        cheek: 0.02, jaw: 0.02}),
    // Soft: shorter than the round head and widest below the eyes: round full cheeks and jowls, a narrower crown.
    soft: Object.freeze({a: 0.128, up: 0.11, down: 0.108, front: 0.115, back: 0.118, mu: 2, md: 1.9, nb: 2, brow: -0.11,
        cheek: 0.24, jaw: 0.15}),
    // Angular: straight sides from the cheekbones to a square jaw with sharp corners, hollow under the cheekbones; the
    // skull no wider than the jaw.
    angular: Object.freeze({a: 0.116, up: 0.124, down: 0.122, front: 0.113, back: 0.118, mu: 2.3, md: 6, nb: 2.4,
        brow: -0.04, cheek: -0.06, jaw: 0.04}),
    // Rectangle: taller and narrower than the square head, flat sides, square brow and square jaw.
    rectangle: Object.freeze({a: 0.098, up: 0.142, down: 0.134, front: 0.112, back: 0.12, mu: 3.6, md: 3.8, nb: 3.4,
        brow: 0, cheek: 0, jaw: 0}),
    // Diamond: widest at the cheekbones, narrow brow, narrow pointed chin.
    diamond: Object.freeze({a: 0.126, up: 0.13, down: 0.124, front: 0.113, back: 0.118, mu: 2, md: 1.75, nb: 2,
        brow: -0.2, cheek: 0, jaw: -0.3}),
    // Pear (triangle): much narrower temples, a broad rounded jowl wider than the brow.
    pear: Object.freeze({a: 0.11, up: 0.124, down: 0.116, front: 0.112, back: 0.118, mu: 2, md: 2.4, nb: 2.2, brow: -0.26,
        cheek: 0.08, jaw: 0.32}),
    // Chiselled: high cheekbones, hollow below them, a tapered angular chin.
    chiselled: Object.freeze({a: 0.122, up: 0.126, down: 0.124, front: 0.112, back: 0.12, mu: 2.8, md: 1.5, nb: 2.4,
        brow: -0.02, cheek: -0.07, jaw: -0.32}),
});

/** New head shapes, in the designer's order. */
export const HEAD_SHAPES = Object.freeze(['long', 'wide', 'soft', 'angular', 'rectangle', 'diamond', 'pear', 'chiselled']);

/** The designer's group of each head shape (the first four included). */
export const HEAD_GROUPS = Object.freeze({
    round: 'classic', square: 'classic', oval: 'classic', heart: 'classic',
    'long': 'proportion', wide: 'proportion', soft: 'proportion',
    angular: 'jaw', rectangle: 'jaw', diamond: 'jaw', pear: 'jaw', chiselled: 'jaw',
});

/**
 * Smooth step from 0 (at or below edge0) to 1 (at or above edge1).
 *
 * @param {number} edge0 Start.
 * @param {number} edge1 End.
 * @param {number} value Value.
 * @returns {number}
 */
const smooth = (edge0, edge1, value) => {
    const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
};

/**
 * Half width of a shape in the direction of a height (unit direction y).
 *
 * The brow term grows towards the crown, the jaw term below the screen's lower edge (y < -0.4,
 * where the face screen no longer is) and the cheek term is a bump round y = -0.5 (the lower
 * cheeks); at y = 0 the width is exactly a, so the screen frame (made from the side extent) fits.
 *
 * @param {Object} spec SPECS entry.
 * @param {number} uy Height of the unit direction (-1 chin to 1 crown).
 * @returns {number} Half width (m).
 */
const halfWidth = (spec, uy) => {
    const brow = spec.brow * smooth(0, 1, uy);
    const jaw = spec.jaw * smooth(0.4, 1, -uy);
    const cheek = spec.cheek * Math.exp(-Math.pow((uy + 0.5) / 0.22, 2)) * smooth(0.05, 0.35, -uy);
    return spec.a * (1 + brow + jaw + cheek);
};

/**
 * The face's form on every head shape (2026-12-15: "more realistic ... still stylised"): soft bumps and hollows of the
 * surface, each a direction from the head's centre (front -Z, up +Y; mirrored left and right where x is not 0), how far
 * round it reaches (radians) and how much it moves the surface out (a share of the radius; less than 0 sinks it).
 * The chin under the mouth, the jaw's angles, the cheekbones and the hollow under them, the brow over the eyes, the
 * eyes' sockets, the temples (where a hairline recedes), the underside of the jaw tucked in so the jaw line shows, and
 * the bridge of the nose between the eyes.
 */
const FORM = Object.freeze([
    {at: [0, -0.7, -0.71], reach: 0.3, out: 0.035},
    {at: [0, -0.97, -0.24], reach: 0.32, out: -0.035},
    {at: [0.72, -0.58, -0.38], reach: 0.26, out: 0.022},
    {at: [0.6, -0.1, -0.79], reach: 0.22, out: 0.024},
    {at: [0.52, -0.42, -0.74], reach: 0.18, out: -0.014},
    {at: [0, 0.3, -0.95], reach: 0.34, out: 0.014},
    {at: [0.34, 0.04, -0.94], reach: 0.15, out: -0.018},
    {at: [0.82, 0.32, -0.47], reach: 0.24, out: -0.022},
    // The bridge of the nose, from the top of the nose up between the eyes to the brow: the nose rises from it.
    {at: [0, -0.16, -0.99], reach: 0.08, out: 0.01},
    {at: [0, -0.07, -1], reach: 0.075, out: 0.011},
    {at: [0, 0.03, -1], reach: 0.08, out: 0.008},
].flatMap((f) => {
    // Twice as strong as first made: at a room's distance and light the first form did not show.
    f = {...f, out: f.out * 2};
    const l = Math.hypot(...f.at);
    const at = f.at.map((v) => v / l);
    // Past three widths a bump adds under 1e-4 of the radius: formFactor() skips it there (dot under cut).
    const g = {...f, at: at, inv: 1 / (f.reach * f.reach), cut: 1 - 4.5 * f.reach * f.reach};
    return at[0] ? [g, {...g, at: [-at[0], at[1], at[2]]}] : [g];
}));

/** Where the face's form fades out up the head: [the unit direction's y where it starts, where it is gone]. */
const SCALP = Object.freeze([0.1, 0.34]);

/**
 * How much the face's form moves the head's surface out in a direction (a factor of the radius there, about 1).
 *
 * @param {number} ux Unit direction x.
 * @param {number} uy Unit direction y.
 * @param {number} uz Unit direction z.
 * @returns {number}
 */
export const formFactor = (ux, uy, uz) => {
    let k = 1;
    for (let i = 0; i < FORM.length; i++) {
        const f = FORM[i];
        const dot = ux * f.at[0] + uy * f.at[1] + uz * f.at[2];
        if (dot > f.cut) {
            // The squared angle to the bump's direction, near enough: 2 (1 - cos).
            k += f.out * Math.exp(-2 * (1 - dot) * f.inv);
        }
    }
    // The face's form only: from the hairline up (the scalp, under hair and hats) the head keeps its shape.
    const scalp = Math.max(0, Math.min(1, (uy - SCALP[0]) / (SCALP[1] - SCALP[0])));
    return 1 + (k - 1) * (1 - scalp * scalp * (3 - 2 * scalp));
};

/**
 * The head's surface point in a direction, for the new shapes.
 *
 * @param {string} shape Head shape.
 * @param {number} x Direction x.
 * @param {number} y Direction y.
 * @param {number} z Direction z.
 * @param {number} scale Shell size (1 = the head).
 * @returns {number[]|null} [x, y, z] (m), or null for a shape this module does not draw.
 */
export const shapePoint = (shape, x, y, z, scale = 1) => {
    if (!Object.prototype.hasOwnProperty.call(SPECS, shape)) {
        return null;
    }
    const spec = SPECS[shape];
    const length = Math.hypot(x, y, z) || 1;
    const ux = x / length;
    const uy = y / length;
    const uz = z / length;
    const a = halfWidth(spec, uy);
    const b = uy >= 0 ? spec.up : spec.down;
    const c = uz <= 0 ? spec.front : spec.back;
    // Elliptical over the front half, squarer towards the back.
    const n = 2 + (spec.nb - 2) * smooth(-0.1, 0.7, uz);
    const m = uy >= 0 ? spec.mu : spec.md;
    const across = Math.pow(Math.abs(ux / a), n) + Math.pow(Math.abs(uz / c), n);
    const gauge = Math.pow(Math.pow(across, m / n) + Math.pow(Math.abs(uy / b), m), 1 / m);
    const r = gauge > 0 ? scale / gauge : 0.12 * scale;
    return [ux * r, uy * r, uz * r];
};
