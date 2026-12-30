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
 * What lies on another thing and goes along with it (an item's "with", room_actions.php): a crab on a tray, a cup in a basket. Its
 * place and turn are given in the frame of the thing it lies on. It has no weight and never falls off; rules show and hide it.
 *
 * @module     vrroomruntime_builtin/lieswith
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const DEG = Math.PI / 180;
const listOf = (value) => (Array.isArray(value) ? value : []);

/**
 * What is hidden, with the stations of a hidden zone, and with what lies on a hidden thing.
 *
 * @param {Object[]} scenes Rooms.
 * @param {Set} hidden Ids of what is hidden.
 * @returns {Set}
 */
export const hiddenWith = (scenes, hidden) => {
    const items = scenes.flatMap((scene) => listOf(scene && scene.interactables)).filter((item) => item);
    const gone = new Set([...hidden, ...items.filter((item) => item.zone && hidden.has(String(item.zone)))
        .map((item) => String(item.id))]);
    items.filter((item) => item.with && gone.has(String(item.with))).forEach((item) => gone.add(String(item.id)));
    return gone;
};

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {root() → the room's root, objectOf(id) → a thing's Object3D or null}
 * @returns {Object} {enter(doc), update(), any(), on(id), hides(hidden)}
 */
export const createLying = (THREE, env) => {
    let things = [];
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const parent = new THREE.Quaternion();

    return {
        /**
         * A room is shown.
         *
         * @param {Object} doc The room.
         */
        enter(doc) {
            const items = listOf(doc && doc.interactables);
            const ids = new Set(items.concat(listOf(doc && doc.props)).map((thing) => String(thing.id)));
            things = items.filter((item) => item.with && ids.has(String(item.with))).map((item) => ({
                id: String(item.id), on: String(item.with),
                place: new THREE.Vector3(...(Array.isArray(item.position) ? item.position : [0, 0, 0]).map(Number)),
                turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(Array.isArray(item.rotation) ? item.rotation
                    : [0, 0, 0]).map((degrees) => Number(degrees) * DEG))),
            }));
        },

        /** Once a frame, when what they lie on has moved. */
        update() {
            const root = things.length ? env.root() : null;
            if (!root) {
                return;
            }
            root.updateWorldMatrix(true, false);
            const level = root.getWorldQuaternion(new THREE.Quaternion()).invert();
            things.forEach((thing) => {
                const under = env.objectOf(thing.on);
                const object = env.objectOf(thing.id);
                if (!under || !object || !object.parent) {
                    return;
                }
                // In the metres of the room, however small it stands on a table, and whatever size the thing below has been given.
                under.updateWorldMatrix(true, false);
                object.parent.updateWorldMatrix(true, false);
                under.getWorldQuaternion(turn).premultiply(level);
                at.copy(thing.place).applyQuaternion(turn).add(root.worldToLocal(under.getWorldPosition(new THREE.Vector3())));
                object.position.copy(object.parent.worldToLocal(root.localToWorld(at)));
                turn.premultiply(root.getWorldQuaternion(parent)).multiply(thing.turn);
                object.quaternion.copy(object.parent.getWorldQuaternion(parent).invert()).multiply(turn);
            });
        },

        /** @returns {boolean} Whether anything lies on something here. */
        any: () => things.length > 0,

        /**
         * @param {string} id A thing's id.
         * @returns {string} What it lies on, or ''
         */
        on(id) {
            const thing = things.find((one) => one.id === id);
            return thing ? thing.on : '';
        },

        /**
         * What is not there because what it lies on is not.
         *
         * @param {Set} hidden Ids of what is hidden.
         * @returns {string[]}
         */
        hides: (hidden) => things.filter((thing) => hidden.has(thing.on)).map((thing) => thing.id),
    };
};
