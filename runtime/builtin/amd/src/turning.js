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
 * Things a rule sets turning (the turn action): a part of an object's model, the whole object, or one of the model's own
 * animations. They come up to speed gently, stop where they stand, and hold still for a visitor who wants less motion.
 * An animation can also play once: it stands at its end then, at once for whoever comes later or wants less motion.
 *
 * What always moves in a room needs no rule: the room's own loop:* animations and its clocks (environment.js).
 *
 * @module     vrroomruntime_builtin/turning
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The least time a thing takes to change its speed, in seconds: nothing starts or stops with a jerk. */
const LEAST_OVER = 0.5;

/** @var {number} The longest step of one frame, in seconds (a page that was in the background). */
const LONGEST_STEP = 0.1;

/**
 * The node of a model with a name: the name the maker gave it (the loader keeps it in userData.name and cleans its own).
 *
 * @param {Object} root Where to look.
 * @param {string} name The name.
 * @returns {Object|null}
 */
export const partOf = (root, name) => {
    let found = null;
    root.traverse((node) => {
        if (!found && ((node.userData && node.userData.name === name) || node.name === name)) {
            found = node;
        }
    });
    return found;
};

/**
 * Take hold of a node: its rest, and the point it turns about (its own origin; a whole object's middle).
 *
 * @param {Object} THREE three.js.
 * @param {Object} object The object drawn.
 * @param {Object} node The node to turn.
 * @param {boolean} whole Whether the node is the whole object.
 * @param {string} axis x, y or z: the node's own.
 * @returns {Object} {object, at(angle) (radians from its rest), turn(step)}
 */
const holdNode = (THREE, object, node, whole, axis) => {
    const rest = node.quaternion.clone();
    const about = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
    const spin = new THREE.Quaternion();
    const middle = node.position.clone();
    const arm = new THREE.Vector3();
    if (whole && node.parent) {
        node.updateWorldMatrix(true, true);
        node.parent.worldToLocal(new THREE.Box3().setFromObject(node).getCenter(middle));
        arm.copy(node.position).sub(middle).applyQuaternion(rest.clone().invert());
    }
    let angle = 0;
    const at = (to) => {
        angle = to % (2 * Math.PI);
        node.quaternion.copy(rest).multiply(spin.setFromAxisAngle(about, angle));
        if (whole) {
            node.position.copy(arm).applyQuaternion(node.quaternion).add(middle);
        }
    };
    // Turns a minute.
    return {object: object, at: at, turn: (step) => at(angle + step * Math.PI / 30)};
};

/**
 * Take hold of a part of an object's model, or of all of it.
 *
 * @param {Object} THREE three.js.
 * @param {Object} object The object drawn.
 * @param {string} part The part's name, or none for the whole object.
 * @param {string} axis x, y or z.
 * @returns {Object|null} As holdNode(); null while its model has not come, or has no such part.
 */
export const gripPart = (THREE, object, part, axis) => {
    const kept = object.userData && object.userData.vrroomModel;
    const model = kept ? kept.model : null;
    if (part) {
        const node = model ? partOf(model, part) : null;
        return node ? holdNode(THREE, object, node, false, axis) : null;
    }
    return model || object.isMesh ? holdNode(THREE, object, model || object, true, axis) : null;
};

/**
 * The things a rule sets turning.
 *
 * @param {Object} THREE three.js.
 * @param {Object} [options] {reduced() → whether the visitor wants less motion: nothing turns then}
 * @returns {Object} {apply(effect, glide), update(dt, objectOf), dispose()}
 */
export const createTurning = (THREE, options = {}) => {
    const reduced = typeof options.reduced === 'function' ? options.reduced : () => false;
    // Object, part and clip => {effect, speed, from, since, over, grip}: grip is what turns it, found in the object drawn.
    const turns = new Map();

    /**
     * Take hold of one of a model's own animations: it goes round and round, forwards or backwards, or is set to a moment.
     *
     * @param {Object} object The object drawn.
     * @param {Object} model The model.
     * @param {Object} clip The animation.
     * @returns {Object} {object, length (seconds), time() (the moment it is at), turn(step), set(time)}
     */
    const holdClip = (object, model, clip) => {
        const mixer = new THREE.AnimationMixer(model);
        const action = mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
        return {object: object, length: clip.duration, time: () => action.time, turn: (step) => mixer.update(step), set: (time) => {
            action.time = Math.min(clip.duration, Math.max(0, time));
            mixer.update(0);
        }};
    };

    /**
     * What turns a thing, in the object drawn now: null while it is not there (yet), or has no such part.
     *
     * @param {Object} turn The turn.
     * @param {Object} object The object drawn.
     * @returns {Object|null}
     */
    const gripOf = (turn, object) => {
        if (turn.grip && turn.grip.object === object) {
            return turn.grip;
        }
        const kept = object.userData && object.userData.vrroomModel;
        const model = kept ? kept.model : null;
        const {part, clip, axis} = turn.effect;
        turn.grip = null;
        if (clip) {
            const found = model ? kept.clips.find((c) => c.name === clip) : null;
            turn.grip = found ? holdClip(object, model, found) : null;
        } else {
            turn.grip = gripPart(THREE, object, part, axis);
        }
        return turn.grip;
    };

    /**
     * Play an animation that plays once on, to its end (backwards: to its start), where it stands from then on.
     *
     * @param {Object} turn The turn.
     * @param {Object} object The object drawn.
     * @param {number} step Seconds since the last frame.
     * @param {boolean} still Whether it is at its end at once.
     */
    const playOnce = (turn, object, step, still) => {
        const held = turn.grip;
        const grip = gripOf(turn, object);
        if (!grip || (turn.done && grip === held)) {
            return;
        }
        const end = turn.goal < 0 ? 0 : grip.length;
        if (turn.at === null || (!turn.done && !turn.begun && turn.at === end)) {
            turn.at = grip.length - end;
        }
        turn.begun = true;
        const on = turn.at + step * turn.speed;
        turn.done = turn.done || still || (turn.goal < 0 ? on <= end : on >= end);
        turn.at = turn.done ? end : on;
        grip.set(turn.at);
    };

    return {
        /**
         * Take a turn effect: from now on the thing turns at its speed (0: it stops).
         *
         * @param {Object} effect {target, part, clip, axis, speed: turns a minute, or an animation's times its own pace, over,
         *     once: an animation plays to its end and stands, still: the second of it at which it stands with less motion}
         * @param {boolean} [glide] Whether it takes its time (not when a room is shown as it already stood).
         */
        apply(effect, glide = false) { // eslint-disable-line complexity
            if (!effect.target) {
                return;
            }
            const key = JSON.stringify([effect.target, effect.part || '', effect.clip || '']);
            const before = turns.get(key);
            const goal = Number(effect.speed) || 0;
            const speed = before ? before.speed : 0;
            const once = !!effect.clip && effect.once === true && goal !== 0;
            // Played once it has its own pace from the first moment, unless the rule gives it time.
            const glides = glide && !(once && !(Number(effect.over) > 0));
            let at = null;
            if (before && before.effect.clip) {
                at = before.once || !before.grip ? before.at : before.grip.time();
            }
            // The latest comes last: of two that stand still, it is the one that shows when a room is built again.
            turns.delete(key);
            turns.set(key, {
                effect: effect, goal: goal, speed: glides ? speed : goal, from: speed, since: 0,
                over: glides ? Math.max(LEAST_OVER, Number(effect.over) || 0) : 0,
                once: once, at: at, begun: false, done: once && !glide,
                // Another axis, or an animation set to a moment: held anew, from where it stands.
                grip: before && !once && !before.once && before.effect.axis === effect.axis ? before.grip : null,
            });
        },

        /**
         * Turn everything on: called once a frame, cheap while nothing turns.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {Function} objectOf fn(id) → the object's Object3D, or null
         */
        update(dt, objectOf) {
            if (!turns.size) {
                return;
            }
            const step = Math.min(LONGEST_STEP, Math.max(0, Number(dt) || 0));
            const still = reduced();
            turns.forEach((turn) => { // eslint-disable-line complexity
                if (turn.speed !== turn.goal) {
                    turn.since += step;
                    const t = Math.min(1, turn.since / turn.over);
                    turn.speed = t >= 1 ? turn.goal : turn.from + (turn.goal - turn.from) * t * t * (3 - 2 * t);
                }
                const pose = still && !turn.once && turn.effect.clip && Number.isFinite(turn.effect.still);
                // An animation that was at some moment when its rule came stands there, and goes on from there.
                const stands = !!turn.effect.clip && turn.at !== null;
                if (!turn.once && !pose && !stands && (still || !turn.speed)) {
                    return;
                }
                const object = objectOf(turn.effect.target);
                if (!object || !object.visible) {
                    return;
                }
                if (turn.once) {
                    playOnce(turn, object, step, still);
                    return;
                }
                const held = turn.grip;
                const grip = gripOf(turn, object);
                if (grip && pose) {
                    grip.set(turn.effect.still);
                    return;
                }
                if (grip && stands && grip !== held) {
                    grip.set(turn.at);
                }
                if (grip && !still && turn.speed) {
                    grip.turn(step * turn.speed);
                }
            });
        },

        /** Forget what turns: everything stays as it stands. */
        dispose() {
            turns.clear();
        },
    };
};
