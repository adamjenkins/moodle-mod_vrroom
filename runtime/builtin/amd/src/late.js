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
 * What the page keeps back: the actions of a rule that have a delay, some seconds, or that wait until somebody has walked where
 * the rule sent them, or has said what it gave them to say (after; graph_validator::DELAYED).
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

/** @var {number} The longest something waits for the end of somebody's walk (after), in seconds. */
export const MAX_WALK_WAIT = 20;

/** @var {string[]} The actions that pass: too late for them, nothing is left to do. */
const PASSING = ['say', 'sound', 'play_media', 'open_question', 'show_item'];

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
 *     saying() → whether something is still to be said, before(set, ids) → ids as they were,
 *     places(places) → where moved people stand as they were, move() → where a waiting move leads or null, leave(there), now(),
 *     forget(),
 *     walks(fn): a view that shows people walking says so, holds(fn): and whether its room is not seen yet,
 *     arrived(): some of them may have come to the end}
 */
export const createLate = (due, timers = {set: (fn, ms) => window.setTimeout(fn, ms), clear: (id) => window.clearTimeout(id)}) => {
    // In the order they came: {effect, timer, was (whether the id was in its set before)}.
    let waiting = [];
    // Whether somebody walks now, in a view that shows it; without one nobody does, and nothing waits for a walk.
    let walking = null;
    // Whether the room is not seen yet: nobody walks unseen.
    let holding = null;
    // The seconds an effect waits.
    const seconds = (effect) => (effect.after && walking ? MAX_WALK_WAIT : Math.min(MAX_DELAY, effect.delay || 0));
    // Whom an effect sends on a walk; and whom it gives something to do: a walk, or a line to say.
    const walker = (effect) => (effect.walk && effect.character) || (effect.by && effect.target) || '';
    const sends = (effect) => walker(effect) || (effect.do === 'say' && effect.target) || '';
    const run = (entry) => timers.set(() => done(entry), seconds(entry.effect) * 1000);
    const done = (entry) => {
        // With all that came with it and waits for the same: somebody who goes on as another part is gone and there at once.
        // An action waits for the last walk before it in its rule, so what follows another walk of that person waits for that.
        let on = true;
        const batch = waiting.slice(waiting.indexOf(entry)).filter((other) => {
            const {delay, after} = entry.effect;
            const same = on && other.came === entry.came && other.effect.delay === delay && other.effect.after === after;
            on = on && !(after && sends(other.effect) === after);
            return same;
        });
        batch.forEach((other) => timers.clear(other.timer));
        waiting = waiting.filter((other) => !batch.includes(other));
        due(batch.map((other) => other.effect));
        // A walk that begins only now: what waits for its end has its time from here.
        const sent = batch.map((other) => sends(other.effect));
        waiting.filter(({timer, effect}) => timer !== null && effect.after && sent.includes(effect.after)).forEach((other) => {
            timers.clear(other.timer);
            other.timer = run(other);
        });
    };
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
                // Who comes or goes on foot does so before the visitor's eyes, and what follows it follows it there.
                const unseen = (held || (!!holding && holding())) && !!(walker(effect) || effect.after);
                if (!(effect.delay > 0) && !unseen && !(effect.after && walking)) {
                    atOnce(effect, seen);
                    return true;
                }
                const entry = {effect: effect, came: effects};
                if (effect.do === 'teleport' && effect.character) {
                    const earlier = waiting.filter((other) => other.effect.character === effect.character).pop();
                    entry.was = earlier ? earlier.effect.target : seen.people[effect.character];
                } else if (change) {
                    const earlier = waiting.filter((other) => CHANGES[other.effect.do]
                        && CHANGES[other.effect.do].set === change.set && other.effect.target === effect.target).pop();
                    entry.was = earlier ? CHANGES[earlier.effect.do].adds : seen[change.set].has(effect.target);
                }
                entry.timer = held || unseen ? null : run(entry);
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

        /** @returns {boolean} Whether something is still to be said. */
        saying: () => waiting.some(({effect}) => effect.do === 'say'),

        /**
         * The line that is said next, once somebody has finished the one before it.
         *
         * @returns {Object|null} Its effect, the same one as long as it waits.
         */
        nextLine() {
            const next = waiting.find(({effect}) => effect.do === 'say' && effect.after);
            return next ? next.effect : null;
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

        /**
         * The student goes to another room: what waits is done now. A move among it is the way to go, since its rule may
         * fire only once.
         *
         * @param {boolean} there Whether that room is there; if not they stay, and everything goes on waiting.
         * @returns {boolean} Whether a move that waited took them elsewhere.
         */
        leave(there) {
            const moves = there && this.move() !== null;
            if (there) {
                this.now();
            }
            return moves;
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

        /**
         * @param {Function|null} fn fn(person id) → whether they are on a walk now, or still say a line; null:
         *     this view shows neither.
         */
        walks(fn) {
            walking = fn;
            if (!fn) {
                waiting.filter(({effect, timer}) => timer !== null && effect.after).forEach((entry) => {
                    if (waiting.includes(entry)) {
                        done(entry);
                    }
                });
            }
        },

        /** @param {Function|null} fn fn() → whether the room is not seen yet: walks wait for it, until begin(). */
        holds(fn) {
            holding = fn;
        },

        /** Do what has waited for a walk that is over now, or that never began. */
        arrived() {
            const over = ({effect, timer}, i) => timer !== null && effect.after && walking && !walking(effect.after)
                && !waiting.slice(0, i).some((other) => sends(other.effect) === effect.after);
            waiting.filter(over).forEach((entry) => {
                // One of them may have sent somebody off, or taken back another.
                if (waiting.includes(entry) && !walking(entry.effect.after)) {
                    timers.clear(entry.timer);
                    done(entry);
                }
            });
        },

        /** Nothing waits any more, and nothing is done (the room starts again). */
        forget() {
            waiting.forEach((entry) => timers.clear(entry.timer));
            waiting = [];
        },
    };
};
