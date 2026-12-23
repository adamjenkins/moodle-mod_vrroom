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
 * Who holds which handle of which machine (handles.js has what a hand's way means): pointed at, taken, moved, let go; by a mouse, a
 * finger or a headset's hands, each a holder of its own, so that two hands can turn two handles at once.
 *
 * @module     vrroomruntime_builtin/handleholds
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {grab, handleOf} from 'vrroomruntime_builtin/handles';

/** @var {number} A handle of which this much of the range is one step or more clicks at its steps (handles.js clicks: its own). */
const CLICK_FROM = 1 / 50;

/** @var {number} For how long (ms) a handle found behind something is taken to be there still. */
const LOOK_AGAIN = 250;

/**
 * Light a handle up or not (its toolbox gave it a light).
 *
 * @param {Object|null} handle
 * @param {number} how 0 to 1
 */
const light = (handle, how) => {
    if (handle && handle.object.userData && typeof handle.object.userData.light === 'function') {
        handle.object.userData.light(how);
    }
};

/**
 * Whether an object and all it stands in are shown.
 *
 * @param {Object} object
 * @returns {boolean}
 */
const isSeen = (object) => {
    for (let o = object; o; o = o.parent) {
        if (!o.visible) {
            return false;
        }
    }
    return true;
};

/**
 * The holds of a room.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {machines() → [{handles (usable()), value(index), set(index, value, final), hand (written here: {held, over,
 *     drag}), shown() (whether it is there to be touched)}], blocked(ray, distance, object) → whether something stands before it
 * (optional),
 *     click(handle, holder) (a notch passed: a sound, a tap in the hand; optional), reach (m, optional)}
 * @returns {Object} {point(holder, ray or null) → handle or null, take(holder, ray, beside) → boolean, move(holder, ray),
 *     drop(holder), holding(holder),
 *     dropAll()}
 */
export const createHolds = (THREE, env) => {
    const raycaster = new THREE.Raycaster();
    const holds = new Map();
    const pointed = new Map();
    // A handle that a pointer meets behind something, and until when that is not looked at again.
    const hidden = new Map();

    const meet = (ray) => {
        raycaster.ray.copy(ray);
        raycaster.near = 0;
        raycaster.far = env.reach || 6;
        let best = null;
        env.machines().forEach((machine) => {
            if (typeof machine.shown === 'function' && !machine.shown()) {
                return;
            }
            // What is hidden can't be taken (three.js would meet it).
            const seen = machine.handles.map((handle) => handle.object).filter(isSeen);
            const hit = raycaster.intersectObjects(seen, true)[0];
            if (hit && (!best || hit.distance < best.distance)) {
                best = {machine: machine, handle: handleOf(machine.handles, hit.object), distance: hit.distance,
                    point: hit.point.clone()};
            }
        });
        return best;
    };
    const isBehind = (ray, found) => typeof env.blocked === 'function'
        && env.blocked(ray, found.distance - 0.05, found.handle.object);
    // For a pointer that only passes over: what lies between is looked for as it comes to a handle, not at every move.
    const over = (holder, ray, before) => {
        const found = meet(ray);
        if (!found || (before && before.handle === found.handle)) {
            return found;
        }
        const was = hidden.get(holder);
        if (was && was.handle === found.handle && Date.now() < was.until) {
            return null;
        }
        if (isBehind(ray, found)) {
            hidden.set(holder, {handle: found.handle, until: Date.now() + LOOK_AGAIN});
            return null;
        }
        return found;
    };

    const isHeld = (handle) => Array.from(holds.values()).some((hold) => hold.handle === handle);
    const lit = (handle) => {
        const over = Array.from(pointed.values()).some((p) => p.handle === handle) ? 0.6 : 0;
        light(handle, isHeld(handle) ? 1 : over);
    };
    const tell = (machine) => {
        const hold = Array.from(holds.values()).find((h) => h.machine === machine);
        const over = Array.from(pointed.values()).find((p) => p.machine === machine);
        machine.hand = {held: hold ? hold.handle.object : null, over: over ? over.handle.object : null, drag: hold ? hold.drag : 0};
    };
    const notch = (hold, value) => {
        const {handle} = hold;
        if (typeof handle.clicks === 'function') {
            return String(handle.clicks(hold.machine.named ? hold.machine.named() : {[handle.param]: value}));
        }
        return handle.grain / (handle.max - handle.min) >= CLICK_FROM || handle.step
            ? String(Math.round((value - handle.min) / (handle.step || handle.grain))) : '';
    };

    const api = {
        /**
         * What a holder points at now (null: nowhere): that handle lights up.
         *
         * @param {*} holder
         * @param {Object|null} ray THREE.Ray
         * @returns {Object|null} The handle.
         */
        point(holder, ray) {
            const before = pointed.get(holder) || null;
            const found = ray && !holds.has(holder) ? over(holder, ray, before) : null;
            if (found) {
                pointed.set(holder, found);
            } else {
                pointed.delete(holder);
            }
            if ((before && before.handle) !== (found && found.handle)) {
                [before, found].filter((p) => !!p).forEach((p) => {
                    lit(p.handle);
                    tell(p.machine);
                });
            }
            return found ? found.handle : null;
        },

        /**
         * Take the handle a ray meets.
         *
         * @param {*} holder
         * @param {Object} ray THREE.Ray
         * @param {Object[]} [beside] THREE.Ray: for a finger, which hides what it touches: rays round it, the nearest first.
         * @returns {boolean} Whether there was one.
         */
        take(holder, ray, beside = []) {
            // One whose end was never heard of.
            api.drop(holder);
            let found = null;
            for (const r of [ray].concat(beside)) {
                const met = meet(r);
                if (met && !isBehind(r, met)) {
                    found = met;
                    break;
                }
            }
            if (!found || isHeld(found.handle)) {
                return false;
            }
            const hold = {machine: found.machine, handle: found.handle, drag: 0,
                grab: grab(THREE, found.handle, found.machine.value(found.handle.index), ray, found.point)};
            hold.notch = notch(hold, found.machine.value(found.handle.index));
            holds.set(holder, hold);
            pointed.delete(holder);
            lit(found.handle);
            tell(found.machine);
            return true;
        },

        /**
         * The holder's ray has moved: the handle follows.
         *
         * @param {*} holder
         * @param {Object} ray THREE.Ray
         */
        move(holder, ray) {
            const hold = holds.get(holder);
            if (!hold) {
                return;
            }
            hold.grab.from(hold.machine.value(hold.handle.index));
            const now = hold.grab.move(ray);
            hold.drag = now.drag;
            tell(hold.machine);
            hold.machine.set(hold.handle.index, now.value, false);
            const passed = notch(hold, hold.machine.value(hold.handle.index));
            if (passed !== hold.notch) {
                hold.notch = passed;
                if (typeof env.click === 'function') {
                    env.click(hold.handle, holder);
                }
            }
        },

        /**
         * Let go: the parameter settles on its step.
         *
         * @param {*} holder
         */
        drop(holder) {
            const hold = holds.get(holder);
            if (!hold) {
                return;
            }
            holds.delete(holder);
            hold.grab.from(hold.machine.value(hold.handle.index));
            hold.machine.set(hold.handle.index, hold.grab.end(), true);
            lit(hold.handle);
            tell(hold.machine);
        },

        holding: (holder) => holds.has(holder),

        /** Everybody lets go (another room, the page goes away). */
        dropAll() {
            Array.from(holds.keys()).forEach((holder) => api.drop(holder));
            Array.from(pointed.keys()).forEach((holder) => api.point(holder, null));
        },
    };
    return api;
};
