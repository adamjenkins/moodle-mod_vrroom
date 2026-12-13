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
 * avatar is VR Avatar's model (live/avatarmodel-lazy, loaded only when the view is first used) in the visitor's own
 * look (the launch config's selflook), seated in the chair. Not offered in a headset.
 *
 * Dancing (dance.js) uses it too: standing, a dance turns it on for the move's length, the own avatar standing where
 * the visitor stands and dancing, the camera in front of it (turning the look swings it round); seated, the move plays
 * on the avatar in the chair while the view is on. The view started by a dance ends with it.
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
/** @var {number} Standing eye height above the floor (m), as the viewer's EYE. */
const STANDING_EYE = 1.6;
/** @var {number} Where the camera looks at a standing dancer: this high above the floor (m). */
const DANCER_LOOK = 1.0;
/** @var {number} Default distance (m) from a standing dancer. */
const DANCER_DISTANCE = 3;

/**
 * Create the outside view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera (the visitor's own), canvas, stage, scene (where the avatar goes), button, seatOf() (the
 *     seat sat on: {position, yaw, floor, table?, back, wide, audience} or null; the last four go to sit()),
 *     look() → {yaw, pitch} (the visitor's own look), obstacles() (meshes),
 *     selflook {appearance, picture, assets}, name, isXr(), loadModel() → Promise of live/avatarmodel-lazy, announce(text),
 *     strings {on, off}, standing() → {position [x, y, z] of the feet, yaw (radians, the look's)} or null, flying() →
 *     whether the visitor flies (the own avatar flies with them when standing: setFlying, VR Avatar's), movement() →
 *     'walk', 'fly' or 'noclip' (the cape and the ghost: setFlyMode), ghostopacity (the ghost's, percent), mutedMark()
 *     → null or 'everyone', talkMark() → boolean, groupMark() → '#rrggbb' or null (the marks over the head), held() →
 *     [{key, object}] what the visitor holds (the own avatar's hands reach for it: setHeldObjects, VR Avatar's),
 *     avatars() → the live avatar layer or null (it chooses the own avatar's glances: watchSelf, VR Avatar's)}
 * @returns {Object} {active(), camera(), setSeated(seated), toggle(), dance(name), stopDance(), moves(), dancing(),
 *     lend(), giveBack(), update(nowms), dispose()}
 */
export const createSelfView = (THREE, env) => {
    const view = new THREE.PerspectiveCamera(env.camera.fov, env.camera.aspect, env.camera.near, env.camera.far);
    const raycaster = new THREE.Raycaster();
    let on = false;
    let seated = false;
    let distance = DISTANCE;
    let avatar = null;
    let loading = null;
    // A dance: {name, yaw (the avatar's, fixed at its start), at [x, y, z] feet, ends (ms), opened (the view was
    // turned on for it)} or null.
    let dance = null;
    // Whether the avatar was put in a chair: it blends out of it over a moment, and a move started meanwhile counts as
    // seated (the wave only), so a standing dance starts from a fresh one.
    let satdown = false;
    // Whether the own avatar was last told it flies (null: not told yet).
    let flew = null;
    // What the own avatar was last told it holds: [{key, object}] (null: not told yet).
    let toldheld = null;
    // The own avatar is lent to a cut scene (cutscene.js), which places, poses and updates it.
    let lent = false;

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

    /**
     * The live avatar layer, when it can watch the own avatar's glances (watchSelf), else null.
     *
     * @returns {Object|null}
     */
    const layerOf = () => {
        const layer = typeof env.avatars === 'function' ? env.avatars() : null;
        return layer && typeof layer.watchSelf === 'function' ? layer : null;
    };

    /**
     * Take the own avatar away: the layer stops watching it first.
     */
    const dropAvatar = () => {
        const layer = layerOf();
        if (layer) {
            layer.watchSelf(null);
        }
        if (avatar.group.parent) {
            avatar.group.parent.remove(avatar.group);
        }
        avatar.dispose();
        avatar = null;
    };

    /**
     * The visitor has stood up since the own avatar was put in a chair (and the view is off): drop it, so a standing
     * dance, or the list of standing moves, starts from a fresh one and not from one still in the chair.
     */
    const unseat = () => {
        if (!seated && satdown && avatar && !on && !lent) {
            dropAvatar();
            satdown = false;
        }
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
                seed: 'self', assets: assets || undefined, ghostopacity: env.ghostopacity});
            avatar.group.visible = false;
            env.scene.add(avatar.group);
            // Idle life, and the layer chooses where it glances, as for everyone else (VR Avatar, 2026-12-03).
            if (typeof avatar.setIdle === 'function') {
                avatar.setIdle(true);
            }
            const layer = layerOf();
            if (layer) {
                layer.watchSelf(avatar);
            }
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
        // The floor under the seat, given: left to the avatar's own estimate, a floor kept from an earlier, higher place
        // (a seat or a dance upstairs) planted the feet above the hips (owner, 2026-11-29: "my feet end up in my face").
        const floor = Number.isFinite(Number(seat.floor)) ? Number(seat.floor) : null;
        if (avatar.setGround) {
            avatar.setGround(floor);
        }
        if (avatar.sit) {
            avatar.sit({position: seat.position.slice(), yaw: yaw, ground: floor === null ? undefined : floor,
                table: seat.table, back: !!seat.back, wide: !!seat.wide, audience: !!seat.audience});
            satdown = true;
        }
        avatar.setPose({h: [head[0], head[1], head[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
    };

    /** End the dance shown: the avatar stops; a view turned on for it goes. */
    const endDance = () => {
        if (!dance) {
            return;
        }
        const opened = dance.opened;
        dance = null;
        if (avatar && avatar.stopMove) {
            avatar.stopMove();
        }
        if (opened) {
            stop(true);
        }
    };

    /**
     * Tell the own avatar, when it changed, whether it flies (only standing) and what the visitor holds.
     *
     * @param {boolean} standing The avatar stands (a dance), not seated.
     */
    const tellAvatar = (standing) => {
        const flies = standing && typeof env.flying === 'function' && !!env.flying();
        if (flies !== flew && typeof avatar.setFlying === 'function') {
            avatar.setFlying(flies);
            flew = flies;
        }
        // The cape in a fly mode, the ghost flying through walls (VR Avatar's setFlyMode()).
        if (typeof avatar.setFlyMode === 'function' && typeof env.movement === 'function') {
            const movement = env.movement();
            avatar.setFlyMode(movement === 'fly' || movement === 'noclip' ? movement : '');
        }
        // The marks over the head (VRRoom's people features): muted for everyone, a one-to-one talk, a group talk.
        if (typeof avatar.setMutedMark === 'function') {
            avatar.setMutedMark(typeof env.mutedMark === 'function' ? env.mutedMark() : null);
            avatar.setTalkMark(typeof env.talkMark === 'function' && !!env.talkMark());
            avatar.setGroupMark(typeof env.groupMark === 'function' ? env.groupMark() : null);
        }
        const held = typeof env.held === 'function' ? env.held().slice(0, 2) : [];
        const same = toldheld && toldheld.length === held.length
            && held.every((h, i) => toldheld[i].key === h.key && toldheld[i].object === h.object);
        if (!same && typeof avatar.setHeldObjects === 'function') {
            avatar.setHeldObjects(held);
            toldheld = held;
        }
    };

    /** Place the own avatar standing where the dance began, facing the way the visitor looked. */
    const placeStanding = () => {
        if (!avatar || !dance) {
            return;
        }
        if (avatar.stand) {
            avatar.stand();
        }
        if (avatar.setGround) {
            avatar.setGround(dance.at[1]);
        }
        // The head turned as the look (the avatar faces its head's -Z, as a camera does).
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, dance.yaw, 0, 'YXZ'));
        avatar.setPose({h: [dance.at[0], dance.at[1] + STANDING_EYE, dance.at[2], q.x, q.y, q.z, q.w], l: null, r: null},
            '3d');
    };

    const stop = (quiet) => {
        if (!on) {
            return;
        }
        if (dance && !quiet) {
            endDance();
            return;
        }
        on = false;
        if (avatar) {
            avatar.group.visible = false;
        }
        setButton();
        if (!quiet && env.announce && env.strings && env.strings.off) {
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
            if (dance) {
                endDance();
            }
            setButton();
        },

        /** The button: on or off. */
        toggle: onButton,

        /**
         * Show the own avatar dancing a move (live/avatarmodel-lazy move()): standing, the view turns on for its length;
         * seated, it plays in the chair (seen while the view is on).
         *
         * @param {string} name Move name.
         * @returns {Promise<number>} Its length (ms); 0 when it cannot play here.
         */
        dance(name) {
            if (env.isXr()) {
                return Promise.resolve(0);
            }
            endDance();
            unseat();
            return ensureAvatar().then(() => {
                const stand = seated ? null : env.standing();
                if (!seated && !stand) {
                    return 0;
                }
                if (seated) {
                    placeAvatar();
                } else {
                    dance = {name: name, yaw: stand.yaw, at: stand.position.slice(), ends: Infinity, opened: !on};
                    placeStanding();
                }
                const length = avatar.move ? avatar.move(name, 0) : 0;
                if (!length) {
                    dance = null;
                    return 0;
                }
                if (seated) {
                    dance = {name: name, yaw: 0, at: [0, 0, 0], ends: Date.now() + length, opened: false};
                    return length;
                }
                dance.ends = Date.now() + length;
                if (!on) {
                    on = true;
                    distance = DANCER_DISTANCE;
                    setButton();
                }
                avatar.group.visible = true;
                return length;
            });
        },

        /** End the dance shown now (and the view it turned on). */
        stopDance: () => endDance(),

        /**
         * Lend the own avatar to a cut scene: the view and any dance end, and it stands, shown, for the scene to place,
         * pose and update (its act()s are VR Avatar's) until giveBack().
         *
         * @returns {Promise<Object>} the avatar (live/avatarmodel-lazy createAvatar())
         */
        lend() {
            endDance();
            stop(true);
            unseat();
            lent = true;
            return ensureAvatar().then(() => {
                if (avatar.stand) {
                    avatar.stand();
                }
                tellAvatar(true);
                avatar.group.visible = true;
                return avatar;
            });
        },

        /** The cut scene is over: the own avatar is hidden again, its act stopped. */
        giveBack() {
            lent = false;
            if (avatar) {
                if (typeof avatar.stopAct === 'function') {
                    avatar.stopAct();
                }
                avatar.group.visible = false;
            }
        },

        /**
         * Whether the own avatar is dancing.
         *
         * @returns {boolean}
         */
        dancing: () => !!dance,

        /**
         * The moves the own avatar can play standing (live/avatarmodel-lazy moves(): the hat tip only with a hat on).
         *
         * @returns {Promise<string[]>}
         */
        moves: () => {
            // Stood up since it was put in a chair: a fresh one, or the chair's wave alone would be offered standing.
            unseat();
            return ensureAvatar().then(() => (avatar && avatar.moves ? avatar.moves() : []));
        },

        /**
         * Place the outside camera: round the seated head at the visitor's look, kept out of walls.
         *
         * @param {number} nowms Milliseconds.
         */
        update(nowms) {
            if (dance && Date.now() >= dance.ends) {
                endDance();
            }
            if (!on) {
                return;
            }
            const seat = env.seatOf();
            const standing = dance && dance.opened && !seat;
            if (!seat && !standing) {
                stop();
                return;
            }
            if (avatar) {
                if (standing) {
                    placeStanding();
                }
                tellAvatar(!!standing);
                avatar.update(nowms);
            }
            const look = env.look();
            const head = standing ? new THREE.Vector3(dance.at[0], dance.at[1] + DANCER_LOOK, dance.at[2])
                : new THREE.Vector3(seat.position[0], seat.position[1] + SEATED_EYE, seat.position[2]);
            const tilt = Math.max(TILT[0], Math.min(TILT[1], (standing ? 0.15 : 0.25) - Number(look.pitch || 0)));
            // Yaw θ looks toward (−sin θ, −cos θ): seated, the camera stands behind that, looking at the head; a
            // standing dancer is seen from the front (turning the look swings the camera round them).
            const yaw = standing ? look.yaw + Math.PI : look.yaw;
            const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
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
                dropAvatar();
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
