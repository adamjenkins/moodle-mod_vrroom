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
 * Machines for numbers: fractions, ratios, decimals and gears one turns by hand (simulation module with variants, one a machine).
 *
 * Each machine is a file of its own (machines/<variant>.js: PARAMS, OUTPUTS, measure(), limit(), rests(), create()), loaded when
 * an exhibit needs it. A machine keeps no state: what one sees follows from the parameters alone, so everybody sees the same.
 *
 * @module     vrroomsim_numbers/sim
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {createKit} from 'vrroomsim_numbers/kit';

/** @var {number} Nothing runs on by itself here. */
export const ACCUMULATORS = 0;

/** @var {string[]} The machines (classes/sim.php VARIANTS). */
export const VARIANTS = ['pizza', 'juice', 'coins', 'ribbons', 'engine', 'crank'];

/**
 * A seed from an id: these machines need none.
 *
 * @returns {number}
 */
export const hashSeed = () => 0;

/**
 * No accumulators, nothing to carry on.
 *
 * @returns {number[]}
 */
export const accumulate = () => [];

/**
 * A list of values by the parameters' names.
 *
 * @param {Object} machine The machine's module.
 * @param {number[]} values
 * @returns {Object}
 */
const named = (machine, values) => Object.fromEntries(
    machine.PARAMS.map((p, i) => [p.id, values[i] === undefined ? p.start : values[i]]));

/**
 * The values that count, of those a hand, a slider or a field wants.
 *
 * @param {Object} machine The machine's module.
 * @param {number[]} values
 * @param {number[]} before
 * @param {Object} [how] {byhand, letgo, locked}: who wants it (exhibit.js changeSim())
 * @returns {number[]}
 */
const limited = (machine, values, before, how) => {
    if (typeof machine.limit !== 'function') {
        return values;
    }
    const kept = machine.limit(named(machine, values), named(machine, before), how);
    return machine.PARAMS.map((p) => Math.min(p.max, Math.max(p.min, kept[p.id])));
};

/**
 * A machine without the 3D room (the simulation contract's optional reader(): the list view works it by its settings).
 *
 * @param {Object} [options] {variant (which machine)}
 * @returns {Object} {outputs(acc, values), limit(values, before), rests(values) (by the parameters' order: numbers, or null for one
 *     that rests at its steps), ready (a Promise: the machine's file has come)}
 */
export const reader = (options = {}) => {
    let machine = null;
    const ready = new Promise((resolve, reject) => {
        if (!VARIANTS.includes(options.variant)) {
            reject(new Error(`no machine ${options.variant}`));
            return;
        }
        window.require([`vrroomsim_numbers/machines/${options.variant}`], (made) => {
            machine = made;
            resolve();
        }, reject);
    });
    return {
        outputs: (acc, values) => (machine ? machine.measure(named(machine, values)) : {}),
        limit: (values, before, how) => (machine ? limited(machine, values, before, how) : values),
        rests: (values) => {
            const own = machine && typeof machine.rests === 'function' ? machine.rests(named(machine, values)) : {};
            return machine ? machine.PARAMS.map((p) => own[p.id] || null) : [];
        },
        ready: ready,
    };
};

/**
 * A machine at work: its module's functions, which speak of parameters by name, behind the engine's lists of values.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} machine The machine's module.
 * @param {Object} parent Where it stands.
 * @returns {Object} {handles, draw(acc, values, how), outputs(acc, values), limit(values, before), dispose()}
 */
export const run = (THREE, machine, parent) => {
    const kit = createKit(THREE);
    const made = machine.create(THREE, {parent: parent, kit: kit});
    // Many copies in one piece: its own sphere would be reckoned once, and the copies move. One round the whole machine (it
    // reaches less than 2 m from there) is always right, so the piece need not be drawn behind one's back.
    parent.traverse((o) => {
        if (o.isInstancedMesh) {
            o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 3);
            o.frustumCulled = true;
        }
    });
    let last = null;
    return {
        handles: made.handles || [],

        /**
         * Show these values.
         *
         * @param {number[]} acc None.
         * @param {number[]} values
         * @param {Object} [how] {still (no motion wanted), hand: {held, over, drag}}
         */
        draw(acc, values, how = {}) {
            const now = performance.now();
            const seconds = last === null ? 0 : Math.min(0.1, (now - last) / 1000);
            const first = last === null;
            last = now;
            made.draw(named(machine, values), seconds, !!how.still || first, how.hand || {held: null, over: null, drag: 0});
        },

        outputs: (acc, values) => machine.measure(named(machine, values)),

        /**
         * The values that count, of those a hand or a slider wants.
         *
         * @param {number[]} values
         * @param {number[]} before
         * @param {Object} [how] {byhand, letgo, locked}
         * @returns {number[]}
         */
        limit: (values, before, how) => limited(machine, values, before, how),

        /** Release it. */
        dispose() {
            made.dispose();
            kit.dispose();
        },
    };
};

/**
 * Draw a machine in an exhibit, once its file has come.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {parent (the exhibit's frame), variant (which machine), ready() (it stands)}
 * @returns {Object} As run(), empty until then
 */
export const create = (THREE, options) => {
    let works = null;
    let gone = false;
    if (VARIANTS.includes(options.variant)) {
        window.require([`vrroomsim_numbers/machines/${options.variant}`], (machine) => {
            if (gone) {
                return;
            }
            works = run(THREE, machine, options.parent);
            if (typeof options.ready === 'function') {
                options.ready();
            }
        }, (e) => Log.debug(e));
    }
    return {
        get handles() {
            return works ? works.handles : [];
        },
        draw: (acc, values, how) => (works ? works.draw(acc, values, how) : null),
        outputs: (acc, values) => (works ? works.outputs(acc, values) : {}),
        limit: (values, before, how) => (works ? works.limit(values, before, how) : values),
        dispose() {
            gone = true;
            if (works) {
                works.dispose();
            }
        },
    };
};
