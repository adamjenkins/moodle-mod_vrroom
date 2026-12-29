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
 * A handle on an author's own thing (an item's "handle", room_actions.php), without its picture: where it stands between its two
 * ends, which stops it passes, what makes it settle, spring back or go on turning, and what tasks and rules hear of it. The room
 * (worked.js) and the list view (listworked.js) have the same one, so a story has one set of rules.
 *
 *     lever-at-down                  a stop was reached or passed
 *     pipe-turning, pipe-stopped     a thing that is kept turning (round) set off, and has run out
 *
 * @module     vrroomruntime_builtin/handlesteps
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far (a share of the way) a hand must have been from a stop before the same stop counts again. */
const AGAIN = 0.1;

/** @var {number} The same stop counts at most so often (ms). */
const EVERY = 300;

/** @var {number} How long (s) a handle that goes by itself takes from end to end. */
const GLIDE = 0.6;

/** @var {number} So far (degrees) a hand turns a thing that goes round before it goes on by itself. */
export const PUSH = 30;

/** @var {number} Seconds it goes on after the last push, when the author has not said. */
const RUNS = 6;

/** @var {number} It slows down over the last seconds. */
const SLOWING = 2;

/** @var {number} How fast it turns by itself (degrees a second). */
const SPEED = 180;

/** @var {number} Closer than this (a share of the way) is there. */
const THERE = 1e-4;

/** @var {string[]} The things that may have a handle. */
const KINDS = ['model', 'grabbable'];

const clamp = (value) => Math.min(1, Math.max(0, value));

/**
 * What a stop is in tasks and rules (as room_actions::item_events()).
 *
 * @param {string} thing The thing's id.
 * @param {string} stop The stop's id.
 * @returns {string}
 */
export const stepEvent = (thing, stop) => `${thing}-at-${stop}`;

/**
 * What a thing that is kept turning is in tasks and rules.
 *
 * @param {string} thing The thing's id.
 * @param {string} what turning or stopped
 * @returns {string}
 */
export const roundEvent = (thing, what) => `${thing}-${what}`;

const list = (value) => (Array.isArray(value) ? value : []);

/**
 * A thing's handle, read.
 *
 * @param {Object} item The thing.
 * @returns {Object|null} {id, name, kind, axis, part, hinge, round, runs (s), label, from, to, first (as the author's numbers),
 *     start (a share of the way), spring, stops: [{id, name, at (a share)}] from one end to the other, moves}; null without one
 */
export const handleSpec = (item) => {
    const handle = item && KINDS.includes(item.kind) && !item.physics && !item.line ? item.handle : null;
    if (!handle || typeof handle !== 'object') {
        return null;
    }
    const spec = {id: String(item.id), name: String(item.name || ''), kind: handle.kind, axis: handle.axis,
        part: handle.part || '', hinge: Array.isArray(handle.hinge) ? handle.hinge.map(Number) : null,
        round: handle.round === true};
    if (spec.round) {
        return Object.assign(spec, {runs: Number(handle.runs) || RUNS, label: String(handle.name || item.name || ''), stops: [],
            moves: []});
    }
    const from = Number(handle.from);
    const to = Number(handle.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) {
        return null;
    }
    const share = (value) => clamp((Number(value) - from) / (to - from));
    const first = handle.start === undefined || handle.start === null ? from : Number(handle.start);
    return Object.assign(spec, {from: from, to: to, first: first, start: share(first), spring: handle.spring === true,
        stops: list(handle.stops).map((stop) => ({id: String(stop.id),
            name: String(stop.name || stop.id), at: share(stop.at)})).sort((a, b) => a.at - b.at),
        moves: list(handle.moves)});
};

/**
 * Everything tasks and rules can hear of a handle.
 *
 * @param {Object} spec handleSpec().
 * @returns {string[]}
 */
export const eventsOf = (spec) => (spec.round ? ['turning', 'stopped'].map((what) => roundEvent(spec.id, what))
    : spec.stops.map((stop) => stepEvent(spec.id, stop.id)));

/**
 * The thing whose handle an event is of.
 *
 * @param {Object[]} things A room's things.
 * @param {string} event The event's id.
 * @returns {Object|null} {thing, name (what was done: the stop's name, or the button's)}
 */
export const handledBy = (things, event) => {
    for (const thing of things) {
        const spec = handleSpec(thing);
        const at = spec ? eventsOf(spec).indexOf(event) : -1;
        if (at >= 0) {
            return {thing: thing, name: spec.round ? spec.label : spec.stops[at].name};
        }
    }
    return null;
};

/**
 * What the story waits for: named by a task or a rule, or by what a room holds against conditions (people's talks, house rules,
 * screens, an exhibit's goals).
 *
 * @param {Object|null} graph The activity's graph.
 * @param {Object[]} scenes The activity's rooms.
 * @returns {Function} (event id) → boolean
 */
export const askedBy = (graph, scenes) => {
    const text = JSON.stringify([(graph && graph.objectives) || [], (graph && graph.rules) || [],
        (Array.isArray(scenes) ? scenes : []).filter(Boolean).map((scene) => [scene.characters, scene.houserules, scene.screens,
            (Array.isArray(scene.interactables) ? scene.interactables : []).map((item) => (item && item.goals) || null)])]);
    return (event) => text.includes(JSON.stringify(event));
};

/**
 * What was last done with a handle.
 *
 * @param {Object} spec handleSpec().
 * @param {Object[]} events The attempt's, since the room last started: [{verb, id}].
 * @returns {string} The stop's id; turning or stopped; '' for nothing
 */
export const lastDone = (spec, events) => {
    const ids = eventsOf(spec);
    for (let i = events.length - 1; i >= 0; i--) {
        const at = events[i].verb === 'interacted' ? ids.indexOf(String(events[i].id)) : -1;
        if (at >= 0) {
            return spec.round ? ['turning', 'stopped'][at] : spec.stops[at].id;
        }
    }
    return '';
};

/**
 * What of a handle is recorded, and whether its task is open.
 *
 * Nothing is recorded that nobody waits for. Where one of its events is waited for all of them are: a lever pushed up again must
 * not be found down after the page was loaded anew.
 *
 * @param {Object} spec handleSpec().
 * @param {Object} env {asked(event), record(event), used(id) (recorded since the room started), locked(id)}
 * @returns {Object} {touch() (the first time it is taken: the thing itself, as a click on any thing), tell(event),
 *     lockedBy() → the id that is locked, or ''}
 */
export const createTeller = (spec, env) => {
    const asked = eventsOf(spec).filter((event) => env.asked(event));
    return {
        touch() {
            if (!env.used(spec.id)) {
                env.record(spec.id);
            }
        },
        tell(event) {
            if (asked.length) {
                env.record(event);
            }
        },
        lockedBy() {
            if (env.locked(spec.id)) {
                return spec.id;
            }
            return asked.length && asked.every((event) => env.locked(event)) ? asked[0] : '';
        },
    };
};

/**
 * A handle that goes from one end to the other.
 *
 * @param {Object} spec handleSpec().
 * @param {Object} env {tell(event), now() (ms)}
 * @returns {Object}
 */
const createEnds = (spec, env) => {
    const {stops} = spec;
    // One that springs back from its only stop has nothing to stay there for: a bell rope.
    const lone = spec.spring && stops.length === 1;
    const standingAt = (value) => stops.findIndex((stop) => Math.abs(stop.at - value) < THERE);
    let value = spec.start;
    // Where it goes by itself (null: it stands, or a hand has it).
    let goal = null;
    // The stop told last, how far one has been from it since, and to which side.
    let last = standingAt(value);
    let away = 0;
    let side = 0;
    let told = stops.map(() => -Infinity);
    // Which way a click goes: at an end it turns round.
    let way = 1;

    const tell = (i) => {
        last = i;
        away = 0;
        told[i] = env.now();
        env.tell(stepEvent(spec.id, stops[i].id));
    };
    // The same stop again: only once one has really left it, back to where it all began, and not when one was on the way to another
    // and never got there. Half a pull on a line that springs back is no pull, so letting go of it is nothing either; and a
    // rope that is pulled further than its bell needs rings once.
    const isNew = (i) => i !== last || (away >= AGAIN && (spec.start - stops[i].at) * side > -THERE
        && !stops.some((stop) => (stop.at - stops[i].at) * side > THERE));
    const go = (to) => {
        const from = value;
        const direction = Math.sign(to - from);
        value = clamp(to);
        const passed = stops.map((stop, i) => i).filter((i) => (stops[i].at - from) * direction > THERE
            && (value - stops[i].at) * direction > -THERE);
        (direction < 0 ? passed.reverse() : passed).filter((i) => isNew(i) && env.now() - told[i] >= EVERY).forEach(tell);
        if (last >= 0 && Math.abs(value - stops[last].at) > away) {
            away = Math.abs(value - stops[last].at);
            side = Math.sign(value - stops[last].at);
        }
    };
    const nearest = () => stops.reduce((best, stop) => (best && Math.abs(best.at - value) <= Math.abs(stop.at - value) ? best
        : stop), null);
    const nextStop = (here, direction) => {
        const ahead = stops.filter((stop) => (stop.at - here) * direction > THERE);
        return ahead.length ? ahead[direction > 0 ? 0 : ahead.length - 1] : null;
    };

    return {
        /** @returns {number} Where it stands, a share of the way. */
        value: () => value,

        /** @returns {number} How far that is, in degrees or metres. */
        amount: () => spec.from + (spec.to - spec.from) * value,

        /**
         * A hand moves it.
         *
         * @param {number} to A share of the way.
         */
        hold(to) {
            goal = null;
            go(to);
        },

        /** The hand lets go: it settles on the nearest stop, or springs back. */
        release() {
            const near = nearest();
            goal = spec.spring || !near ? spec.start : near.at;
        },

        /**
         * A click, a trigger or a key: the next stop, where it stays; from an end back again.
         *
         * @param {number} [by] -1: the one before.
         * @param {number|null} [from] Where it was when the hand that clicked took it (where()); without: where it is now.
         */
        step(by = 1, from = null) {
            const here = from === null ? this.where() : from;
            let stop = nextStop(here, by * way);
            if (!stop && by > 0) {
                way = -way;
                stop = nextStop(here, way);
            }
            if (stop) {
                goal = stop.at;
            } else if (by > 0) {
                // Its only stop, and it is there: back, so that it can be done again.
                goal = spec.start;
            }
        },

        /**
         * A button with a stop's name.
         *
         * @param {string} id The stop's id.
         */
        choose(id) {
            const stop = stops.find((one) => one.id === id);
            if (stop) {
                goal = stop.at;
            }
        },

        /**
         * On its way by itself.
         *
         * @param {number} dt Seconds.
         * @param {boolean} [still] Whether it is there at once (less movement asked for; the list view).
         * @returns {boolean} Whether it moved
         */
        update(dt, still = false) {
            if (goal === null) {
                return false;
            }
            const left = goal - value;
            const step = still ? Math.abs(left) : Math.min(Math.abs(left), Math.max(0, dt) / GLIDE);
            const there = Math.abs(left) - step < THERE;
            go(there ? goal : value + Math.sign(left) * step);
            if (there) {
                goal = null;
                const at = standingAt(value);
                if (at >= 0 && at !== last) {
                    tell(at);
                }
                if (lone && Math.abs(value - spec.start) > THERE) {
                    goal = spec.start;
                }
            }
            return true;
        },

        /** @returns {number} Where it stands, or will when it has got there (a share of the way). */
        where: () => (goal === null ? value : goal),

        /** @returns {string} The stop it is at, or will be: stand() puts it back there. */
        stands() {
            const at = standingAt(this.where());
            return at >= 0 ? stops[at].id : '';
        },

        /** @returns {boolean} Whether it goes by itself. */
        isGoing: () => goal !== null,

        /** @returns {Object[]} Its buttons: [{id, name, on (it stands there, or is on the way)}] */
        choices() {
            const at = standingAt(this.where());
            return stops.map((stop, i) => ({id: stop.id, name: stop.name, on: i === at}));
        },

        /**
         * Put it somewhere without a word: where it was before the page was loaded anew.
         *
         * @param {string} id The stop's id; one it does not have: its start.
         */
        stand(id) {
            const stop = stops.find((one) => one.id === id);
            value = stop ? stop.at : spec.start;
            goal = null;
            last = standingAt(value);
            away = 0;
            side = 0;
            way = 1;
            told = stops.map(() => -Infinity);
        },

        /** The room is left. */
        leave: () => undefined,
    };
};

/**
 * A thing that is kept turning: 30 degrees by hand, or one click, sets it going; then it turns by itself for its seconds.
 *
 * @param {Object} spec handleSpec().
 * @param {Object} env {tell(event), now() (ms), longer (so many times as long; optional)}
 * @returns {Object} As createEnds()
 */
const createRound = (spec, env) => {
    const runs = spec.runs * 1000 * (env.longer || 1);
    let until = 0;
    let going = false;
    let held = false;
    // What hands have turned it in all, how it stands (both degrees), and how much of a push there is.
    let turned = 0;
    let angle = 0;
    let pushed = 0;
    let way = 1;
    const push = (quietly = false) => {
        pushed = 0;
        until = env.now() + runs;
        if (!going) {
            going = true;
            if (!quietly) {
                env.tell(roundEvent(spec.id, 'turning'));
            }
        }
    };
    const stop = () => {
        going = false;
        pushed = 0;
        env.tell(roundEvent(spec.id, 'stopped'));
    };
    return {
        value: () => turned,
        amount: () => angle,
        hold(to) {
            const by = to - turned;
            turned = to;
            angle = (angle + by) % 360;
            way = Math.sign(by) || way;
            pushed += Math.abs(by);
            held = true;
            if (pushed >= PUSH) {
                push();
            }
        },
        release() {
            held = false;
        },
        step: () => push(),
        choose: () => push(),
        update(dt, still = false) {
            if (!going) {
                return false;
            }
            const left = (until - env.now()) / 1000;
            if (left <= 0) {
                stop();
            } else if (!held && !still) {
                angle = (angle + way * SPEED * Math.min(1, left / SLOWING) * Math.max(0, dt)) % 360;
            }
            return true;
        },
        where: () => turned,
        stands: () => (going ? 'turning' : ''),
        isGoing: () => going,
        choices: () => [{id: '', name: spec.label, on: going}],
        stand(id) {
            going = false;
            held = false;
            pushed = 0;
            angle = 0;
            if (id === 'turning') {
                // It turned as the page was left: it runs out now, or the story would think it turned for ever.
                push(true);
            }
        },
        leave() {
            if (going) {
                stop();
            }
        },
    };
};

/**
 * A handle as it stands.
 *
 * @param {Object} spec handleSpec().
 * @param {Object} env {tell(event), now() (ms), longer (how many times as long a thing goes on turning; optional)}
 * @returns {Object} {value(), amount(), where(), stands(), hold(to), release(), step(by, from), choose(id), update(dt, still),
 *     isGoing(), choices(), stand(id), leave()}
 */
export const createSteps = (spec, env) => (spec.round ? createRound(spec, env) : createEnds(spec, env));
