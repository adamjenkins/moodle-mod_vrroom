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
    // Long: narrow and tall, gently flat sides.
    'long': Object.freeze({a: 0.099, up: 0.14, down: 0.135, front: 0.112, back: 0.12, mu: 2.3, md: 2.4, nb: 2.2, brow: -0.02,
        cheek: 0, jaw: -0.06}),
    // Wide: broad and a little short, full all round.
    wide: Object.freeze({a: 0.136, up: 0.112, down: 0.1, front: 0.113, back: 0.12, mu: 2.2, md: 2.3, nb: 2.2, brow: 0,
        cheek: 0.02, jaw: 0.02}),
    // Soft: round full cheeks and a soft, rounded jaw.
    soft: Object.freeze({a: 0.124, up: 0.118, down: 0.105, front: 0.114, back: 0.118, mu: 2.1, md: 2.25, nb: 2, brow: -0.04,
        cheek: 0.07, jaw: 0.02}),
    // Angular: a round skull over a square jaw with clear corners.
    angular: Object.freeze({a: 0.12, up: 0.122, down: 0.119, front: 0.113, back: 0.118, mu: 2.05, md: 5.2, nb: 2.3,
        brow: 0, cheek: 0, jaw: 0.08}),
    // Rectangle: tall with straight sides, square brow and square jaw.
    rectangle: Object.freeze({a: 0.108, up: 0.134, down: 0.126, front: 0.112, back: 0.12, mu: 3.3, md: 3.4, nb: 3.2,
        brow: 0, cheek: 0, jaw: 0}),
    // Diamond: widest at the cheekbones, narrow brow, narrow pointed chin.
    diamond: Object.freeze({a: 0.126, up: 0.13, down: 0.124, front: 0.113, back: 0.118, mu: 2, md: 1.75, nb: 2,
        brow: -0.2, cheek: 0, jaw: -0.3}),
    // Pear (triangle): narrow brow and temples, a broad square jaw.
    pear: Object.freeze({a: 0.112, up: 0.125, down: 0.113, front: 0.112, back: 0.118, mu: 2, md: 2.9, nb: 2.2, brow: -0.17,
        cheek: 0.04, jaw: 0.22}),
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
