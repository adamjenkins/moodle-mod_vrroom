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
 * What a machine in the room sets going (a placed exhibit's drives: the crank of the Big Wheel): parts of other things turn with
 * the hand, little at first and more with each turn, and once it has caught they run on by themselves. Lamps among them come on
 * one after the other, round the axis.
 *
 * All a machine drives follows from one angle: two models that are one wheel to the eye never stand apart, whichever was loaded
 * or shown first. Rules set things turning by themselves (turning.js); what a machine drives is the machine's.
 *
 * @module     vrroomruntime_builtin/drives
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {gripPart, partOf} from 'vrroomruntime_builtin/turning';

/** @var {number} How far (degrees) the fastest thing has come when the machine catches. */
export const CREEP = 27;

/** @var {number} How slowly (s) it answers the hand: it is heavy. */
const HEAVY = 0.4;

/** @var {number} How slowly (s) it comes up to its own speed once it runs. */
const PICKUP = 1.5;

/** @var {number} How long (s) until all lamps are on. */
export const LAMPS = 5;

/** @var {number} The longest step of one frame, in seconds (a page that was in the background). */
const LONGEST_STEP = 0.1;

const FULL = 2 * Math.PI;

/**
 * The lamps of a model: pieces that touch are one lamp. Their triangles are put in order round the axis, from the top clockwise
 * (what lies on the axis first), so that so many of them can be drawn.
 *
 * @param {Object} THREE three.js.
 * @param {Object} node The part that turns, or the whole model.
 * @param {string} axis x, y or z: the node's own.
 * @returns {Object} {set(share): 0 for none, 1 for all}
 */
export const createLamps = (THREE, node, axis) => {
    const [right, up] = {x: ['z', 'y'], y: ['x', 'z'], z: ['x', 'y']}[axis];
    const mirror = axis === 'z' ? 1 : -1;
    node.updateWorldMatrix(true, true);
    const home = node.matrixWorld.clone().invert();
    const at = new THREE.Vector3();
    const strings = [];
    node.traverse((mesh) => {
        if (!mesh.isMesh || !mesh.geometry.attributes.position) {
            return;
        }
        const into = home.clone().multiply(mesh.matrixWorld);
        const {position} = mesh.geometry.attributes;
        const {index} = mesh.geometry;
        const corners = Array.from({length: index ? index.count : position.count}, (_, i) => (index ? index.getX(i) : i));
        // Corners at one place are one, though each face may have its own.
        const places = new Map();
        const spots = [];
        const spotOf = Array.from({length: position.count}, (_, i) => {
            at.fromBufferAttribute(position, i).applyMatrix4(into);
            const key = [at.x, at.y, at.z].map((c) => Math.round(c * 1e4)).join('|');
            if (!places.has(key)) {
                places.set(key, spots.length);
                spots.push([at[right] * mirror, at[up]]);
            }
            return places.get(key);
        });
        const lead = spots.map((_, i) => i);
        const find = (i) => {
            let o = i;
            while (lead[o] !== o) {
                lead[o] = lead[lead[o]];
                o = lead[o];
            }
            return o;
        };
        for (let i = 0; i + 2 < corners.length; i += 3) {
            const a = find(spotOf[corners[i]]);
            lead[find(spotOf[corners[i + 1]])] = a;
            lead[find(spotOf[corners[i + 2]])] = a;
        }
        const lamps = new Map();
        spots.forEach(([x, y], i) => {
            const key = find(i);
            const lamp = lamps.get(key) || {x: 0, y: 0, n: 0, corners: []};
            lamp.x += x;
            lamp.y += y;
            lamp.n++;
            lamps.set(key, lamp);
        });
        for (let i = 0; i + 2 < corners.length; i += 3) {
            lamps.get(find(spotOf[corners[i]])).corners.push(corners[i], corners[i + 1], corners[i + 2]);
        }
        const list = Array.from(lamps.values()).filter((lamp) => lamp.corners.length).map((lamp) => {
            const x = lamp.x / lamp.n;
            const y = lamp.y / lamp.n;
            // (A hair before the top is the top: a lamp there must not come last by a rounding.)
            const turn = Math.hypot(x, y) < 0.01 ? 0 : ((Math.atan2(x, y) + 0.001 + FULL) % FULL) / FULL;
            return {turn: turn, corners: lamp.corners};
        }).sort((a, b) => a.turn - b.turn);
        // Its own copy: another thing in the room may be of the same model.
        const geometry = mesh.geometry.clone();
        geometry.setIndex(list.flatMap((lamp) => lamp.corners));
        mesh.geometry = geometry;
        let end = 0;
        strings.push({geometry: geometry, lamps: list.map((lamp) => {
            end += lamp.corners.length;
            return {turn: lamp.turn, end: end};
        })});
    });
    let shown = null;
    return {
        set(share) {
            if (share === shown) {
                return;
            }
            shown = share;
            strings.forEach(({geometry, lamps}) => {
                const on = share > 0 ? lamps.filter((lamp) => lamp.turn <= share) : [];
                geometry.setDrawRange(0, on.length ? on[on.length - 1].end : 0);
            });
        },
    };
};

/**
 * What the machines of a room drive.
 *
 * @param {Object} THREE three.js.
 * @param {Object} [options] {reduced() → whether the visitor wants less motion: the lamps come on, nothing turns}
 * @returns {Object} {step(id, drives, state, dt, objectOf), forget()}
 */
export const createDrives = (THREE, options = {}) => {
    const reduced = typeof options.reduced === 'function' ? options.reduced : () => false;
    const machines = new Map();

    /**
     * What a drive turns, in the object drawn now.
     *
     * @param {Object} kept {grip, lamps, object}: what was found before.
     * @param {Object} drive {object, part, axis, lamps}
     * @param {Object|null} object The object drawn now.
     * @returns {Object|null} kept, or null while there is no such object or part
     */
    const found = (kept, drive, object) => {
        if (!object) {
            return null;
        }
        if (kept.object !== object || !kept.grip) {
            const axis = drive.axis || 'z';
            kept.object = object;
            kept.grip = gripPart(THREE, object, drive.part, axis);
            kept.lamps = null;
            if (kept.grip && drive.lamps) {
                const {model} = object.userData.vrroomModel || {model: object};
                kept.lamps = createLamps(THREE, drive.part ? partOf(model, drive.part) : model, axis);
            }
        }
        return kept.grip ? kept : null;
    };

    return {
        /**
         * Once a frame for each machine that drives something.
         *
         * @param {string} id The machine's id.
         * @param {Object[]} drives [{object, part, axis (z when not said), speed (turns a minute), lamps}]
         * @param {Object} state {share (how far it is turned, 0 to 1), runs (it has caught)}
         * @param {number} dt Seconds since the last frame.
         * @param {Function} objectOf fn(id) → the object's Object3D, or null
         */
        step(id, drives, state, dt, objectOf) {
            const most = Math.max(...drives.map((drive) => Math.abs(Number(drive.speed) || 0)));
            if (!(most > 0)) {
                return;
            }
            const goal = most * 6;
            let m = machines.get(id);
            if (!m) {
                // What ran already when one came runs, and is lit.
                m = {angle: 0, speed: state.runs ? goal : 0, lit: state.runs ? 1 : 0, kept: drives.map(() => ({}))};
                machines.set(id, m);
            }
            const step = Math.min(LONGEST_STEP, Math.max(0, Number(dt) || 0));
            const still = reduced();
            if (state.runs) {
                m.speed += (goal - m.speed) * (1 - Math.exp(-step / PICKUP));
                m.angle = (m.angle + (still ? 0 : m.speed * step)) % (360 * 1000);
                m.lit = still ? 1 : Math.min(1, m.lit + step / LAMPS);
            } else if (step > 0) {
                if (m.lit > 0) {
                    // The room has started again: home the short way.
                    m.lit = 0;
                    m.angle = m.angle % 360 > 180 ? m.angle % 360 - 360 : m.angle % 360;
                }
                const way = still ? 0 : (CREEP * state.share ** 2 - m.angle) * (1 - Math.exp(-step / HEAVY));
                m.angle += way;
                m.speed = Math.min(goal, Math.max(0, way / step));
            }
            drives.forEach((drive, i) => {
                const kept = found(m.kept[i] || (m.kept[i] = {}), drive, objectOf(drive.object));
                if (!kept) {
                    return;
                }
                if (!still) {
                    kept.grip.at(m.angle * (Number(drive.speed) || 0) / most * Math.PI / 180);
                }
                if (kept.lamps) {
                    kept.lamps.set(m.lit);
                }
            });
        },

        /** Another room: nothing is driven any more. */
        forget() {
            machines.clear();
        },
    };
};
