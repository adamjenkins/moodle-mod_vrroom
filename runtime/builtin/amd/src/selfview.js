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
 * The view from outside one's own body ("See yourself"): seated, of one's own avatar sitting there; standing, the follow
 * view below.
 *
 * Seated, it is the follow view's (T or its button in the HUD; 2026-12-15: with the follow view there is no need for
 * another button, so the seated bar has no button of its
 * own): sitting down with the follow view on, or turning it on while seated, starts it; turning the follow view off,
 * Escape or standing up ends it. The room is then drawn from a second camera (camera()) about DISTANCE metres from the seated head,
 * looking at it; dragging, swiping or the turn keys swing it round (they turn the visitor's own look, and the
 * camera goes round with it), with a little tilt; the wheel or a pinch changes the distance within RANGE. The
 * camera never passes through a wall or furniture: it comes in towards the head when something is in the way.
 *
 * It is a local view only. The visitor's own camera stays at their seated eyes and the live pose stream reads
 * it, so others see them looking where they look (the camera they see from outside is never sent). The own
 * avatar is VR Avatar's model (live/avatarmodel-lazy, loaded only when the view is first used) in the visitor's own
 * look (the launch config's selflook), seated in the chair, in the costume of the room role they hold if it has one
 * (setCostume(); 2026-12-22: taking a role can change one's clothes). Not offered in a headset.
 *
 * Dancing (dance.js) uses it too: standing, a dance turns it on for the move's length, the own avatar standing where
 * the visitor stands and dancing, the camera in front of it (turning the look swings it round); seated, the move plays
 * on the avatar in the chair while the view is on. The view started by a dance ends with it.
 *
 * The follow view (2026-12-15: one sees the own avatar from a step behind, not only seated but walking, running and
 * flying):
 * turned on and off with T or its button, kept as the user's preference (mod_vrroom_followview), off by default and
 * never in a headset. Standing, walking, running or flying, the room is drawn from a step behind and a little above the
 * own avatar, over its right shoulder (Shift+T: the left; FOLLOW), looking where the visitor looks; its name plate is
 * hidden (one knows it is oneself); the avatar walks and runs with the visitor's moves, looks where
 * they look, holds what they hold, and wears the cape flying and goes ghostly through walls. The camera comes in
 * towards the head when a wall or furniture is in the way; flying through walls, the walls in the way fade instead.
 * With reduced motion it follows at once, with no easing. Seated with it on, See yourself turns on by itself.
 *
 * Three levels (2026-12-15: one level stands some metres further back, to see the avatar from head to toe): T turns the
 * follow view on and off, coming back to the level last
 * used; Shift+T goes on to the next: over the right shoulder, over the left, the whole avatar (FULL: further back and a
 * little above, the avatar in the middle of the view from head to toe, standing, walking or flying; seated, See yourself
 * from further back), and round again. The button goes through the same: off, right, left, whole, off. The level is
 * kept with the preference; walls still bring the camera in.
 *
 * A click or tap on a thing (not the floor, where it walks) within POINT.reach makes the own avatar point at it.
 *
 * Clicks and taps aim from the screen: while the room is drawn from outside, a pick cast from the visitor's own camera
 * (three.js Raycaster setFromCamera(), which every picker here uses) is cast from the camera the room is drawn from.
 *
 * @module     vrroomruntime_builtin/selfview
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {takeLens} from 'vrroomruntime_builtin/viewlens';

/** @var {number} Default distance (m) from the head. */
const DISTANCE = 2;
/** @var {number[]} Least and most distance (m). */
const RANGE = [1.2, 3];
/** @var {number[]} Least and most tilt (radians, up is positive) of the camera above the head. */
const TILT = [-0.15, 0.6];
/** @var {number} How far (m) the camera keeps from a wall in its way. */
const MARGIN = 0.2;
/** @var {number} Seated, hits this near the seat's middle, across the floor, are the own chair (m): no wall for the camera. */
const SEAT_CLEAR = 0.4;
/** @var {number} Seated eye height above the seat surface (m), as seats.js. */
const SEATED_EYE = 0.8;
/** @var {number} Standing eye height above the floor (m), as the viewer's EYE. */
const STANDING_EYE = 1.6;
/** @var {number} Where the camera looks at a standing dancer: this high above the floor (m). */
const DANCER_LOOK = 1.0;
/** @var {number} Default distance (m) from a standing dancer. */
const DANCER_DISTANCE = 3;
/**
 * @var {Object} The follow view, m and s: the camera back from the head along the look (one step: MAVR round 2, 2.2 m
 * made the avatar small and hid the middle of the view behind its head), side of it over a shoulder (so the avatar is
 * off to one side and the middle of the view, where clicks most often go, is clear), rise above it, looking at a
 * point ahead of the head as far out and lift higher; least: nearest it comes in for a wall (still a shoulder aside
 * where that side is clear; the own avatar fades see-through as it comes in, SELF_FADE); ease: how quickly it
 * catches up (time constant, s; none with reduced motion); fade: how solid a wall in the way is, flying through
 * walls; pitch: most the look's tilt swings it up or down (radians); clear: the share of the full step a side must
 * leave free before the camera goes over the other shoulder or straight behind instead.
 */
const FOLLOW = Object.freeze({back: 1.3, side: 0.42, rise: 0.18, ahead: 6, lift: 0.25, least: 0.45, ease: 0.12,
    fade: 0.35, pitch: 0.9, clear: 0.85});
/**
 * @var {Object} The follow view over a shoulder on a portrait screen (aspect under 1; phone pass 2026-12-15 at 390x844:
 * FOLLOW's step left the avatar big and low, the touch joystick, 25% up on the left, on its body): further back, higher
 * and looking down at the ground ahead (ahead, lift), and less aside, so the avatar, a fifth of the height, stands above
 * and to the right of the joystick, on a phone 360 px wide too (tests/js/followportrait.test.mjs). With a wall close
 * behind there is no room for it: FOLLOW's own then, and between the two by the room there is (followRoom()).
 */
const FOLLOW_PORTRAIT = Object.freeze(Object.assign({}, FOLLOW, {back: 2.6, side: 0.15, rise: 0.6, ahead: 4, lift: -1.6}));
/**
 * @var {Object} The follow view's whole-avatar level, m and radians: the camera at least distance from the middle of the
 * avatar (further when the view is too narrow to show it all), rise above level, looking at that middle; height: a
 * standing avatar's, head to toe; flying: the radius to show round its middle (the legs trail, the body leans); margin:
 * room left round it; seated: the seated view's distance from the seated avatar (the most the wheel gives, RANGE).
 * Seated at a shoulder level, the camera is FOLLOW.side aside, looking past the head the same way.
 */
const FULL = Object.freeze({distance: 4.6, rise: 0.2, height: 1.75, flying: 1.15, margin: 1.15});
/** @var {number} The follow view's levels (the preference's values when on): right shoulder, left shoulder, whole avatar. */
const LEVELS = Object.freeze([1, 2, 3]);
/**
 * @var {Object} The own avatar with the follow camera close (a wall close behind): solid from start (m from the head)
 * out, see-through nearer, down to least (its opacity) at near (a walker's nearest, FOLLOW.least) and nearer, hidden
 * under gone, where its head would fill the view. Not in ghost flight, which has its own see-through look (the site's
 * ghost opacity).
 */
const SELF_FADE = Object.freeze({start: 0.8, near: 0.45, least: 0.3, gone: 0.3});

/**
 * The own avatar's opacity in the follow view, against the camera's distance from the head: 1 from SELF_FADE.start out,
 * straight down to SELF_FADE.least at SELF_FADE.near, that nearer, 0 under SELF_FADE.gone.
 *
 * @param {number} distance Metres.
 * @returns {number} 0..1
 */
export const followOpacity = (distance) => {
    const d = Number(distance);
    if (!Number.isFinite(d) || d >= SELF_FADE.start) {
        return 1;
    }
    if (d < SELF_FADE.gone) {
        return 0;
    }
    if (d <= SELF_FADE.near) {
        return SELF_FADE.least;
    }
    return SELF_FADE.least + (1 - SELF_FADE.least) * (d - SELF_FADE.near) / (SELF_FADE.start - SELF_FADE.near);
};
/**
 * @var {Object} How much of the view the own avatar may cover, at every level: how large it is (m: wide, high, and how far
 * its back or its cape comes towards the camera), and the share of the view: solid up to start, see-through down to
 * SELF_FADE.least at near, hidden from gone on. Measured on the avatar's own triangles in the middle of a wide window, a
 * flier in the cape: 6% from 2 m, 11% from 1.5 m, 25% from 1 m, 35% from 0.8 m; an upright phone: 23% from 2 m.
 */
const SELF_COVER = Object.freeze({wide: 0.45, high: 1.75, back: 0.2, start: 0.12, near: 0.22, gone: 0.25});

/**
 * The share of the view the own avatar covers: its height and width as a rectangle, as far as it is in the view.
 *
 * @param {Object} middle THREE.Vector3 the avatar's middle.
 * @param {Object} view The camera, placed (THREE.PerspectiveCamera).
 * @returns {number} 0..1
 */
export const coverOf = (middle, view) => {
    const at = middle.clone().applyMatrix4(view.matrixWorldInverse);
    const half = Math.max(0.05, -at.z - SELF_COVER.back) * Math.tan(view.fov * Math.PI / 360);
    const share = (centre, size, most) => Math.max(0, Math.min(most, centre + size / 2) - Math.max(-most, centre - size / 2))
        / (2 * most);
    return share(at.x, SELF_COVER.wide, half * view.aspect) * share(at.y, SELF_COVER.high, half);
};

/**
 * The own avatar's opacity by the share of the view it covers.
 *
 * @param {number} cover coverOf()
 * @returns {number} 0..1
 */
export const coverOpacity = (cover) => {
    if (cover >= SELF_COVER.gone) {
        return 0;
    }
    const seen = Math.max(0, Math.min(1, (SELF_COVER.near - cover) / (SELF_COVER.near - SELF_COVER.start)));
    return SELF_FADE.least + (1 - SELF_FADE.least) * seen;
};
/** @var {number} How far beside the follow camera's way walls are felt for as well (m): wider than a gap between door leaves. */
const GAP = 0.05;
/**
 * @var {number[]} The preference's values: off, over the right shoulder (the avatar left of the middle), the left, the
 * whole avatar from further back.
 */
const FOLLOW_CHOICES = Object.freeze([0, 1, 2, 3]);
/**
 * @var {Object} The follow camera slips past a slim thing (a lamp post, a tent pole) between it and the own avatar. Rooms
 * join many things into one mesh, so the thing itself cannot be made see-through. across and down: the rays looked with,
 * rays: how many of them a frame at least, second: how many a second (a slow phone's frames look more each), most: how many
 * a frame at most; wide: how wide a thing may be and still be slim (m; a wall alongside is not), apart: how
 * far apart (m) two hits of one thing are at most; start: the share of the view slim things cover from which it slips,
 * clear: the share that counts as free, better: how much less must be covered from another place; still: how long the
 * visitor must have stood (ms) before it slips, and how long the usual place must be free before it goes back: walking
 * past a row of posts moves nothing; again: how long until it looks anew (ms); ease (s); there: how near it is when it has arrived;
 * same and flat: how alike two hits face (cosine) and how far one may be before the other (m) to be on one face.
 */
const SLIP = Object.freeze({across: 9, down: 4, rays: 6, second: 360, most: 144, wide: 0.6, apart: 0.35, start: 0.08,
    clear: 0.03, better: 0.07, still: 300, again: 700,
    ease: 0.3, there: 0.02, same: 0.99, flat: 0.05});
/**
 * @var {number[][]} The places it tries, the nearest to the usual one first: [m outwards over the shoulder (less than 0:
 * inwards), how much nearer to the avatar (share of the way)], for a step of FOLLOW's length; longer steps in proportion.
 */
const SLIP_PLACES = Object.freeze([[0.25, 0], [-0.25, 0], [0.5, 0], [-0.5, 0], [0, 0.35], [0.25, 0.35], [-0.25, 0.35],
    [-0.84, 0], [0, 0.55]]);

/**
 * Whether two hits of a row are on one flat face: of neighbouring rays, facing the same way, neither before the other.
 * Further off the rays are more than SLIP.apart from one another, and a counter was as many posts as rays met it.
 *
 * @param {Array} a [x, z, column, facing (THREE.Vector3 or null)]
 * @param {Array} b
 * @returns {boolean}
 */
const oneFace = (a, b) => !!a[3] && !!b[3] && Math.abs(a[2] - b[2]) === 1 && a[3].dot(b[3]) > SLIP.same
    && Math.abs((a[0] - b[0]) * a[3].x + (a[1] - b[1]) * a[3].z) < SLIP.flat;

/**
 * The hits of a row of rays that belong to something slim: hits near one another or on one face are one thing, and one
 * wider than SLIP.wide (a wall, a counter) does not count. Row by row, as a post beside a fence stands out above it.
 *
 * @param {Array[]} hits [[x, z (m), column, facing]] (the last two may be left out: oneFace())
 * @returns {number} How many.
 */
export const slimHits = (hits) => {
    const left = hits.slice();
    let count = 0;
    while (left.length) {
        const thing = [left.pop()];
        for (let i = 0; i < thing.length; i++) {
            for (let k = left.length - 1; k >= 0; k--) {
                if (Math.hypot(left[k][0] - thing[i][0], left[k][1] - thing[i][1]) <= SLIP.apart
                        || oneFace(left[k], thing[i])) {
                    thing.push(left.splice(k, 1)[0]);
                }
            }
        }
        const size = (axis) => Math.max(...thing.map((at) => at[axis])) - Math.min(...thing.map((at) => at[axis]));
        count += Math.hypot(size(0), size(1)) <= SLIP.wide ? thing.length : 0;
    }
    return count;
};
/**
 * @var {Object} A click (or tap) in the follow view on something that is not floor makes the own avatar point at it:
 * within reach (m) of the visitor, a press that moved at most slop (px) and lasted at most ms; a face whose normal is
 * more upright than floor counts as floor (a click there walks).
 */
const POINT = Object.freeze({reach: 8, slop: 6, ms: 600, floor: 0.7});

/**
 * Which way the face faces that a ray hit.
 *
 * @param {Object} hit Of Raycaster.intersectObjects().
 * @returns {Object|null} THREE.Vector3 (unit, in the room); null: it has none (a line, a point).
 */
const facingOf = (hit) => (hit.face && hit.face.normal
    ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : null);

/**
 * Create the outside view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera (the visitor's own), canvas, stage, scene (where the avatar goes), followbutton (the HUD's
 *     follow view button), seatOf() (the
 *     seat sat on: {position, yaw, floor, table?, back, wide, audience} or null; the last four go to sit()),
 *     look() → {yaw, pitch} (the visitor's own look), obstacles() (meshes),
 *     selflook {appearance, picture, assets}, name, isXr(), loadModel() → Promise of live/avatarmodel-lazy, announce(text),
 *     strings {on, off}, standing() → {position [x, y, z] of the feet, yaw (radians, the look's)} or null, mirror() →
 *     the same of a place before a visitor in a headset, turned to them, flying() →
 *     whether the visitor flies (the own avatar flies with them when standing: setFlying, VR Avatar's), movement() →
 *     'walk', 'fly' or 'noclip' (the cape and the ghost: setFlyMode), ghostopacity (the ghost's, percent), mutedMark()
 *     → null or 'everyone', talkMark() → boolean, groupMark() → '#rrggbb' or null (the marks over the head), held() →
 *     [{key, object, grip}] what the visitor holds or helps to carry (the own avatar's hands reach for it, closing on the
 *     grip of a piece several carry, heavy.js: setHeldObjects, VR Avatar's),
 *     avatars() → the live avatar layer or null (it chooses the own avatar's glances: watchSelf, VR Avatar's)}
 * @returns {Object} {active(), camera(), setSeated(seated), toggleFollow(), nextLevel(), buttonLevel(), dance(name),
 *     stopDance(), moves(), dancing(), lend(), giveBack(), update(nowms), dispose()}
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
    // The follow view is chosen (the preference: 0 off, 1 over the right shoulder, 2 over the left, 3 the whole avatar),
    // its level (LEVELS; kept while it is off, for T to come back to), over which shoulder (1 right, -1 left), and whether
    // it draws the room now (standing, the avatar ready).
    let chosen = env.follow === true ? 1 : 0;
    if (FOLLOW_CHOICES.includes(Number(env.follow))) {
        chosen = Number(env.follow);
    }
    let follow = chosen > 0;
    let level = chosen > 0 ? chosen : 1;
    let shoulder = level === 2 ? -1 : 1;
    let following = false;
    // The follow camera's place now (eased towards where it should be), where it should have been at the last frame, and
    // when it was last placed (ms).
    let followat = null;
    let followwas = null;
    /** How much of the portrait step the look has now (followRoom(), eased); null: none yet. */
    let followroom = null;
    let followms = 0;
    // The follow camera's slip past a slim thing (SLIP): place, the one of SLIP_PLACES it goes to or null; side and near, where
    // it is between the usual place and that; feet and yaw, the visitor's at the last frame, and since when they are still
    // (ms); free, since when the usual place is free (ms, 0: it is not); wait, no new look before (ms); looks, the look
    // from a place going on (lookFrom()) or null; todo, the places still to look from, now, what is covered now, and best.
    const slip = {place: null, side: 0, near: 0, feet: null, yaw: 0, since: 0, free: 0, wait: 0, looks: null, todo: [], now: 0,
        best: null};
    const probe = new THREE.PerspectiveCamera();
    // Walls faded in the way of the follow camera, flying through walls: mesh → {material (its own), faded (the
    // see-through copies), seen (in the way this frame)}.
    const faded = new Map();
    // The own avatar's meshes made see-through (fadeSelf()): mesh → {material (its own), shown (the copy or copies)};
    // selfopacity: how solid it is drawn now (eased towards followOpacity()).
    const selffaded = new Map();
    let selfopacity = 1;
    // The costume of the room role the visitor holds (setCostume()), worn over their own look; '' for none. And how to
    // dress the own avatar again when it changes (set once the avatar is made).
    let costume = '';
    let redress = null;

    const setButton = () => {
        // The outside view hides the reticle (it would sit on the back of one's own head).
        if (env.stage) {
            env.stage.classList.toggle('vrroom-selfview', on || following);
        }
        if (env.followbutton) {
            env.followbutton.classList.toggle('d-none', env.isXr());
            env.followbutton.setAttribute('aria-pressed', follow ? 'true' : 'false');
        }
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
            // Their own look, in their role's costume if it has one (the saved design is never changed).
            const worn = () => (typeof model.dressedAppearance === 'function' ? model.dressedAppearance(appearance, costume)
                : appearance);
            avatar = model.createAvatar(THREE, worn(), {name: look.name || env.name || '', pictureurl: look.picture || '',
                seed: 'self', assets: assets || undefined, ghostopacity: env.ghostopacity});
            const made = avatar;
            redress = () => made.setAppearance(worn(), look.picture || '');
            avatar.group.visible = false;
            avatar.group.userData.vrroomDims = 'self';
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
        // (a seat or a dance upstairs) planted the feet above the hips (2026-11-29: the feet were in the face).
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
        } else if (avatar && !on) {
            // In a headset it stood before the visitor.
            avatar.group.visible = false;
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
            && held.every((h, i) => toldheld[i].key === h.key && toldheld[i].object === h.object
                && JSON.stringify(toldheld[i].grip || null) === JSON.stringify(h.grip || null));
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

    /**
     * In a headset: the own avatar's dance before the visitor.
     *
     * @param {number} nowms Milliseconds.
     * @returns {boolean} Whether it dances there.
     */
    const danceBefore = (nowms) => {
        if (!dance || seated || !env.isXr()) {
            return false;
        }
        placeStanding();
        tellAvatar(true);
        avatar.update(nowms);
        return true;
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

    /**
     * Whether See yourself shows the whole seated avatar (the follow view chosen at its whole-avatar level).
     *
     * @returns {boolean}
     */
    const wholeSeated = () => follow && level === 3;

    /**
     * See yourself's distance to start from: further back for the whole seated avatar.
     *
     * @returns {number} m
     */
    const seatedDistance = () => (wholeSeated() ? RANGE[1] : DISTANCE);

    /**
     * Where See yourself looks at the seated avatar: its head; at the whole-avatar level, between the floor and the top
     * of the head, so it is all in the view.
     *
     * @param {Object} seat The seat sat on: {position, floor?}.
     * @returns {Object} THREE.Vector3
     */
    const seatedLook = (seat) => {
        const at = seat.position;
        if (!wholeSeated()) {
            return new THREE.Vector3(at[0], at[1] + SEATED_EYE, at[2]);
        }
        const floor = seat.floor !== undefined && seat.floor !== null && Number.isFinite(Number(seat.floor))
            ? Number(seat.floor) : at[1] - 0.45;
        return new THREE.Vector3(at[0], (floor + at[1] + SEATED_EYE + 0.12) / 2, at[2]);
    };

    const start = () => {
        if (on || !seated || env.isXr()) {
            return;
        }
        on = true;
        distance = seatedDistance();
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

    /**
     * Fade the walls in the follow camera's way (flying through walls) and bring back those no longer in it.
     *
     * @param {Object[]} hits Raycaster hits between the head and the camera (none: bring them all back).
     */
    const fadeWalls = (hits) => {
        faded.forEach((entry) => {
            entry.seen = false;
        });
        hits.forEach((hit) => {
            const mesh = hit.object;
            const entry = faded.get(mesh);
            if (entry) {
                entry.seen = true;
                return;
            }
            if (!mesh.material) {
                return;
            }
            const own = mesh.material;
            const copies = (Array.isArray(own) ? own : [own]).map((m) => {
                const c = m.clone();
                c.transparent = true;
                c.opacity = FOLLOW.fade * (Number.isFinite(m.opacity) ? m.opacity : 1);
                c.depthWrite = false;
                return c;
            });
            mesh.material = Array.isArray(own) ? copies : copies[0];
            faded.set(mesh, {material: own, faded: copies, seen: true});
        });
        faded.forEach((entry, mesh) => {
            if (!entry.seen) {
                mesh.material = entry.material;
                entry.faded.forEach((c) => c.dispose());
                faded.delete(mesh);
            }
        });
    };

    /**
     * Draw the own avatar this solid (1: its own materials back). Each mesh gets a see-through copy of its material,
     * made again when the avatar gives it a new one (a costume, a face), and following its own opacity (fading in).
     *
     * @param {number} opacity 0..1
     */
    const fadeSelf = (opacity) => {
        const solid = !avatar || opacity >= 0.999;
        selffaded.forEach((entry, mesh) => {
            if (solid || mesh.material !== entry.shown) {
                if (mesh.material === entry.shown) {
                    mesh.material = entry.material;
                }
                [entry.shown].flat().forEach((c) => c.dispose());
                selffaded.delete(mesh);
            }
        });
        if (solid) {
            return;
        }
        avatar.group.traverse((o) => {
            if (!o.isMesh || !o.material) {
                return;
            }
            let entry = selffaded.get(o);
            if (!entry) {
                const own = o.material;
                const see = (m) => Object.assign(m.clone(), {transparent: true, onBeforeCompile: m.onBeforeCompile,
                    customProgramCacheKey: m.customProgramCacheKey});
                entry = {material: own, shown: Array.isArray(own) ? own.map(see) : see(own)};
                o.material = entry.shown;
                selffaded.set(o, entry);
            }
            const owns = [entry.material].flat();
            [entry.shown].flat().forEach((c, i) => {
                c.opacity = (Number.isFinite(owns[i].opacity) ? owns[i].opacity : 1) * opacity;
            });
        });
    };

    /**
     * Draw the own avatar this solid: eased (FOLLOW.ease), at once with reduced motion; hidden at once at 0; ghost
     * flight left to the avatar's own ghost.
     *
     * @param {number} full How solid: followOpacity(), coverOpacity().
     * @param {boolean} ghost Flying through walls.
     * @param {number} dt Seconds since the last frame (0: at once).
     */
    const showSelf = (full, ghost, dt) => {
        // In the dark one sees past oneself to what the torch shows.
        const target = full * (1 - 0.65 * (typeof env.dark === 'function' ? env.dark() : 0));
        avatar.group.visible = ghost || target > 0;
        const reduced = typeof env.reduced === 'function' && !!env.reduced();
        if (ghost || target === 0) {
            selfopacity = ghost ? 1 : target;
        } else if (reduced || !dt) {
            selfopacity = target;
        } else {
            selfopacity += (target - selfopacity) * (1 - Math.exp(-dt / FOLLOW.ease));
        }
        fadeSelf(ghost ? 1 : selfopacity);
    };

    /**
     * Walking in the follow view, the body faces the way it goes and turns back to the look when it stops (owner,
     * 2026-12-15; VR Avatar's setFaceTravel(): the own avatar, and the live layer, which tells the others in the room):
     * on while the follow view draws the room, off when it stops.
     *
     * @param {boolean} now On.
     */
    const faceTravel = (now) => {
        if (avatar && typeof avatar.setFaceTravel === 'function') {
            avatar.setFaceTravel(now);
        }
        const layer = typeof env.avatars === 'function' ? env.avatars() : null;
        if (layer && typeof layer.setFaceTravel === 'function') {
            layer.setFaceTravel(now);
        }
    };

    /** The follow view stops drawing the room (sat down, a headset, a cut scene, turned off): the own view again. */
    const leaveFollow = () => {
        fadeWalls([]);
        fadeSelf(1);
        selfopacity = 1;
        followat = null;
        followwas = null;
        followroom = null;
        Object.assign(slip, {place: null, side: 0, near: 0, feet: null, free: 0, wait: 0, looks: null, todo: []});
        if (!following) {
            return;
        }
        following = false;
        if (avatar && typeof avatar.setLabelShown === 'function') {
            avatar.setLabelShown(true);
        }
        faceTravel(false);
        if (avatar && !on && !lent && !dance) {
            avatar.group.visible = false;
        }
        setButton();
    };

    /**
     * The preference's value now.
     *
     * @returns {number} 0, 1, 2 or 3 (FOLLOW_CHOICES)
     */
    const choice = () => (follow ? level : 0);

    /**
     * Whether the follow view should draw the room now: chosen, standing (not seated, not lent to a cut scene, no dance
     * that opened its own view) and not in a headset.
     *
     * @returns {boolean}
     */
    const followWanted = () => follow && !seated && !lent && !env.isXr() && !(dance && dance.opened) && !on;

    /**
     * The camera a full shoulder aside of the head, as far back towards want as the walls let it: null when a wall is
     * within the shoulder's reach sideways.
     *
     * @param {Object} head THREE.Vector3
     * @param {Object} aside THREE.Vector3 the shoulder's offset.
     * @param {Object} want THREE.Vector3 where a full step would put the camera.
     * @param {Function} mine Keeps the hits that are not the own avatar.
     * @returns {Object|null} THREE.Vector3
     */
    const shoulderPoint = (head, aside, want, mine) => {
        const side = aside.length();
        raycaster.set(head, aside.clone().normalize());
        raycaster.far = side + MARGIN;
        if (raycaster.intersectObjects(env.obstacles(), true).filter(mine).length) {
            return null;
        }
        const from = head.clone().add(aside);
        const rest = want.clone().sub(from);
        const length = rest.length();
        rest.normalize();
        raycaster.set(from, rest);
        raycaster.far = length + MARGIN;
        const hits = raycaster.intersectObjects(env.obstacles(), true).filter(mine);
        return from.addScaledVector(rest, hits.length ? Math.max(0, Math.min(length, hits[0].distance - MARGIN)) : length);
    };

    /**
     * The follow view's step over a shoulder: FOLLOW; on a portrait screen FOLLOW_PORTRAIT, or between the two.
     *
     * @param {number} room How much of the portrait step there is room for, 0 (FOLLOW) to 1.
     * @returns {Object}
     */
    const followStep = (room) => {
        if (!(Number(env.camera.aspect) < 1)) {
            return FOLLOW;
        }
        const step = {};
        ['back', 'side', 'rise', 'ahead', 'lift'].forEach((key) => {
            step[key] = FOLLOW[key] + (FOLLOW_PORTRAIT[key] - FOLLOW[key]) * room;
        });
        return step;
    };

    /**
     * What is in the way of the raycaster's ray, and of one GAP to each side of it: the one ray alone went out between the
     * two leaves of a closed door.
     *
     * @param {Object} right THREE.Vector3 to the right (unit).
     * @param {Function} mine fn(hit) → whether it counts.
     * @returns {Object[]} The hits, the nearest first.
     */
    const wallHits = (right, mine) => {
        const middle = raycaster.ray.origin.clone();
        const hits = [0, GAP, -GAP].flatMap((aside) => {
            raycaster.ray.origin.copy(middle).addScaledVector(right, aside);
            return raycaster.intersectObjects(env.obstacles(), true).filter(mine);
        });
        raycaster.ray.origin.copy(middle);
        return hits.sort((a, b) => a.distance - b.distance);
    };

    /**
     * How much of the portrait step the walls leave room for: 1 the whole of it, 0 no more than FOLLOW's own step back.
     * Pulled in by a wall and still looking down, the portrait camera showed the own back large, faded, over the whole
     * view (the rods room's start, a wall 0.7 m behind; frames of 2026-12-22).
     *
     * @param {Object} best What followPlace() found for the whole portrait step.
     * @returns {number}
     */
    const followRoom = (best) => Math.max(0, Math.min(1, (best.reach / best.length * FOLLOW_PORTRAIT.back - FOLLOW.back)
        / (FOLLOW_PORTRAIT.back - FOLLOW.back)));

    /**
     * Where the follow camera should be: over the chosen shoulder (the look's right, yaw θ: (cos θ, 0, −sin θ), or its
     * left); a wall on that side (a pillar beside the visitor) tries the other shoulder, then straight behind, before
     * it brings the camera in. Flying through walls it stays over the chosen shoulder (the walls fade instead).
     *
     * @param {Object} head THREE.Vector3 the own avatar's head.
     * @param {Object} ahead THREE.Vector3 the look (unit).
     * @param {number} yaw The look's yaw (radians).
     * @param {boolean} ghost Flying through walls.
     * @param {Object} step The step over the shoulder (followStep()).
     * @returns {Object} {aside (THREE.Vector3), way (unit, from the head), length (m, a full step), reach (m, what the
     *     walls leave), hits (what is in the way), point (THREE.Vector3, where the camera goes: a full shoulder aside when
     *     pulled in)}
     */
    const followPlace = (head, ahead, yaw, ghost, step) => {
        const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
        const own = avatar.group;
        const mine = (h) => !isIn(h.object, own);
        let best = null;
        for (const side of ghost ? [shoulder] : [shoulder, -shoulder, 0]) {
            const aside = right.clone().multiplyScalar(step.side * side);
            const want = head.clone().addScaledVector(ahead, -step.back).add(aside);
            want.y += step.rise;
            const way = want.clone().sub(head);
            const length = way.length();
            way.normalize();
            raycaster.set(head, way);
            // A sprite (a label, a sign) is hit only with a camera to face (three.js Sprite.raycast() throws without).
            raycaster.camera = view;
            raycaster.far = length + MARGIN;
            const hits = wallHits(right, mine);
            let reach = ghost || !hits.length ? length : Math.max(FOLLOW.least, Math.min(length, hits[0].distance - MARGIN));
            let point = head.clone().addScaledVector(way, reach);
            if (reach < length && side !== 0) {
                // Pulled in: stay a full shoulder aside (the head off the middle of the view, as a full step out),
                // coming in only on the back and the rise, when that side of the head is clear.
                const shoulderat = shoulderPoint(head, aside, want, mine);
                if (shoulderat) {
                    point = shoulderat;
                    reach = point.distanceTo(head);
                }
            }
            if (!best || reach > best.reach + 0.05) {
                best = {aside, way, length, reach, hits, point};
            }
            if (reach >= length * FOLLOW.clear) {
                break;
            }
        }
        return best;
    };

    /**
     * What followPlace() finds for this screen: on a portrait one the portrait step, or as much of it as the walls leave room for.
     *
     * @param {Object} head THREE.Vector3 the own avatar's head.
     * @param {Object} ahead THREE.Vector3 the look (unit).
     * @param {number} yaw The look's yaw (radians).
     * @param {boolean} ghost Flying through walls.
     * @returns {Object} {best (followPlace()'s), room (0 to 1, followStep()'s)}
     */
    const followFit = (head, ahead, yaw, ghost) => {
        const step = followStep(1);
        const best = followPlace(head, ahead, yaw, ghost, step);
        const room = step === FOLLOW ? 1 : followRoom(best);
        return {best: room < 1 ? followPlace(head, ahead, yaw, ghost, followStep(room)) : best, room: room};
    };

    /**
     * The point the follow camera looks at, eased as its place is: a pillar passed behind tilts the view gently.
     *
     * @param {Object} head THREE.Vector3 the own avatar's head.
     * @param {Object} ahead THREE.Vector3 the look (unit).
     * @param {Object} aside THREE.Vector3 the shoulder's offset.
     * @param {number} room How much of the portrait step there is room for now.
     * @param {number} dt Seconds since the last frame (0: at once).
     * @returns {Object} THREE.Vector3
     */
    const followLook = (head, ahead, aside, room, dt) => {
        const reduced = typeof env.reduced === 'function' && !!env.reduced();
        followroom = followroom === null || reduced || !dt ? room
            : followroom + (room - followroom) * (1 - Math.exp(-dt / FOLLOW.ease));
        const step = followStep(followroom);
        const towards = head.clone().addScaledVector(ahead, step.ahead).add(aside);
        towards.y += step.lift;
        return towards;
    };

    /**
     * How far out easeFollow() may let the camera, by what the walls leave.
     *
     * @param {number} reach What the walls leave (m).
     * @param {number} length A full step (m).
     * @returns {number} Metres; Infinity: no wall.
     */
    const wallReach = (reach, length) => (reach < length ? reach : Infinity);

    /**
     * Where a slip puts the camera, short of any wall on the way there.
     *
     * @param {Object} from {middle (what it follows), point (the usual place), yaw, length (m, a full step)}
     * @param {number} side Metres outwards (SLIP_PLACES).
     * @param {number} near Share of the way nearer.
     * @returns {Object} {point (THREE.Vector3), reach (m from the middle; Infinity: nothing in the way), full (THREE.Vector3:
     *     the place itself, whatever is in the way)}
     */
    const slipPoint = (from, side, near) => {
        const out = side * (level === 3 ? 1 : shoulder) * from.length / Math.hypot(FOLLOW.back, FOLLOW.side, FOLLOW.rise);
        const point = from.point.clone().lerp(from.middle, near);
        point.x += Math.cos(from.yaw) * out;
        point.z -= Math.sin(from.yaw) * out;
        const way = point.clone().sub(from.middle);
        const length = way.length();
        raycaster.set(from.middle, way.normalize());
        raycaster.camera = view;
        raycaster.far = length + MARGIN;
        const hit = wallHits(new THREE.Vector3(Math.cos(from.yaw), 0, -Math.sin(from.yaw)),
            (h) => !isIn(h.object, avatar.group))[0];
        if (!hit) {
            return {point: point, reach: Infinity, full: point};
        }
        const reach = Math.max(FOLLOW.least, Math.min(length, hit.distance - MARGIN));
        return {point: from.middle.clone().addScaledVector(way, reach), reach: reach, full: point};
    };

    /**
     * Go on looking from a place for what is nearer than the own avatar, with the rays this frame has left (slip.rays).
     *
     * @param {Object} looks {place (one of SLIP_PLACES; null: the usual place), done (rays so far), rows (hits by row)}
     * @param {Object} from As slipPoint()'s.
     * @param {Object} towards THREE.Vector3 the point the camera looks at.
     * @returns {Object|null} {slim, all (shares of the view covered by slim things and by anything, 0..1)}; null: not done.
     */
    const lookFrom = (looks, from, towards) => {
        const count = SLIP.across * SLIP.down;
        const there = looks.place ? slipPoint(from, looks.place[0], looks.place[1]) : {point: from.point, reach: Infinity};
        if (there.reach !== Infinity) {
            return {slim: 1, all: 1};
        }
        takeLens(probe, env.camera);
        probe.position.copy(there.point);
        probe.lookAt(towards);
        probe.updateMatrixWorld(true);
        const things = env.obstacles();
        const own = avatar.group;
        const counts = (h) => !h.object.isSprite && !isIn(h.object, own);
        const at = new THREE.Vector2();
        for (const end = Math.min(count, looks.done + slip.rays); looks.done < end; looks.done++, slip.rays--) {
            const row = Math.floor(looks.done / SLIP.across);
            at.set((looks.done % SLIP.across + 0.5) / SLIP.across * 2 - 1, (row + 0.5) / SLIP.down * 2 - 1);
            raycaster.setFromCamera(at, probe);
            raycaster.far = there.point.distanceTo(from.middle);
            const hit = raycaster.intersectObjects(things, true).find(counts);
            const facing = hit ? facingOf(hit) : null;
            // The floor (or a ceiling) stands in nobody's way.
            if (hit && !(facing && Math.abs(facing.y) > POINT.floor)) {
                (looks.rows[row] = looks.rows[row] || []).push([hit.point.x, hit.point.z,
                    looks.done % SLIP.across, facing]);
            }
        }
        const rows = looks.rows.filter(Boolean);
        return looks.done < count ? null : {slim: rows.reduce((sum, row) => sum + slimHits(row), 0) / count,
            all: rows.reduce((sum, row) => sum + row.length, 0) / count};
    };

    /**
     * What a look from the usual place says: go back to it when it has been free for SLIP.still, or look for another.
     *
     * @param {Object} seen lookFrom()'s.
     * @param {number} nowms Milliseconds.
     */
    const seenUsual = (seen, nowms) => {
        slip.free = seen.slim > SLIP.clear ? 0 : slip.free || nowms;
        if (slip.place && slip.free && nowms - slip.free >= SLIP.still) {
            slip.place = null;
        }
        slip.now = seen.all;
        slip.best = null;
        if (seen.slim >= SLIP.start && nowms - slip.since >= SLIP.still) {
            slip.todo = (slip.place ? [slip.place] : []).concat(SLIP_PLACES);
        } else {
            slip.wait = nowms + (slip.place ? 0 : SLIP.again);
        }
    };

    /**
     * What a look from another place says: the one gone to stays while it is good; else the first that is clear, or the one
     * with the least in the way.
     *
     * @param {Object} seen lookFrom()'s.
     * @param {number[]} place One of SLIP_PLACES.
     * @param {number} nowms Milliseconds.
     */
    const seenOther = (seen, place, nowms) => {
        const held = place === slip.place;
        if (!slip.best || seen.all < slip.best.all - (slip.best.place === slip.place ? SLIP.better : 0)) {
            slip.best = {place: place, all: seen.all};
        }
        if (seen.all <= SLIP.clear || (held && seen.slim < SLIP.start)) {
            slip.todo = [];
        }
        if (!slip.todo.length) {
            slip.place = slip.best.all <= slip.now - SLIP.better ? slip.best.place : null;
            slip.wait = nowms + SLIP.again;
        }
    };

    /**
     * Go on with the look that is under way, or begin the next; what it says once it is done.
     *
     * @param {Object} from As slipPoint()'s.
     * @param {Object} towards THREE.Vector3 the point the camera looks at.
     * @param {number} nowms Milliseconds.
     */
    const lookOn = (from, towards, nowms) => {
        slip.looks = slip.looks || {place: slip.todo.shift() || null, done: 0, rows: []};
        const seen = lookFrom(slip.looks, from, towards);
        if (!seen) {
            return;
        }
        const place = slip.looks.place;
        slip.looks = null;
        if (place) {
            seenOther(seen, place, nowms);
        } else {
            seenUsual(seen, nowms);
        }
    };

    /**
     * Look a little further for where to slip to: from the usual place, then, when a slim thing is in the way and the visitor
     * stands still, from the others. Nothing is looked at while the visitor moves and the camera is in its usual place.
     *
     * @param {Object} from As slipPoint()'s.
     * @param {Object} towards THREE.Vector3 the point the camera looks at.
     * @param {number} nowms Milliseconds.
     */
    const chooseSlip = (from, towards, nowms) => {
        const moving = slip.since === nowms;
        if (moving && (slip.todo.length || !slip.place)) {
            Object.assign(slip, {looks: null, todo: [], wait: 0});
        }
        if (moving && !slip.place) {
            return;
        }
        while (nowms >= slip.wait && slip.rays > 0) {
            lookOn(from, towards, nowms);
        }
    };

    /**
     * The follow camera's place with its slip past a slim thing, eased.
     *
     * @param {Object} from As slipPoint()'s.
     * @param {Object} towards THREE.Vector3 the point the camera looks at.
     * @param {number} nowms Milliseconds.
     * @param {number} dt Seconds since the last frame.
     * @returns {Object|null} slipPoint()'s; null: the usual place.
     */
    const slipBy = (from, towards, nowms, dt) => {
        const little = 0.2 * dt + 0.001;
        const moved = !slip.feet || from.middle.distanceTo(slip.feet) > little || Math.abs(from.yaw - slip.yaw) > little;
        slip.since = moved ? nowms : slip.since;
        slip.feet = from.middle.clone();
        slip.yaw = from.yaw;
        slip.rays = Math.min(SLIP.most, Math.max(SLIP.rays, Math.round(SLIP.second * dt)));
        chooseSlip(from, towards, nowms);
        const [side, near] = slip.place || [0, 0];
        const part = typeof env.reduced === 'function' && env.reduced() ? 1 : 1 - Math.exp(-dt / SLIP.ease);
        slip.side += (side - slip.side) * part;
        slip.near += (near - slip.near) * part;
        if (!slip.place && Math.abs(slip.side) + slip.near < 0.002) {
            slip.side = slip.near = 0;
            return null;
        }
        const past = slipPoint(from, slip.side, slip.near);
        // On its way between two places that are free, what it passes behind is slim: no wall to spring forwards for.
        const gliding = !moved && Math.abs(side - slip.side) + Math.abs(near - slip.near) > SLIP.there;
        return gliding ? {point: past.full, reach: Infinity} : past;
    };

    /**
     * Place the own avatar where the visitor stands, walks or flies, looking where they look, and the follow camera a
     * step behind and above it.
     *
     * @param {Object} stand {position (the feet), yaw}
     * @param {number} nowms Milliseconds.
     */
    const placeFollow = (stand, nowms) => {
        const look = env.look();
        const yaw = Number(look.yaw) || 0;
        const pitch = Math.max(-FOLLOW.pitch, Math.min(FOLLOW.pitch, Number(look.pitch) || 0));
        const feet = stand.position;
        if (satdown) {
            satdown = false;
        }
        if (!following && avatar.stand) {
            avatar.stand();
        }
        const flies = typeof env.flying === 'function' && !!env.flying();
        if (avatar.setGround) {
            avatar.setGround(flies ? null : feet[1]);
        }
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
        avatar.setPose({h: [feet[0], feet[1] + STANDING_EYE, feet[2], q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
        tellAvatar(true);
        if (typeof avatar.setFaceTravel === 'function') {
            avatar.setFaceTravel(true);
        }
        avatar.update(nowms);
        // Yaw θ looks toward (−sin θ, −cos θ): the camera behind that, above the head, looking past it.
        const head = new THREE.Vector3(feet[0], feet[1] + STANDING_EYE, feet[2]);
        if (level === 3) {
            placeWhole(feet, yaw, flies, nowms);
            return;
        }
        const ahead = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
        const ghost = typeof env.movement === 'function' && env.movement() === 'noclip';
        const {best, room} = followFit(head, ahead, yaw, ghost);
        const {aside, length, reach, point} = best;
        fadeWalls(ghost ? best.hits.filter((h) => h.distance <= length) : []);
        const before = followms;
        const dt = before ? Math.max(0, (nowms - before) / 1000) : 0;
        const towards = followLook(head, ahead, aside, room, dt);
        const past = ghost ? null : slipBy({middle: head, point: point, yaw: yaw, length: length}, towards, nowms, dt);
        easeFollow(head, past ? past.point : point, past ? past.reach : wallReach(reach, length), nowms);
        view.position.copy(followat);
        takeLens(view, env.camera);
        view.lookAt(towards);
        view.updateMatrixWorld(true);
        const middle = new THREE.Vector3(feet[0], feet[1] + FULL.height / 2, feet[2]);
        showSelf(Math.min(followOpacity(followat.distanceTo(head)), coverOpacity(coverOf(middle, view))), ghost, dt);
    };

    /**
     * The whole-avatar level: the camera behind the middle of the own avatar and a little above it (FULL), far enough
     * back for the view to show it all, head to toe (and the trailing legs flying), looking at that middle so the avatar
     * stands in the middle of the view; a wall in the way brings it in, and the avatar fades (coverOpacity()); flying
     * through walls fades the wall instead.
     *
     * @param {number[]} feet [x, y, z]
     * @param {number} yaw The look's yaw (radians).
     * @param {boolean} flies Whether the visitor flies.
     * @param {number} nowms Milliseconds.
     */
    const placeWhole = (feet, yaw, flies, nowms) => {
        const middle = new THREE.Vector3(feet[0], feet[1] + FULL.height / 2, feet[2]);
        const radius = flies ? FULL.flying : FULL.height / 2;
        takeLens(view, env.camera);
        const vertical = THREE.MathUtils.degToRad(view.fov) / 2;
        const half = Math.min(vertical, Math.atan(Math.tan(vertical) * view.aspect));
        const length = Math.max(FULL.distance, radius * FULL.margin / Math.sin(half));
        const way = new THREE.Vector3(Math.sin(yaw) * Math.cos(FULL.rise), Math.sin(FULL.rise),
            Math.cos(yaw) * Math.cos(FULL.rise));
        const ghost = typeof env.movement === 'function' && env.movement() === 'noclip';
        raycaster.set(middle, way);
        raycaster.camera = view;
        raycaster.far = length + MARGIN;
        const hits = wallHits(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), (h) => !isIn(h.object, avatar.group));
        const reach = ghost || !hits.length ? length : Math.max(FOLLOW.least, Math.min(length, hits[0].distance - MARGIN));
        fadeWalls(ghost ? hits.filter((h) => h.distance <= length) : []);
        const dt = followms ? Math.max(0, (nowms - followms) / 1000) : 0;
        const point = middle.clone().addScaledVector(way, reach);
        const past = ghost ? null : slipBy({middle: middle, point: point, yaw: yaw, length: length}, middle, nowms, dt);
        easeFollow(middle, past ? past.point : point, past ? past.reach : wallReach(reach, length), nowms);
        view.position.copy(followat);
        view.updateProjectionMatrix();
        view.lookAt(middle);
        view.updateMatrixWorld(true);
        showSelf(coverOpacity(coverOf(middle, view)), ghost, dt);
    };

    /**
     * Move the follow camera towards where it should be: eased (FOLLOW.ease), at once with reduced motion, and never
     * further out from the head than a wall lets it (easing out must not take it through one).
     *
     * The ease is the exact one for a target that moved steadily over the frame (from where it should have been at the
     * last frame to where it should be now), not a step towards where it is now: walking at a steady pace the camera
     * then trails the head by the pace times FOLLOW.ease whatever the frame rate. A step at each frame trailed by less
     * after a long frame than after a short one, so at an uneven frame rate (a busy laptop, 20 to 30 frames a second
     * with stalls) the own avatar shook on the screen (2026-12-15; 21 mm from frame to frame at a walk,
     * tests/js/selfviewfollow.test.mjs).
     *
     * @param {Object} head THREE.Vector3
     * @param {Object} target THREE.Vector3 where it should be.
     * @param {number} reach How far out a wall lets it (m; Infinity: no wall).
     * @param {number} nowms Milliseconds.
     */
    const easeFollow = (head, target, reach, nowms) => {
        const reduced = typeof env.reduced === 'function' && !!env.reduced();
        const dt = followms ? Math.max(0, (nowms - followms) / 1000) : 0;
        followms = nowms;
        if (!followat || !followwas || reduced || !dt) {
            followat = target.clone();
        } else {
            // The exact ease: x' = (target(t) - x) / τ with the target moving at v over the frame:
            // x(dt) = target - vτ + (x0 - target0 + vτ)·e^(-dt/τ).
            const keep = Math.exp(-dt / FOLLOW.ease);
            const lead = target.clone().sub(followwas).multiplyScalar(FOLLOW.ease / dt);
            followat.sub(followwas).add(lead).multiplyScalar(keep).add(target).sub(lead);
        }
        followwas = target.clone();
        const out = followat.clone().sub(head);
        if (out.length() > reach) {
            followat.copy(head).addScaledVector(out.normalize(), reach);
        }
    };

    /**
     * The follow view's part of update(): draw from behind the own avatar if the follow view is wanted now.
     *
     * @param {number} nowms Milliseconds.
     * @returns {boolean} Whether the follow view took the frame.
     */
    const updateFollow = (nowms) => {
        if (on || !followWanted()) {
            return false;
        }
        const stand = env.standing();
        if (!stand || !avatar) {
            leaveFollow();
            if (stand && !loading) {
                unseat();
                ensureAvatar().catch((e) => Log.debug(e));
            }
            return true;
        }
        placeFollow(stand, nowms);
        if (!following) {
            following = true;
            if (typeof avatar.setLabelShown === 'function') {
                avatar.setLabelShown(false);
            }
            faceTravel(true);
            setButton();
        }
        return true;
    };

    /**
     * Turn the follow view on or off (T): on, at the level last used; kept as the user's preference; seated, See yourself
     * goes with it.
     */
    const toggleFollow = () => {
        if (env.isXr()) {
            return;
        }
        setFollow(!follow, level, follow ? 'followoff' : 'followon');
    };

    /** The strings that say which level the follow view is at. */
    const LEVEL_SAID = Object.freeze({'1': 'followright', '2': 'followleft', '3': 'followfull'});

    /**
     * The next level (Shift+T; for left-handers, or to see the other side, or the whole avatar): right shoulder, left,
     * the whole avatar, and round again; on if it was off. Kept with the preference.
     */
    const nextLevel = () => {
        if (env.isXr()) {
            return;
        }
        const next = follow ? LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length] : level;
        setFollow(true, next, LEVEL_SAID[next]);
    };

    /** The button: off, right shoulder, left, the whole avatar, off (as T and Shift+T, for a mouse or a touch screen). */
    const buttonLevel = () => {
        if (env.isXr()) {
            return;
        }
        if (!follow) {
            setFollow(true, LEVELS[0], LEVEL_SAID[LEVELS[0]]);
        } else if (level === LEVELS[LEVELS.length - 1]) {
            setFollow(false, LEVELS[0], 'followoff');
        } else {
            const next = LEVELS[LEVELS.indexOf(level) + 1];
            setFollow(true, next, LEVEL_SAID[next]);
        }
    };

    /**
     * Put the follow view on or off at a level, keep it as the preference and say so.
     *
     * @param {boolean} now On.
     * @param {number} at The level (LEVELS).
     * @param {string} said The string to announce.
     */
    const setFollow = (now, at, said) => {
        const changed = at !== level;
        follow = now;
        level = at;
        shoulder = level === 2 ? -1 : 1;
        if (changed && followat) {
            // From a shoulder to the whole avatar or back: the camera glides there from where it is (eased as a target
            // that moved there from the camera over the next frame).
            followwas = followat.clone();
        }
        if (typeof env.saveFollow === 'function') {
            env.saveFollow(choice());
        }
        if (!follow) {
            leaveFollow();
            if (on) {
                stop(true);
            }
        } else if (seated && !on) {
            start();
        } else if (seated && changed) {
            distance = seatedDistance();
        }
        setButton();
        const text = env.strings && env.strings[said];
        if (env.announce && text) {
            env.announce(text);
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
        } else if (e.code === 'KeyT' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) {
            e.preventDefault();
            if (e.shiftKey) {
                nextLevel();
            } else {
                toggleFollow();
            }
        }
    };
    // A click on a thing in the follow view: the own avatar points at it (its gesture, VR Avatar's).
    let press = null;
    const onDown = (e) => {
        press = following ? {x: e.clientX, y: e.clientY, at: Date.now()} : null;
    };
    const onUp = (e) => {
        const was = press;
        press = null;
        if (!was || !following || !avatar || typeof avatar.gesture !== 'function' || Date.now() - was.at > POINT.ms
                || Math.hypot(e.clientX - was.x, e.clientY - was.y) > POINT.slop || !env.canvas.getBoundingClientRect) {
            return;
        }
        const box = env.canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2((e.clientX - box.left) / box.width * 2 - 1, -(e.clientY - box.top) / box.height * 2 + 1);
        const target = pointTarget(ndc);
        if (target) {
            avatar.gesture('point', {target: target});
        }
    };
    /**
     * What a click at a screen point would point at: the nearest thing under it that is not the own avatar nor floor,
     * within POINT.reach of the visitor's head.
     *
     * @param {Object} ndc THREE.Vector2, -1..1.
     * @returns {number[]|null} [x, y, z] (room)
     */
    const pointTarget = (ndc) => {
        raycaster.setFromCamera(ndc, view);
        raycaster.far = 60;
        const stand = env.standing();
        const head = stand ? new THREE.Vector3(stand.position[0], stand.position[1] + STANDING_EYE, stand.position[2]) : null;
        const hit = raycaster.intersectObjects(env.scene.children || [], true).find((h) => h.object.visible
            && !isIn(h.object, avatar.group) && !(Math.abs((facingOf(h) || {y: 0}).y) > POINT.floor));
        if (!hit || !head || hit.point.distanceTo(head) > POINT.reach) {
            return null;
        }
        return hit.point.toArray();
    };
    env.canvas.addEventListener('wheel', onWheel, {passive: false});
    env.canvas.addEventListener('keydown', onKey);
    env.canvas.addEventListener('pointerdown', onDown);
    env.canvas.addEventListener('pointerup', onUp);
    if (env.followbutton) {
        env.followbutton.addEventListener('click', buttonLevel);
    }
    // Picks aim from the screen: from the camera the room is drawn from while it is drawn from outside.
    const pickFrom = THREE.Raycaster.prototype.setFromCamera;
    const pickFromScreen = function(coords, from) {
        return pickFrom.call(this, coords, from === env.camera && (on || following) ? view : from);
    };
    THREE.Raycaster.prototype.setFromCamera = pickFromScreen;
    setButton();

    return {
        /**
         * Whether the room is seen from outside now.
         *
         * @returns {boolean}
         */
        active: () => on || following,

        /**
         * The camera to draw from while active.
         *
         * @returns {Object}
         */
        camera: () => view,

        /**
         * The costume of the room role the visitor holds ('' for none: their own clothes): the own avatar wears it
         * now, or when it is made.
         *
         * @param {string} id costume id
         */
        setCostume(id) {
            const next = typeof id === 'string' ? id : '';
            if (next === costume) {
                return;
            }
            costume = next;
            if (avatar && redress) {
                redress();
            }
        },

        /**
         * Sitting down or standing up (standing ends the view).
         *
         * @param {boolean} now Whether seated.
         */
        setSeated(now) {
            const was = seated;
            seated = !!now;
            if (!seated) {
                stop();
            }
            if (dance) {
                endDance();
            }
            if (seated) {
                leaveFollow();
                // Following, sitting down keeps one outside: See yourself turns on.
                if (follow && !was) {
                    start();
                }
            }
            setButton();
        },

        /** The follow view's key and button: on or off. */
        toggleFollow: toggleFollow,

        /** Shift+T: the next level (right shoulder, left, the whole avatar). */
        nextLevel: nextLevel,

        /** The button: off, right shoulder, left, the whole avatar, off. */
        buttonLevel: buttonLevel,

        /**
         * The follow view's level (kept while it is off): 1 over the right shoulder, 2 the left, 3 the whole avatar.
         *
         * @returns {number}
         */
        level: () => level,

        /**
         * Whether the follow view is chosen (it draws the room while standing).
         *
         * @returns {boolean}
         */
        following: () => follow,


        /**
         * Show the own avatar dancing a move (live/avatarmodel-lazy move()): standing, the view turns on for its length;
         * seated, it plays in the chair (seen while the view is on). In a headset the view stays the visitor's own: their avatar
         * dances before them (env.mirror()).
         *
         * @param {string} name Move name.
         * @returns {Promise<number>} Its length (ms); 0 when it cannot play here.
         */
        dance(name) {
            const xr = env.isXr();
            endDance();
            unseat();
            return ensureAvatar().then(() => {
                const stand = seated ? null : (xr ? env.mirror : env.standing)();
                if (!seated && !stand) {
                    return 0;
                }
                if (seated) {
                    placeAvatar();
                } else {
                    dance = {name: name, yaw: stand.yaw, at: stand.position.slice(), ends: Infinity, opened: !on && !xr};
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
                if (!on && !xr) {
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
            if (danceBefore(nowms) || updateFollow(nowms)) {
                return;
            }
            leaveFollow();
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
            const head = standing ? new THREE.Vector3(dance.at[0], dance.at[1] + DANCER_LOOK, dance.at[2]) : seatedLook(seat);
            const tilt = Math.max(TILT[0], Math.min(TILT[1], (standing ? 0.15 : 0.25) - Number(look.pitch || 0)));
            // Yaw θ looks toward (−sin θ, −cos θ): seated, the camera stands behind that, looking at the head; a
            // standing dancer is seen from the front (turning the look swings the camera round them).
            const yaw = standing ? look.yaw + Math.PI : look.yaw;
            const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
            // Seated in the follow view at a shoulder level: the camera a shoulder aside (the look's right, yaw θ:
            // (cos θ, 0, −sin θ), or its left) and looking past the head the same way, so the seated avatar is off the
            // middle as it is standing; the whole-avatar level and a dance stay straight behind or in front.
            const aside = !standing && follow && !wholeSeated()
                ? new THREE.Vector3(Math.cos(look.yaw), 0, -Math.sin(look.yaw)).multiplyScalar(FOLLOW.side * shoulder)
                : new THREE.Vector3();
            const want = back.clone().multiplyScalar(distance).add(aside);
            const length = want.length();
            const dir = want.clone().divideScalar(length);
            let reach = length;
            raycaster.set(head, dir);
            raycaster.camera = view;
            raycaster.far = length + MARGIN;
            // Seated, the own chair (its back a hand's width behind the head) is no wall: a hit within the seat's
            // footprint is passed over (the rods table, 2026-12-15: the camera came in to 0.4 m, onto one's own back).
            const own = (point) => !standing && Math.hypot(point.x - seat.position[0], point.z - seat.position[2]) < SEAT_CLEAR;
            const hit = raycaster.intersectObjects(env.obstacles(), true).find((h) => (!avatar || !isIn(h.object, avatar.group))
                && !own(h.point));
            if (hit) {
                reach = Math.max(0.4, hit.distance - MARGIN);
            }
            view.position.copy(head).addScaledVector(dir, reach);
            takeLens(view, env.camera);
            view.lookAt(head.clone().addScaledVector(aside, reach / length));
            view.updateMatrixWorld(true);
        },

        /** Release everything. */
        dispose() {
            stop();
            leaveFollow();
            if (THREE.Raycaster.prototype.setFromCamera === pickFromScreen) {
                THREE.Raycaster.prototype.setFromCamera = pickFrom;
            }
            if (env.followbutton) {
                env.followbutton.removeEventListener('click', buttonLevel);
                env.followbutton.classList.add('d-none');
            }
            env.canvas.removeEventListener('wheel', onWheel);
            env.canvas.removeEventListener('keydown', onKey);
            env.canvas.removeEventListener('pointerdown', onDown);
            env.canvas.removeEventListener('pointerup', onUp);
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
