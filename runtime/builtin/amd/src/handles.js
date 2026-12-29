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
 * parameter it changes, and how: kind 'turn' about the axis, 'slide' along it or 'ring' (drawn out from it, pressed in); either
 * from and to (the angle in radians or the metres where the parameter is at its min and max) or, for one without end, step and
 * travel (each travel of angle or metres adds step to the parameter). Axis and lengths are in the frame of the object's parent. The module draws the handle
 * from the value; here is only what the hand's way means. An author's own thing can have one too (worked.js); its axis may lie
 * beside the object's origin (pivot).
 *
 * Whatever points is a ray: the mouse's or finger's through the picture, a controller's. A hand of a headset that is at the handle
 * counts by its place and the roll of its wrist. No DOM here.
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

/** @var {number} A hand this near to the axis (m) as it takes a wheel turns it by the roll of its wrist: a knob, a key. */
export const KNOB = 0.05;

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
    if (!p || !handle.object || !['turn', 'slide', 'ring'].includes(handle.kind) || !Array.isArray(handle.axis)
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
 * How a handle lies in the world: its axis, the middle of it, and how big its frame is drawn.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} handle One of usable(); its pivot, when it has one, is where the axis is, in the frame of its object.
 * @returns {Object} {axis, hub (THREE.Vector3), scale}
 */
const lie = (THREE, handle) => {
    const frame = handle.object.parent;
    if (frame) {
        frame.updateWorldMatrix(true, false);
    }
    const axis = new THREE.Vector3(...handle.axis);
    if (frame) {
        axis.transformDirection(frame.matrixWorld);
    }
    axis.normalize();
    const hub = frame && Array.isArray(handle.pivot) ? frame.localToWorld(new THREE.Vector3(...handle.pivot))
        : handle.object.getWorldPosition(new THREE.Vector3());
    return {axis: axis, hub: hub, scale: frame ? new THREE.Vector3().setFromMatrixScale(frame.matrixWorld).x || 1 : 1};
};

/**
 * A held handle: the value follows what is read of the hand.
 *
 * @param {Object} handle One of usable().
 * @param {number} first The parameter's value now.
 * @param {*} taken What it was taken with: a ray, or a hand.
 * @param {Function} read (ray or hand) → where it is along the handle's way (radians or metres), or null when that can't be told
 * @returns {Object} As grab()
 */
const follow = (handle, first, taken, read) => {
    let start = first;
    let way = 0;
    let last = read(taken);
    let now = {value: start, drag: 0};
    // (A turn over the seam goes the short way.)
    const short = (a) => (handle.kind === 'turn' ? Math.atan2(Math.sin(a), Math.cos(a)) : a);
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
        move(hand) {
            const here = read(hand);
            if (here !== null) {
                if (last !== null) {
                    const next = moved(handle, start, way + short(here - last));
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
 * Take hold of a handle with a hand that is at it: the place of the hand counts, and near the axis the roll of the wrist.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} handle One of usable().
 * @param {number} first The parameter's value now.
 * @param {Object} hand {place: THREE.Vector3, turn: THREE.Quaternion} (world)
 * @returns {Object} As grab(), move() with a hand
 */
export const grabHand = (THREE, handle, first, hand) => {
    const {axis, hub, scale} = lie(THREE, handle);
    const spot = new THREE.Vector3();
    // From the axis straight out to the hand.
    const out = (place) => {
        spot.copy(place).sub(hub);
        return spot.addScaledVector(axis, -spot.dot(axis));
    };
    if (handle.kind === 'slide') {
        return follow(handle, first, hand, ({place}) => spot.copy(place).sub(hub).dot(axis) / scale);
    }
    if (handle.kind === 'ring') {
        return follow(handle, first, hand, ({place}) => out(place).length() / scale);
    }
    if (out(hand.place).length() < KNOB) {
        const before = hand.turn.clone();
        const step = new THREE.Quaternion();
        let rolled = 0;
        return follow(handle, first, hand, ({turn}) => {
            // How far the wrist has rolled about the axis since the last time.
            step.copy(before).invert().premultiply(turn);
            const by = 2 * Math.atan2(step.x * axis.x + step.y * axis.y + step.z * axis.z, step.w);
            before.copy(turn);
            rolled += Math.atan2(Math.sin(by), Math.cos(by));
            return rolled;
        });
    }
    const u = out(hand.place).clone().normalize();
    const v = new THREE.Vector3().crossVectors(axis, u);
    return follow(handle, first, hand, ({place}) => {
        const at = out(place);
        return at.length() < HUB ? null : Math.atan2(at.dot(v), at.dot(u));
    });
};

/**
 * Take hold of a handle with a ray: a mouse, a finger on the picture, a controller further away.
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
    const {axis, hub, scale} = lie(THREE, handle);
    const at = point.clone();
    const spot = new THREE.Vector3();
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
    // A ring seen along its axis: how far from it the pointer is.
    const flat = Math.abs(ray.direction.dot(axis)) >= EDGE;
    const wide = (r) => {
        plane.setFromNormalAndCoplanarPoint(axis, at);
        if (!r.intersectPlane(plane, spot) || spot.distanceTo(r.origin) > FAR) {
            return null;
        }
        spot.sub(hub);
        return spot.addScaledVector(axis, -spot.dot(axis)).length() / scale;
    };
    // A ring seen from its side (a jar on its wheel): to that side of the axis on which it was taken, outwards.
    const beside = new THREE.Vector3().crossVectors(axis, ray.direction).normalize();
    const side = out.dot(beside) < 0 ? -1 : 1;
    const drawn = (r) => {
        const normal = r.direction.clone().addScaledVector(axis, -r.direction.dot(axis));
        if (normal.lengthSq() < 1e-4) {
            return null;
        }
        plane.setFromNormalAndCoplanarPoint(normal.normalize(), at);
        return r.intersectPlane(plane, spot) && spot.distanceTo(r.origin) < FAR ? spot.sub(at).dot(beside) * side / scale : null;
    };
    const readers = {slide: line, ring: flat ? wide : drawn, turn: edge ? rim : angle};
    return follow(handle, first, ray, readers[handle.kind]);
};

/**
 * How far a point is from an object's surface, as far as the boxes round its meshes tell.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} object THREE.Object3D
 * @param {Object} place THREE.Vector3 (world)
 * @returns {number} m; 0 inside, Infinity where nothing is drawn
 */
export const farFrom = (THREE, object, place) => {
    let least = Infinity;
    const spot = new THREE.Vector3();
    object.updateWorldMatrix(true, true);
    object.traverse((mesh) => {
        if (!mesh.isMesh || !mesh.visible || !mesh.geometry) {
            return;
        }
        if (!mesh.geometry.boundingBox) {
            mesh.geometry.computeBoundingBox();
        }
        mesh.geometry.boundingBox.clampPoint(mesh.worldToLocal(spot.copy(place)), spot);
        least = Math.min(least, mesh.localToWorld(spot).distanceTo(place));
    });
    return least;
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
