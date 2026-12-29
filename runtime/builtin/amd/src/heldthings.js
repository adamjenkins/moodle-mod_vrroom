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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * The things of the room that somebody carries with care, or keeps a hand beside: whatever has a "held" (room_actions.php). What
 * counts as tilted, hasty, tipped or shielded is held.js; here is where the thing, the hands and the head are, in a headset and
 * before the view on a screen, and what is recorded.
 *
 * On a screen a thing hangs level. Running with it, or spinning round, is haste: then it sways, leans over and spills. The turn
 * keys, and the buttons with the author's names, tip it for a moment where that has a meaning; buttons keep a hand beside it.
 *
 * @module     vrroomruntime_builtin/heldthings
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {askedBy} from 'vrroomruntime_builtin/handlesteps';
import {createHaste, createLean, createLevel, createRush, createShield, createTips, heldSpec, unended}
    from 'vrroomruntime_builtin/held';

const DEG = Math.PI / 180;

/** @var {number} A hand can be kept beside a thing that stands so near (m) to the head; on a screen, to the eyes. */
const BESIDE = {hands: 1, view: 1.5};

/** @var {number} Faster than this (m/s) over the floor is running; faster than that it was no step but a jump. */
const RUNNING = 3.2;
const NO_STEP = 15;

/** @var {number} The widest (m) half a thing counts, from its middle to where a hand beside it begins. */
const HALF_MOST = 0.2;

/** @var {number} How often (ms) it is looked whether a thing is hidden, or the room has started anew. */
const LOOK_EVERY = 500;

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {graph, scenes, objectOf(id), events() (the attempt's, since the room last started), record(event, scene),
 *     locked(id), showLocked(id), hidden(id), resets(), reduced(), said(text), holds(), tip(key, way), lean(key, degrees) (all
 *     three carry.js), pose() (xrinput.js getPose(), or null on a screen), rig (Object3D), eyes() → THREE.Vector3 in the world,
 *     feet() → {at: [x, y, z], yaw (degrees), free (one goes by oneself: no ride, no walk that leads one)}, running() (with a
 *     headset's stick), paused() (a cut scene, a room that changes), now() (ms; optional)}
 * @returns {Object}
 */
export const createHeldThings = (THREE, env) => {
    const now = typeof env.now === 'function' ? env.now : () => performance.now();
    const asked = askedBy(env.graph, env.scenes);
    let things = [];
    let sceneid = '';
    let looked = -Infinity;
    let rounds = env.resets();
    // The room starts again: what went on is over without a word.
    let isSilent = false;
    // Where one stood a frame ago, on a screen.
    let last = null;

    /**
     * What has happened with a thing is recorded, when somebody waits for it.
     *
     * @param {Object} thing
     * @param {string} what What it is called after the thing's id.
     * @param {boolean} [pressed] By a button: a task that is still locked says so.
     */
    const tell = (thing, what, pressed = false) => {
        // (What began before the room started again does not end in the new round.)
        if (isSilent || env.resets() !== rounds) {
            return;
        }
        const event = `${thing.spec.id}-${what}`;
        if (asked(event) && env.record(event, thing.scene) === 'locked' && pressed) {
            env.showLocked(event);
        }
    };

    const make = (item, spec) => {
        const thing = {spec: spec, scene: sceneid, key: null, hand: null, pressed: false, body: null, hidden: false, near: false};
        // Which way is up in it, as its author stood it there.
        const stands = new THREE.Euler(...(Array.isArray(item.rotation) ? item.rotation : [0, 0, 0]).map((v) => Number(v) * DEG));
        thing.up = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(stands).invert());
        thing.level = spec.level ? createLevel(spec.level, (what) => tell(thing, what)) : null;
        thing.haste = spec.fast ? createHaste(spec.fast, () => tell(thing, 'hasty'), now) : null;
        thing.rush = createRush();
        thing.lean = spec.level ? createLean(spec.level) : null;
        thing.tips = spec.tips.length ? createTips(spec.tips.map((tip) => tip.way), (way) => tell(thing, `tipped-${way}`)) : null;
        thing.shield = spec.shield.length ? createShield(spec.shield.map((one) => one.side),
            (side) => tell(thing, `shield-${side}`, thing.pressed)) : null;
        return thing;
    };

    /**
     * It is let go of, or in another hand: what began with it has ended.
     *
     * @param {Object} thing
     */
    const endHold = (thing) => {
        [thing.level, thing.haste, thing.tips, thing.lean, thing.rush].filter(Boolean).forEach((one) => one.end());
        if (thing.key !== null) {
            env.lean(thing.key, 0);
        }
        thing.key = null;
        thing.hand = null;
    };
    const end = (thing) => {
        endHold(thing);
        if (thing.shield) {
            thing.shield.end();
        }
    };

    /**
     * Where the middle of a thing is, and how wide it is: measured once, as it stands.
     *
     * @param {Object} thing
     * @returns {Object|null} {at: THREE.Vector3 in the world, half (m)}
     */
    const middleOf = (thing) => {
        const object = env.objectOf(thing.spec.id);
        if (!object || !object.visible) {
            return null;
        }
        object.updateWorldMatrix(true, false);
        if (!thing.body || thing.body.object !== object) {
            const box = new THREE.Box3().setFromObject(object);
            if (box.isEmpty()) {
                // Its model has not come yet.
                return {at: object.getWorldPosition(new THREE.Vector3()), half: 0.05};
            }
            const size = box.getSize(new THREE.Vector3());
            thing.body = {object: object, middle: object.worldToLocal(box.getCenter(new THREE.Vector3())),
                half: Math.min(HALF_MOST, Math.max(size.x, size.z) / 2)};
        }
        return {at: object.localToWorld(thing.body.middle.clone()), half: thing.body.half};
    };

    /**
     * How one goes on a screen: whether one runs, and how fast one turns round.
     *
     * @param {number} dt Seconds.
     * @returns {Object} {running, turning (degrees a second)}
     */
    const going = (dt) => {
        const feet = env.feet();
        const before = last;
        last = feet;
        if (!before || !before.free || !feet.free || !(dt > 0)) {
            return {running: false, turning: 0};
        }
        const speed = Math.hypot(feet.at[0] - before.at[0], feet.at[2] - before.at[2]) / dt;
        const turned = Math.abs(((feet.yaw - before.yaw) % 360 + 540) % 360 - 180);
        return {running: speed > RUNNING && speed < NO_STEP, turning: turned / dt};
    };

    /**
     * What is done with a thing that is held.
     *
     * @param {Object} thing
     * @param {Object} hold One of carry.js holds().
     * @param {Object|null} pose
     * @param {Object} way going(), or in a headset whether one runs with the stick.
     * @param {number} dt Seconds.
     */
    const carried = (thing, hold, pose, way, dt) => {
        if (thing.key !== hold.key || thing.hand !== hold.hand) {
            endHold(thing);
            thing.key = hold.key;
            thing.hand = hold.hand;
        }
        const rushed = thing.rush.step(way.running, way.turning, dt);
        if (rushed && thing.haste) {
            thing.haste.rush();
        }
        if (thing.lean && !hold.hand) {
            env.lean(hold.key, thing.lean.step(rushed, dt));
        }
        if (thing.level) {
            const up = thing.up.clone().applyQuaternion(hold.turn);
            thing.level.step(Math.acos(Math.max(-1, Math.min(1, up.y))) / DEG, dt);
        }
        if (!hold.hand || !pose) {
            return;
        }
        const at = env.rig.worldToLocal(hold.at.clone()).toArray();
        if (thing.haste) {
            thing.haste.step(at, pose.eyes, dt);
        }
        if (thing.tips) {
            const turn = env.rig.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(hold.turn);
            thing.tips.step({turn: turn.toArray(), height: at[1] - pose.eyes[1], ahead: pose.ahead}, dt);
        }
    };

    /**
     * Whether a hand is kept beside a thing.
     *
     * @param {Object} thing
     * @param {Object|null} pose
     * @param {number} dt Seconds.
     */
    const shielded = (thing, pose, dt) => {
        const middle = middleOf(thing);
        thing.near = !!middle && (thing.key !== null
            || middle.at.distanceTo(env.eyes()) < (pose ? BESIDE.hands : BESIDE.view) + middle.half);
        if (!thing.near) {
            thing.shield.end();
        } else if (pose) {
            // (The hand that holds it, and one that holds something else, are kept beside nothing.)
            thing.shield.step(pose.hands.filter((hand) => !hand.busy && hand.holds !== thing.hand).map((hand) => hand.at),
                {at: env.rig.worldToLocal(middle.at.clone()).toArray(), half: middle.half}, pose.eyes, dt);
        }
    };

    const find = (id) => things.find((thing) => thing.spec.id === id);

    /** Whether the room has started again since it was looked last: then nothing goes on. */
    const lookAnew = () => {
        if (env.resets() !== rounds) {
            api.forget();
        }
    };

    const api = {
        /**
         * A room is shown.
         *
         * @param {Object} doc The room.
         */
        enter(doc) {
            lookAnew();
            things.forEach(end);
            sceneid = String(doc.id);
            last = null;
            things = (Array.isArray(doc.interactables) ? doc.interactables : []).map((item) => [item, heldSpec(item)])
                .filter(([, spec]) => spec).map(([item, spec]) => make(item, spec));
            // The page was left with something under way: it is over.
            const before = env.events().filter((event) => !event.scene || String(event.scene) === sceneid);
            things.forEach((thing) => unended(thing.spec, before).filter(asked).forEach((event) => env.record(event, sceneid)));
        },

        /**
         * Once a frame, when what is held has moved.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (!things.length) {
                return;
            }
            const look = now() - looked >= LOOK_EVERY;
            if (look) {
                looked = now();
                things.forEach((thing) => {
                    thing.hidden = env.hidden(thing.spec.id);
                });
                lookAnew();
            }
            if (env.paused()) {
                // The eyes are elsewhere: nothing begins and nothing ends.
                last = null;
                return;
            }
            const pose = env.pose();
            const holds = env.holds();
            const way = pose ? {running: env.running(), turning: 0} : going(dt);
            things.forEach((thing) => {
                if (thing.hidden) {
                    end(thing);
                    thing.near = false;
                    return;
                }
                const hold = thing.spec.carried ? holds.find((one) => one.key.split('#')[0] === thing.spec.id) : null;
                if (hold) {
                    carried(thing, hold, pose, way, dt);
                } else if (thing.key !== null) {
                    endHold(thing);
                }
                if (thing.shield) {
                    shielded(thing, pose, dt);
                }
            });
        },

        /**
         * A turn of what is held before the view.
         *
         * @param {string} key What is held.
         * @param {string} way One of held.js WAYS.
         * @returns {boolean} Whether the author gave it a meaning: it is tipped that way, and back
         */
        onTip(key, way) {
            const thing = find(key.split('#')[0]);
            const has = !!thing && thing.spec.tips.some((tip) => tip.way === way);
            if (has) {
                api.choose(thing.spec.id, `tip:${way}`);
            }
            return has;
        },

        /**
         * A button.
         *
         * @param {string} id The thing's id.
         * @param {string} choice tip:<way> or shield:<side>, as in shown().
         */
        choose(id, choice) {
            lookAnew();
            const thing = find(id);
            const [what, which] = choice.split(':');
            const event = what === 'tip' ? `${id}-tipped-${which}` : `${id}-shield-${which}`;
            if (!thing) {
                return;
            }
            if (asked(event) && env.locked(event)) {
                env.showLocked(event);
                return;
            }
            const spec = (what === 'tip' ? thing.spec.tips : thing.spec.shield).find((one) => (one.way || one.side) === which);
            if (!spec) {
                return;
            }
            if (what === 'shield') {
                thing.pressed = true;
                thing.shield.choose(which);
                thing.pressed = false;
                if (thing.shield.side() === which) {
                    env.said(spec.name);
                }
            } else if (thing.key !== null && (thing.hand || env.tip(thing.key, which))) {
                tell(thing, `tipped-${which}`, true);
                env.said(spec.name);
            }
        },

        /**
         * What buttons there are now: for what is held, and for what one can keep a hand beside.
         *
         * @returns {Object[]} [{id, name, choices: [{id, name, on}]}]
         */
        shown: () => things.filter((thing) => !thing.hidden).map((thing) => ({id: thing.spec.id, name: thing.spec.name, choices: [
            ...(thing.key === null ? [] : thing.spec.tips.map((tip) => ({id: `tip:${tip.way}`, name: tip.name}))),
            ...(thing.near && thing.shield ? thing.spec.shield.map((one) => ({id: `shield:${one.side}`, name: one.name,
                on: thing.shield.side() === one.side})) : [])]})).filter((group) => group.choices.length),

        /** The headset is put on or taken off: what went on is over. */
        reset: () => things.forEach(end),

        /** The room starts again: everything is as at the start, without a word. */
        forget() {
            isSilent = true;
            things.forEach(end);
            isSilent = false;
            rounds = env.resets();
        },

        /** The view goes. */
        dispose() {
            things.forEach(end);
            things = [];
        },
    };
    return api;
};
