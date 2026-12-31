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
 * A least size for what one can click: a flat or thin thing (a quill, a card on a table) is a few pixels high on a phone, and a
 * finger misses it. Near such a thing a click counts for it.
 *
 * @module     vrroomruntime_builtin/leastsize
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {Object} The least width and height (CSS pixels) of what a finger or a mouse can click. */
export const LEAST = Object.freeze({finger: 44, mouse: 24});

/** @returns {number} The least size for this visitor's pointer. */
export const leastSize = () => {
    const coarse = typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    return coarse ? LEAST.finger : LEAST.mouse;
};

/**
 * The box round a thing on the page.
 *
 * @param {Object} THREE
 * @param {Object} box THREE.Box3, in the world.
 * @param {Object} camera
 * @param {Object} size {width, height} of the view, in CSS pixels
 * @returns {Object|null} {left, top, right, bottom}, or null when part of it is behind the visitor
 */
const onPage = (THREE, box, camera, size) => {
    const rect = {left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity};
    const ends = [box.min, box.max];
    const corners = ends.flatMap((x) => ends.flatMap((y) => ends.map((z) => new THREE.Vector3(x.x, y.y, z.z))));
    for (const corner of corners) {
        corner.project(camera);
        if (!(corner.z < 1)) {
            return null;
        }
        const x = (corner.x + 1) / 2 * size.width;
        const y = (1 - corner.y) / 2 * size.height;
        Object.assign(rect, {left: Math.min(rect.left, x), right: Math.max(rect.right, x), top: Math.min(rect.top, y),
            bottom: Math.max(rect.bottom, y)});
    }
    return rect;
};

/**
 * The small thing a click just misses: the nearest one that is smaller on the page than what one can click, and would be hit
 * if it were as large as that.
 *
 * @param {Object} THREE
 * @param {Object} ndc {x, y} the click.
 * @param {Object} view {camera, width, height (CSS pixels), least (leastSize()), far (m), seen(point, thing) → whether nothing
 *     stands before that point of it}
 * @param {Object[]} things [{object: THREE.Object3D, far (true: from any distance), ...}]
 * @returns {Object|null} {thing, at: THREE.Vector3 (its middle)}
 */
export const nearSmall = (THREE, ndc, view, things) => {
    const click = {x: (ndc.x + 1) / 2 * view.width, y: (1 - ndc.y) / 2 * view.height};
    const eye = view.camera.getWorldPosition(new THREE.Vector3());
    return things.map((thing) => {
        const box = new THREE.Box3().setFromObject(thing.object);
        const isNear = !box.isEmpty() && (thing.far || box.distanceToPoint(eye) <= view.far);
        const rect = isNear ? onPage(THREE, box, view.camera, view) : null;
        if (!rect) {
            return null;
        }
        const more = {x: (view.least - rect.right + rect.left) / 2, y: (view.least - rect.bottom + rect.top) / 2};
        // How far off its edges, each way: within what it lacks there.
        const off = {x: Math.max(rect.left - click.x, click.x - rect.right, 0),
            y: Math.max(rect.top - click.y, click.y - rect.bottom, 0)};
        return (more.x > 0 || more.y > 0) && off.x <= Math.max(0, more.x) && off.y <= Math.max(0, more.y)
            ? {thing: thing, at: box.getCenter(new THREE.Vector3()), off: Math.hypot(off.x, off.y)} : null;
    }).filter(Boolean).sort((a, b) => a.off - b.off).find((one) => view.seen(one.at, one.thing)) || null;
};
