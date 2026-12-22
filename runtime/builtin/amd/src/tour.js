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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * The guided tour: a character (scene JSON "tour": {along, stops: [{line, at}]}) takes a visitor from stop to stop, points each
 * thing out and says its line; the conversation itself is the character's own dialogue (dev-docs
 * DESIGN-guided-tour-2026-12-22.md).
 *
 * along: how the visitor goes along: own (they walk; Follow is offered), taken (carried behind the guide, tourride.js; they can
 * step off and on) or stay (carried to the end). A stop's line goes on by its first reply; the last stop's ends the tour with its
 * own ending. Other replies are asides that lead back. A line with no aside goes on by itself after its reading time.
 *
 * The guide's steps: go (to the stop), say (it points and speaks), wait (its first reply's condition does not hold yet: a
 * question to answer), and after the last one home. An open panel, a film, a hidden page and Pause hold everything.
 *
 * nextTourStep() and what stands before it are pure; createTour() runs them with the room (env).
 *
 * @module     vrroomruntime_builtin/tour
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {LEAD, paceWith} from 'vrroomruntime_builtin/lead';
import {POINT_OUT, lengthOf} from 'vrroomruntime_builtin/actions';

/**
 * How a tour goes: its pace when it carries (m/s); a line is read in base plus a second for so many characters (fewer in
 * Japanese, Chinese or Korean); a guide that is stopped on its way for this long (s) looks for another way, once, and then
 * speaks from where it is; a line closed because the visitor walked off opens again within reopen (m); it stands still at most
 * look (s) while where to stand at the next stop is still being worked out: a busy computer gets little of that done a frame.
 */
export const TOUR = Object.freeze({pace: 1.35, base: 3, letters: 12, signs: 4, stuck: 8, reopen: 3, look: 1});

const listOf = (value) => (Array.isArray(value) ? value : []);

/**
 * A character's tour, checked: null for none, or for one this version cannot run (it is then a plain conversation).
 *
 * @param {Object} data The character.
 * @returns {Object|null} {along, stops: [{line, at (or null)}]}
 */
export const tourOf = (data) => {
    const tour = data && data.tour;
    const lines = (data && data.dialogue && data.dialogue.lines) || {};
    const stops = listOf(tour && tour.stops).map((stop) => ({line: String((stop || {}).line),
        at: Array.isArray((stop || {}).at) && stop.at.length === 3 ? stop.at.map(Number) : null}));
    if (!stops.length || stops.some((stop) => !lines[stop.line])) {
        return null;
    }
    return {along: ['taken', 'stay'].includes(tour.along) ? tour.along : 'own', stops: stops};
};

/**
 * The lines a conversation can get to from some of its lines.
 *
 * @param {Object} lines The dialogue's lines.
 * @param {string[]} from Line ids.
 * @returns {Set<string>} Those lines, the first ones too.
 */
const linesFrom = (lines, from) => {
    const seen = new Set(from);
    const open = Array.from(from);
    while (open.length) {
        listOf((lines[open.pop()] || {}).replies).forEach((reply) => {
            if (typeof reply.next === 'string' && lines[reply.next] && !seen.has(reply.next)) {
                seen.add(reply.next);
                open.push(reply.next);
            }
        });
    }
    return seen;
};

/**
 * Whether a reply starts the tour: it leads to the first stop from the opening of the conversation, not from a stop or an
 * aside of one ("Back").
 *
 * @param {Object} data The character.
 * @param {string} to The line the reply leads to.
 * @param {string} from The line it is under.
 * @returns {boolean}
 */
export const startsTour = (data, to, from) => {
    const tour = tourOf(data);
    return !!tour && to === tour.stops[0].line
        && !linesFrom(data.dialogue.lines, tour.stops.map((stop) => stop.line)).has(from);
};

/**
 * How long a line is read before the tour goes on: never shorter than the pointing it comes with.
 *
 * @param {string} text The line.
 * @param {boolean} points Whether the guide points something out with it.
 * @returns {number} ms
 */
export const readingTime = (text, points) => {
    const all = Array.from(String(text || ''));
    const signs = all.filter((c) => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(c)).length;
    const ms = (TOUR.base + (all.length - signs) / TOUR.letters + signs / TOUR.signs) * 1000;
    return Math.max(ms, points ? lengthOf('point', {listener: true}) + POINT_OUT.lead : 0);
};

/**
 * What the guide does next.
 *
 * @param {Object} state {stop (index), step (go, say, wait), read (ms the line has been up)}: changed here.
 * @param {Object} now {dt (ms), arrived, timed (the line goes on by itself), reading (ms), held (the first reply cannot be
 *     chosen yet)}
 * @returns {string} '', or what happens: 'say' (it is there: speak), 'next' (as its first reply)
 */
export const nextTourStep = (state, now) => {
    if (state.step === 'go') {
        if (!now.arrived) {
            return '';
        }
        state.step = 'say';
        state.read = 0;
        return 'say';
    }
    state.read += now.dt;
    if (now.held) {
        state.step = 'wait';
        return '';
    }
    state.step = 'say';
    return now.timed && state.read >= now.reading ? 'next' : '';
};

/**
 * Run the tours of a room.
 *
 * @param {Object} env {guide(id) → its walker (characters.js guideOf()) or null, feet() (the visitor's), facts() (condition
 *     facts), offered(replies) → those that can be chosen now, busy() (a panel, a film, a hidden page: everything holds), ride
 *     (tourride.js createTourRide()) or null, showing (createShowing()) or null, may() (whether tours run here), follow(id),
 *     stopFollow(), follows(id),
 *     question(objective) → {answered, locked} or null (not a
 *     question), ask(objective) (open it), onChange(state or null) (the bar), announce(text)}
 * @returns {Object} {takes(data, to, from) → whether a reply starts a tour (and starts it), begin(data, line),
 *     running() → character id or '', update(dt), pause(), goOn(), leave(), back() (on again), reply(index), show() (its
 *     line again), headset() (one is put on), holds() (whether the visitor may not go off by themselves), stepOff(),
 *     changed(), end(), state()}
 */
export const createTour = (env) => {
    // {id, data, tour, guide, stop, step, read, line, way, paused, aboard, handed (went on past a condition), closed}
    let run = null;
    // A tour to begin at one of its lines as soon as its guide is in the room (begin()): {data, line}.
    let wanted = null;

    const lineOf = (id) => (run ? run.data.dialogue.lines[id] || {} : {});
    const repliesOf = (id) => listOf(lineOf(id).replies);

    /**
     * What keeps the current stop's first reply from being chosen.
     *
     * @returns {Object} {held, question (the task to answer, or '')}
     */
    const holdOf = () => {
        const [first] = repliesOf(run.line);
        if (!first || first.when === undefined || first.when === null || env.offered([first]).length || run.handed) {
            return {held: false, question: ''};
        }
        const objective = typeof first.when.objective === 'string' ? first.when.objective : '';
        const question = objective ? env.question(objective) : null;
        if (question && question.locked) {
            // Its task waits for another one: nobody can answer it here.
            run.handed = true;
            return {held: false, question: ''};
        }
        return {held: true, question: question ? objective : ''};
    };

    /** Say how the tour stands (the bar). */
    const tell = () => {
        if (typeof env.onChange !== 'function') {
            return;
        }
        env.onChange(run ? {id: run.id, name: run.data.name, along: run.tour.along, stop: run.stop, of: run.tour.stops.length,
            paused: run.paused, aboard: run.aboard, stuck: run.stuck, follows: run.aboard || env.follows(run.id)} : null);
    };

    /** The replies under the current line: its own; Answer where its first one waits for a question. */
    const buttons = () => {
        const all = repliesOf(run.line);
        const can = env.offered(all);
        const hold = holdOf();
        const list = all.filter((reply) => can.includes(reply)).map((reply) => ({text: reply.text, reply: reply}));
        const answered = hold.question && env.question(hold.question).answered;
        if (hold.question) {
            list.unshift({answer: hold.question});
        }
        if ((run.handed || answered) && !can.includes(all[0])) {
            // Tried, right or wrong: the tour goes on when they like. What they must have for the finish, the server knows.
            list.splice(hold.question ? 1 : 0, 0, {text: all[0].text, reply: all[0]});
        }
        return list;
    };

    const show = () => {
        run.closed = false;
        run.shown = buttons();
        run.guide.say({id: run.line, text: lineOf(run.line).text, buttons: run.shown, choose: (index) => api.reply(index),
            closed: (why) => api.closed(why), stays: () => !!run && run.aboard});
    };

    /**
     * Set off to a stop.
     *
     * @param {number} index The stop.
     */
    const goTo = (index) => {
        const stop = run.tour.stops[index];
        Object.assign(run, {stop: index, step: 'go', read: 0, line: stop.line, handed: false, stood: 0, tried: false,
            stuck: false});
        run.guide.hush();
        run.way = null;
        run.sought = false;
        run.looked = 0;
        if (!run.ride && run.tour.along === 'stay' && index > 0) {
            // The room had put them somewhere else: on again.
            board();
        } else if (run.ride) {
            run.ride.leave();
        }
        tell();
    };

    const finish = () => {
        const was = run;
        run = null;
        env.stopFollow();
        if (was.ride) {
            was.ride.setDown();
        }
        was.guide.goHome();
        tell();
    };

    const board = () => {
        if (!env.ride || run.tour.along === 'own') {
            return;
        }
        run.ride = env.ride;
        run.aboard = run.ride.board({at: () => run.guide.at(), stays: run.tour.along === 'stay',
            off: () => {
                if (run) {
                    run.aboard = false;
                    run.ride = null;
                    tell();
                }
            }});
        run.ride = run.aboard ? run.ride : null;
    };

    /**
     * Find the way to the stop, once it is known where to stand there; after TOUR.look that is worked out at once.
     *
     * @param {number} dt Seconds.
     * @returns {boolean} false while that is still being looked for
     */
    const seek = (dt) => {
        const stop = run.tour.stops[run.stop];
        const shows = stop.at ? null : run.guide.target(lineOf(stop.line).point);
        run.looked += dt;
        if (shows && env.showing && run.looked < TOUR.look && !env.showing.ready(shows)) {
            return false;
        }
        run.sought = true;
        run.way = run.guide.wayTo(stop.at || lineOf(stop.line).point);
        run.stuck = !run.way;
        tell();
        return true;
    };

    /**
     * While the guide stands: its line stays up to date, and opens again when the visitor comes back.
     *
     * @param {number} dt Seconds.
     */
    const attend = (dt) => {
        run.guide.stand(dt);
        const list = buttons();
        const same = run.shown && list.length === run.shown.length
            && list.every((b, i) => b.reply === run.shown[i].reply && b.answer === run.shown[i].answer);
        const near = run.aboard || run.guide.sees(null, dt).gap <= TOUR.reopen;
        if ((!same && !run.closed) || (run.closed === 'far' && near)) {
            show();
        }
    };

    /**
     * Walk on for a frame.
     *
     * @param {number} dt Seconds.
     * @returns {boolean} Whether it is there, or as near as it gets.
     */
    const walk = (dt) => {
        if (!run.sought && !seek(dt)) {
            run.guide.stand(dt);
            return false;
        }
        if (!run.way) {
            return true;
        }
        // One who must stay and was moved off is not waited for: the ride takes them up again at the next stop.
        const own = !run.aboard && run.tour.along !== 'stay';
        const sees = own ? run.guide.sees(run.way, dt) : {gap: 0, ahead: false};
        if (own && !sees.ahead && sees.gap > (run.waits ? LEAD.near : LEAD.behind)) {
            // They are behind: it stands, turns to them and beckons, once, and waits as long as they like.
            run.guide.wait(!run.waits, dt);
            run.waits = true;
            return false;
        }
        run.waits = false;
        const at = run.guide.at();
        const there = run.guide.walk(run.way, dt, own ? paceWith(sees.pace, sees.gap, sees.ahead) : TOUR.pace);
        const now = run.guide.at();
        run.stood = Math.hypot(now[0] - at[0], now[2] - at[2]) > 0.001 ? 0 : run.stood + dt;
        if (!there && run.stood > TOUR.stuck) {
            const stop = run.tour.stops[run.stop];
            run.way = run.tried ? null : run.guide.wayTo(stop.at || lineOf(stop.line).point);
            run.stuck = run.tried || !run.way;
            run.tried = true;
            run.stood = 0;
            tell();
        }
        return there;
    };

    const speak = () => {
        const line = lineOf(run.line);
        run.guide.point(line);
        if (run.ride) {
            run.ride.arrive(run.guide.at(), run.guide.target(line.point));
        }
        show();
    };

    /**
     * Begin to look for where to stand at each stop from one on.
     *
     * @param {number} first
     */
    const prepare = (first) => {
        if (!env.showing) {
            return;
        }
        env.showing.forget();
        let from = run.guide.at();
        run.tour.stops.slice(first).filter((stop) => !stop.at).forEach((stop) => {
            const shows = run.guide.target(lineOf(stop.line).point);
            if (shows) {
                env.showing.prepare(shows, from);
                from = shows;
            }
        });
    };

    /**
     * Start a tour.
     *
     * @param {Object} data The character.
     * @param {number} stop The stop it begins at.
     * @returns {boolean} false when it cannot now
     */
    const start = (data, stop) => {
        const guide = !run && env.may() ? env.guide(String(data.id)) : null;
        if (!guide) {
            return false;
        }
        run = {id: String(data.id), data: data, tour: tourOf(data), guide: guide, paused: false, aboard: false, ride: null,
            waits: false};
        guide.start();
        prepare(stop);
        board();
        goTo(stop);
        return true;
    };

    const api = {
        takes: (data, to, from) => startsTour(data, to, from) && start(data, 0),

        /**
         * Begin a tour at one of its stops ("Try the tour" in the room editor).
         *
         * @param {Object} data The character.
         * @param {string} line The stop's line.
         * @returns {boolean} false when it has no such stop
         */
        begin(data, line) {
            const tour = tourOf(data);
            wanted = tour && tour.stops.some((stop) => stop.line === line) ? {data: data, line: line} : null;
            return !!wanted;
        },

        running: () => (run ? run.id : ''),

        update(dt) {
            if (wanted && start(wanted.data, tourOf(wanted.data).stops.findIndex((stop) => stop.line === wanted.line))) {
                wanted = null;
            }
            if (!run) {
                return;
            }
            if (env.showing) {
                env.showing.tick(dt);
            }
            if (!run.guide.here()) {
                // Another room.
                run = null;
                tell();
                return;
            }
            if (run.paused || env.busy()) {
                run.guide.rest(dt);
                return;
            }
            const arrived = run.step !== 'go' || walk(dt);
            const line = lineOf(run.line);
            const hold = run.step === 'go' ? {held: false} : holdOf();
            // It is read from where it is seen: not before the ride is there.
            const reads = !run.ride || run.ride.settled();
            const did = nextTourStep(run, {dt: reads ? dt * 1000 : 0, arrived: arrived, held: hold.held,
                timed: repliesOf(run.line).length === 1 && !run.talking,
                reading: readingTime(line.text, line.gesture === 'point')});
            if (did === 'say') {
                speak();
            } else if (did === 'next') {
                api.next();
            } else if (run.step !== 'go') {
                attend(dt);
            }
        },

        /** As the current line's first reply. */
        next() {
            const [first] = repliesOf(run.line);
            if (first) {
                api.go(first);
            }
        },

        /**
         * What a reply leads to: the next stop, an aside, back to this stop, or the end.
         *
         * @param {Object} reply
         */
        go(reply) {
            if (typeof reply.end === 'string') {
                run.guide.finish(reply.end);
                finish();
                return;
            }
            const next = run.tour.stops[run.stop + 1];
            if (next && reply.next === next.line) {
                goTo(run.stop + 1);
                return;
            }
            // An aside, or back from one: said where it stands. Only the stop's own line goes on by itself.
            run.line = reply.next;
            run.handed = false;
            run.read = 0;
            run.guide.point(lineOf(run.line));
            show();
        },

        /**
         * A button under the line was pressed.
         *
         * @param {number} index
         */
        reply(index) {
            const button = run && run.shown ? run.shown[index] : null;
            if (!button) {
                return;
            }
            if (button.answer) {
                env.ask(button.answer);
                return;
            }
            api.go(button.reply);
        },

        /**
         * The bubble closed.
         *
         * @param {string} why 'asked' (Escape or the cross), or 'far' (the visitor went off: it opens again near the guide).
         */
        closed(why) {
            if (run) {
                run.closed = why;
            }
        },

        /** Its line again, as when one clicks the guide. */
        show() {
            if (run && run.step !== 'go') {
                show();
            }
        },

        pause() {
            if (run && !run.paused) {
                run.paused = true;
                if (run.ride) {
                    run.ride.hold(true);
                }
                tell();
            }
        },

        goOn() {
            if (!run || !run.paused) {
                return;
            }
            run.paused = false;
            if (run.ride) {
                run.ride.hold(false);
            } else if (run.tour.along === 'stay') {
                api.back();
            }
            tell();
        },

        /** On again after stepping off; on one's own, follow the guide. */
        back() {
            if (!run || run.aboard) {
                return;
            }
            if (run.tour.along === 'own' || !env.ride) {
                env.follow(run.id);
            } else {
                board();
                if (run.ride && run.step !== 'go') {
                    run.ride.arrive(run.guide.at(), run.guide.target(lineOf(run.line).point));
                }
            }
            tell();
        },

        leave() {
            if (run) {
                run.guide.hush();
                finish();
            }
        },

        /** A headset cannot show the bar or the lines yet: the tour waits, and the visitor is on their own feet. */
        headset() {
            if (run) {
                run.paused = true;
                if (run.ride) {
                    run.ride.setDown();
                    run.ride = null;
                    run.aboard = false;
                }
                tell();
            }
        },

        /**
         * The visitor is to go somewhere by themselves (Home).
         *
         * @returns {boolean} false when they must stay with the guide
         */
        stepOff() {
            if (api.holds()) {
                return false;
            }
            if (run && run.ride) {
                run.ride.setDown();
                run.ride = null;
                run.aboard = false;
                tell();
            }
            return true;
        },

        /** Whether the visitor follows the guide on foot has changed. */
        changed: tell,

        holds: () => !!run && run.aboard && run.tour.along === 'stay',

        /** The room is left. */
        end() {
            wanted = null;
            if (run) {
                const ride = run.ride;
                run = null;
                if (ride) {
                    ride.setDown();
                }
                tell();
            }
        },

        state: () => (run ? {id: run.id, stop: run.stop, step: run.step, line: run.line, paused: run.paused, aboard: run.aboard,
            stuck: !!run.stuck} : null),
    };
    return api;
};
