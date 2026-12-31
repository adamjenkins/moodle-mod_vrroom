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
 * Somebody of a room who is smaller or larger than a grown-up (a child): their avatar or figure as it is, in a group of another
 * size. All they are told and asked is in the room's own metres, as with everybody else.
 *
 * @module     vrroomruntime_builtin/personsize
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The smallest and the largest size (scene_validator::PERSON_SIZES). */
export const SIZES = Object.freeze([0.5, 1.25]);

/** @var {number} The height of a grown-up's eyes (m). */
const EYES = 1.6;

/**
 * The size of somebody, from their look: 1 for everybody whose look names none.
 *
 * @param {Object|null} look
 * @returns {number}
 */
export const sizeOf = (look) => {
    const size = look ? look.size : undefined;
    return typeof size === 'number' && size >= SIZES[0] && size <= SIZES[1] ? size : 1;
};

/**
 * An avatar at another size.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} avatar An avatar (live/avatarmodel-lazy.js) or a figure (figure.js).
 * @param {number} size Times as tall.
 * @returns {Object} An avatar; the one given when the size is 1
 */
export const atSize = (THREE, avatar, size) => {
    if (size === 1) {
        return avatar;
    }
    const group = new THREE.Group();
    group.name = 'sized';
    group.scale.setScalar(size);
    group.add(avatar.group);
    const own = (metres) => Number(metres) / size;
    const point = (at) => (Array.isArray(at) ? at.map(own) : at);
    const hand = (pose) => (Array.isArray(pose) ? pose.slice(0, 3).map(own).concat(pose.slice(3)) : pose);
    const aimed = (how) => (how && Array.isArray(how.target) ? Object.assign({}, how, {target: point(how.target)}) : how);
    // What each is told, in its own metres.
    const told = {
        setPose: (pose, ...more) => [pose && Object.assign({}, pose, {h: hand(pose.h), l: hand(pose.l), r: hand(pose.r)}), ...more],
        setGround: (y, treads) => [Number.isFinite(y) ? own(y) : y, treads ? (x, z) => {
            const at = treads(x * size, z * size);
            return Number.isFinite(at) ? own(at) : null;
        } : null],
        setAttention: (points) => [Array.isArray(points) ? points.map(point) : points],
        lookAt: (at) => [point(at)],
        sit: (where) => [where && Object.assign({}, where, {position: point(where.position)},
            Number.isFinite(where.ground) ? {ground: own(where.ground)} : {},
            where.table ? {table: {top: own(where.table.top), near: own(where.table.near)}} : {})],
        gesture: (name, how) => [name, aimed(how)],
        act: (name, how, ...more) => [name, aimed(how), ...more],
    };
    const sized = Object.create(avatar);
    Object.keys(told).filter((name) => typeof avatar[name] === 'function').forEach((name) => {
        sized[name] = (...args) => avatar[name](...told[name](...args));
    });
    ['headWorldPosition', 'headTopWorldPosition'].filter((name) => typeof avatar[name] === 'function').forEach((name) => {
        sized[name] = (into) => (group.visible ? avatar[name](into) : null);
    });
    if (avatar.headOver) {
        sized.headOver = () => {
            const at = avatar.headOver();
            return at && at.map((metres) => metres * size);
        };
    }
    if (avatar.shape) {
        sized.shape = () => {
            const shape = avatar.shape();
            return shape && Object.assign({}, shape, {at: shape.at.map((metres) => metres * size), size: size});
        };
    }
    Object.defineProperties(sized, {
        group: {value: group},
        // (A figure whose model did not come has none of its own any more.)
        eyes: {get: () => (Number(avatar.eyes) || EYES) * size},
        pace: {get: () => (avatar.pace > 0 ? avatar.pace * size : avatar.pace)},
    });
    return sized;
};
