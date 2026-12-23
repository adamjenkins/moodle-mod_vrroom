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
 * Goals of a placed exhibit: what its machine is to show ("a quarter and a half, both cut in four"), set in the room
 * (scene_validator validate_goals()). One after the other; each counts when all it asks for has been so for a moment and no
 * handle is in anybody's hand here, not when a value is only passed on the way.
 *
 * @module     vrroomruntime_builtin/exhibitgoals
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far off a value still counts, when a goal does not say (rounding, not leniency). */
export const WITHIN = 0.001;

/** @var {number} How long (s) it must stay so, when a goal does not say. */
export const HOLD = 1;

/** @var {number} How long (s) what the last goal asked for stands to be looked at, before the machine is set for the next. */
export const LOOK = 4;

/** @var {number} How long (s) at the machine without reaching a goal, before its hint is said, when it does not say. */
export const HINT = 45;

/** @var {number} How long (s) until the hint is said again. */
export const HINT_AGAIN = 90;

/**
 * Whether one thing a goal asks for is so.
 *
 * @param {Object} want {of, is, within} or {of, min, max}
 * @param {number|undefined} value What the machine shows for want.of.
 * @returns {boolean}
 */
export const holds = (want, value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return false;
    }
    if (typeof want.is === 'number') {
        // The last bit of a sum of decimals (0.1 + 0.2) must not decide.
        return Math.abs(value - want.is) <= (typeof want.within === 'number' ? want.within : WITHIN) + 1e-9;
    }
    return (typeof want.min !== 'number' || value >= want.min - 1e-9) && (typeof want.max !== 'number' || value <= want.max + 1e-9);
};

/**
 * Whether a machine shows what a goal asks for: all of it together, in one of its ways ("one bar at 0.6, the other at 0.45": the
 * other way round is as right).
 *
 * @param {Object} goal {when, or}
 * @param {Function} valueOf (id) → the machine's value now, or undefined
 * @returns {boolean}
 */
const isRight = (goal, valueOf) => [goal.when].concat(Array.isArray(goal.or) ? goal.or : [])
    .some((way) => way.every((want) => holds(want, valueOf(want.of))));

/**
 * A machine's values with those a goal sets: within the parameters' range and what the machine itself allows.
 *
 * @param {Object[]} params The parameters, [{id, min, max}].
 * @param {number[]} values The values now, in the parameters' order.
 * @param {Object} set {parameter's id: number}
 * @param {Object} how {limit(values, before) → values (the machine's own, optional), keep(index) → whether that one stays as it
 *     is: a hand has it (optional)}
 * @returns {number[]}
 */
export const valuesSet = (params, values, set, how) => {
    const next = params.map((p, i) => (typeof set[p.id] === 'number' && !(how.keep && how.keep(i))
        ? Math.min(p.max, Math.max(p.min, set[p.id])) : values[i]));
    return typeof how.limit === 'function' ? how.limit(next, values) : next;
};

/**
 * Follow a placed exhibit's goals.
 *
 * @param {Object[]} goals The exhibit's goals, in their order.
 * @param {Object} env {done(id) → whether that goal was reached before (an earlier visit), reached(id): it is reached now,
 *     asked(id) → whether that event has been recorded (a goal's asked: from when on it counts), hint(text, by): somebody
 *     says it, put(values, early): set the machine so (a goal's set: what it begins with), but never what is in a hand, and
 *     when early not what has been changed since the last goal either; begun() → whether anything has been changed since then
 *     (optional), untouched() → whether it still stands as the room opened it}
 * @returns {Object} {step(valueOf, held, now): once a frame, current() → the goal waited for, or null}
 */
export const createGoals = (goals, env) => {
    const list = Array.isArray(goals) ? goals.filter((g) => g && Array.isArray(g.when) && g.when.length) : [];
    let at = 0;
    while (at < list.length && env.done(list[at].id)) {
        at++;
    }
    // A machine nobody has touched counts for nothing, even if it opens as a goal wants it: it must be otherwise once.
    let armed = false;
    let since = null;
    // When the machine is set to what the open goal begins with (its set), or null: once, a while after the goal before; as its
    // job is given; and as the page opens, whose machine is new (a first job somebody gives waits for them).
    let begins = list[at] && list[at].set && (at > 0 || !list[at].asked) && env.untouched() ? -Infinity : null;
    // A goal that somebody asks for first (a job given in a talk) counts from then on; looked for twice a second.
    let asked = null;
    let lookedat = -Infinity;
    const isAsked = (goal, valueOf, now) => {
        if (goal.asked && asked !== goal.id && now - lookedat >= 500) {
            lookedat = now;
            if (env.asked(goal.asked)) {
                asked = goal.id;
                // What the job asks for stands there already: left as it is.
                begins = goal.set && !isRight(goal, valueOf) ? now : null;
            }
        }
        return (!goal.asked || asked === goal.id) && begins === null;
    };
    // How long one has been at it (steps come only while they stand there), and when the hint is due.
    let tried = 0;
    let last = null;
    let due = null;
    const helpAfter = (goal, now) => {
        tried += last === null ? 0 : Math.min(0.5, (now - last) / 1000);
        last = now;
        const hint = goal.hint && goal.hint.text ? goal.hint : null;
        due = due === null && hint ? hint.after || HINT : due;
        if (hint && tried >= due) {
            due = tried + HINT_AGAIN;
            env.hint(hint.text, hint.by || '');
        }
    };
    // Set the machine for the open goal, once it is time.
    const begin = (goal, valueOf, held, now) => {
        // Who goes on to the next job before the look is over gets what it begins with at once: put later, it would wipe what
        // they have done by then.
        const early = now < begins && (held || (typeof env.begun === 'function' && env.begun()));
        if (now < begins && !early) {
            return;
        }
        const opening = begins === -Infinity;
        begins = null;
        // What stands there right already is left as it is; in a page just opened nobody has made it.
        if (opening || !isRight(goal, valueOf)) {
            env.put(goal.set, early);
        }
    };
    return {
        current: () => list[at] || null,
        /**
         * @param {Function} valueOf (id) → the machine's value now, or undefined
         * @param {boolean} held Whether a handle is held.
         * @param {number} now Milliseconds.
         */
        step(valueOf, held, now) {
            const goal = list[at];
            if (!goal) {
                return;
            }
            if (begins !== null) {
                begin(goal, valueOf, held, now);
                return;
            }
            armed = armed || (typeof env.untouched === 'function' && !env.untouched());
            if (!isRight(goal, valueOf)) {
                armed = true;
                since = null;
                if (isAsked(goal, valueOf, now)) {
                    helpAfter(goal, now);
                }
                return;
            }
            if (!armed || held || !isAsked(goal, valueOf, now)) {
                since = null;
                return;
            }
            since = since === null ? now : since;
            if (now - since >= (typeof goal.hold === 'number' ? goal.hold : HOLD) * 1000) {
                at++;
                tried = 0;
                last = null;
                due = null;
                since = null;
                begins = list[at] && list[at].set ? now + LOOK * 1000 : null;
                env.reached(goal.id);
            }
        },
    };
};
