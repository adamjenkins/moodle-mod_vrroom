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
 * Things a rule moves (the action move): from where a thing stands to a place and a turn, over some seconds, gently at both
 * ends, once. It stays there: a room drawn later, or again, shows it there at once.
 *
 * @module     vrroomruntime_builtin/moving
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const DEG = Math.PI / 180;

/**
 * The things of a list of effects that a rule has moved, each once.
 *
 * @param {Object[]} effects The effects.
 * @returns {string[]} Their ids.
 */
export const movedThings = (effects) => Array.from(new Set(effects.filter((effect) => effect.do === 'move' && effect.target)
    .map((effect) => String(effect.target))));

/**
 * The movements of a room's things.
 *
 * @param {Object} THREE three.js
 * @param {Object} [options] {reduced: fn → whether the visitor asks for less movement, now: fn → milliseconds}
 * @returns {Object} {apply(effect, glide), update(objectOf), dispose()}
 */
export const createMoving = (THREE, options = {}) => {
    const reduced = typeof options.reduced === 'function' ? options.reduced : () => false;
    const now = typeof options.now === 'function' ? options.now : () => window.performance.now();
    // Thing's id => {position, rotation: the goal (null: as it stands), over, glide, object: the one drawn, way, there}.
    const moves = new Map();
    const from = new THREE.Quaternion();
    const euler = new THREE.Euler();

    const goalTurn = (move, object) => (move.rotation ? new THREE.Quaternion().setFromEuler(
        euler.set(...move.rotation.map((v) => v * DEG), object.rotation.order)) : null);

    /**
     * Stand a thing where it goes, as far as it is on its way.
     *
     * @param {Object} move The movement.
     * @param {number} t 0 to 1.
     */
    const place = (move, t) => {
        const {object, way} = move;
        const s = t * t * (3 - 2 * t);
        if (move.position) {
            object.position.fromArray(move.position);
            if (way && t < 1) {
                object.position.lerpVectors(way.position, object.position, s);
            }
        }
        if (move.rotation) {
            const goal = goalTurn(move, object);
            object.quaternion.copy(way && t < 1 ? from.copy(way.turn).slerp(goal, s) : goal);
        }
    };

    return {
        /**
         * Take a move effect: from now on the thing goes to its place, and stays there.
         *
         * @param {Object} effect {target, position [x, y, z], rotation [x, y, z] in degrees, over (seconds)}
         * @param {boolean} [glide] Whether it takes its time (not when a room is shown as it already stood).
         */
        apply(effect, glide = false) {
            if (!effect.target || (!effect.position && !effect.rotation)) {
                return;
            }
            const before = moves.get(effect.target);
            moves.set(effect.target, {
                // What this one leaves out goes on to where the last one sent it.
                position: effect.position || (before ? before.position : null),
                rotation: effect.rotation || (before ? before.rotation : null),
                over: Number(effect.over) || 0, glide: glide && !reduced(), object: null, way: null, there: false,
            });
        },

        /**
         * Move everything on: called once a frame, cheap while nothing is on its way.
         *
         * @param {Function} objectOf fn(id) → the object's Object3D, or null
         * @returns {boolean} Whether something has set off or arrived: ways looked for from now on must know.
         */
        update(objectOf) {
            let changed = false;
            moves.forEach((move, id) => {
                const object = objectOf(id);
                if (!object) {
                    // In another room: there when one comes to it.
                    move.glide = false;
                    return;
                }
                if (move.there && move.object === object) {
                    return;
                }
                if (move.object !== object) {
                    // Its first frame, or the room was drawn anew meanwhile: then it is simply there.
                    move.way = move.glide && move.over > 0 && !move.object
                        ? {position: object.position.clone(), turn: object.quaternion.clone(), since: now()} : null;
                    move.object = object;
                    changed = true;
                }
                const t = move.way ? Math.min(1, Math.max(0, (now() - move.way.since) / (move.over * 1000))) : 1;
                place(move, t);
                if (t >= 1) {
                    move.there = true;
                    move.way = null;
                    changed = true;
                }
            });
            return changed;
        },

        /** Forget the movements: everything stays where it stands. */
        dispose() {
            moves.clear();
        },
    };
};
