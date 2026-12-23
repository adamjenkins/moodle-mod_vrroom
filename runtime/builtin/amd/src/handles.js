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
 * Handles of an exhibit's machine: cranks, wheels, levers and slides one grabs and moves, with a mouse, a finger or a
 * headset's hand.
 *
 * A simulation module names them (its create() gives {handles: [...]}): each an object whose origin lies on its axis, the
 * parameter it changes, and how: kind 'turn' about the axis or 'slide' along it; either from and to (the angle in radians or
 * the metres where the parameter is at its min and max) or, for one without end, step and travel (each travel of angle or
 * metres adds step to the parameter). Axis and lengths are in the frame of the object's parent. The module draws the handle
 * from the value; here is only what the hand's way means.
 *
 * Whatever points is a ray: the mouse's or finger's through the picture, a controller's or hand's. No DOM here.
 *
 * @module     vrroomruntime_builtin/handles
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Under this (the cosine between a ray and a turn's axis) one sees a wheel from its edge. */
const EDGE = 0.35;

/** @var {number} The same for a drum (rim: true, as wide as it is high): it is held by its rim, unless one looks at its end. */
const END = 0.95;

/** @var {number} A hand nearer to the axis than this (m) gives no angle. */
const HUB = 0.015;

/** @var {number} How far along the ray a flat hold reaches (m): further away it means nothing. */
const FAR = 12;

/**
 * Whether a handle has no end (step and travel, instead of from and to).
 *
 * @param {Object} handle
 * @returns {boolean}
 */
export const isEndless = (handle) => Number.isFinite(handle.step) && Number.isFinite(handle.travel) && handle.travel !== 0;

/**
 * The handles of a machine that can be used: a parameter there is, a kind, an axis, and its measures.
 *
 * @param {Object[]} handles The module's.
 * @param {Object[]} params The parameters, in the record's order: {id, min, max, step}.
 * @returns {Object[]} The same entries with index (the parameter's place), min, max and grain (the parameter's step).
 */
export const usable = (handles, params) => (Array.isArray(handles) ? handles : []).map((handle) => {
    const index = params.findIndex((p) => p.id === handle.param);
    const p = params[index];
    const ends = Number.isFinite(handle.from) && Number.isFinite(handle.to) && handle.from !== handle.to;
    if (!p || !handle.object || (handle.kind !== 'turn' && handle.kind !== 'slide') || !Array.isArray(handle.axis)
            || (!ends && !isEndless(handle))) {
        return null;
    }
    return Object.assign({}, handle, {index: index, min: p.min, max: p.max, grain: p.step > 0 ? p.step : 0});
}).filter((handle) => !!handle);

/**
 * A value on its parameter's steps and within its range; a handle that names its places to rest at (rests: values on those
 * steps) settles on the nearest of them.
 *
 * @param {Object} handle One of usable().
 * @param {number} value
 * @returns {number}
 */
export const settled = (handle, value) => {
    let steps = handle.grain > 0 ? handle.min + Math.round((value - handle.min) / handle.grain) * handle.grain : value;
    if (Array.isArray(handle.rests) && handle.rests.length) {
        steps = handle.rests.reduce((best, x) => (Math.abs(x - value) < Math.abs(best - value) ? x : best));
    }
    return Math.min(handle.max, Math.max(handle.min, Math.round(steps * 1e6) / 1e6));
};

/**
 * Where a slider or a key leaves a handle that names its places to rest at: on the nearest of them; if that is where it came
 * from, on the next one the way it went, so that a small step gets away too. Without such places the value stays.
 *
 * @param {Object} handle One of usable().
 * @param {number} value
 * @param {number} from The value before the slider was moved.
 * @returns {number}
 */
export const slid = (handle, value, from) => {
    if (!Array.isArray(handle.rests) || !handle.rests.length) {
        return value;
    }
    const way = Math.sign(value - from);
    const near = settled(handle, value);
    if (!way || (near - from) * way > 1e-6) {
        return near;
    }
    const on = handle.rests.filter((x) => (x - from) * way > 1e-6);
    return on.length ? settled(handle, way > 0 ? Math.min(...on) : Math.max(...on)) : near;
};

/**
 * The value as it is held: near a step's middle it rests there already, when the handle is sticky (a click one feels).
 *
 * @param {Object} handle One of usable().
 * @param {number} value
 * @returns {number}
 */
export const resting = (handle, value) => {
    const near = settled(handle, value);
    return handle.grain > 0 && Math.abs(value - near) <= (handle.sticky || 0) * handle.grain ? near : value;
};

/**
 * The value after the hand has moved so far along the handle's way (radians or metres since the grab).
 *
 * @param {Object} handle One of usable().
 * @param {number} start The value when it was grabbed.
 * @param {number} way How far, in the direction of the axis.
 * @returns {Object} {value, drag (the part of a notch, -0.5 to 0.5: endless ones only), way (what is left of it: at an end the hand
 *     does not run on, so that turning back works at once)}
 */
export const moved = (handle, start, way) => {
    if (isEndless(handle)) {
        const most = Math.floor((handle.step > 0 ? handle.max - start : handle.min - start) / handle.step + 1e-9);
        const least = -Math.floor((handle.step > 0 ? start - handle.min : start - handle.max) / handle.step + 1e-9);
        const notches = Math.min(most + 0.3, Math.max(least - 0.3, way / handle.travel));
        const whole = Math.min(most, Math.max(least, Math.round(notches)));
        return {value: Math.round((start + whole * handle.step) * 1e6) / 1e6, drag: notches - whole, way: notches * handle.travel};
    }
    const span = (handle.max - handle.min) / (handle.to - handle.from);
    const value = Math.min(handle.max, Math.max(handle.min, start + way * span));
    return {value: value, drag: 0, way: span === 0 ? 0 : (value - start) / span};
};

/**
 * Take hold of a handle.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} handle One of usable().
 * @param {number} first The parameter's value now.
 * @param {Object} ray THREE.Ray that points at it (world).
 * @param {Object} point THREE.Vector3 where it meets it (world).
 * @returns {Object} {handle, from(value) (what the parameter really holds now: the machine's stop, another hand, somebody else),
 *     move(ray) → {value (as it is held), drag}, end() → the value it settles on}
 */
export const grab = (THREE, handle, first, ray, point) => {
    let start = first;
    const frame = handle.object.parent;
    if (frame) {
        frame.updateWorldMatrix(true, false);
    }
    const axis = new THREE.Vector3(...handle.axis);
    if (frame) {
        axis.transformDirection(frame.matrixWorld);
    }
    axis.normalize();
    const scale = frame ? new THREE.Vector3().setFromMatrixScale(frame.matrixWorld).x || 1 : 1;
    const hub = handle.object.getWorldPosition(new THREE.Vector3());
    const at = point.clone();
    const spot = new THREE.Vector3();
    let way = 0;
    let last = null;
    let now = {value: start, drag: 0};
    const plane = new THREE.Plane();
    const out = at.clone().sub(hub);
    out.addScaledVector(axis, -out.dot(axis));
    const radius = Math.max(out.length(), 0.05);
    const edge = handle.kind === 'turn' && Math.abs(ray.direction.dot(axis)) < (handle.rim ? END : EDGE);
    // A slide: how far the pointer has gone along its line, through the place it was grabbed at.
    const along = axis.clone();
    const line = (r) => {
        // On the plane that holds the line and faces the ray best.
        const normal = r.direction.clone().addScaledVector(along, -r.direction.dot(along));
        if (normal.lengthSq() < 1e-4) {
            return null;
        }
        plane.setFromNormalAndCoplanarPoint(normal.normalize(), at);
        return r.intersectPlane(plane, spot) && spot.distanceTo(r.origin) < FAR ? spot.sub(at).dot(along) / scale : null;
    };
    // A wheel seen from the front: the angle round the hub, on the plane it was grabbed in.
    const u = out.clone().normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    const angle = (r) => {
        plane.setFromNormalAndCoplanarPoint(axis, at);
        if (!r.intersectPlane(plane, spot) || spot.distanceTo(r.origin) > FAR) {
            return null;
        }
        spot.sub(hub);
        const x = spot.dot(u);
        const y = spot.dot(v);
        return Math.hypot(x, y) < HUB ? null : Math.atan2(y, x);
    };
    // A wheel seen from its edge: the angle at which the pointer meets its rim, as far out as it was grabbed; past the rim it
    // goes on as if the rim were rolled out there.
    const short = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const rim = (r) => {
        const into = r.direction.clone();
        into.addScaledVector(axis, -into.dot(axis)).normalize();
        const near = r.origin.clone().sub(hub);
        near.addScaledVector(axis, -near.dot(axis));
        near.addScaledVector(into, -near.dot(into));
        const off = near.length();
        const front = Math.atan2(-into.dot(v), -into.dot(u));
        const met = off < radius ? near.addScaledVector(into, -Math.sqrt(radius * radius - off * off)) : near;
        const side = short(Math.atan2(met.dot(v), met.dot(u)) - front);
        return front + side + (off < radius ? 0 : Math.sign(side) * (off - radius) / radius);
    };
    const slides = handle.kind === 'slide';
    const seen = edge ? rim : angle;
    const read = slides ? line : seen;
    last = read(ray);
    return {
        handle: handle,
        from(value) {
            if (Math.abs(value - now.value) < 1e-6) {
                return;
            }
            if (isEndless(handle)) {
                // What this hand has turned so far stays in it.
                start += value - now.value;
            } else {
                start = value;
                way = 0;
            }
            now = {value: value, drag: now.drag};
        },
        move(r) {
            const here = read(r);
            if (here !== null) {
                if (last !== null) {
                    // (A turn over the seam goes the short way.)
                    const step = slides ? here - last : short(here - last);
                    const next = moved(handle, start, way + step);
                    way = next.way;
                    now = {value: isEndless(handle) ? next.value : resting(handle, next.value), drag: next.drag};
                }
                last = here;
            }
            return now;
        },
        end: () => (isEndless(handle) ? now.value : settled(handle, now.value)),
    };
};

/**
 * The handle an object belongs to.
 *
 * @param {Object[]} handles usable() ones.
 * @param {Object} object What a ray met.
 * @returns {Object|null}
 */
export const handleOf = (handles, object) => {
    for (let o = object; o; o = o.parent) {
        const found = handles.find((handle) => handle.object === o);
        if (found) {
            return found;
        }
    }
    return null;
};
