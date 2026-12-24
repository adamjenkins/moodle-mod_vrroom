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
 * Phenomena one can stop, slow down and open (simulation module with variants, one a phenomenon).
 *
 * Each has two files, loaded when an exhibit needs them: <name>/model.js, which has all the numbers and no 3D, and
 * <name>/scene.js, which draws what the model says. The one accumulator is the turn: how many cycles have gone by (a cycle is
 * one round of what repeats, or one run of what happens once). What one sees follows from the turn and the settings alone, so
 * everybody sees the same, and the list view reads the same numbers without the 3D room.
 *
 * @module     vrroomsim_phenomena/sim
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {createKit} from 'vrroomsim_phenomena/kit';
import {createRest} from 'vrroomsim_phenomena/rest';

/** @var {number} The turn. */
export const ACCUMULATORS = 1;

/** @var {RegExp} A phenomenon's name (registry.php NAME_PATTERN): it is part of a file's address. */
const NAME = /^[a-z][a-z0-9]{0,29}$/;

/** @var {number} How near to a moment counts as at it (cycles): the record rounds the turn to a millionth. */
const AT = 2e-6;

/** @var {number} How long one that wakes takes to catch up with the moment it is (ms). */
const CATCH = 800;

/** @var {number} A cycle longer than this (s of the exhibit's clock) is caught up with the shorter way, back or forth. */
const LONG = 8;

/**
 * How far behind the moment a phenomenon is that wakes: the same place of the cycle it stood at, less than a cycle ago.
 *
 * @param {number} turn The turn now.
 * @param {number} stood The turn it stood at.
 * @param {number} rate Cycles a second.
 * @returns {number} Cycles; below 0: ahead
 */
export const behind = (turn, stood, rate) => {
    const lag = ((turn - stood) % 1 + 1) % 1;
    return lag > 0.5 && 1 / rate > LONG ? lag - 1 : lag;
};

/** @var {number} How far a turn rounded for sending can lie from its moment (turns). */
const ROUNDED = 1e-6;

/** @var {Object} How long after a moment its title is still true: so many seconds on the screen, at most such a share. */
const TITLED = {seconds: 1, share: 0.02};

/** @var {number} So much after a moment (turns) it is shown: what begins there has begun. */
const HAIR = 1e-9;

/**
 * A seed from an id: a phenomenon needs none.
 *
 * @returns {number}
 */
export const hashSeed = () => 0;

/**
 * The turn of a list of accumulators.
 *
 * @param {number[]} acc
 * @returns {number} Never below 0
 */
const turnOf = (acc) => Math.max(0, Number(acc && acc[0]) || 0);

/**
 * A list of values by the parameters' names.
 *
 * @param {Object} model The phenomenon's model.
 * @param {number[]} values (what follows the model's own is the viewer's: whether the parts' names show)
 * @returns {Object}
 */
export const named = (model, values) => Object.fromEntries(
    model.PARAMS.map((p, i) => [p.id, Number.isFinite(values[i]) ? values[i] : p.start]));

/**
 * A turn as the model gets it. What stands at a named moment has had its turn rounded on the way (exhibit.js: six decimals), so it
 * may lie just before what happens there: it is set to the moment, and a hair after.
 *
 * @param {Object} model The phenomenon's model.
 * @param {number} turn
 * @param {Object} v The values by name.
 * @returns {number}
 */
export const settle = (model, turn, v) => {
    const all = typeof model.moments === 'function' ? Object.values(model.moments(v)) : [];
    const at = all.map((share) => Math.round(turn - share) + share).find((there) => Math.abs(there - turn) <= ROUNDED);
    return at === undefined ? turn : at + HAIR;
};

/**
 * What the readouts show at a turn: the model's own, and how much slower or faster than in truth it is shown.
 *
 * @param {Object} model The phenomenon's model.
 * @param {number} turn
 * @param {Object} v The values by name.
 * @param {number} [speed] The exhibit's own speed (its slider).
 * @returns {Object}
 */
export const read = (model, turn, v, speed = 1) => {
    const out = Object.assign({}, model.measure(model.state(settle(model, turn, v), v), v));
    if (typeof model.real === 'function') {
        // How many seconds of the truth pass in one second here; to two figures.
        const pace = model.real(v) * model.rate(v) * Math.abs(speed || 1);
        const figures = (x) => Number(x.toPrecision(2));
        out.faster = figures(pace);
        out.slower = figures(1 / pace);
    }
    return out;
};

/**
 * The values that count, of those a hand, a slider or a field wants.
 *
 * @param {Object} model The phenomenon's model.
 * @param {number[]} values
 * @param {number[]} before
 * @param {Object} [how] {byhand, letgo, locked}
 * @returns {number[]}
 */
const limited = (model, values, before, how) => {
    if (typeof model.limit !== 'function') {
        return values;
    }
    const kept = model.limit(named(model, values), named(model, before), how);
    return values.map((value, i) => {
        const p = model.PARAMS[i];
        return p ? Math.min(p.max, Math.max(p.min, kept[p.id])) : value;
    });
};

/**
 * How far an exhibit's own parts can be in front of its names (m).
 *
 * @param {Object} box {size}
 * @returns {number}
 */
const reachOf = (box) => Math.hypot(box.size[0], box.size[2]) / 2;

/**
 * How high the title is: over the exhibit and over all its parts' names.
 *
 * @param {Object} box {size}
 * @param {Object} tags {part: {at}}
 * @returns {number}
 */
export const signAt = (box, tags) => Math.max(box.size[1], ...Object.values(tags).map((t) => t.at[1])) + 0.2;

/**
 * One phenomenon's module (the simulation contract, for the one the exhibit names): its functions wait for its model.
 *
 * @param {string} variant The phenomenon's name.
 * @returns {Object}
 */
export const bind = (variant) => {
    let model = null;
    const load = (file) => new Promise((resolve, reject) => {
        if (typeof variant !== 'string' || !NAME.test(variant)) {
            reject(new Error(`no phenomenon ${variant}`));
            return;
        }
        window.require([`vrroomsim_phenomena/${variant}/${file}`], resolve, reject);
    });
    const modelled = () => load('model').then((made) => {
        model = made;
        return made;
    });
    const moments = (values) => (model && typeof model.moments === 'function' ? model.moments(named(model, values)) : {});

    return {
        ACCUMULATORS: ACCUMULATORS,
        hashSeed: hashSeed,

        /**
         * The turn, carried on.
         *
         * @param {number[]} acc
         * @param {number[]} values
         * @param {number} dt Seconds of the exhibit's clock.
         * @returns {number[]}
         */
        accumulate: (acc, values, dt) => [model ? Math.max(0, turnOf(acc) + dt * model.rate(named(model, values))) : turnOf(acc)],

        /**
         * The turn to go on from when a value changes.
         *
         * @param {number[]} acc
         * @param {number[]} before
         * @param {number[]} next
         * @returns {number[]}
         */
        rebase: (acc, before, next) => [model && typeof model.rebase === 'function'
            ? Math.max(0, model.rebase(turnOf(acc), named(model, before), named(model, next))) : turnOf(acc)],

        /**
         * The named moments: where in the cycle each is.
         *
         * @param {number[]} values
         * @returns {Object} {id: 0 up to 1}
         */
        moments: moments,

        /**
         * The settings that count as it is set now (the model's offers()): the others are not offered.
         *
         * @param {number[]} values
         * @returns {string[]|null} Their ids; null for all
         */
        offers: (values) => (model && typeof model.offers === 'function' ? model.offers(named(model, values)) : null),

        /**
         * The readouts that count as it is set now, and at this moment: the model's shows(), or all; never one without a value.
         *
         * @param {number[]} values
         * @param {number[]} [acc]
         * @returns {string[]|null} The outputs' ids; null for all
         */
        shows: (values, acc) => {
            if (!model) {
                return null;
            }
            const v = named(model, values);
            const out = read(model, turnOf(acc), v);
            const some = typeof model.shows === 'function' ? model.shows(v, settle(model, turnOf(acc), v)) : Object.keys(out);
            return some.filter((id) => out[id] !== null);
        },

        /**
         * The accumulators at a named moment, in the cycle that runs now.
         *
         * @param {string} id
         * @param {number[]} acc
         * @param {number[]} values
         * @returns {number[]|null} null for no such moment
         */
        at: (id, acc, values) => {
            const all = moments(values);
            return Object.prototype.hasOwnProperty.call(all, id) ? [Math.floor(turnOf(acc) + AT) + all[id]] : null;
        },

        /**
         * The moment it is at these accumulators: one that is a point in time only at it and just after; one that begins a stage
         * until the next one of either kind.
         *
         * @param {number[]} acc
         * @param {number[]} values
         * @param {Object} [how]
         * @param {number} [how.speed] The exhibit's.
         * @param {string[]} [how.stages] The moments that begin a stage.
         * @returns {string} '' for none
         */
        now: (acc, values, {speed = 1, stages = []} = {}) => {
            const share = (turnOf(acc) + AT) % 1;
            const all = Object.entries(moments(values)).sort((a, b) => a[1] - b[1]);
            const own = all.filter(([, at]) => at <= share).pop();
            // (Before the first one of a round, the last one may just have been; its stage ended with its round.)
            const before = own || all[all.length - 1];
            if (!before) {
                return '';
            }
            const v = named(model, values);
            const since = (share - before[1] + 1) % 1;
            // (A model may know that what a title says is over sooner.)
            const lasts = typeof model.lasts === 'function' ? model.lasts(v)[before[0]] : undefined;
            const point = own && stages.includes(before[0]) ? 1
                : Math.min(TITLED.share, TITLED.seconds * Math.abs(speed) * model.rate(v));
            const most = Math.min(point, lasts ?? 1);
            return since <= AT + most ? before[0] : '';
        },

        /**
         * The phenomenon without the 3D room (the list view works it by its settings and its moments).
         *
         * @returns {Object} {outputs(acc, values), limit(values, before, how), ready}
         */
        reader: () => ({
            outputs: (acc, values) => (model ? read(model, turnOf(acc), named(model, values)) : {}),
            limit: (values, before, how) => (model ? limited(model, values, before, how) : values),
            ready: modelled(),
        }),

        /**
         * Draw it in an exhibit, once its files have come.
         *
         * @param {Object} THREE three.js namespace.
         * @param {Object} options {parent (the exhibit's frame), titles ({part: its name}), minor (parts named only among all),
         *     words ({id: text}), title, box, ready(nodes) (it stands:
         *     its parts' objects by their ids)}
         * @returns {Object} {handles, draw(acc, values, how), outputs(acc, values, speed), limit(values, before, how), dispose()}
         */
        create: (THREE, options) => {
            const kit = createKit(THREE);
            // Drawn in a group of its own, which is hidden while the phenomenon rests.
            const stage = new THREE.Group();
            options.parent.add(stage);
            const rest = createRest(THREE, options.parent, stage);
            let scene = null;
            let tags = null;
            let sign = null;
            let gone = false;
            // The turn shown last, what the exhibit was like then, and how far behind a waking one began, and when.
            let shown = null;
            let mark = null;
            let lag = 0;
            let woke = 0;
            let stands = false;
            const clear = (made) => {
                rest.dispose();
                options.parent.remove(stage);
                if (sign) {
                    options.parent.remove(sign);
                    sign.material.map.dispose();
                    sign.material.dispose();
                }
                if (made) {
                    made.dispose();
                }
                if (tags) {
                    tags.dispose();
                }
                kit.dispose();
            };
            Promise.all([modelled(), load('scene')])
                .then(([, file]) => file.create(THREE, {parent: stage, kit: kit, words: options.words || {}}))
                .then((made) => {
                    if (gone) {
                        clear(made);
                        return null;
                    }
                    scene = made;
                    tags = kit.tags(stage, made.nodes || {}, made.tags || {}, options.titles || {},
                        {before: reachOf(options.box), minor: options.minor || []});
                    sign = options.title ? kit.plate(options.title, reachOf(options.box)) : null;
                    if (sign) {
                        sign.position.set(0, signAt(options.box, made.tags || {}), 0);
                        options.parent.add(sign);
                    }
                    if (typeof options.ready === 'function') {
                        options.ready(made.nodes || {});
                    }
                    return null;
                }).catch((e) => Log.debug(e));
            return {
                get handles() {
                    return scene && scene.handles ? scene.handles : [];
                },
                draw(acc, values, how = {}) {
                    if (!scene) {
                        return;
                    }
                    const v = named(model, values);
                    // The viewer's own setting follows the model's: no names, the main ones, or (2) all.
                    const wanted = values[model.PARAMS.length];
                    const names = wanted !== 0;
                    if (sign) {
                        sign.visible = names;
                        kit.legible(sign, how.eye);
                    }
                    if (how.far && shown !== null && mark === how.mark) {
                        // Nobody is near, and nothing was changed: it stands as it is, and soon costs little.
                        tags.show(false);
                        stands = true;
                        rest.step();
                        return;
                    }
                    if (stands && mark === how.mark && !how.still) {
                        lag = behind(turnOf(acc), shown, model.rate(v));
                        woke = performance.now();
                    }
                    stands = false;
                    rest.wake();
                    const share = Math.min(1, (performance.now() - woke) / CATCH);
                    lag = share < 1 && mark === how.mark ? lag : 0;
                    shown = Math.max(0, turnOf(acc) - lag * (1 - share) * (1 - share));
                    mark = how.mark;
                    scene.draw(model.state(settle(model, shown, v), v), v,
                        {still: !!how.still, hand: how.hand || {held: null, over: null, drag: 0}});
                    tags.show(names && !how.far, {all: wanted === 2, eye: how.eye, chosen: how.chosen});
                },
                outputs: (acc, values, speed) => (model ? read(model, turnOf(acc), named(model, values), speed) : {}),
                limit: (values, before, how) => (model ? limited(model, values, before, how) : values),
                dispose() {
                    gone = true;
                    if (scene) {
                        clear(scene);
                    } else {
                        options.parent.remove(stage);
                    }
                },
            };
        },
    };
};
