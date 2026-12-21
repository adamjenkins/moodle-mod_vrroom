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
 * Riding things (stage 1 of DESIGN-vehicles-2026-12-22.md): a thing with a ride block (physics.ride: a bicycle, a
 * cart) is got on by a click or tap within reach, like a seat. Then W/S (or the arrow keys, or the stick forward and
 * back) go and brake or reverse, A/D (or the stick sideways) steer, and the rider's eyes ride at its seat point. It is
 * held as a carried thing is (physics.take), and moved by physics.slide() with its step, so walls, fixed things and
 * other things lying free stop it, it goes up and down a kerb no higher than its step and never off an edge; in a
 * live room the holds the world sync sends every HOLD_MS carry it to the others. X, the Get off button shown while
 * riding (on a screen the thing is under the view, out of reach of a click), a click on it when it can be seen,
 * teleporting, or in a headset the trigger (viewer.js) gets off, beside it where a person fits.
 *
 * @module     vrroomruntime_builtin/ride
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far (m) from the eyes a thing can be got on. */
export const RIDE_REACH = 3;

/** @var {number} Speeding up, m/s². */
export const ACCEL = 2.5;

/** @var {number} Braking (and coasting to a stop with no key), m/s². */
export const BRAKE = 5;

/** @var {number} Below this speed (m/s) steering turns it less (a bicycle standing still does not turn). */
export const STEER_SPEED = 1;

/** @var {number} How far (m) beside it one is set down. */
const OFF_GAP = 0.45;

/**
 * The yaw (radians, about up) of a quaternion's forward (+Z).
 *
 * @param {Object} THREE
 * @param {Object} q THREE.Quaternion
 * @returns {number}
 */
const yawOf = (THREE, q) => {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    return Math.atan2(f.x, f.z);
};

/**
 * The next speed: towards the one the input asks for, at ACCEL, or BRAKE when slowing or turning about.
 *
 * @param {number} v The speed now (m/s; negative: backwards).
 * @param {number} forward The input, -1 to 1.
 * @param {Object} ride Its ride block (physics.rideOf()).
 * @param {number} dt Seconds.
 * @returns {number}
 */
export const nextSpeed = (v, forward, ride, dt) => {
    const f = Math.max(-1, Math.min(1, forward));
    const want = f >= 0 ? f * ride.speed : f * ride.reverse;
    const rate = (Math.abs(want) > Math.abs(v) && want * v >= 0) ? ACCEL : BRAKE;
    const step = rate * dt;
    return Math.abs(want - v) <= step ? want : v + Math.sign(want - v) * step;
};

/**
 * The turn this frame (radians, about up; positive turns left, as the A key turns the view).
 *
 * @param {number} v The speed (m/s).
 * @param {number} turn The input, -1 to 1 (positive: left).
 * @param {Object} ride Its ride block.
 * @param {number} dt Seconds.
 * @returns {number}
 */
export const nextTurn = (v, turn, ride, dt) => {
    const t = Math.max(-1, Math.min(1, turn));
    const most = ride.turn * Math.PI / 180 * dt;
    if (ride.spin) {
        return t * most;
    }
    // A wheeled thing turns as it rolls, and the other way round going backwards (as a car does).
    const rolling = Math.min(1, Math.abs(v) / STEER_SPEED);
    return t * most * rolling * (v < 0 ? -1 : 1);
};

/**
 * Riding.
 *
 * @param {Object} THREE
 * @param {Object} o {camera, physics, sync (live/worldsync.js: take, release), controls (mount, unmount, canStand,
 *     isMounted), say(key) (a notice, a vrroomruntime_builtin string), root() (the room's Object3D: the bodies' frame),
 *     onMount(key) (false: not allowed, e.g. locked) and onLeave(key), both optional}
 * @returns {Object}
 */
export const createRide = (THREE, o) => {
    const raycaster = new THREE.Raycaster();
    // What is ridden: {key, ride, v (m/s)}, or null.
    let riding = null;
    // The Get off bar (shell.mustache vrroom-ridebar), shown while riding.
    let bar = null;

    const showBar = () => {
        if (bar) {
            bar.classList.toggle('d-none', !riding);
        }
    };

    const onBarClick = (e) => {
        const button = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-ride="off"]') : null;
        if (button && riding) {
            api.getOff();
        }
    };

    const toWorld = (v) => {
        const root = typeof o.root === 'function' ? o.root() : null;
        return root ? root.localToWorld(v) : v;
    };

    /**
     * The rideable thing under a point of the view, within reach, or null. The reach is from the eyes to the nearest
     * point of the thing, not along the click: a cart whose near edge is 2.6 m away is in reach wherever on it the click
     * lands (its top, the most of it seen from behind, is 3.2 m along the click).
     *
     * @param {Object} ndc {x, y}
     * @returns {string|null}
     */
    const rideableAt = (ndc) => {
        if (typeof o.physics.rideables !== 'function') {
            return null;
        }
        raycaster.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), o.camera);
        raycaster.far = Infinity;
        const hit = raycaster.intersectObjects(o.physics.rideables(), true)[0];
        const key = hit ? o.physics.keyOf(hit.object) : null;
        const body = key ? o.physics.get(key) : null;
        if (!body) {
            return null;
        }
        const eyes = o.camera.getWorldPosition(new THREE.Vector3());
        return new THREE.Box3().setFromObject(body.object).distanceToPoint(eyes) <= RIDE_REACH ? key : null;
    };

    /**
     * The rider's eyes (world) for a pose of the thing (the room's frame).
     *
     * @param {Object} ride
     * @param {Object} p THREE.Vector3
     * @param {Object} q THREE.Quaternion
     * @returns {Object} THREE.Vector3
     */
    const eyesAt = (ride, p, q) => toWorld(new THREE.Vector3(...ride.seat).applyQuaternion(q).add(p));

    /**
     * Drive one frame (controls.js calls this while mounted).
     *
     * @param {Object} input {forward, turn} each -1 to 1
     * @param {number} dt Seconds.
     * @returns {Object|null} {eye: THREE.Vector3 (world), turned: radians it turned}, or null (it is gone: got off)
     */
    const drive = (input, dt) => {
        if (!riding) {
            return null;
        }
        const body = o.physics.get(riding.key);
        if (!body || !body.object) {
            return null;
        }
        const ride = riding.ride;
        const fromp = body.object.position.clone();
        const fromq = body.object.quaternion.clone();
        riding.v = nextSpeed(riding.v, Number(input.forward) || 0, ride, dt);
        const turn = nextTurn(riding.v, Number(input.turn) || 0, ride, dt);
        const wantq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn).multiply(fromq);
        const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(wantq);
        ahead.y = 0;
        if (ahead.lengthSq() > 1e-9) {
            ahead.normalize();
        }
        const asked = riding.v * dt;
        const wantp = fromp.clone().addScaledVector(ahead, asked);
        const went = o.physics.slide(riding.key, wantp.toArray(), [wantq.x, wantq.y, wantq.z, wantq.w],
            {step: ride.step, follow: true});
        if (!went) {
            return null;
        }
        const p = new THREE.Vector3(...went.p);
        const q = new THREE.Quaternion(...went.q);
        // Stopped by something: the speed is what it managed (a bump stops it, sliding along a wall slows it).
        const moved = Math.hypot(p.x - fromp.x, p.z - fromp.z);
        if (Math.abs(asked) > 1e-6 && moved < Math.abs(asked) * 0.999) {
            riding.v = Math.sign(riding.v) * (dt > 0 ? moved / dt : 0);
        }
        let turned = yawOf(THREE, q) - yawOf(THREE, fromq);
        turned = Math.atan2(Math.sin(turned), Math.cos(turned));
        return {eye: eyesAt(ride, p, q), turned: turned};
    };

    /**
     * Where to get off: the ride's off point, else beside it (left, right, behind, in front), the first a person fits.
     *
     * @param {Object} body physics.get()
     * @param {Object} ride
     * @returns {number[]|null} [x, y, z] world floor point
     */
    const offPoint = (body, ride) => {
        const q = body.object.quaternion;
        const p = body.object.position;
        const size = body.box.getSize(new THREE.Vector3());
        const centre = body.box.getCenter(new THREE.Vector3());
        const pose = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
        const floor = new THREE.Box3().copy(body.box).applyMatrix4(pose).min.y;
        // In its own frame (front +Z, left +X): the ride's off point as written, the sides at its floor.
        const own = [[size.x / 2 + OFF_GAP, 0], [-size.x / 2 - OFF_GAP, 0], [0, -size.z / 2 - OFF_GAP],
            [0, size.z / 2 + OFF_GAP]].map(([x, z]) => {
            const at = new THREE.Vector3(centre.x + x, 0, centre.z + z).applyMatrix4(pose);
            at.y = floor;
            return at;
        });
        if (ride.off) {
            own.unshift(new THREE.Vector3(...ride.off).applyMatrix4(pose));
        }
        const points = own.map((at) => toWorld(at).toArray());
        return typeof o.controls.canStand === 'function' ? (points.find((pt) => o.controls.canStand(pt)) || null) : points[0];
    };

    const api = {
        /**
         * A click or tap: on a rideable thing within reach, get on; on the one ridden, get off.
         *
         * @param {Object} ndc {x, y}
         * @returns {boolean} Whether it was the ride's.
         */
        click(ndc) {
            const key = rideableAt(ndc);
            if (!key) {
                return false;
            }
            if (riding && riding.key === key) {
                api.getOff();
                return true;
            }
            if (riding) {
                return true;
            }
            return api.mount(key);
        },

        /**
         * Get on a thing.
         *
         * @param {string} key
         * @returns {boolean} true when handled (got on, or told why not)
         */
        mount(key) {
            const body = o.physics.get(key);
            if (!body || !body.ride || riding) {
                return false;
            }
            if (typeof o.onMount === 'function' && o.onMount(key) === false) {
                return true;
            }
            if (!o.sync.take(key)) {
                o.say('rideheld');
                return true;
            }
            riding = {key: key, ride: body.ride, v: 0};
            showBar();
            const eye = eyesAt(body.ride, body.object.position, body.object.quaternion);
            o.controls.mount({
                eye: eye,
                yaw: yawOf(THREE, body.object.quaternion.clone().premultiply(
                    (typeof o.root === 'function' && o.root()) ? o.root().quaternion : new THREE.Quaternion())),
                drive: drive,
                onLeave: (reason) => {
                    if (riding && reason !== 'off') {
                        api.getOff(true);
                    }
                },
            });
            o.say('rideon');
            return true;
        },

        /**
         * Get off: it stops where it is, the rider stands beside it.
         *
         * @param {boolean} [already] The controls have let go already (a teleport).
         * @returns {boolean}
         */
        getOff(already = false) {
            if (!riding) {
                return false;
            }
            const key = riding.key;
            const body = o.physics.get(key);
            const point = body && body.object ? offPoint(body, riding.ride) : null;
            if (!point && !already) {
                // Nowhere to stand: stay on (said), rather than be put in a wall.
                o.say('ridenoroom');
                return false;
            }
            riding = null;
            showBar();
            o.sync.release(key, {velocity: [0, 0, 0]});
            if (!already) {
                o.controls.unmount(point);
            }
            if (typeof o.onLeave === 'function') {
                o.onLeave(key);
            }
            o.say('rideoff');
            return true;
        },

        /**
         * A key: X gets off.
         *
         * @param {KeyboardEvent} e
         * @returns {boolean} Whether it was the ride's.
         */
        key(e) {
            if (!riding || e.code !== 'KeyX' || e.repeat) {
                return false;
            }
            e.preventDefault();
            api.getOff();
            return true;
        },

        /**
         * Someone else took it (a live room's driver gave it to another): the rider is put off.
         *
         * @param {string} key
         */
        lost(key) {
            if (riding && riding.key === key) {
                const body = o.physics.get(key);
                const point = body && body.object ? offPoint(body, riding.ride) : null;
                riding = null;
                showBar();
                o.controls.unmount(point);
            }
        },

        /**
         * The room changed or restarted: off, without letting go of a body that is gone.
         */
        reset() {
            if (riding) {
                riding = null;
                showBar();
                o.controls.unmount(null);
            }
        },

        /**
         * The ridden key and speed, or null.
         *
         * @returns {Object|null} {key, speed}
         */
        riding() {
            return riding ? {key: riding.key, speed: riding.v} : null;
        },

        /**
         * The Get off bar: shown while riding, its button gets off.
         *
         * @param {HTMLElement|null} element
         */
        bindBar(element) {
            if (bar) {
                bar.removeEventListener('click', onBarClick);
            }
            bar = element || null;
            if (bar) {
                bar.addEventListener('click', onBarClick);
            }
            showBar();
        },

        dispose() {
            riding = null;
            showBar();
            api.bindBar(null);
        },
    };
    return api;
};
