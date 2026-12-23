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
 * The crank: a big red one on a stand, that sets something else in the room going (the exhibit's drives,
 * vrroomruntime_builtin/drives). Nothing to find out here: three turns and it catches.
 *
 * It goes with the hand all the way, so that the hand stays on it; how heavy it is shows in what it drives. A small wheel on top
 * says without words what it is for, and a bulb lights for each whole turn. Once it has caught, it is thrown out and spins down
 * by itself. While its goal's task is locked it gives a little, and springs back when it is let go.
 *
 * The frame: the origin is on the ground under the stand's middle, x to the right, y up, z towards the visitor (metres).
 *
 * @module     vrroomsim_numbers/machines/crank
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Turns of the hand until it catches. */
export const TURNS = 3;

/** @var {number} How far a locked one gives (turns): enough to feel that it is held, not broken. */
export const GIVE = 0.06;

/** The parameter: turns of the hand. */
export const PARAMS = [{id: 'turns', min: 0, max: TURNS, step: 0.05, start: 0}];

/** What it measures. */
export const OUTPUTS = ['turns'];

const TAU = Math.PI * 2;

/** The crank's axle: its height, and how far its arm reaches (m). */
const AXLE = 1.02;
const ARM = 0.3;

/** The small wheel on top: its height, size, and how many cabins it has. */
const SIGN = {y: 1.66, r: 0.2, cabins: 8};

/** The cabins' colours (never red: red is what a hand takes). */
const CABINS = [0xf2c230, 0x4a7fd6, 0x7fb53c, 0xb65fc4];

/** How many turns it still makes once it is thrown out, and how fast that dies away (a second). */
const FREE = 2;
const FADE = 1.1;

/** How fast it goes where it belongs when no hand is on it (a second). */
const SPRING = 9;

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * What it measures.
 *
 * @param {Object} v {turns}
 * @returns {Object} {turns}, exact to a hundredth
 */
export const measure = (v) => ({turns: Math.round(clamp(Number(v.turns) || 0, 0, TURNS) * 100) / 100});

/**
 * What may not be: a locked one turned round, and one that has caught turned back.
 *
 * @param {Object} v The values a hand, a slider or a goal wants.
 * @param {Object} [before] The values before.
 * @param {Object} [how] {byhand (somebody turns it: no goal sets it), locked, letgo}
 * @returns {Object} The values that count.
 */
export const limit = (v, before, how = {}) => {
    const turns = clamp(Number(v.turns) || 0, 0, TURNS);
    if (how.locked) {
        return {...v, turns: how.letgo ? 0 : Math.min(GIVE, turns)};
    }
    return {...v, turns: how.byhand && before && before.turns >= TURNS ? TURNS : turns};
};

/**
 * The crank.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} place Where, and with what.
 * @param {Object} place.parent The exhibit's frame.
 * @param {Object} place.kit The toolbox all machines share.
 * @returns {Object} {handles, draw(v, seconds, still, hand), dispose()}
 */
export const create = (THREE, {parent, kit}) => {
    const top = new THREE.Group();
    top.name = 'numbers-crank';
    parent.add(top);
    const green = kit.paint(0x3f8f5c);
    const dark = kit.paint(0x6d4427);
    const add = (made, x, y, z, into = top) => {
        made.position.set(x, y, z);
        into.add(made);
        return made;
    };
    const lying = (made) => {
        made.rotation.x = Math.PI / 2;
        return made;
    };

    // The stand: a foot, two slanting legs at the front and the back, and the housing with the axle.
    add(kit.box(1.0, 0.1, 0.7, dark), 0, 0.05, 0);
    add(kit.box(0.9, 0.05, 0.6, kit.wood()), 0, 0.125, 0);
    [-0.16, 0.12].forEach((z) => [-1, 1].forEach((side) => {
        const leg = add(kit.box(0.09, 0.98, 0.07, green), side * 0.2, 0.6, z);
        leg.rotation.z = side * 0.3;
    }));
    add(lying(kit.cylinder(0.16, 0.42, green)), 0, AXLE, -0.03);
    add(lying(kit.cylinder(0.12, 0.03, kit.brass())), 0, AXLE, 0.19);

    // A bulb for each whole turn, on a bow under the axle: the arm rests upright, clear of them.
    add(kit.box(0.34, 0.1, 0.04, green), 0, AXLE - 0.21, 0.13);
    const lit = kit.paint(0xffd75a, {glow: 1});
    const unlit = kit.paint(0xb9ab8c);
    const bulbs = Array.from({length: TURNS}, (_, i) => {
        const a = (i - (TURNS - 1) / 2) * 0.5;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), unlit);
        return add(bulb, 0.23 * Math.sin(a), AXLE - 0.23 * Math.cos(a), 0.16);
    });

    // The small wheel on its post, behind the crank and above it.
    add(kit.box(0.06, 0.62, 0.05, green), 0, SIGN.y - 0.31, -0.2);
    const wheel = add(new THREE.Group(), 0, SIGN.y, -0.14);
    wheel.add(new THREE.Mesh(new THREE.TorusGeometry(SIGN.r, 0.014, 8, 40), kit.cream()));
    wheel.add(lying(kit.cylinder(0.035, 0.06, kit.brass())));
    for (let i = 0; i < SIGN.cabins / 2; i++) {
        const spoke = kit.box(0.016, SIGN.r * 2, 0.016, kit.cream());
        spoke.rotation.z = i * TAU / SIGN.cabins;
        wheel.add(spoke);
    }
    for (let i = 0; i < SIGN.cabins; i++) {
        const a = i * TAU / SIGN.cabins;
        const cabin = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 10), kit.paint(CABINS[i % CABINS.length]));
        add(cabin, SIGN.r * Math.sin(a), SIGN.r * Math.cos(a), 0.012, wheel);
    }

    const crank = add(kit.grip('crank', {radius: ARM, hub: 0.06, arm: 0.06, width: 0.19}), 0, AXLE, 0.22);

    // Turns the crank shows, and those it still has to spin once it has caught.
    let shown = null;
    let free = 0;
    let caught = false;
    return {
        handles: [{param: 'turns', object: crank, kind: 'turn', axis: [0, 0, 1], from: 0, to: -TAU * TURNS,
            clicks: (v) => Math.floor(v.turns * 8 + 1e-6)}],

        /**
         * Show these values.
         *
         * @param {Object} v {turns}
         * @param {number} seconds Since it was drawn last.
         * @param {boolean} still No motion wanted.
         * @param {Object} hand {held}
         */
        draw(v, seconds, still, hand) {
            const {turns} = measure(v);
            const now = turns >= TURNS;
            if (now && !caught && !still) {
                free = FREE;
            }
            if (still || !now) {
                free = 0;
            }
            caught = now;
            free = free < 0.002 ? 0 : free * Math.exp(-FADE * seconds);
            const held = hand.held === crank;
            const near = 1 - Math.exp(-SPRING * seconds);
            shown = still || held || shown === null || now ? v.turns : shown + (v.turns - shown) * near;
            crank.rotation.z = -TAU * (shown + (free ? FREE - free : 0));
            // (As the wheel it stands for: little at first, more with each turn.)
            wheel.rotation.z = -TAU * (shown * shown / 12 + (free ? FREE - free : 0) / 4);
            bulbs.forEach((bulb, i) => {
                bulb.material = turns >= i + 1 ? lit : unlit;
            });
        },

        /** Release it. */
        dispose() {
            parent.remove(top);
            kit.free(top);
        },
    };
};
