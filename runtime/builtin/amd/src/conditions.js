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
 * Conditions and the room clock in the built-in viewer (dev-docs mavr DESIGN-airport-round §1, §2).
 *
 * A condition is one of {ending}, {object}, {objective}, {activity}, {cleared} (house-rule until only), {rule},
 * {time, is: before|after}, {round, is: from|only}, {shuffle, card, is: drawn|next|here|done}, {shuffle, card, place},
 * {shuffle, is: over}, {not}, {all}, {any}. holds() says whether one holds for some facts:
 * {used (ids interacted with: endings '<charid>-<End>' and things), objectives (completed ids), activities (course
 * module ids), rules (cleared house-rule ids), times (name → seconds into the attempt, or null: never), now (seconds
 * into the attempt), round (which time the room has started, 1 the first)}. Twin of \mod_vrroom\local\scene\conditions (PHP):
 * same results for the same facts (the shared
 * fixture tests/fixtures/conditions/cases.json).
 *
 * The room clock: a scene's clock {times: {name: minutes}, deadlines: [name]} gives each time its second in the
 * attempt, scaled by the student's time pressure (1: as written; 0.5: every time doubled; 0, off: the times not in
 * deadlines at their written minutes, the deadlines never). fillTimes() writes {time:name} in a text as HH:MM (24 h)
 * in the user's time zone, or the "no time limit" words for a time that never comes.
 *
 * Dependency-free so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/conditions
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {RegExp} A time's name (the scene validator's WORD). */
export const TIME_NAME = /^[a-z][a-z0-9_]{0,23}$/;

/** @var {number} Most times on a room's clock. */
export const MAX_TIMES = 8;

/** @var {number} Latest a time may be, in minutes after the start. */
export const MAX_MINUTES = 600;

/** @var {Object} How large a condition may be (conditions.php MAX_DEPTH, MAX_ATOMS, MAX_LIST). */
const MOST = {depth: 4, atoms: 16, list: 8};

/** @var {number} The highest round a condition may ask for (conditions.php MAX_ROUND). */
export const MAX_ROUND = 50;

/** @var {string[]} Which rounds it means: that one and all after it, or that one only (conditions.php ROUND_IS). */
export const ROUND_IS = ['from', 'only'];

/** @var {string[]} What a condition may ask of a card in a random order (conditions.php CARD_IS). */
export const CARD_IS = ['drawn', 'next', 'here', 'done'];

/** @var {number} The last place a condition may ask for (shuffles.js MAX_CARDS). */
const MAX_PLACE = 24;

/** @var {RegExp} The id of a thing, an ending or a task (scene_validator.php ID_PATTERN). */
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/** @var {RegExp} An item's id. */
const ITEM = /^[a-z][a-z0-9_]{0,31}$/;

/** @var {RegExp} A {time:name} in a text. */
const TIME_TOKEN = /\{time:([a-z][a-z0-9_]{0,23})\}/g;

/**
 * Whether a list of facts (a Set, an array, or nothing) has a value.
 *
 * @param {Set|Array|undefined} list The facts.
 * @param {*} value The value.
 * @returns {boolean}
 */
const hasFact = (list, value) => {
    if (list instanceof Set) {
        return list.has(value);
    }
    return Array.isArray(list) ? list.includes(value) : false;
};

/**
 * Whether a value is a plain object.
 *
 * @param {*} value The value.
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Whether a time on the room's clock has come.
 *
 * @param {string} name The time's name.
 * @param {Object} facts The facts (times, now).
 * @returns {boolean} false for a time that never comes or that the clock does not have
 */
export const timeCame = (name, facts) => {
    const times = isObject(facts.times) ? facts.times : {};
    const at = Object.prototype.hasOwnProperty.call(times, name) ? times[name] : null;
    if (typeof at !== 'number' || !Number.isFinite(at)) {
        return false;
    }
    const now = Number(facts.now) || 0;
    return now >= at;
};

/**
 * Whether an atom (not a logic form) holds.
 *
 * @param {Object} c The condition (one key, or time + is).
 * @param {Object} facts The facts.
 * @returns {boolean}
 */
const atomHolds = (c, facts) => {
    if (Object.keys(c).length !== 1) {
        return false;
    }
    if (typeof c.ending === 'string') {
        return hasFact(facts.used, c.ending);
    }
    if (typeof c.object === 'string') {
        return hasFact(facts.used, c.object);
    }
    if (typeof c.objective === 'string') {
        return hasFact(facts.objectives, c.objective);
    }
    if (Number.isInteger(c.activity)) {
        return hasFact(facts.activities, c.activity);
    }
    if (typeof c.rule === 'string') {
        return hasFact(facts.rules, c.rule);
    }
    if (typeof c.has === 'string') {
        // An item the student holds now (DESIGN-carry-and-show §2).
        return hasFact(facts.items, c.has);
    }
    if (typeof c.cleared === 'string') {
        // Only a house rule's until has it; houserules.js reads it from the rule's own events (facts.cleared optional).
        return hasFact(facts.cleared, c.cleared);
    }
    return false;
};

/**
 * Whether a time condition holds: after once the time has come, before until then (always, for one that never comes).
 *
 * @param {Object} c The condition {time, is}.
 * @param {Object} facts The facts.
 * @returns {boolean}
 */
const timeHolds = (c, facts) => {
    const came = timeCame(String(c.time), facts);
    if (c.is === 'after') {
        return came;
    }
    return c.is === 'before' && !came;
};

/**
 * Whether a round condition holds: in that round, or in that one and every one after it.
 *
 * @param {Object} c The condition {round, is}.
 * @param {Object} facts The facts (round; the first when it is missing).
 * @returns {boolean}
 */
const roundHolds = (c, facts) => {
    const round = Number.isInteger(facts.round) ? facts.round : 1;
    if (!Number.isInteger(c.round)) {
        return false;
    }
    return c.is === 'from' ? round >= c.round : c.is === 'only' && round === c.round;
};

/**
 * Whether a condition that names a shuffle is a right one: all of it over, or one card and what is asked of it.
 *
 * @param {Object} c The condition.
 * @returns {boolean}
 */
const isShuffleAtom = (c) => {
    const keys = Object.keys(c).length;
    const named = (id) => typeof id === 'string' && ID.test(id);
    if (!named(c.shuffle) || keys !== 3) {
        return named(c.shuffle) && keys === 2 && c.is === 'over';
    }
    return named(c.card) && (CARD_IS.includes(c.is) || (Number.isInteger(c.place) && c.place >= 1 && c.place <= MAX_PLACE));
};

/**
 * Whether a condition on a shuffle holds.
 *
 * @param {Object} c The condition.
 * @param {Object} facts The facts (shuffles: shuffle id → {order, done, next, over}, shuffles.js states()).
 * @returns {boolean}
 */
const shuffleHolds = (c, facts) => {
    const states = isObject(facts.shuffles) ? facts.shuffles : {};
    if (!isShuffleAtom(c) || !Object.prototype.hasOwnProperty.call(states, c.shuffle)) {
        return false;
    }
    const {order, done, next, over} = states[c.shuffle];
    if (c.place !== undefined) {
        return order[c.place - 1] === c.card;
    }
    return {over: () => !!over, drawn: () => order.includes(c.card), done: () => done.includes(c.card),
        next: () => next === c.card, here: () => done.length > 0 && done[done.length - 1] === c.card}[c.is]();
};

/**
 * The rounds a condition asks for.
 *
 * @param {*} c The condition.
 * @returns {number[]}
 */
export const roundsOf = (c) => {
    if (!isObject(c)) {
        return [];
    }
    if (Number.isInteger(c.round)) {
        return [c.round];
    }
    return [c.not].concat(c.all, c.any).flatMap(roundsOf);
};

/**
 * Whether a condition that names a time is a right one: {time, is} and nothing else.
 *
 * @param {Object} c The condition.
 * @returns {boolean}
 */
const isTimeAtom = (c) => Object.keys(c).length === 2 && typeof c.time === 'string' && TIME_NAME.test(c.time)
    && ['before', 'after'].includes(c.is);

/**
 * Whether a condition that names a round is a right one: {round, is} and nothing else.
 *
 * @param {Object} c The condition.
 * @returns {boolean}
 */
const isRoundAtom = (c) => Object.keys(c).length === 2 && Number.isInteger(c.round) && c.round >= 1 && c.round <= MAX_ROUND
    && ROUND_IS.includes(c.is);

/**
 * How many atoms a condition has, or Infinity when it is none.
 *
 * @param {*} c The condition.
 * @param {number} depth How many logic objects hold it.
 * @returns {number}
 */
const atomsOf = (c, depth) => {
    const keys = isObject(c) ? Object.keys(c) : [];
    // Those with a second key.
    const check = [['time', isTimeAtom], ['round', isRoundAtom], ['shuffle', isShuffleAtom]].find(([key]) => keys.includes(key));
    if (check) {
        return check[1](c) ? 1 : Infinity;
    }
    if (keys.length !== 1) {
        return Infinity;
    }
    const value = c[keys[0]];
    if (['not', 'all', 'any'].includes(keys[0])) {
        const list = keys[0] === 'not' ? [value] : value;
        return depth < MOST.depth && Array.isArray(list) && list.length > 0 && list.length <= MOST.list
            ? list.reduce((sum, one) => sum + atomsOf(one, depth + 1), 0) : Infinity;
    }
    const right = {ending: ID, object: ID, objective: ID, has: ITEM};
    if (keys[0] === 'activity') {
        return Number.isInteger(value) && value > 0 ? 1 : Infinity;
    }
    return Object.prototype.hasOwnProperty.call(right, keys[0]) && typeof value === 'string' && right[keys[0]].test(value)
        ? 1 : Infinity;
};

/**
 * Whether something is a condition a rule may have (as \mod_vrroom\local\scene\conditions::check() without a context).
 *
 * @param {*} c The condition.
 * @returns {boolean}
 */
export const isCondition = (c) => atomsOf(c, 0) <= MOST.atoms;

/**
 * The condition of a rule as it is held against the facts: itself, or one that never holds when it is no condition (as
 * \mod_vrroom\local\scene\conditions::of_rule()).
 *
 * @param {*} c What the rule has as its when.
 * @returns {Object}
 */
export const ofRule = (c) => (isCondition(c) ? c : {any: []});

/**
 * Whether a condition holds for some facts (as \mod_vrroom\local\scene\conditions::holds()). Anything not a
 * condition never holds; a logic or atom object has exactly one key (a time: time and is).
 *
 * @param {Object} c The condition.
 * @param {Object} facts {used, objectives, activities, rules, cleared, items, times, now, round} (Sets or arrays; any may be
 *     left out).
 * @returns {boolean}
 */
export const holds = (c, facts) => {
    if (!isObject(c)) {
        return false;
    }
    const f = isObject(facts) ? facts : {};
    if (Object.prototype.hasOwnProperty.call(c, 'time')) {
        return timeHolds(c, f);
    }
    if (Object.prototype.hasOwnProperty.call(c, 'round')) {
        return roundHolds(c, f);
    }
    if (Object.prototype.hasOwnProperty.call(c, 'shuffle')) {
        return shuffleHolds(c, f);
    }
    if (Object.keys(c).length !== 1) {
        return false;
    }
    if (Object.prototype.hasOwnProperty.call(c, 'not')) {
        return isObject(c.not) && Object.keys(c.not).length > 0 && !holds(c.not, f);
    }
    if (Object.prototype.hasOwnProperty.call(c, 'all')) {
        return Array.isArray(c.all) && c.all.length > 0 && c.all.every((x) => holds(x, f));
    }
    if (Object.prototype.hasOwnProperty.call(c, 'any')) {
        return Array.isArray(c.any) && c.any.length > 0 && c.any.some((x) => holds(x, f));
    }
    return atomHolds(c, f);
};

/**
 * Whether a scene's room clock is valid (as \mod_vrroom\local\scene\conditions::check_clock()): only times and
 * deadlines; 1 to MAX_TIMES times, each a name and minutes above 0 and at most MAX_MINUTES; deadlines a list naming
 * its times, each once.
 *
 * @param {*} clock The scene's clock.
 * @returns {boolean}
 */
export const validClock = (clock) => {
    if (!isObject(clock) || Object.keys(clock).some((key) => key !== 'times' && key !== 'deadlines')) {
        return false;
    }
    const times = clock.times;
    if (!isObject(times) || !Object.keys(times).length || Object.keys(times).length > MAX_TIMES) {
        return false;
    }
    const good = Object.keys(times).every((name) => TIME_NAME.test(name) && typeof times[name] === 'number'
        && Number.isFinite(times[name]) && times[name] > 0 && times[name] <= MAX_MINUTES);
    if (!good || !Object.prototype.hasOwnProperty.call(clock, 'deadlines')) {
        return good;
    }
    const deadlines = clock.deadlines;
    return Array.isArray(deadlines) && new Set(deadlines).size === deadlines.length
        && deadlines.every((name) => typeof name === 'string' && Object.prototype.hasOwnProperty.call(times, name));
};

/**
 * A scene's room clock, or an empty one when it has none or it is not valid (the server then has none either).
 *
 * @param {Object|null} clock The scene's clock {times: {name: minutes}, deadlines: [name]}.
 * @returns {{times: Object, deadlines: string[]}} times: name → minutes
 */
export const clockOf = (clock) => {
    if (!validClock(clock)) {
        return {times: {}, deadlines: []};
    }
    return {times: Object.assign({}, clock.times), deadlines: Array.isArray(clock.deadlines) ? clock.deadlines.slice() : []};
};

/**
 * The seconds into the attempt at which each time of a room's clock comes, for a student's time pressure.
 *
 * @param {Object|null} clock The scene's clock.
 * @param {number} [pressure] The student's time pressure, 0..1 (1: as written, 0.5: doubled, 0: off). Default 1.
 * @returns {Object} name → seconds, or null for a time that never comes (a deadline with time pressure off)
 */
export const clockTimes = (clock, pressure = 1) => {
    const {times, deadlines} = clockOf(clock);
    const p = typeof pressure === 'number' && Number.isFinite(pressure) ? Math.max(0, Math.min(1, pressure)) : 1;
    const out = {};
    Object.keys(times).forEach((name) => {
        if (p > 0) {
            out[name] = times[name] * 60 / p;
        } else {
            out[name] = deadlines.includes(name) ? null : times[name] * 60;
        }
    });
    return out;
};

/**
 * A time zone the browser can show times in: the one given (the user's Moodle zone, IANA), else the browser's own.
 * Moodle's '99' ("server default") counts as none given.
 *
 * @param {string|undefined} zone The zone given.
 * @returns {string|undefined} a zone, or undefined for the browser's own
 */
export const usableZone = (zone) => {
    if (typeof zone !== 'string' || zone === '' || zone === '99') {
        return undefined;
    }
    try {
        new Intl.DateTimeFormat('en', {timeZone: zone}).format(0);
        return zone;
    } catch (e) {
        return undefined;
    }
};

/**
 * A moment as HH:MM (24 h) in a time zone.
 *
 * @param {number} seconds The moment (seconds since 1970, server time).
 * @param {string|undefined} zone A time zone (usableZone()), or undefined for the browser's.
 * @returns {string}
 */
export const clockText = (seconds, zone) => {
    const options = {hour: '2-digit', minute: '2-digit', hourCycle: 'h23'};
    if (zone) {
        options.timeZone = zone;
    }
    const parts = new Intl.DateTimeFormat('en-GB', options).formatToParts(new Date(seconds * 1000));
    const part = (type) => {
        const found = parts.find((x) => x.type === type);
        return found ? found.value : '00';
    };
    const hour = part('hour') === '24' ? '00' : part('hour');
    return hour.padStart(2, '0') + ':' + part('minute').padStart(2, '0');
};

/**
 * A text with each {time:name} of the room's clock written as HH:MM in the user's zone (start + the scaled time), or
 * as the "no time limit" words for a time that never comes. Names the clock has not are left as written.
 *
 * @param {string} text The text.
 * @param {Object} clock {times (clockTimes()), start (the attempt's start, server seconds), zone (the user's Moodle
 *     time zone), never (the words for a time that never comes)}
 * @returns {string}
 */
export const fillTimes = (text, clock) => {
    const s = String(text === null || text === undefined ? '' : text);
    if (s.indexOf('{time:') < 0 || !isObject(clock) || !isObject(clock.times)) {
        return s;
    }
    const zone = usableZone(clock.zone);
    return s.replace(TIME_TOKEN, (whole, name) => {
        if (!Object.prototype.hasOwnProperty.call(clock.times, name)) {
            return whole;
        }
        const at = clock.times[name];
        if (typeof at !== 'number' || !Number.isFinite(at)) {
            return String(clock.never || '');
        }
        return clockText((Number(clock.start) || 0) + at, zone);
    });
};

/**
 * Whether a text names a time of the room's clock.
 *
 * @param {string} text The text.
 * @returns {boolean}
 */
export const hasTimes = (text) => typeof text === 'string' && text.indexOf('{time:') >= 0;

/**
 * The entry of a list chosen by condition (a dialogue's start, a screen's entries): the first whose when holds, the
 * last having none (it always holds).
 *
 * @param {Object[]} list The entries [{when?, ...}].
 * @param {Object} facts The facts.
 * @returns {{entry: Object, index: number}|null} null for an empty list
 */
export const firstHolding = (list, facts) => {
    if (!Array.isArray(list)) {
        return null;
    }
    for (let i = 0; i < list.length; i++) {
        const entry = list[i];
        if (!isObject(entry)) {
            continue;
        }
        if (!Object.prototype.hasOwnProperty.call(entry, 'when') || holds(entry.when, facts)) {
            return {entry: entry, index: i};
        }
    }
    return null;
};
