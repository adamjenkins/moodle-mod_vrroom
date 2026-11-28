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
 * "See yourself": while seated, a view from outside one's own body, of one's own avatar sitting there.
 *
 * Off by default each time one sits; the button beside Stand up turns it on and off (also Escape; standing up
 * ends it). The room is then drawn from a second camera (camera()) about DISTANCE metres from the seated head,
 * looking at it; dragging, swiping or the turn keys swing it round (they turn the visitor's own look, and the
 * camera goes round with it), with a little tilt; the wheel or a pinch changes the distance within RANGE. The
 * camera never passes through a wall or furniture: it comes in towards the head when something is in the way.
 *
 * It is a local view only. The visitor's own camera stays at their seated eyes and the live pose stream reads
 * it, so others see them looking where they look (the camera they see from outside is never sent). The own
 * avatar is VR Avatar's model (live/avatarmodel, loaded only when the view is first used) in the visitor's own
 * look (the launch config's selflook), seated in the chair. Not offered in a headset.
 *
 * @module     vrroomruntime_builtin/selfview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';

/** @var {number} Default distance (m) from the head. */
const DISTANCE = 2;
/** @var {number[]} Least and most distance (m). */
const RANGE = [1.2, 3];
/** @var {number[]} Least and most tilt (radians, up is positive) of the camera above the head. */
const TILT = [-0.15, 0.6];
/** @var {number} How far (m) the camera keeps from a wall in its way. */
const MARGIN = 0.2;
/** @var {number} Seated eye height above the seat surface (m), as seats.js. */
const SEATED_EYE = 0.8;

/**
 * Create the outside view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera (the visitor's own), canvas, stage, scene (where the avatar goes), button, seatOf() (the
 *     seat sat on: {position, yaw} or null), look() → {yaw, pitch} (the visitor's own look), obstacles() (meshes),
 *     selflook {appearance, picture, assets}, name, isXr(), loadModel() → Promise of live/avatarmodel, announce(text),
 *     strings {on, off}}
 * @returns {Object} {active(), camera(), setSeated(seated), toggle(), update(nowms), dispose()}
 */
export const createSelfView = (THREE, env) => {
    const view = new THREE.PerspectiveCamera(env.camera.fov, env.camera.aspect, env.camera.near, env.camera.far);
    const raycaster = new THREE.Raycaster();
    let on = false;
    let seated = false;
    let distance = DISTANCE;
    let avatar = null;
    let loading = null;

    const setButton = () => {
        // The outside view hides the reticle (it would sit on the back of one's own head).
        if (env.stage) {
            env.stage.classList.toggle('vrroom-selfview', on);
        }
        if (!env.button) {
            return;
        }
        env.button.classList.toggle('d-none', !seated || env.isXr());
        env.button.setAttribute('aria-pressed', on ? 'true' : 'false');
    };

    /** The own avatar, made once and kept (its look does not change while seated). */
    const ensureAvatar = () => {
        if (avatar || loading) {
            return loading || Promise.resolve(avatar);
        }
        loading = env.loadModel().then((model) => {
            const look = env.selflook || {};
            let appearance = null;
            try {
                appearance = look.appearance ? JSON.parse(look.appearance) : null;
            } catch (e) {
                appearance = null;
            }
            let assets = null;
            try {
                assets = look.assets ? JSON.parse(look.assets) : null;
            } catch (e) {
                assets = null;
            }
            avatar = model.createAvatar(THREE, appearance, {name: look.name || env.name || '', pictureurl: look.picture || '',
                seed: 'self', assets: assets || undefined});
            avatar.group.visible = false;
            env.scene.add(avatar.group);
            loading = null;
            return avatar;
        });
        return loading;
    };

    const placeAvatar = () => {
        const seat = env.seatOf();
        if (!avatar || !seat) {
            return;
        }
        const yaw = Number(seat.yaw) * Math.PI / 180 + Math.PI;
        const head = [seat.position[0], seat.position[1] + SEATED_EYE, seat.position[2]];
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ'));
        if (avatar.setGround) {
            avatar.setGround(null);
        }
        if (avatar.sit) {
            avatar.sit({position: seat.position.slice(), yaw: yaw});
        }
        avatar.setPose({h: [head[0], head[1], head[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    const stop = () => {
        if (!on) {
            return;
        }
        on = false;
        if (avatar) {
            avatar.group.visible = false;
        }
        setButton();
        if (env.announce && env.strings && env.strings.off) {
            env.announce(env.strings.off);
        }
    };

    const start = () => {
        if (on || !seated || env.isXr()) {
            return;
        }
        on = true;
        distance = DISTANCE;
        setButton();
        ensureAvatar().then(() => {
            if (on) {
                placeAvatar();
                avatar.group.visible = true;
            }
            return null;
        }).catch((e) => Log.debug(e));
        if (env.announce && env.strings && env.strings.on) {
            env.announce(env.strings.on);
        }
    };

    const onWheel = (e) => {
        if (!on) {
            return;
        }
        e.preventDefault();
        distance = Math.max(RANGE[0], Math.min(RANGE[1], distance * (e.deltaY > 0 ? 1.1 : 1 / 1.1)));
    };
    const onKey = (e) => {
        if (on && e.key === 'Escape') {
            e.preventDefault();
            stop();
        }
    };
    const onButton = () => (on ? stop() : start());
    env.canvas.addEventListener('wheel', onWheel, {passive: false});
    env.canvas.addEventListener('keydown', onKey);
    if (env.button) {
        env.button.addEventListener('click', onButton);
    }

    return {
        /**
         * Whether the room is seen from outside now.
         *
         * @returns {boolean}
         */
        active: () => on,

        /**
         * The camera to draw from while active.
         *
         * @returns {Object}
         */
        camera: () => view,

        /**
         * Sitting down or standing up (standing ends the view).
         *
         * @param {boolean} now Whether seated.
         */
        setSeated(now) {
            seated = !!now;
            if (!seated) {
                stop();
            }
            setButton();
        },

        /** The button: on or off. */
        toggle: onButton,

        /**
         * Place the outside camera: round the seated head at the visitor's look, kept out of walls.
         *
         * @param {number} nowms Milliseconds.
         */
        update(nowms) {
            if (!on) {
                return;
            }
            const seat = env.seatOf();
            if (!seat) {
                stop();
                return;
            }
            if (avatar) {
                avatar.update(nowms);
            }
            const look = env.look();
            const head = new THREE.Vector3(seat.position[0], seat.position[1] + SEATED_EYE, seat.position[2]);
            const tilt = Math.max(TILT[0], Math.min(TILT[1], 0.25 - Number(look.pitch || 0)));
            // Yaw θ looks toward (−sin θ, −cos θ): the camera stands behind that, looking at the head.
            const dir = new THREE.Vector3(Math.sin(look.yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(look.yaw) * Math.cos(tilt));
            let reach = distance;
            raycaster.set(head, dir);
            raycaster.far = distance + MARGIN;
            const hit = raycaster.intersectObjects(env.obstacles(), true).find((h) => !avatar || !isIn(h.object, avatar.group));
            if (hit) {
                reach = Math.max(0.4, hit.distance - MARGIN);
            }
            view.position.copy(head).addScaledVector(dir, reach);
            view.aspect = env.camera.aspect;
            view.fov = env.camera.fov;
            view.updateProjectionMatrix();
            view.lookAt(head);
            view.updateMatrixWorld(true);
        },

        /** Release everything. */
        dispose() {
            stop();
            env.canvas.removeEventListener('wheel', onWheel);
            env.canvas.removeEventListener('keydown', onKey);
            if (env.button) {
                env.button.removeEventListener('click', onButton);
                env.button.classList.add('d-none');
            }
            if (avatar) {
                if (avatar.group.parent) {
                    avatar.group.parent.remove(avatar.group);
                }
                avatar.dispose();
                avatar = null;
            }
        },
    };
};

/**
 * Whether an object is in a group.
 *
 * @param {Object} object A three.js object.
 * @param {Object} group A group.
 * @returns {boolean}
 */
const isIn = (object, group) => {
    for (let o = object; o; o = o.parent) {
        if (o === group) {
            return true;
        }
    }
    return false;
};
