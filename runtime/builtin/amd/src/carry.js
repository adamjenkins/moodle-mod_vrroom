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
 * Mouse and touch: a click or tap on a thing that can be carried, within reach, picks it up; it is held in front of
 * the view; a click or tap on a surface puts it down there (calm things square and flat); a click on nothing drops it.
 * Keyboard: E picks up the nearest carryable thing in view within reach, or puts what is held down on the surface
 * ahead; Backspace drops it where it is; P pours it (a container) into the container below or near it; T turns it a
 * quarter turn. Headset: squeeze on a thing picks it up in that hand; letting go drops it with the hand's speed
 * (throwing). Seated people reach SEATED_REACH from the head without walking.
 *
 * @module     vrroomruntime_builtin/carry
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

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
/** @var {number} How far (m) ahead E puts a thing down. */
const PUT_AHEAD = 0.9;

/**
 * Create the carrying.
 *
 * Options: camera; physics (physics.js API); sync (worldsync API); seated() → bool; surfaces() → Object3D[] a put-down
 * point may be on (the room and the bodies); say(key, a) (a notice, a vrroomruntime_builtin string); onTake(key) (the
 * first pick-up of a thing records 'interacted'); root() → the room's root (positions given to physics are in its frame).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} o Options.
 * @returns {Object}
 */
export const createCarry = (THREE, o) => {
    const raycaster = new THREE.Raycaster();
    // What this visitor holds: {key, hand: null (the view) or a controller, turn (quarter turns), last ([p, t] for a
    // headset throw's speed), velocity}.
    let held = null;

    /**
     * A world point in the room's frame.
     *
     * @param {Object} v THREE.Vector3 (changed)
     * @returns {Object} v
     */
    const local = (v) => (typeof o.root === 'function' && o.root() ? o.root().worldToLocal(v) : v);

    const reach = () => (typeof o.seated === 'function' && o.seated() ? SEATED_REACH : REACH);
    const physical = () => !!(o.physics && o.physics.active());

    /**
     * The carryable thing under a point of the view, within reach, or null.
     *
     * @param {Object} ndc {x, y}
     * @returns {string|null} its key
     */
    const carryableAt = (ndc) => {
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), o.camera);
        raycaster.far = reach();
        const hit = raycaster.intersectObjects(o.physics.carryables(), true)[0];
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
            const angle = to.normalize().angleTo(ahead) * 180 / Math.PI;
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
     * @returns {number[]|null}
     */
    const surfaceAt = (ndc) => {
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), o.camera);
        raycaster.far = reach() + 1;
        return firstSurface();
    };

    /**
     * The first surface the raycaster meets that is not the held thing, as a point.
     *
     * @returns {number[]|null}
     */
    const firstSurface = () => {
        const heldobject = held ? (o.physics.get(held.key) || {}).object : null;
        const hits = raycaster.intersectObjects(o.surfaces(), true).filter((h) => {
            let x = h.object;
            while (x) {
                if (x === heldobject || x.userData.vrroomWater) {
                    return false;
                }
                x = x.parent;
            }
            return h.object.visible !== false && !h.object.isSprite && !h.object.isLine;
        });
        const hit = hits[0];
        if (!hit) {
            return null;
        }
        const point = local(hit.point.clone());
        return [point.x, point.y, point.z];
    };

    /**
     * Pick a thing up.
     *
     * @param {string} key
     * @param {Object|null} hand A controller (headset), or null (the view).
     * @returns {boolean}
     */
    const take = (key, hand = null) => {
        if (!key || (held && held.key === key)) {
            return !!key;
        }
        if (held) {
            api.drop();
        }
        if (typeof o.onTake === 'function' && o.onTake(key) === false) {
            return false;
        }
        if (!o.sync.take(key)) {
            o.say('carryheld');
            return false;
        }
        held = {key: key, hand: hand, turn: 0, last: null, velocity: [0, 0, 0]};
        o.say('carrytaken');
        return true;
    };

    const api = {
        /**
         * What this visitor holds (its key), or null.
         *
         * @returns {string|null}
         */
        holding: () => (held ? held.key : null),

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
         * @param {Object} ndc {x, y}
         * @returns {boolean} whether carrying used it
         */
        click(ndc) {
            if (!physical()) {
                return false;
            }
            if (held && !held.hand) {
                const point = surfaceAt(ndc);
                if (point) {
                    api.put(point);
                } else {
                    api.drop();
                }
                return true;
            }
            const key = carryableAt(ndc);
            return key ? take(key) : false;
        },

        /**
         * A key: E, Backspace, P, T.
         *
         * @param {KeyboardEvent} e
         * @returns {boolean} whether carrying used it
         */
        key(e) {
            if (!physical() || e.repeat) {
                return false;
            }
            if (e.code === 'KeyE') {
                if (held) {
                    // On the surface ahead and below.
                    const eye = o.camera.getWorldPosition(new THREE.Vector3());
                    const ahead = o.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
                    const from = eye.clone().addScaledVector(ahead, Math.min(PUT_AHEAD, reach()));
                    raycaster.set(from, new THREE.Vector3(0, -1, 0));
                    raycaster.far = 3;
                    const point = firstSurface();
                    if (point) {
                        api.put(point);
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
            } else if (e.code === 'Backspace' && held) {
                api.drop();
            } else if (e.code === 'KeyP' && held) {
                api.pour();
            } else if (e.code === 'KeyT' && held) {
                held.turn = (held.turn + 1) % 4;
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
         * @returns {boolean} whether it was a carryable thing (taken or someone else's)
         */
        grab(object, controller) {
            if (!physical()) {
                return false;
            }
            const key = o.physics.keyOf(object);
            const body = key ? o.physics.get(key) : null;
            if (!body || !body.carry) {
                return false;
            }
            take(key, controller);
            return true;
        },

        /**
         * A headset hand lets go: what it held falls with the hand's speed.
         *
         * @param {Object} controller
         */
        letGo(controller) {
            if (held && held.hand === controller) {
                const key = held.key;
                const v = held.velocity;
                held = null;
                o.sync.release(key, {velocity: v});
            }
        },

        /**
         * Put what is held down on a surface point.
         *
         * @param {number[]} point
         */
        put(point) {
            if (!held) {
                return;
            }
            const key = held.key;
            held = null;
            o.sync.release(key, {put: point});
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
            held = null;
            o.sync.release(key, {});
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
         */
        lost(key, name) {
            if (held && held.key === key) {
                held = null;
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
            if (!held || !physical()) {
                return;
            }
            const body = o.physics.get(held.key);
            if (!body || body.holder !== 'me') {
                held = null;
                return;
            }
            const p = new THREE.Vector3();
            const q = new THREE.Quaternion();
            if (held.hand) {
                held.hand.updateMatrixWorld(true);
                held.hand.getWorldPosition(p);
                held.hand.getWorldQuaternion(q);
                // The hand's speed, for a throw.
                const t = performance.now();
                if (held.last && t > held.last[1]) {
                    const s = (t - held.last[1]) / 1000;
                    held.velocity = [(p.x - held.last[0].x) / s, (p.y - held.last[0].y) / s, (p.z - held.last[0].z) / s]
                        .map((v) => Math.max(-20, Math.min(20, v)));
                }
                held.last = [p.clone(), t];
            } else {
                const eye = o.camera.getWorldPosition(new THREE.Vector3());
                const ahead = o.camera.getWorldDirection(new THREE.Vector3());
                p.copy(eye).addScaledVector(ahead, HOLD_AHEAD).y -= HOLD_BELOW;
                // Upright, turned with the view and by the visitor's quarter turns.
                const yaw = Math.atan2(ahead.x, ahead.z) + held.turn * Math.PI / 2;
                q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
            }
            local(p);
            if (typeof o.root === 'function' && o.root()) {
                q.premultiply(o.root().getWorldQuaternion(new THREE.Quaternion()).invert());
            }
            o.physics.hold(held.key, [p.x, p.y, p.z], [q.x, q.y, q.z, q.w]);
        },

        /**
         * Forget what is held (the room changed).
         */
        reset() {
            held = null;
        },
    };
    return api;
};
