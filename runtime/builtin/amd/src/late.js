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
 * What the page keeps back for some seconds: the actions of a rule that have a delay (graph_validator::DELAYED).
 *
 * Only the page waits. For the grader a rule is done the moment it fires, and one that fires once does not fire again, so
 * nothing is ever lost: when the student leaves the room or the page meanwhile, all of it is done at once (now()), in
 * silence: what is said, played or asked is left out, a move is made, and what was to be shown, hidden, given or taken is.
 *
 * @module     vrroomruntime_builtin/late
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {MAX_DELAY} from 'vrroomruntime_builtin/graph';

/** @var {string[]} The actions that pass: too late for them, nothing is left to do. */
const PASSING = ['say', 'sound', 'play_media', 'open_question'];

/** @var {Object} The actions that change what the student sees or holds: the set each changes, and whether it adds to it. */
const CHANGES = {
    show: {set: 'hidden', adds: false},
    hide: {set: 'hidden', adds: true},
    give: {set: 'items', adds: true},
    take: {set: 'items', adds: false},
};

/**
 * Whether an effect moves the student (one that names a person moves them).
 *
 * @param {Object} effect
 * @returns {boolean}
 */
const isMove = (effect) => effect.do === 'teleport' && !effect.character;

/**
 * What waits in one view of an attempt.
 *
 * @param {Function} due due(effects): these are done now; what they change is no longer kept back.
 * @param {Object} [timers] {set(fn, ms), clear(id)}: the clock, for tests.
 * @returns {Object} {keep(effects, sets, held) → the effects to do at once, begin(), waits(effect),
 *     before(set, ids) → ids as they were,
 *     places(places) → where moved people stand as they were, move() → where a waiting move leads or null, now(), forget()}
 */
export const createLate = (due, timers = {set: (fn, ms) => window.setTimeout(fn, ms), clear: (id) => window.clearTimeout(id)}) => {
    // In the order they came: {effect, timer, was (whether the id was in its set before)}.
    let waiting = [];
    const done = (entry) => {
        waiting = waiting.filter((other) => other !== entry);
        due([entry.effect]);
    };
    const run = (entry) => timers.set(() => done(entry), Math.min(MAX_DELAY, entry.effect.delay) * 1000);
    // Something done at once to what a change waits for: until then it stays as this leaves it.
    const atOnce = (effect, seen) => {
        const change = CHANGES[effect.do];
        if (effect.do === 'teleport' && effect.character) {
            seen.people[effect.character] = effect.target;
            waiting.filter((other) => other.effect.do === 'teleport' && other.effect.character === effect.character)
                .forEach((other) => {
                    other.was = effect.target;
                });
        } else if (change) {
            seen[change.set][change.adds ? 'add' : 'delete'](effect.target);
            waiting.filter((other) => CHANGES[other.effect.do] && CHANGES[other.effect.do].set === change.set
                && other.effect.target === effect.target).forEach((other) => {
                    other.was = change.adds;
                });
        }
    };
    return {
        /**
         * Keep back the effects that have a delay.
         *
         * @param {Object[]} effects New effects.
         * @param {Object} sets {hidden: Set, items: string[], people: {person id: place}}: as the student saw them until now.
         * @param {boolean} [held] Their seconds do not run yet: begin() sets them going.
         * @returns {Object[]} The others.
         */
        keep(effects, sets, held = false) {
            // As the student sees them once the effects before this one are done.
            const seen = {hidden: new Set(sets.hidden), items: new Set(sets.items), people: Object.assign({}, sets.people)};
            return effects.filter((effect) => {
                const change = CHANGES[effect.do];
                if (!(effect.delay > 0)) {
                    atOnce(effect, seen);
                    return true;
                }
                const entry = {effect: effect};
                if (effect.do === 'teleport' && effect.character) {
                    const earlier = waiting.filter((other) => other.effect.character === effect.character).pop();
                    entry.was = earlier ? earlier.effect.target : seen.people[effect.character];
                } else if (change) {
                    const earlier = waiting.filter((other) => CHANGES[other.effect.do]
                        && CHANGES[other.effect.do].set === change.set && other.effect.target === effect.target).pop();
                    entry.was = earlier ? CHANGES[earlier.effect.do].adds : seen[change.set].has(effect.target);
                }
                entry.timer = held ? null : run(entry);
                waiting.push(entry);
                return false;
            });
        },

        /** The room is seen: the seconds of what was held begin. */
        begin() {
            waiting.filter((entry) => entry.timer === null).forEach((entry) => {
                entry.timer = run(entry);
            });
        },

        /**
         * Whether an effect still waits (the evaluator makes its effects anew each time: the same words are the same one).
         *
         * @param {Object} effect
         * @returns {boolean}
         */
        waits(effect) {
            return waiting.length > 0 && waiting.some((entry) => JSON.stringify(entry.effect) === JSON.stringify(effect));
        },

        /**
         * A set of ids as the student still sees it: without the changes that wait.
         *
         * @param {string} set 'hidden' or 'items'.
         * @param {Iterable<string>} ids As the state has it.
         * @returns {string[]}
         */
        before(set, ids) {
            const seen = new Set(ids);
            waiting.slice().reverse().forEach(({effect, was}) => {
                if (CHANGES[effect.do] && CHANGES[effect.do].set === set) {
                    if (was) {
                        seen.add(effect.target);
                    } else {
                        seen.delete(effect.target);
                    }
                }
            });
            return Array.from(seen);
        },

        /**
         * Where the people a rule moved stand, as the student still sees them: without the moves that wait.
         *
         * @param {Object} places Person id → place, as the state has it.
         * @returns {Object}
         */
        places(places) {
            const seen = Object.assign({}, places);
            const moves = waiting.filter(({effect}) => effect.do === 'teleport' && effect.character);
            moves.reverse().forEach(({effect, was}) => {
                if (was === undefined) {
                    delete seen[effect.character];
                } else {
                    seen[effect.character] = was;
                }
            });
            return seen;
        },

        /** @returns {string|null} The start point a waiting move of the student leads to (the last one's). */
        move() {
            const last = waiting.filter((entry) => isMove(entry.effect)).pop();
            return last ? last.effect.target : null;
        },

        /** Everything that waits is done now, in silence; of several moves the last. */
        now() {
            if (!waiting.length) {
                return;
            }
            const all = waiting;
            waiting = [];
            all.forEach((entry) => timers.clear(entry.timer));
            const moves = all.filter((entry) => isMove(entry.effect));
            due(all.filter((entry) => !PASSING.includes(entry.effect.do) && !isMove(entry.effect)).concat(moves.slice(-1))
                .map((entry) => entry.effect));
        },

        /** Nothing waits any more, and nothing is done (the room starts again). */
        forget() {
            waiting.forEach((entry) => timers.clear(entry.timer));
            waiting = [];
        },
    };
};
