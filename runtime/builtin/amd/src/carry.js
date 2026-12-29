// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Picking things up, carrying them, putting them down, dropping and pouring (0.2.6), for a physical room
 * (physics.js) through the world sync (live/worldsync.js), so that in a live room the authority decides.
 *
 * Mouse and touch: a click or tap on a thing that can be carried, within reach, picks it up as it lies (a cylinder on
 * its side stays on its side); it is held in front of the view, turning with it; a click or tap on a surface puts it
 * down there as it is held (calm things to the nearest square orientation); a click on nothing drops it, with the
 * speed the view gave it (a quick flick throws). A right-button or Shift drag turns it freely; the wheel holds it
 * nearer or further, Shift and the wheel higher or lower. While something is held a bar of buttons does all of this
 * (touch, and the keyboard by Tab).
 * Mouse and touch, sliding (2026-12-22): pressing on a calm thing lying free (a rod on the Rods table) and dragging slides
 * it across the top it lies on, held by the point pressed: that point follows the pointer and the rest trails behind it
 * (towPose()), so pulling an end sideways swings it round and pulling along it slides it straight. Walls, fixed things,
 * the edge of the top and other things lying free stop it (physics.slide()); the wheel, or J and L, turn it about the
 * point dragged meanwhile. Letting go leaves it there, turned as it is, set against a thing or an edge near it as a put
 * is. A press and release without moving (a click) still picks it up; a drag anywhere else still looks round.
 * Keyboard: X picks up the nearest carryable thing in view within reach, or puts what is held down on the surface
 * ahead; Backspace drops it; V pushes it away (Shift: harder); P (or the bar's Pour, shown for a container) pours it
 * into the container below or near it; J and L turn it left and right, I and K tilt it away and back, U and O roll it
 * left and right, by TURN_STEP
 * (Shift: a right angle); Comma and Period hold it nearer and further, Y and H higher and
 * lower. Headset: squeeze on a thing picks it up in that hand as it lies, and it turns with the hand;
 * letting go drops it with the hand's speed (throwing); tilting a held container past POUR_TILT pours it. A hand
 * reaches as far as the view does (REACH from the head, SEATED_REACH seated, without walking).
 *
 * @module     vrroomruntime_builtin/carry
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {leastSize, nearSmall} from 'vrroomruntime_builtin/leastsize';
import {UPRIGHT, boxReach, snapSquare} from 'vrroomruntime_builtin/physics';
import {isDecal} from 'vrroomruntime_builtin/util';

/** @var {number} How far (m) from the head a standing visitor reaches. */
export const REACH = 3;
/** @var {number} How far (m) from the head a seated visitor reaches (across a table). */
export const SEATED_REACH = 1.2;
/** @var {number} How far (m) in front of the view a carried thing is held. */
const HOLD_AHEAD = 0.7;
/** @var {number} How far (m) below the view a carried thing is held. */
const HOLD_BELOW = 0.25;
/** @var {number} Within this angle (degrees) of the view's centre, E finds a thing. */
const KEY_CONE = 30;
/** @var {number} How far (m) ahead X puts a thing down. */
const PUT_AHEAD = 0.9;
/** @var {number} How far (m) from a wall nearer than that X puts it. */
const WALL_CLEAR = 0.005;
/** @var {number} A headset hand letting go of a calm thing this close (m) above a surface puts it there (not drops). */
export const PLACE_NEAR = 0.05;
/** @var {number} Slower than this (m/s), a headset hand letting go near a surface places; faster, it throws. */
export const PLACE_SPEED = 2.5;
/** @var {number} A tracked hand's pinch takes a carryable thing whose box is within this far (m) of the pinch. */
export const PINCH_REACH = 0.02;
/** @var {number} How far (m) to the left of the first the second thing held in front of the view rides. */
const ASIDE = 0.2;
/** @var {number} Degrees a turn key turns a held thing (Shift: 90). */
export const TURN_STEP = 15;
/** @var {number} Nearest (m) a held thing is held in front of the view. */
export const HOLD_NEAREST = 0.35;
/** @var {number} How far (m) a held thing may be raised or lowered from where it is held. */
export const LIFT_MOST = 1;
/** @var {number} Metres a wheel notch (100) or a key moves a held thing nearer, further, up or down. */
const HOLD_STEP = 0.1;
/** @var {number} Radians a pixel of a turning drag turns a held thing. */
const DRAG_TURN = 0.01;
/** @var {number} How long (ms) a thing before the view is tipped, turned or lifted for a moment (held.js), how far, and back. */
const TIP_FOR = 1000;
const TIP_TURN = 35;
const TIP_LIFT = 0.18;

/** @var {number[]} Speeds (m/s) of a push (V) and a hard push (Shift+V). */
export const PUSH_SPEEDS = [3, 6];
/** @var {number} Fastest (m/s) a thing is let go with. */
const MOST_SPEED = 20;
/** @var {number} Tilting a held container further than this (degrees from upright) pours it. */
export const POUR_TILT = 100;
/** @var {number} A tilted container pours again only after it has come back within this (degrees from upright). */
const POUR_REARM = 60;

/** @var {number} The most (m) a slid thing moves in one frame: it catches up with a quick drag over a few frames. */
export const SLIDE_STEP = 0.02;
/** @var {number} Grabbed nearer its middle than this (m, across the top), a slid thing goes along without turning. */
export const SLIDE_MIDDLE = 0.005;

/**
 * Where a thing lying on a top goes when it is dragged by one point of it across the top, as a hand pulling it by that
 * point would take it: the point goes to the target, and the rest trails behind it, so a pull along its length slides it
 * straight, and a pull across it (at an end) swings it round. It turns about up only; its height is kept.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} p THREE.Vector3, where it is (its origin).
 * @param {Object} q THREE.Quaternion, its turn.
 * @param {Object} grip THREE.Vector3, the point dragged, in its own frame.
 * @param {Object} target THREE.Vector3, where that point is dragged to (only x and z count).
 * @returns {Object} {p: THREE.Vector3, q: THREE.Quaternion}
 */
export const towPose = (THREE, p, q, grip, target) => {
    const g = grip.clone().applyQuaternion(q).add(p);
    // From the grip to the origin, across the top.
    const back = new THREE.Vector3(p.x - g.x, 0, p.z - g.z);
    const length = back.length();
    if (length < SLIDE_MIDDLE) {
        return {p: new THREE.Vector3(p.x + target.x - g.x, p.y, p.z + target.z - g.z), q: q.clone()};
    }
    // The origin trails the grip: from the target towards where the origin was, as far as it was from the grip.
    const trail = new THREE.Vector3(p.x - target.x, 0, p.z - target.z);
    if (trail.lengthSq() < 1e-12) {
        trail.copy(back);
    }
    trail.normalize();
    const turn = Math.atan2(back.x, back.z) - Math.atan2(trail.x, trail.z);
    const by = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -turn);
    const nq = by.multiply(q).normalize();
    // Whatever the grip's height in it, the grip comes to the target across the top.
    const ng = grip.clone().applyQuaternion(nq);
    return {p: new THREE.Vector3(target.x - ng.x, p.y, target.z - ng.z), q: nq};
};

/** @var {Object} The turns: the axis in the held frame (+Z ahead, +Y up) and the sign of a step. */
export const TURNS = {
    turnleft: [[0, 1, 0], 1], turnright: [[0, 1, 0], -1],
    tiltaway: [[1, 0, 0], 1], tiltback: [[1, 0, 0], -1],
    rollright: [[0, 0, 1], 1], rollleft: [[0, 0, 1], -1],
};

/** @var {Object} The turns that a thing tipped one way for a moment makes (held.js WAYS); the others lift it. */
const TIPS = {away: 'tiltaway', back: 'tiltback', left: 'rollleft', right: 'rollright', turned: 'turnleft'};

/** @var {Object} The way (held.js WAYS) of each turn, and of up and down: a key or a button for it tips a thing that can be. */
const WAYS_OF = {tiltaway: 'away', tiltback: 'back', rollleft: 'left', rollright: 'right', turnleft: 'turned',
    turnright: 'turned', up: 'raised', down: 'lowered'};

/** @var {Object} Keys that turn a held thing. */
const TURN_KEYS = {KeyJ: 'turnleft', KeyL: 'turnright', KeyI: 'tiltaway', KeyK: 'tiltback', KeyU: 'rollleft',
    KeyO: 'rollright'};

/**
 * Turn a held orientation (in the frame that turns with the view or the hand) about one of that frame's axes.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} rel THREE.Quaternion, changed.
 * @param {string} turn A key of TURNS.
 * @param {number} degrees How far.
 * @returns {Object} rel
 */
export const turnHeld = (THREE, rel, turn, degrees) => {
    const [axis, sign] = TURNS[turn];
    const by = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis), sign * degrees * Math.PI / 180);
    return rel.premultiply(by).normalize();
};

/**
 * The frame a thing is held in front of the view: turned with the view about the up axis only, +Z ahead.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} ahead THREE.Vector3 the view's direction.
 * @returns {Object} THREE.Quaternion
 */
export const viewFrame = (THREE, ahead) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0),
    Math.atan2(ahead.x, ahead.z));

/**
 * How far (degrees) a held orientation is tilted from upright: the angle between its up axis and the world's.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} q THREE.Quaternion, its world orientation.
 * @returns {number}
 */
export const tiltOf = (THREE, q) => {
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    return Math.acos(Math.max(-1, Math.min(1, up.y))) * 180 / Math.PI;
};

/**
 * Create the carrying.
 *
 * Options: camera; physics (physics.js API); sync (worldsync API); seated() → bool; surfaces() → Object3D[] a put-down
 * point may be on (the room and the bodies); say(key, a) (a notice, a vrroomruntime_builtin string); onTake(key) (the
 * first pick-up of a thing records 'interacted'; false keeps it where it is); onRelease(key) (it was let go of: a delivery
 * may follow, deliveries.js); root() → the room's root (positions given to physics are in its frame); mayMove(key) →
 * false while a held thing waits where it is (a heavy one without enough hands on it, heavy.js); carryPose(key) →
 * {position, quaternion} (world) where a held thing goes instead of the view's hold point (one several carry), or null;
 * onTip(key, way) → true when the author gave that way of tipping it a meaning (heldthings.js): it is then no turn;
 * reduced() → whether less movement is asked for;
 * now() → ms, the clock a held thing's speed is measured with (default performance.now(); tests give a fixed step).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} o Options.
 * @returns {Object}
 */
export const createCarry = (THREE, o) => {
    const clock = typeof o.now === 'function' ? o.now : () => performance.now();
    const raycaster = new THREE.Raycaster();
    // What this visitor holds: {key, hand: null (the view) or a controller, rel (its orientation in the frame of the
    // view or the hand), ahead and lift (m, in front of the view), last ([p, t] for its speed), velocity, lean (degrees it
    // sways over before the view), tip ({way, from (ms)}: tipped for a moment, or null), pose ({turn, at}, world: how it is
    // held, without that moment)}.
    let held = null;
    // A second thing held (at most worldsync MAX_HELD = 2): in the other headset hand, or beside the first in front of
    // the view (Shift and a click on it). The keys, the bar, put and drop act on `held`; when it goes, this one is next.
    let other = null;
    // Where the last click met a carryable thing (world), to hold it by that point.
    let hitpoint = null;
    // The bar of buttons shown while something is held in front of the view.
    let bar = null;
    // A thing being slid across the top it lies on by a mouse or touch drag: {key, grip (the point dragged, in its own
    // frame), height (world y of the plane the pointer drags that point on), target (the room's frame: where the point
    // is wanted, or null before the first move), top (the top's height under it, from physics.slide())}.
    let slid = null;

    /**
     * After the first thing held is let go of, the second (if any) is the one held.
     *
     * @returns {Object|null}
     */
    const nextHeld = () => {
        const next = other;
        other = null;
        return next;
    };

    /**
     * Show the bar while something is held in front of the view.
     */
    const showBar = () => {
        if (!bar) {
            return;
        }
        const shown = !!held && !held.hand;
        const was = !bar.classList.contains('d-none');
        bar.classList.toggle('d-none', !shown);
        // Pour only for a container.
        const pour = typeof bar.querySelector === 'function' ? bar.querySelector('[data-carry="pour"]') : null;
        if (pour) {
            pour.classList.toggle('d-none', !(shown && isContainer(held.key)));
        }
        // The progress panel (it opens by itself when the last task is done) would cover the bar's buttons: picking
        // something up closes it, by its own toggle, so the panel's state stays the launcher's.
        const stage = shown && !was && typeof bar.closest === 'function' ? bar.closest('[data-region="vrroom-stage"]') : null;
        const toggle = stage ? stage.querySelector('[data-action="vrroom-toggle-progress"][aria-expanded="true"]') : null;
        if (toggle) {
            toggle.click();
        }
    };

    /**
     * The world orientation of the frame a thing is held in: the hand's, or the view's turned about up.
     *
     * @param {Object|null} hand
     * @returns {Object} THREE.Quaternion
     */
    const frameOf = (hand) => {
        if (hand) {
            hand.updateMatrixWorld(true);
            return hand.getWorldQuaternion(new THREE.Quaternion());
        }
        return viewFrame(THREE, o.camera.getWorldDirection(new THREE.Vector3()));
    };

    /**
     * A world point in the room's frame.
     *
     * @param {Object} v THREE.Vector3 (changed)
     * @returns {Object} v
     */
    const local = (v) => (typeof o.root === 'function' && o.root() ? o.root().worldToLocal(v) : v);

    /**
     * A world direction or speed in the room's frame (positions given to physics are in it).
     *
     * @param {Object} v THREE.Vector3, changed.
     * @param {boolean} [unit] Make it of length 1.
     * @returns {Object} v
     */
    const localDirection = (v, unit = true) => {
        if (typeof o.root === 'function' && o.root()) {
            v.applyQuaternion(o.root().getWorldQuaternion(new THREE.Quaternion()).invert());
        }
        return unit ? v.normalize() : v;
    };
    const reach = () => (typeof o.seated === 'function' && o.seated() ? SEATED_REACH : REACH);
    const physical = () => !!(o.physics && o.physics.active());

    /**
     * Whether a thing is a container (it can be poured).
     *
     * @param {string} key
     * @returns {boolean}
     */
    const isContainer = (key) => {
        const body = o.physics && typeof o.physics.get === 'function' ? o.physics.get(key) : null;
        return !!(body && body.container);
    };

    /**
     * Whether a thing is within reach of the head (its nearest point; a headset's ray reaches much further).
     *
     * @param {Object} object Its Object3D.
     * @returns {boolean}
     */
    const withinReach = (object) => {
        const eye = o.camera.getWorldPosition(new THREE.Vector3());
        return new THREE.Box3().setFromObject(object).distanceToPoint(eye) <= reach();
    };

    /**
     * Whether nothing of the room stands before a point.
     *
     * @param {Object} point THREE.Vector3, in the world.
     * @returns {boolean}
     */
    const canSee = (point) => {
        const eye = o.camera.getWorldPosition(new THREE.Vector3());
        const far = eye.distanceTo(point);
        raycaster.set(eye, point.clone().sub(eye).normalize());
        raycaster.far = far;
        const first = firstSurface();
        // (The thing itself, or what it lies on, may be met just before its middle.)
        return !first || o.root().localToWorld(new THREE.Vector3(...first)).distanceTo(point) < 0.15;
    };

    /**
     * The carryable thing under a point of the view, within reach, or null. A thing that is small there counts a little beside
     * it too, as a finger is broader than a quill.
     *
     * @param {Object} ndc {x, y}
     * @param {boolean} [exact] Only the thing itself (a drag beside it looks round).
     * @returns {string|null} its key
     */
    const carryableAt = (ndc, exact = false) => {
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), o.camera);
        raycaster.far = reach();
        const hit = raycaster.intersectObjects(o.physics.carryables(), true)[0];
        hitpoint = hit ? hit.point.clone() : null;
        const small = hit || exact || typeof o.size !== 'function' ? null : nearSmall(THREE, ndc, {camera: o.camera,
            ...o.size(), least: leastSize(), far: reach(), seen: canSee},
            o.physics.carryables().map((object) => ({object: object})));
        if (small) {
            hitpoint = small.at;
            return o.physics.keyOf(small.thing.object);
        }
        return hit ? o.physics.keyOf(hit.object) : null;
    };

    /**
     * The nearest carryable thing within reach and within KEY_CONE of the view's centre, or null.
     *
     * @returns {string|null}
     */
    const nearestInView = () => {
        const eye = o.camera.getWorldPosition(new THREE.Vector3());
        const ahead = o.camera.getWorldDirection(new THREE.Vector3());
        let best = null;
        let bestd = Infinity;
        o.physics.carryables().forEach((object) => {
            const at = new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3());
            const to = at.clone().sub(eye);
            const d = to.length();
            if (d > reach() || d < 1e-3) {
                return;
            }
            // Ahead is measured across the floor: a thing at one's feet, ahead, is in view whatever the pitch.
            const flat = new THREE.Vector3(to.x, 0, to.z);
            const flatahead = new THREE.Vector3(ahead.x, 0, ahead.z);
            const angle = flat.lengthSq() < 1e-6 || flatahead.lengthSq() < 1e-6 ? 0
                : flat.angleTo(flatahead) * 180 / Math.PI;
            const key = o.physics.keyOf(object);
            const body = key ? o.physics.get(key) : null;
            if (angle <= KEY_CONE && d < bestd && body && !body.holder) {
                best = key;
                bestd = d;
            }
        });
        return best;
    };

    /**
     * The point on a surface under a point of the view (not the held thing), or null.
     *
     * @param {Object} ndc {x, y}
     * @returns {Object|null} firstSurface()'s
     */
    const surfaceAt = (ndc) => {
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), o.camera);
        raycaster.far = reach() + 1;
        return firstSurface();
    };

    /**
     * The first surface the raycaster meets that is not a held thing.
     *
     * @returns {Object|null} {point: [x, y, z], normal: [x, y, z] its direction there, towards where it is seen from (null: not
     *     known), object: the Object3D}
     */
    const firstSurface = () => {
        const heldobjects = [held, other].filter(Boolean).map((h) => (o.physics.get(h.key) || {}).object).filter(Boolean);
        const hits = raycaster.intersectObjects(o.surfaces(), true).filter((h) => {
            let x = h.object;
            while (x) {
                // (A thing the room has hidden is no surface: its group is hidden, not each mesh in it.)
                if (heldobjects.includes(x) || x.userData.vrroomWater || x.visible === false) {
                    return false;
                }
                x = x.parent;
            }
            // A decal (a pool of light, a shadow strip) is a picture on the surface, not the surface.
            return !h.object.isSprite && !h.object.isLine && !isDecal(h.object);
        });
        const hit = hits[0];
        if (!hit) {
            return null;
        }
        let normal = null;
        if (hit.face) {
            const m = hit.object.matrixWorld.clone();
            if (hit.object.isInstancedMesh && typeof hit.instanceId === 'number') {
                const one = new THREE.Matrix4();
                hit.object.getMatrixAt(hit.instanceId, one);
                m.multiply(one);
            }
            normal = hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(m));
            if (normal.dot(raycaster.ray.direction) > 0) {
                normal.negate();
            }
            normal = localDirection(normal).toArray();
        }
        return {point: local(hit.point.clone()).toArray(), normal: normal, object: hit.object};
    };

    /**
     * The surface point just below what a headset hand holds, when a calm thing is let go there gently: within PLACE_NEAR
     * of its lowest point and slower than PLACE_SPEED. Else null (it is dropped or thrown).
     *
     * @returns {Object|null} firstSurface()'s
     */
    const placeBelow = () => {
        const body = o.physics.get(held.key);
        if (!body || !body.calm || !body.object || !body.box || typeof o.surfaces !== 'function') {
            return null;
        }
        if (Math.hypot(...held.velocity) >= PLACE_SPEED) {
            return null;
        }
        const at = body.object.getWorldPosition(new THREE.Vector3());
        const q = body.object.getWorldQuaternion(new THREE.Quaternion());
        let low = Infinity;
        [body.box.min.x, body.box.max.x].forEach((x) => [body.box.min.y, body.box.max.y].forEach((y) => [body.box.min.z,
            body.box.max.z].forEach((z) => {
            low = Math.min(low, new THREE.Vector3(x, y, z).applyQuaternion(q).y);
        })));
        raycaster.set(at, new THREE.Vector3(0, -1, 0));
        raycaster.far = -low + PLACE_NEAR;
        return firstSurface();
    };

    /**
     * The upright surface of the room that what is held reaches into, seen from the head: let go there, it would be stuck
     * in the wall. Not a thing's that can be picked up (the engine parts two of those), and not when it is thrown away
     * from the wall.
     *
     * @returns {Object|null} {point: [x, y, z] on the surface, level with its lowest point, normal: [x, y, z]}
     */
    const wallInto = () => {
        const body = o.physics.get(held.key);
        if (!body || !body.object || !body.box || typeof o.surfaces !== 'function') {
            return null;
        }
        const eye = o.camera.getWorldPosition(new THREE.Vector3());
        const way = body.object.localToWorld(body.box.getCenter(new THREE.Vector3())).sub(eye);
        const far = way.length() + body.box.getSize(new THREE.Vector3()).length() / 2;
        raycaster.set(eye, way.normalize());
        raycaster.far = far;
        const hit = firstSurface();
        const on = hit ? o.physics.get(o.physics.keyOf(hit.object)) : null;
        if (!hit || !hit.normal || Math.abs(hit.normal[1]) >= UPRIGHT || (on && on.carry)) {
            return null;
        }
        const n = new THREE.Vector3(...hit.normal);
        // Physics' positions and turns are in the room's frame, as the point and the direction are.
        const p = body.object.position;
        const q = body.object.quaternion;
        const before = p.clone().sub(new THREE.Vector3(...hit.point)).dot(n);
        const v = localDirection(new THREE.Vector3(...held.velocity), false);
        if (before + boxReach(THREE, body.box, q, n)[0] >= 0 || (v.length() >= PLACE_SPEED && v.dot(n) > 0)) {
            return null;
        }
        const at = p.clone().addScaledVector(n, -before);
        at.y = p.y + boxReach(THREE, body.box, q, new THREE.Vector3(0, 1, 0))[0];
        return {point: at.toArray(), normal: hit.normal};
    };

    /**
     * How what is held is let go of to fall: with a speed, or, where it reaches into a wall, before the wall.
     *
     * @returns {Object} release()'s how
     */
    const falling = () => {
        const wall = wallInto();
        return wall ? {put: wall.point, normal: wall.normal}
            : {velocity: localDirection(new THREE.Vector3(...held.velocity), false).toArray()};
    };

    /**
     * How far ahead of the eye X puts what is held down: PUT_AHEAD, or less where a wall is nearer.
     *
     * @param {Object} eye THREE.Vector3
     * @param {Object} ahead THREE.Vector3, level
     * @returns {Object} THREE.Vector3, where to look down from
     */
    const putFrom = (eye, ahead) => {
        const far = Math.min(PUT_AHEAD, reach());
        raycaster.set(eye, ahead);
        raycaster.far = far;
        const wall = firstSurface();
        const body = o.physics.get(held.key);
        const from = eye.clone().addScaledVector(ahead, far);
        if (!wall || !wall.normal || Math.abs(wall.normal[1]) >= UPRIGHT || !body || !body.box) {
            return from;
        }
        // Clear of the wall, turned as it will lie.
        const n = new THREE.Vector3(...wall.normal);
        const q = body.calm ? snapSquare(THREE, body.object.quaternion, 180) : body.object.quaternion;
        const at = new THREE.Vector3(...wall.point).addScaledVector(n, WALL_CLEAR - boxReach(THREE, body.box, q, n)[0]);
        return typeof o.root === 'function' && o.root() ? o.root().localToWorld(at) : at;
    };

    /**
     * How far a thing is on its way of being tipped for a moment: there and back.
     *
     * @param {Object} h held or other
     * @returns {number} 0 to 1
     */
    const tipOf = (h) => {
        const part = h.tip ? (clock() - h.tip.from) / TIP_FOR : 1;
        if (part >= 1) {
            h.tip = null;
            return 0;
        }
        if (typeof o.reduced === 'function' && o.reduced()) {
            return 1;
        }
        return Math.sin(Math.PI * part);
    };

    /**
     * A turn, or up or down, that means something with what is held: it is tipped that way for a moment instead.
     *
     * @param {string} what A key of TURNS, up or down.
     * @returns {boolean}
     */
    const isTip = (what) => !!WAYS_OF[what] && typeof o.onTip === 'function' && !!o.onTip(held.key, WAYS_OF[what]);

    /**
     * Move a held thing with the view or the hand (update()).
     *
     * @param {Object} h held or other
     * @param {boolean} aside The second thing: in front of the view it rides to the left of the first, and never pours.
     * @returns {boolean} false when it is no longer this visitor's
     */
    const follow = (h, aside) => {
        const body = o.physics.get(h.key);
        if (!body || body.holder !== 'me') {
            return false;
        }
        const p = new THREE.Vector3();
        if (h.hand) {
            h.hand.updateMatrixWorld(true);
            h.hand.getWorldPosition(p);
        } else {
            const eye = o.camera.getWorldPosition(new THREE.Vector3());
            const ahead = o.camera.getWorldDirection(new THREE.Vector3());
            p.copy(eye).addScaledVector(ahead, h.ahead).y += h.lift - HOLD_BELOW;
            if (aside) {
                const level = ahead.clone().setY(0).normalize();
                p.add(new THREE.Vector3(level.z, 0, -level.x).multiplyScalar(ASIDE));
            }
        }
        // Turned as the person chose, in the frame of the view or the hand (a hand turns it one to one).
        const frame = frameOf(h.hand);
        const rel = h.rel.clone();
        if (h.lean) {
            turnHeld(THREE, rel, 'rollright', h.lean);
        }
        h.pose = {turn: frame.clone().multiply(rel), at: p.clone()};
        const tip = tipOf(h);
        if (tip && TIPS[h.tip.way]) {
            turnHeld(THREE, rel, TIPS[h.tip.way], TIP_TURN * tip);
        } else if (tip) {
            p.y += (h.tip.way === 'raised' ? 1 : -1) * TIP_LIFT * tip;
        }
        const q = frame.multiply(rel).normalize();
        // Held by the point it was taken by: the hand or the hold point is there, the thing round it.
        if (h.grip) {
            p.sub(h.grip.clone().applyQuaternion(q));
        }
        // A piece several carry hangs level between their grips, the holder's at their hands (o.carryPose, heavy.js).
        const pose = !aside && typeof o.carryPose === 'function' ? o.carryPose(h.key) : null;
        if (pose) {
            p.copy(pose.position);
            q.copy(pose.quaternion);
        }
        // Its speed (world, m/s), for a throw or a flick.
        const t = clock();
        if (h.last && t > h.last[1]) {
            const s = Math.max(0.008, (t - h.last[1]) / 1000);
            h.velocity = [(p.x - h.last[0].x) / s, (p.y - h.last[0].y) / s, (p.z - h.last[0].z) / s]
                .map((v) => Math.max(-MOST_SPEED, Math.min(MOST_SPEED, v)));
        }
        h.last = [p.clone(), t];
        local(p);
        if (typeof o.root === 'function' && o.root()) {
            q.premultiply(o.root().getWorldQuaternion(new THREE.Quaternion()).invert());
        }
        if (!aside) {
            tiltPour(q);
        }
        o.physics.hold(h.key, [p.x, p.y, p.z], [q.x, q.y, q.z, q.w]);
        return true;
    };

    /**
     * A thing let go of (put down, dropped, thrown, pushed): told to options.onRelease(key), if given.
     *
     * @param {string} key
     */
    const letGoOf = (key) => {
        if (typeof o.onRelease === 'function') {
            o.onRelease(key);
        }
    };

    /**
     * The second thing held falls where it is.
     */
    const dropOther = () => {
        const key2 = other.key;
        other = null;
        o.sync.release(key2, {velocity: [0, 0, 0]});
        letGoOf(key2);
    };

    /**
     * Free a hand for a new thing: a hand already holding the second thing lets it fall; with another (Shift) or the
     * other headset hand, what is held becomes the second (any second before it falls); else what is held is dropped.
     *
     * @param {Object|null} hand The hand taking (null: the view).
     * @param {boolean} another Keep what is held and take this one too.
     */
    const makeRoom = (hand, another) => {
        if (other && hand && other.hand === hand) {
            dropOther();
        }
        if (held && (another || (hand && held.hand && held.hand !== hand))) {
            // Two at once: what was held becomes the second (its hand keeps it; in front of the view it moves aside).
            if (other) {
                dropOther();
            }
            other = held;
            held = null;
        } else if (held) {
            api.drop();
        }
    };

    /**
     * Pick a thing up.
     *
     * @param {string} key
     * @param {Object|null} hand A controller or a pinch (headset), or null (the view).
     * @param {boolean} [another] Keep what is held in front of the view and take this one too (Shift).
     * @param {Object|null} [at] THREE.Vector3 (world): the point of the thing clicked, pinched or squeezed on; it is held
     *     by that point (a rod taken by its end stays so), else by its origin.
     * @returns {boolean}
     */
    const take = (key, hand = null, another = false, at = null) => {
        if (!key || (held && held.key === key) || (other && other.key === key)) {
            return !!key;
        }
        makeRoom(hand, another);
        if (typeof o.onTake === 'function' && o.onTake(key) === false) {
            return false;
        }
        if (!o.sync.take(key)) {
            o.say('carryheld');
            return false;
        }
        // Held as it lies: its orientation now, in the frame of the view or the hand.
        const body = o.physics.get(key);
        const now = body && body.object ? body.object.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
        // Picked up already tipped over, it pours only once it has been upright and tilted again.
        // The point it is held by, in its own frame (turning it turns about that point).
        const grip = at && body && body.object
            ? at.clone().sub(body.object.getWorldPosition(new THREE.Vector3())).applyQuaternion(now.clone().invert())
            : new THREE.Vector3();
        held = {key: key, hand: hand, rel: frameOf(hand).invert().multiply(now).normalize(), ahead: HOLD_AHEAD, lift: 0,
            last: null, velocity: [0, 0, 0], tipped: tiltOf(THREE, now) > POUR_REARM, grip: grip, lean: 0, tip: null, pose: null};
        showBar();
        o.say('carrytaken');
        return true;
    };

    /**
     * A held container tilted past POUR_TILT pours, once until it is brought back within POUR_REARM (a headset's way
     * to pour; turning it over with the keys or the bar does the same).
     *
     * @param {Object} q THREE.Quaternion, its world orientation.
     */
    const tiltPour = (q) => {
        if (!isContainer(held.key)) {
            return;
        }
        const tilt = tiltOf(THREE, q);
        if (held.tipped) {
            held.tipped = tilt > POUR_REARM;
        } else if (tilt > POUR_TILT) {
            held.tipped = true;
            // Only with something in it: an empty bucket waved about says nothing.
            if ((o.physics.get(held.key) || {}).fills > 0) {
                api.pour();
            }
        }
    };

    /**
     * The thing under a point of the view that a drag would slide (a calm thing lying free, within reach, with nothing
     * held in front of the view), or null.
     *
     * @param {Object} ndc {x, y}
     * @returns {string|null} its key
     */
    const slidableAt = (ndc) => {
        if (!physical() || (held && !held.hand) || slid) {
            return null;
        }
        const key = carryableAt(ndc, true);
        const body = key ? o.physics.get(key) : null;
        return body && body.calm && body.carry && !body.holder && hitpoint && typeof o.physics.slide === 'function'
            ? key : null;
    };

    /**
     * Move what is slid one step (SLIDE_STEP at most) towards where it is dragged: towPose(), then physics.slide()
     * (stopped by walls and the edge of the top).
     */
    const slideStep = () => {
        const body = o.physics.get(slid.key);
        if (!body || body.holder !== 'me' || !body.object) {
            slid = null;
            return;
        }
        // A heavy thing waits for more hands, slid or not (heavy.js).
        if (!slid.target || (typeof o.mayMove === 'function' && !o.mayMove(slid.key))) {
            return;
        }
        const p = body.object.position.clone();
        const q = body.object.quaternion.clone();
        const g = slid.grip.clone().applyQuaternion(q).add(p);
        const to = new THREE.Vector3(slid.target.x - g.x, 0, slid.target.z - g.z);
        const far = to.length();
        if (far < 1e-4) {
            return;
        }
        const target = g.clone().add(to.multiplyScalar(Math.min(1, SLIDE_STEP / far)));
        const pose = towPose(THREE, p, q, slid.grip, target);
        const went = o.physics.slide(slid.key, pose.p.toArray(), [pose.q.x, pose.q.y, pose.q.z, pose.q.w]);
        if (went) {
            slid.top = went.top;
        }
    };

    /**
     * Turn what is slid about up, about the point it is dragged by (the wheel, J and L during a drag).
     *
     * @param {number} degrees Anticlockwise seen from above.
     */
    const slideTurn = (degrees) => {
        const body = o.physics.get(slid.key);
        if (!body || body.holder !== 'me' || !body.object) {
            return;
        }
        const p = body.object.position.clone();
        const q = body.object.quaternion.clone();
        const g = slid.grip.clone().applyQuaternion(q).add(p);
        const by = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), degrees * Math.PI / 180);
        const nq = by.clone().multiply(q).normalize();
        const np = p.clone().sub(g).applyQuaternion(by).add(g);
        const went = o.physics.slide(slid.key, np.toArray(), [nq.x, nq.y, nq.z, nq.w]);
        if (went) {
            slid.top = went.top;
        }
    };

    /**
     * A click on the bar: the action of its [data-carry] button.
     *
     * @param {Event} e
     */
    const onBarClick = (e) => {
        const button = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-carry]') : null;
        if (!button || !held) {
            return;
        }
        const what = button.dataset.carry;
        if (isTip(what)) {
            return;
        }
        if (TURNS[what]) {
            api.turn(what, TURN_STEP);
        } else if (what === 'nearer' || what === 'further') {
            api.move(what === 'further' ? 1 : -1, 0);
        } else if (what === 'up' || what === 'down') {
            api.move(0, what === 'up' ? 1 : -1);
        } else if (BAR_ACTIONS[what]) {
            BAR_ACTIONS[what]();
        }
    };

    /**
     * Take the click listener off the bar.
     */
    const unbindBar = () => {
        if (bar) {
            bar.removeEventListener('click', onBarClick);
        }
        bar = null;
    };

    /**
     * The X key: put what is held on the surface ahead and below (else drop it), or take the nearest thing in view.
     */
    const putOrTake = () => {
        if (held) {
            // On the surface ahead and below.
            const eye = o.camera.getWorldPosition(new THREE.Vector3());
            const ahead = o.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
            raycaster.set(putFrom(eye, ahead), new THREE.Vector3(0, -1, 0));
            raycaster.far = 3;
            const surface = firstSurface();
            if (surface) {
                api.put(surface.point, false, surface.normal);
            } else {
                api.drop();
            }
        } else {
            const key = nearestInView();
            if (!key) {
                o.say('carrynothing');
            } else {
                take(key);
            }
        }
    };

    /**
     * The turn keys and the hold keys, for what is held in the view (not in a headset's hand).
     *
     * @param {KeyboardEvent} e
     * @returns {boolean} whether it was one of them
     */
    const turnOrMove = (e) => {
        if (!held || held.hand) {
            return false;
        }
        if (isTip(TURN_KEYS[e.code] || {KeyY: 'up', KeyH: 'down'}[e.code])) {
            return true;
        }
        if (TURN_KEYS[e.code]) {
            api.turn(TURN_KEYS[e.code], e.shiftKey ? 90 : TURN_STEP);
            return true;
        }
        // Not Page Up and Page Down: at a lectern they turn the slides.
        const along = {Period: [1, 0], Comma: [-1, 0], KeyY: [0, 1], KeyH: [0, -1]}[e.code];
        if (along) {
            api.move(along[0], along[1]);
        }
        return !!along;
    };

    const api = {
        /**
         * What this visitor holds (its key), or null.
         *
         * @returns {string|null}
         */
        holding: () => (held ? held.key : null),

        /**
         * How what is held is held.
         *
         * @returns {Object[]} [{key, hand (null: before the view), turn: THREE.Quaternion, at: THREE.Vector3}] in the world, as it
         *     is held: a moment's tipping left out, what it sways with
         */
        holds: () => [held, other].filter((h) => h && h.pose).map((h) => ({key: h.key, hand: h.hand, turn: h.pose.turn,
            at: h.pose.at})),

        /**
         * Tip, turn or lift what is held before the view for a moment, and back.
         *
         * @param {string} key
         * @param {string} way One of held.js WAYS.
         * @returns {boolean} Whether it is held there, and not tipped already
         */
        tip(key, way) {
            const h = [held, other].find((one) => one && one.key === key && !one.hand);
            if (!h || h.tip) {
                return false;
            }
            h.tip = {way: way, from: clock()};
            return true;
        },

        /**
         * Let what is held before the view sway over to one side.
         *
         * @param {string} key
         * @param {number} degrees
         */
        lean(key, degrees) {
            const h = [held, other].find((one) => one && one.key === key && !one.hand);
            if (h) {
                h.lean = degrees;
            }
        },

        /**
         * Pick a thing up by its key (in front of the view).
         *
         * @param {string} key
         * @returns {boolean}
         */
        take: (key) => physical() && take(key),

        /**
         * A click or tap (the view's point): pick up, put down or drop.
         *
         * @param {Object} ndc {x, y, alt: true to put a thing down exactly there (not against a calm thing near it), shift:
         *     true to take a thing clicked as a second one}
         * @returns {boolean} whether carrying used it
         */
        click(ndc) {
            if (!physical()) {
                return false;
            }
            if (held && !held.hand && ndc.shift) {
                // Shift and a click on another thing: hold that one too.
                const key = carryableAt(ndc);
                if (key) {
                    return take(key, null, true, hitpoint);
                }
            }
            if (held && !held.hand) {
                const surface = surfaceAt(ndc);
                if (surface) {
                    api.put(surface.point, !!ndc.alt, surface.normal);
                } else {
                    api.drop();
                }
                return true;
            }
            const key = carryableAt(ndc);
            return key ? take(key, null, false, hitpoint) : false;
        },

        /**
         * Turn what is held in front of the view about one of its frame's axes.
         *
         * @param {string} turn A key of TURNS.
         * @param {number} degrees
         */
        turn(turn, degrees) {
            if (held && !held.hand && TURNS[turn]) {
                turnHeld(THREE, held.rel, turn, degrees);
            }
        },

        /**
         * A turning drag (right button, or Shift): across turns about up, along tilts.
         *
         * @param {number} dx Pixels right.
         * @param {number} dy Pixels down.
         * @returns {boolean} whether something was held to turn
         */
        dragTurn(dx, dy) {
            if (!held || held.hand) {
                return false;
            }
            turnHeld(THREE, held.rel, 'turnright', dx * DRAG_TURN * 180 / Math.PI);
            turnHeld(THREE, held.rel, 'tiltback', dy * DRAG_TURN * 180 / Math.PI);
            return true;
        },

        /**
         * Whether something is held in front of the view (drags turn it, the wheel moves it).
         *
         * @returns {boolean}
         */
        holdingInView: () => !!held && !held.hand && physical(),

        /**
         * Whether a drag from a point of the view would slide a thing (the controls then slide it instead of looking):
         * a calm thing lying free under it, within reach, with nothing held in front of the view.
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean}
         */
        canSlide: (ndc) => !!slidableAt(ndc),

        /**
         * A drag begins on a thing (a press there and a move of more than a click): it is taken by the point under the
         * press and slid across the top it lies on, on the level of that point. A press and release without moving is
         * still a click (click(): pick it up).
         *
         * @param {Object} ndc {x, y} where the press was
         * @returns {boolean} whether the drag is carrying's (a slide began, or someone else holds the thing)
         */
        slideStart(ndc) {
            const key = slidableAt(ndc);
            if (!key) {
                return false;
            }
            const at = hitpoint.clone();
            if (typeof o.onTake === 'function' && o.onTake(key) === false) {
                return false;
            }
            if (!o.sync.take(key)) {
                o.say('carryheld');
                return true;
            }
            const body = o.physics.get(key);
            const q = body.object.getWorldQuaternion(new THREE.Quaternion());
            slid = {key: key, grip: at.clone().sub(body.object.getWorldPosition(new THREE.Vector3())).applyQuaternion(q.invert()),
                height: at.y, target: null, top: null};
            o.say('carrysliding');
            return true;
        },

        /**
         * The drag moves: the point it was taken by is wanted where the pointer meets the level it was taken at (reached
         * no further than a hand reaches); update() takes it there.
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean} whether something is slid
         */
        slideTo(ndc) {
            if (!slid) {
                return false;
            }
            raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), o.camera);
            const point = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -slid.height),
                new THREE.Vector3());
            if (!point) {
                return true;
            }
            const eye = o.camera.getWorldPosition(new THREE.Vector3());
            const across = new THREE.Vector3(point.x - eye.x, 0, point.z - eye.z);
            if (across.length() > reach()) {
                point.set(eye.x, point.y, eye.z).add(across.setLength(reach()));
            }
            slid.target = local(point);
            return true;
        },

        /**
         * The drag ends (the button or finger comes up, or the drag is cancelled): what was slid is let go of where it
         * is, turned as it is (not squared to the room), and set against a thing or an edge near it as a put is.
         *
         * @returns {boolean} whether something was slid
         */
        slideEnd() {
            if (!slid) {
                return false;
            }
            const key = slid.key;
            const body = o.physics.get(key);
            if (!body || body.holder !== 'me' || !body.object) {
                slid = null;
                return true;
            }
            if (slid.top === null) {
                const p = body.object.position;
                const q = body.object.quaternion;
                const went = o.physics.slide(key, [p.x, p.y, p.z], [q.x, q.y, q.z, q.w]);
                slid.top = went ? went.top : null;
            }
            const p = body.object.position;
            const top = slid.top;
            slid = null;
            o.sync.release(key, top === null ? {velocity: [0, 0, 0]} : {put: [p.x, top, p.z], slid: true});
            letGoOf(key);
            o.say('carryput');
            return true;
        },

        /**
         * Whether something is being slid (by a drag).
         *
         * @returns {boolean}
         */
        sliding: () => !!slid,

        /**
         * Hold it nearer or further, higher or lower.
         *
         * @param {number} further Steps further (negative: nearer).
         * @param {number} up Steps up (negative: down).
         */
        move(further, up) {
            if (!held || held.hand) {
                return;
            }
            held.ahead = Math.max(HOLD_NEAREST, Math.min(reach(), held.ahead + further * HOLD_STEP));
            held.lift = Math.max(-LIFT_MOST, Math.min(LIFT_MOST, held.lift + up * HOLD_STEP));
        },

        /**
         * The wheel while something is held: nearer or further (Shift: lower or higher).
         *
         * @param {WheelEvent} e
         * @returns {boolean} whether it was used
         */
        wheel(e) {
            if (slid) {
                // While a thing is slid, the wheel turns it about the point it is dragged by.
                const notches = Math.max(-3, Math.min(3, -(Number(e.deltaY) || 0) / 100));
                slideTurn(notches * TURN_STEP);
                return true;
            }
            if (!api.holdingInView()) {
                return false;
            }
            const steps = Math.max(-3, Math.min(3, -(Number(e.deltaY) || 0) / 100));
            if (e.shiftKey) {
                api.move(0, steps);
            } else {
                api.move(steps, 0);
            }
            return true;
        },

        /**
         * Push what is held away from the view: let go of it with speed (a cylinder on its side rolls).
         *
         * @param {boolean} hard
         */
        push(hard = false) {
            if (!held) {
                return;
            }
            const ahead = o.camera.getWorldDirection(new THREE.Vector3());
            const speed = PUSH_SPEEDS[hard ? 1 : 0];
            const key = held.key;
            held = nextHeld();
            showBar();
            o.sync.release(key, {velocity: localDirection(ahead).multiplyScalar(speed).toArray()});
            letGoOf(key);
            o.say('carrypushed');
        },

        /**
         * The bar of buttons for what is held (a [data-carry] button per action), for touch and the keyboard.
         *
         * @param {Element|null} element
         */
        bindBar(element) {
            unbindBar();
            bar = element;
            if (!bar) {
                return;
            }
            bar.addEventListener('click', onBarClick);
            showBar();
        },

        /**
         * Stop: let go of the bar (its listener) and forget what is held. The viewer calls it when it stops.
         */
        dispose() {
            held = null;
            other = null;
            slid = null;
            showBar();
            unbindBar();
        },

        /**
         * A key: X, Backspace, P, V, the turn keys and the hold keys (T is the live room's push-to-talk).
         *
         * @param {KeyboardEvent} e
         * @returns {boolean} whether carrying used it
         */
        key(e) {
            if (!physical()) {
                return false;
            }
            if (slid && (e.code === 'KeyJ' || e.code === 'KeyL')) {
                // During a drag J and L turn what is slid about the point it is dragged by.
                slideTurn((e.code === 'KeyJ' ? 1 : -1) * (e.shiftKey ? 90 : TURN_STEP));
                e.preventDefault();
                return true;
            }
            if (turnOrMove(e)) {
                e.preventDefault();
                return true;
            }
            if (e.repeat) {
                return false;
            } else if (e.code === 'KeyX') {
                putOrTake();
            } else if (e.code === 'Backspace' && held) {
                api.drop();
            } else if (e.code === 'KeyP' && held) {
                api.pour();
            } else if (e.code === 'KeyV' && held) {
                api.push(e.shiftKey);
            } else {
                return false;
            }
            e.preventDefault();
            return true;
        },

        /**
         * A headset hand squeezes on a thing.
         *
         * @param {Object} object The Object3D the hand's ray met.
         * @param {Object} controller The hand.
         * @param {Object|null} [point] THREE.Vector3 (world) where the ray met it: it is held by that point.
         * @returns {boolean} whether it was a carryable thing (taken or someone else's)
         */
        grab(object, controller, point = null) {
            if (!physical()) {
                return false;
            }
            const key = o.physics.keyOf(object);
            const body = key ? o.physics.get(key) : null;
            if (!body || !body.carry) {
                return false;
            }
            // The ray reaches across the room; a hand reaches as far as the view does.
            if (!withinReach(body.object || object)) {
                o.say('carrynothing');
                return true;
            }
            take(key, controller, false, point && point.isVector3 ? point : null);
            return true;
        },

        /**
         * A tracked hand pinches (index and thumb together) at a point: it takes the carryable thing whose box is
         * nearest the point, within PINCH_REACH (a 1 cm rod is pinched, not pointed at).
         *
         * @param {Object} point THREE.Vector3, the pinch in the world.
         * @param {Object} anchor The Object3D that follows the pinch (held things go with it; letGo(anchor) ends it).
         * @returns {boolean} whether it took something
         */
        pinch(point, anchor) {
            if (!physical() || typeof o.physics.carryables !== 'function') {
                return false;
            }
            let best = null;
            let bestd = PINCH_REACH;
            o.physics.carryables().forEach((object) => {
                const key = o.physics.keyOf(object);
                const body = key ? o.physics.get(key) : null;
                if (!body || (body.holder && body.holder !== 'me')) {
                    return;
                }
                const d = new THREE.Box3().setFromObject(object).distanceToPoint(point);
                if (d <= bestd) {
                    best = key;
                    bestd = d;
                }
            });
            return best ? take(best, anchor, false, point) : false;
        },

        /**
         * A headset hand lets go: what it held falls with the hand's speed; a calm thing let go gently just above a
         * surface is put down on it (a hand never quite still would otherwise throw it).
         *
         * @param {Object} controller
         */
        letGo(controller) {
            if (other && other.hand === controller && !(held && held.hand === controller)) {
                [held, other] = [other, held];
            }
            if (held && held.hand === controller) {
                const key = held.key;
                // In a wall it is left before the wall, even with a top close below.
                const how = falling();
                const below = how.put ? null : placeBelow();
                if (below) {
                    api.put(below.point, false, below.normal);
                    return;
                }
                held = nextHeld();
                showBar();
                o.sync.release(key, how);
                letGoOf(key);
            }
        },

        /**
         * Put what is held down on a surface point.
         *
         * @param {number[]} point
         * @param {boolean} [free] Exactly there (Alt), not against a calm thing near it.
         * @param {number[]|null} [normal] The surface's direction there: on an upright one it is put clear of it.
         */
        put(point, free = false, normal = null) {
            if (!held) {
                return;
            }
            const key = held.key;
            held = nextHeld();
            showBar();
            const how = free ? {put: point, free: true} : {put: point};
            o.sync.release(key, normal && normal[1] < UPRIGHT ? Object.assign(how, {normal: normal}) : how);
            letGoOf(key);
            o.say('carryput');
        },

        /**
         * Let what is held fall where it is.
         */
        drop() {
            if (!held) {
                return;
            }
            const key = held.key;
            // With the speed the view gave it: a quick flick throws.
            const how = falling();
            held = nextHeld();
            showBar();
            o.sync.release(key, how);
            letGoOf(key);
            o.say('carrydropped');
        },

        /**
         * Pour what is held into the container below or near it.
         */
        pour() {
            if (!held) {
                return;
            }
            const into = o.sync.pour(held.key);
            if (into === null) {
                o.say('carryempty');
            } else {
                o.say(into ? 'carrypoured' : 'carryspilt');
            }
        },

        /**
         * The thing this visitor took is someone else's (the authority's first-grab rule), or nobody's (the authority
         * never had the grab).
         *
         * @param {string} key
         * @param {string} name Their name ('' nobody, or not known).
         * @param {boolean} [quiet] Say nothing (the visitor helps to carry it instead, heavy.js).
         */
        lost(key, name, quiet = false) {
            if (slid && slid.key === key) {
                slid = null;
            }
            if (other && other.key === key) {
                other = null;
            }
            if (held && held.key === key) {
                held = nextHeld();
                showBar();
            }
            if (quiet) {
                return;
            }
            if (name) {
                o.say('carrysomeonehas', name);
            } else {
                o.say('carrydropped');
            }
        },

        /**
         * Move what is held with the view or the hand (every frame).
         */
        update() {
            if (!physical()) {
                return;
            }
            // A heavy thing waits where it is, held, until enough hands are on it (o.mayMove, heavy.js heavyHold()).
            const waits = (h) => typeof o.mayMove === 'function' && !o.mayMove(h.key);
            if (other && !waits(other) && !follow(other, true)) {
                other = null;
            }
            if (held && !waits(held) && !follow(held, false)) {
                held = nextHeld();
                showBar();
            }
            if (slid) {
                slideStep();
            }
        },

        /**
         * Forget what is held (the room changed).
         */
        reset() {
            held = null;
            other = null;
            slid = null;
            showBar();
        },
    };

    /** @var {Object} The bar's buttons that are one call each. */
    const BAR_ACTIONS = {
        push: () => api.push(false),
        put: () => api.key({code: 'KeyX', repeat: false, preventDefault: () => null}),
        drop: () => api.drop(),
        pour: () => api.pour(),
    };
    return api;
};
