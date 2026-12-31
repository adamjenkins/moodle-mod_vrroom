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
 * In a live room (env.group) one guide takes the whole group: the browser that drives the room walks it (tourcrew.js) by the
 * group's rules (tourgroup.js), and says where the tour is with the room's shared state. Each browser shows its own visitor
 * their part of that: the line and its asides, the ride, the question, their own finish. Someone who comes in late is with the
 * group where it is.
 *
 * A tour has one row of stops, or several ways ("ways": [{stops}], instead of "stops"): the reply that leads to the first stop
 * of a way starts that one. pace: "run": a guide who carries the visitors runs. begins: "arrival": tourgreet.js.
 * after: "stay": the guide stays where the last stop was, and where they lead somebody, instead of going home.
 *
 * nextTourStep() and what stands before it are pure; createTour() runs them with the room (env).
 *
 * @module     vrroomruntime_builtin/tour
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createTourCrew} from 'vrroomruntime_builtin/tourcrew';
import {missingFor, taskIn} from 'vrroomruntime_builtin/tourfinish';
import {createTourGreet, greeterOf} from 'vrroomruntime_builtin/tourgreet';
import {lineOfStep, packTour, tourPeople, unpackTour} from 'vrroomruntime_builtin/tourgroup';
import {createTourWalk, stopLines} from 'vrroomruntime_builtin/tourwalk';
import {POINT_OUT, lengthOf} from 'vrroomruntime_builtin/actions';

/**
 * How a tour goes: a line is read in base plus a second for so many characters (fewer in Japanese, Chinese or Korean); a line
 * closed because the visitor walked off opens again within reopen (m). How the guide walks: tourwalk.js.
 */
export const TOUR = Object.freeze({base: 3, letters: 12, signs: 4, reopen: 3});

// Two of a group nearer than this (m) stand in one another; their places are 0.7 m apart.
const CRAMPED = 0.45;

// One finish of the same tour within this (ms) is one, however often it is told.
const ONCE = 120000;

/** How often (ms) something asked of the driver is asked again, and how long a start is. */
const ASK_AGAIN = 1500;
const ASK_FOR = 4000;

const listOf = (value) => (Array.isArray(value) ? value : []);

/**
 * A character's tour, checked: null for none, or for one this version cannot run (it is then a plain conversation).
 *
 * @param {Object} data The character.
 * @param {number} [way] Which of its ways, of a tour that has several.
 * @returns {Object|null} {along, stops: [{line, at (or null)}]} of that way; with pace, begins, after, and ways (the stops of
 *     each) and way, where it has them
 */
export const tourOf = (data, way = 0) => {
    const tour = data && data.tour;
    const lines = (data && data.dialogue && data.dialogue.lines) || {};
    const read = (list) => listOf(list).map((stop) => ({line: String((stop || {}).line),
        at: Array.isArray((stop || {}).at) && stop.at.length === 3 ? stop.at.map(Number) : null}));
    const several = !!tour && Array.isArray(tour.ways);
    const ways = several ? tour.ways.map((one) => read((one || {}).stops)) : [read(tour && tour.stops)];
    if (!ways[way] || ways.some((stops) => !stops.length || stops.some((stop) => !lines[stop.line]))) {
        return null;
    }
    return {along: ['taken', 'stay'].includes(tour.along) ? tour.along : 'own', stops: ways[way],
        ...(tour.pace === 'run' ? {pace: 'run'} : {}), ...(tour.begins === 'arrival' ? {begins: 'arrival'} : {}),
        ...(tour.after === 'stay' ? {after: 'stay'} : {}),
        ...(several ? {ways: ways, way: way} : {})};
};

/**
 * The stops of each way of a tour.
 *
 * @param {Object} tour tourOf()
 * @returns {Object[][]}
 */
const waysOf = (tour) => tour.ways || [tour.stops];

/**
 * Which way of a character's tour a line is a stop of.
 *
 * @param {Object} data The character.
 * @param {string} line
 * @returns {number} -1 for none
 */
const wayWith = (data, line) => {
    const tour = tourOf(data);
    return tour ? waysOf(tour).findIndex((stops) => stops.some((stop) => stop.line === line)) : -1;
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
 * The ending a tour's last stop comes to, by the first replies from its line on.
 *
 * @param {Object} lines The dialogue's lines.
 * @param {string} from The stop's line.
 * @returns {string} '' for none
 */
export const endingFrom = (lines, from) => {
    let id = from;
    for (let i = 0; i < 5 && lines[id]; i++) {
        const [first] = listOf(lines[id].replies);
        if (!first || typeof first.end === 'string') {
            return first ? first.end : '';
        }
        id = first.next;
    }
    return '';
};

/**
 * Whether a reply starts the tour: it leads to the first stop (of one of its ways) from the opening of the conversation, not
 * from a stop or an
 * aside of one ("Back").
 *
 * @param {Object} data The character.
 * @param {string} to The line the reply leads to.
 * @param {string} from The line it is under.
 * @returns {boolean}
 */
export const startsTour = (data, to, from) => {
    const tour = tourOf(data);
    return !!tour && waysOf(tour).some((stops) => stops[0].line === to)
        && !linesFrom(data.dialogue.lines, waysOf(tour).flat().map((stop) => stop.line)).has(from);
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
 *     question), ask(objective) (open it), title(objective) → its task's words, scene() → the room's id,
 *     finish(ending's object id, scene) (record it), onChange(state or null)
 *     (the bar), announce(text), data(id) → the character,
 *     greet (optional, for a tour that begins by itself: {people() → the room's characters, recorded(object id),
 *     may() (whether it
 *     runs here, a headset included), closed() (nothing counts any more), open(id), talking(id), hold(on)}, as tourgreet.js),
 *     group (optional: {active() → whether a tour is for the whole live room now, drives(), self() → this visitor's id,
 *     people() → [{id, teacher, feet}] with this visitor, send(id, word) (to the driver), now() (ms), wearing() → whether they
 *     have a headset on})}
 * @returns {Object} {takes(data, to, from) → whether a reply starts a tour (and starts it), begin(data, line),
 *     running() → character id or '', update(dt), pause(), goOn(), leave(), back() (on again), reply(index), show() (its
 *     line again), headset() (one is put on), holds() (whether the visitor may not go off by themselves), stepOff(),
 *     changed(), answer() and dismiss() (the bar's line of what is
 *     still to answer for the finish), end(), state(), asks(id), ended(id), free() (tourgreet.js), runs(id),
 *     asked(id, who, word), keys(), apply(state), goesOn(id), takeOver(id, home)}
 */
export const createTour = (env) => {
    // {id, data, tour, guide, stop, step, read, line, way, paused, aboard, handed (went on past a condition), closed}
    let run = null;
    // A tour to begin at one of its lines as soon as its guide is in the room (begin()): {data, line}.
    let wanted = null;
    // The tour of the whole room, as the driver has it: {id, state (tourgroup.js), starter, stuck}, or null.
    let shared = null;
    // The number of the run this visitor has left; what they asked to start: {id, since, last}; what they said last (ms).
    let left = 0;
    let starting = null;
    let answeredat = 0;
    let offat = 0;
    let crampedat = 0;
    // The finishes of a group's tours that wait for an answer, by their guide: {id, dialogue, key, ending, scene, firsts (what
    // each stop's first reply waits for), hidden}. They outlast the room: the task may be in another one.
    const owes = new Map();
    // The last finish recorded: {key (guide and run), at (ms)}.
    let done = {key: '', at: 0};
    let lookedat = 0;
    // The stop whose line was last pointed out here (run.stop).
    let pointed = '';
    let told = '';

    const inGroup = () => !!env.group && env.group.active();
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

    /** The bar of one's own tour. */
    const ownBar = () => (run ? {id: run.id, name: run.data.name, along: run.tour.along, stop: run.stop, of: run.tour.stops.length,
        paused: run.paused, aboard: run.aboard, stuck: run.stuck, follows: run.aboard || env.follows(run.id)} : null);

    /**
     * What the bar says a finish still waits for: a task by its name, else the stop.
     *
     * @param {Object} owed
     * @returns {Object|null} {owes, stop, task}; null when there is nothing to name
     */
    const waitsFor = (owed) => {
        const facts = env.facts();
        const missing = missingFor(owed.dialogue, owed.ending, facts);
        const task = missing.map((c) => taskIn(c, facts)).find((id) => id) || '';
        const keys = missing.map((c) => JSON.stringify(c));
        const stop = owed.firsts.findIndex((when) => keys.includes(JSON.stringify(when)));
        const name = task ? env.title(task) : '';
        // Nothing of a time that has passed: it comes no more.
        return name || (stop >= 0 && !keys.some((key) => key.includes('"time"')))
            ? {owes: name, stop: Math.max(0, stop), task: task} : null;
    };

    /** The bar after a tour that has no finish yet: what is still to do for it, in whatever room they do it. */
    const owesBar = () => {
        const owed = Array.from(owes.values()).filter((one) => !one.hidden).map((one) => ({one: one, waits: waitsFor(one)}))
            .find(({waits}) => waits);
        if (!owed) {
            return null;
        }
        const question = owed.waits.task ? env.question(owed.waits.task) : null;
        // Answered and still open is answered too low: another try.
        return {id: owed.one.id, stop: owed.waits.stop, of: owed.one.firsts.length, owes: owed.waits.owes, task: owed.waits.task,
            asks: !!question && !question.locked};
    };

    /** A finish that waited is recorded as soon as nothing is missing, in its own room. */
    const settle = () => {
        const now = env.group.now();
        if (!owes.size || now - lookedat < 500) {
            return;
        }
        lookedat = now;
        owes.forEach((owed, id) => {
            if (!missingFor(owed.dialogue, owed.ending, env.facts()).length) {
                owes.delete(id);
                record(owed);
            }
        });
        tell();
    };

    /**
     * Record a finish, once: the browser that drives may stand still for some seconds at the end, and tell the end again.
     *
     * @param {Object} finished {key, id, ending, scene}
     */
    const record = (finished) => {
        const now = env.group.now();
        if (finished.key !== done.key || now - done.at > ONCE) {
            done = {key: finished.key, at: now};
            env.finish(finished.id + '-' + finished.ending, finished.scene);
        }
    };

    /** This visitor goes no further with the group; it goes on without them. */
    const stepOut = () => {
        if (run) {
            say('off');
            left = shared ? shared.state.run : 0;
            endPart(false);
        }
    };

    /** Say how the tour stands (the bar). */
    const tell = () => {
        if (typeof env.onChange !== 'function') {
            return;
        }
        env.onChange((shared || (run && run.shared) ? groupBar() : ownBar()) || owesBar());
    };

    /**
     * Whether a reply takes the tour on: to the next stop, or to its end.
     *
     * @param {Object|undefined} reply
     * @returns {boolean}
     */
    const onward = (reply) => {
        const next = run.tour.stops[run.stop + 1];
        return !!reply && (typeof reply.end === 'string' || (!!next && reply.next === next.line));
    };

    /**
     * Whether the line shown is one the group itself says at this stop, so that what follows it comes by itself.
     *
     * @returns {boolean}
     */
    const following = () => stopLines(run.data.dialogue.lines, run.tour, run.stop).includes(run.line);

    /** The replies under the current line: its own; Answer where its first one waits for a question. */
    const buttons = () => {
        const all = repliesOf(run.line);
        const can = env.offered(all);
        const hold = holdOf();
        // In a group whoever has the tour moves it on, whatever others have still to answer.
        const byItself = (reply) => onward(reply) || (reply === all[0] && all.length === 1 && following());
        const mine = (reply) => !run.shared || run.leads || !byItself(reply);
        const list = all.filter((reply) => can.includes(reply) && mine(reply)).map((reply) => ({text: reply.text, reply: reply}));
        const answered = hold.question && env.question(hold.question).answered;
        if (hold.question) {
            list.unshift({answer: hold.question});
        }
        if (!can.includes(all[0]) && (run.shared ? run.leads && !!all[0] : run.handed || answered)) {
            // Tried, right or wrong: the tour goes on when they like. What they must have for the finish, the server knows.
            list.splice(hold.question ? 1 : 0, 0, {text: all[0].text, reply: all[0]});
        }
        return list;
    };

    const show = () => {
        run.closed = false;
        run.shown = buttons();
        run.guide.say({id: run.line, text: lineOf(run.line).text, buttons: run.shown, choose: (index) => api.reply(index),
            closed: (why) => api.closed(why), stays: () => !!run && run.aboard,
            // The bubble keeps off it; the guide's own memory of it is only where she is walked.
            ...(run.shared ? {shows: run.guide.target(lineOf(run.tour.stops[run.stop].line).point)} : {})});
    };

    /**
     * Set off to a stop.
     *
     * @param {number} index The stop.
     */
    const goTo = (index) => {
        walker.setOut(run, index);
        Object.assign(run, {step: 'go', read: 0, handed: false});
        run.guide.hush();
        if (!run.ride && run.tour.along === 'stay' && index > 0) {
            // The room had put them somewhere else: on again.
            board();
        } else if (run.ride) {
            run.ride.leave();
        }
        tell();
    };

    const walker = createTourWalk({showing: env.showing, changed: tell});

    const finish = () => {
        const was = run;
        run = null;
        env.stopFollow();
        if (was.ride) {
            was.ride.setDown();
        }
        // Left on the way, the guide goes back: there may be a stair or a doorway.
        was.guide.goHome(was.step !== 'go');
        tell();
    };

    const board = () => {
        if (!env.ride || run.tour.along === 'own') {
            return;
        }
        run.ride = env.ride;
        run.barred = null;
        run.aboard = run.ride.board({at: () => run.guide.at(), stays: run.tour.along === 'stay', runs: run.tour.pace === 'run',
            off: (why, point) => {
                if (run) {
                    run.aboard = false;
                    run.ride = null;
                    run.barred = why === 'barred' ? {stop: run.stop, point: point, inside: false} : null;
                    tell();
                }
            }});
        run.ride = run.aboard ? run.ride : null;
    };

    /**
     * While the guide stands: its line stays up to date, and opens again when the visitor comes back.
     *
     * @param {number} dt Seconds.
     */
    const attend = (dt) => {
        if (!run.shared) {
            run.guide.stand(dt);
        }
        const list = buttons();
        const same = run.shown && list.length === run.shown.length
            && list.every((b, i) => b.reply === run.shown[i].reply && b.answer === run.shown[i].answer);
        const near = run.aboard || run.guide.gap() <= TOUR.reopen;
        if ((!same && !run.closed) || (run.closed === 'far' && near)) {
            show();
        }
    };

    /**
     * Walk on for a frame. One who must stay and was moved off is not waited for: the ride takes them up again at the next stop.
     *
     * @param {number} dt Seconds.
     * @returns {boolean} Whether it is there, or as near as it gets.
     */
    const walk = (dt) => walker.go(run, dt, !run.aboard && run.tour.along !== 'stay' ? (way) => run.guide.sees(way, dt) : null);

    const arrive = () => {
        if (run.ride) {
            run.ride.arrive(run.guide.at(), run.guide.target(lineOf(run.tour.stops[run.stop].line).point), run.place || 0,
                run.late ? env.group.people().filter((one) => one.id !== env.group.self() && one.feet)
                    .map((one) => one.feet) : [],
                run.shared && shared ? tourPeople(env.group.people(), shared.starter).riders.length : 0);
        }
    };

    const speak = () => {
        if (!run.shared) {
            run.guide.point(lineOf(run.line));
        }
        arrive();
        show();
    };

    /**
     * Start a tour.
     *
     * @param {Object} data The character.
     * @param {number} stop The stop it begins at.
     * @param {number} way Which of its ways.
     * @returns {boolean} false when it cannot now
     */
    const start = (data, stop, way) => {
        if (inGroup()) {
            return false;
        }
        const guide = !run && env.may() ? env.guide(String(data.id)) : null;
        if (!guide) {
            return false;
        }
        run = {id: String(data.id), data: data, tour: tourOf(data, way), guide: guide, paused: false, aboard: false, ride: null};
        // This one has its own finish.
        owes.delete(run.id);
        guide.start(null, false);
        walker.prepare(run, stop);
        board();
        goTo(stop);
        return true;
    };

    const crew = createTourCrew({guide: env.guide, showing: env.showing, people: () => env.group.people(),
        reading: (line) => readingTime(line.text, line.gesture === 'point'),
        tour: (id, way) => {
            const data = env.data(id);
            const tour = data ? tourOf(data, way) : null;
            return tour ? {data: data, tour: tour} : null;
        }});

    /**
     * Ask the driver for something, or do it, when this browser drives.
     *
     * @param {string} word tourgroup.js ask()
     * @param {string} [id] The guide.
     */
    const say = (word, id = shared ? shared.id : '') => {
        if (!id) {
            return;
        }
        if (env.group.drives()) {
            ask(id, env.group.self(), word);
        } else {
            env.group.send(id, word);
        }
    };

    /**
     * Give the guide's half what somebody asks, in the browser that drives. One that has only just begun to drive takes the tour
     * over first; if it cannot yet, the tour stays as it was, and whoever asked asks again.
     *
     * @param {string} id
     * @param {string} who
     * @param {string} word
     */
    const ask = (id, who, word) => {
        if (shared && !crew.shared() && !crew.takeOver(shared, null)) {
            return;
        }
        crew.asked(id, who, word);
        took(crew.shared());
    };

    /**
     * What the room's tour is now.
     *
     * @param {Object|null} now
     */
    const took = (now) => {
        shared = now;
        if (now) {
            crew.saw(now.state.run);
        } else {
            // Whoever left that one goes along on the next.
            left = 0;
        }
    };

    /** Whether this visitor has the group's tour: its Pause, its Next and its end. */
    const leadsIt = () => !!shared && tourPeople(env.group.people(), shared.starter).leads(env.group.self());

    /**
     * Ask for a tour of the whole room. A student with a teacher there does not: the conversation goes on as one.
     *
     * @param {Object} data The character.
     * @param {number} way Which of its ways.
     * @returns {boolean} Whether it was asked.
     */
    const askStart = (data, way) => {
        const people = env.group.people();
        const me = people.find((one) => one.id === env.group.self());
        if (shared || !me || (!me.teacher && people.some((one) => one.teacher)) || !tourOf(data)
                || !env.guide(String(data.id), true)) {
            return false;
        }
        starting = {id: String(data.id), line: tourOf(data, way).stops[0].line, since: env.group.now(),
            last: env.group.now(), word: way ? 'start-' + way : 'start'};
        say(starting.word, starting.id);
        return true;
    };

    /** The bar of a group's tour, for whoever has it and for whoever is on it or has left it. */
    const groupBar = () => {
        const leads = leadsIt();
        if (!shared || (!run && !leads && left !== shared.state.run)) {
            return null;
        }
        const {state} = shared;
        const data = env.data(shared.id);
        const tour = tourOf(data, state.way);
        // A student's own tour stays theirs to go on with, when they paused it and a teacher came in.
        const held = leads || (state.paused && shared.starter === env.group.self());
        const gone = !run && left === state.run;
        return {id: shared.id, name: data.name, along: tour.along, stop: state.stop, of: tour.stops.length,
            paused: held ? state.paused : !!run && run.paused, goes: state.step === 'go',
            aboard: !!run && run.aboard, stuck: shared.stuck,
            follows: run ? run.aboard || env.follows(run.id) : leads && !gone, leads: leads, left: gone && !leads,
            waits: state.step === 'wait' && leads ? [state.have, state.of] : null};
    };

    /**
     * This visitor's part begins: they go along from where the group is.
     *
     * @returns {boolean} false while the guide is not in the room yet
     */
    const beginPart = () => {
        const data = env.data(shared.id);
        const guide = env.guide(shared.id, true);
        if (!guide) {
            return false;
        }
        guide.hushTalk();
        const late = shared.state.step !== 'go';
        run = {id: shared.id, data: data, tour: tourOf(data, shared.state.way), guide: guide, paused: false, aboard: false,
            ride: null, shared: true,
            number: shared.state.run, stop: -1, step: '', line: '', leads: false, stands: false, late: late, barred: null};
        board();
        return true;
    };

    /**
     * This visitor's part is over.
     *
     * @param {boolean} through Whether the tour itself is over: with its last line heard and nothing left to answer, it is done.
     */
    const endPart = (through) => {
        const was = run;
        const last = was.tour.stops.length - 1;
        if (through && was.stop === last && was.step !== 'go') {
            const {lines} = was.data.dialogue;
            const ending = endingFrom(lines, was.tour.stops[last].line);
            if (ending) {
                // Kept until nothing is missing, with a line in the bar that says what; or recorded now.
                owes.set(was.id, {id: was.id, dialogue: was.data.dialogue, key: was.id + '.' + was.number, ending: ending,
                    scene: env.scene(), firsts: was.tour.stops.map((stop) => (listOf(lines[stop.line].replies)[0] || {}).when),
                    hidden: false});
                lookedat = -Infinity;
                settle();
            }
        }
        was.guide.hush();
        run = null;
        env.stopFollow();
        if (was.ride) {
            was.ride.setDown();
        }
    };

    /** To where the group is now. */
    const rejoin = () => {
        if (run.step === 'go') {
            run.ride.leave();
        } else {
            arrive();
        }
    };

    /**
     * Where this visitor stands at a stop: the riders in the order of their ids, and one who comes in while the group stands
     * there behind them all, so that nobody has to move.
     *
     * @returns {number} tourride.js arrive() place: 0 is one visitor's, right before the thing
     */
    const placeNow = () => {
        const {riders} = tourPeople(env.group.people(), shared.starter);
        const mine = riders.slice().sort().indexOf(env.group.self());
        return riders.length < 2 ? 0 : 1 + mine + (run.late ? riders.length : 0);
    };

    /**
     * The guide went where this visitor may not: on they go with it once it is out again, at the next stop, or when it is open
     * to them.
     */
    const onAgain = () => {
        const {barred} = run;
        if (!barred || run.ride || run.paused) {
            return;
        }
        if (!env.ride.may(run.guide.at())) {
            barred.inside = true;
        } else if (barred.inside || barred.stop !== run.stop || env.ride.may(barred.point)) {
            board();
        }
    };

    /** Bring this visitor's part to where the group is. */
    const followGroup = () => {
        const {state} = shared;
        const goes = state.step === 'go';
        if (state.stop !== run.stop || goes !== (run.step === 'go')) {
            Object.assign(run, {stop: state.stop, step: state.step, line: run.tour.stops[state.stop].line, handed: false});
            if (goes) {
                run.late = false;
                run.guide.hush();
                if (run.ride && !run.paused) {
                    run.ride.leave();
                } else if (!run.ride && run.tour.along === 'stay' && !run.barred) {
                    board();
                }
            } else {
                run.place = placeNow();
                if (run.paused) {
                    show();
                } else {
                    speak();
                }
            }
        }
        const more = goes ? 0 : lineOfStep(state.step);
        if (more !== lineOfStep(run.step) && more) {
            // The next line at this stop, whatever aside is up.
            run.line = stopLines(run.data.dialogue.lines, run.tour, run.stop)[more] || run.line;
            run.step = state.step;
            show();
        }
        run.step = state.step;
        if (goes) {
            onAgain();
        }
        if (run.stands !== state.paused) {
            run.stands = state.paused;
            if (run.ride) {
                run.ride.hold(run.stands || run.paused);
            }
        }
    };

    /**
     * Two on one place: each browser counts the group by itself, and for a moment without a link counts fewer. The one with the
     * later id finds another place, as one who comes in late.
     */
    const standApart = () => {
        const now = env.group.now();
        if (!run.ride || !run.ride.settled() || run.paused || run.stands || now - crampedat < 1000) {
            return;
        }
        crampedat = now;
        const self = env.group.self();
        const people = env.group.people();
        const mine = people.find((one) => one.id === self);
        const {riders} = tourPeople(people, shared.starter);
        if (people.some((one) => one.id < self && one.feet && riders.includes(one.id)
                && Math.hypot(...one.feet.slice(0, 3).map((v, axis) => v - mine.feet[axis])) < CRAMPED)) {
            run.late = true;
            run.place = placeNow();
            arrive();
        }
    };

    /** Say to the driver that this visitor has nothing left to answer here; again now and then, as the driver may change. */
    const sayAnswered = () => {
        const [first] = repliesOf(run.tour.stops[run.stop].line);
        const now = env.group.now();
        if (run.step === 'go' || !first || !first.when || now - answeredat < ASK_AGAIN) {
            return;
        }
        const objective = typeof first.when.objective === 'string' ? first.when.objective : '';
        const question = objective ? env.question(objective) : null;
        // Left outside a place closed to them they cannot answer here: nobody waits, and their finish still does.
        const outside = !!run.barred && !run.ride && run.guide.gap() > TOUR.reopen;
        if (outside || env.offered([first]).length || (question && (question.answered || question.locked))) {
            answeredat = now;
            say('answered-' + run.stop);
        }
    };

    /** One who has left the tour says so again now and then: a browser that has only just begun to drive counts them as on it. */
    const sayOff = () => {
        const now = env.group.now();
        if (now - offat >= ASK_AGAIN) {
            offat = now;
            say('off');
        }
    };

    /** What was asked for and is not there yet: asked again, and given up after a while: the talk then goes on as one. */
    const keepAsking = () => {
        if (!starting) {
            return;
        }
        const now = env.group.now();
        if (shared || now - starting.since > ASK_FOR) {
            const guide = env.guide(starting.id, true);
            if (guide && shared) {
                guide.hushTalk();
            } else if (guide) {
                guide.talkOn(starting.line);
            }
            starting = null;
        } else if (now - starting.last > ASK_AGAIN) {
            starting.last = now;
            say(starting.word, starting.id);
        }
    };

    /**
     * One frame of a tour for the whole room.
     *
     * @param {number} dt Seconds.
     * @returns {boolean} false when there is no live room to have one in
     */
    const groupTurn = (dt) => {
        if (!inGroup()) {
            if (shared || (run && run.shared)) {
                // The live room was left: so is its tour.
                took(null);
                starting = null;
                crew.leave();
                if (run) {
                    endPart(false);
                }
                tell();
            }
            return false;
        }
        if (run && !run.shared) {
            // A tour of one's own, and then a live room: it is over, the room has its own.
            run.guide.hush();
            finish();
        }
        if (!env.group.drives()) {
            crew.drop();
        } else if (crew.shared() || !shared || crew.takeOver(shared, null)) {
            crew.update(dt, env.group.now());
            took(crew.shared());
        }
        keepAsking();
        partTurn(dt);
        return true;
    };

    /**
     * This visitor's part, for one frame.
     *
     * @param {number} dt Seconds.
     */
    const partTurn = (dt) => {
        const was = JSON.stringify(groupBar());
        if (run && (!shared || shared.state.run !== run.number || shared.id !== run.id)) {
            endPart(true);
        }
        if (shared) {
            point();
            const {riders} = tourPeople(env.group.people(), shared.starter);
            const mine = riders.includes(env.group.self());
            if (mine && env.group.wearing() && left !== shared.state.run) {
                // In a headset there is no bar and no line yet: they stay where they are, and may follow when it is off.
                left = shared.state.run;
            }
            if (!run && mine && left !== shared.state.run) {
                beginPart();
            } else if (!run && mine && left) {
                sayOff();
            }
        }
        if (run) {
            run.leads = leadsIt();
            followGroup();
            if (run.step !== 'go') {
                attend(dt);
                standApart();
            }
            sayAnswered();
        }
        if (JSON.stringify(groupBar()) !== was || told !== JSON.stringify(groupBar())) {
            told = JSON.stringify(groupBar());
            tell();
        }
    };

    /** Everyone in the room sees the guide point a thing out, on the tour or not. */
    const point = () => {
        const {id, state} = shared;
        const now = state.step === 'go' ? '' : state.run + '.' + state.stop + '.' + lineOfStep(state.step);
        if (now === pointed) {
            return;
        }
        const guide = env.guide(id, true);
        pointed = guide ? now : pointed;
        if (guide && now) {
            const data = env.data(id);
            const {lines} = data.dialogue;
            guide.point(lines[stopLines(lines, tourOf(data, state.way), state.stop)[lineOfStep(state.step)]] || {});
        }
    };

    const endingsOf = (data) => waysOf(tourOf(data)).map((stops) => endingFrom(data.dialogue.lines, stops[stops.length - 1].line));
    const greet = env.greet ? createTourGreet({...env.greet, running: () => !!run, busy: () => env.busy(),
        may: () => (env.greet.may || env.may)() && !inGroup() && !env.greet.closed(),
        who: () => (wanted ? null : greeterOf(env.greet.people(), tourOf, endingsOf, env.greet.recorded))}) : null;

    /**
     * The tours that begin without a reply: the one a preview asks for, and one that begins on arrival.
     *
     * @param {number} dt Seconds.
     */
    const beginnings = (dt) => {
        if (wanted && start(wanted.data, tourOf(wanted.data, wanted.way).stops.findIndex((stop) => stop.line === wanted.line),
            wanted.way)) {
            wanted = null;
        }
        if (greet) {
            greet.update(dt);
        }
    };

    const api = {
        takes(data, to, from) {
            const way = startsTour(data, to, from) ? wayWith(data, to) : -1;
            const takes = way >= 0 && (inGroup() ? askStart(data, way) : start(data, 0, way));
            if (way >= 0) {
                // Answered: the ride has the visitor now, or no tour comes of it here (a headset) and they are free.
                api.ended(String(data.id));
            }
            return takes;
        },

        /**
         * Begin a tour at one of its stops ("Try the tour" in the room editor).
         *
         * @param {Object} data The character.
         * @param {string} line The stop's line.
         * @returns {boolean} false when it has no such stop
         */
        begin(data, line) {
            const way = wayWith(data, line);
            wanted = way >= 0 ? {data: data, line: line, way: way} : null;
            if (wanted && greet) {
                greet.free();
            }
            return !!wanted;
        },

        running: () => (run ? run.id : ''),

        update(dt) {
            if (env.group) {
                settle();
            }
            if (env.group && groupTurn(dt)) {
                return;
            }
            beginnings(dt);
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
            if (run.step === 'go') {
                onAgain();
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
            if (run.shared && onward(reply)) {
                say('next-' + run.stop);
                return;
            }
            if (run.shared && run.leads && reply === repliesOf(run.line)[0] && following()) {
                say('on-' + run.stop);
                return;
            }
            if (typeof reply.end === 'string') {
                // Over first: what the ending sets off may hide the guide, or open a line of somebody near.
                const {guide} = run;
                finish();
                guide.finish(reply.end);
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
            if (!run.shared) {
                run.guide.point(lineOf(run.line));
            }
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
            if (shared && leadsIt()) {
                say('pause');
                return;
            }
            if (run && !run.paused) {
                run.paused = true;
                if (run.ride) {
                    run.ride.hold(true);
                }
                tell();
            }
        },

        goOn() {
            if (shared && (leadsIt() || (shared.state.paused && shared.starter === env.group.self()))) {
                say('resume');
                return;
            }
            if (!run || !run.paused) {
                return;
            }
            run.paused = false;
            if (run.ride) {
                run.ride.hold(run.shared && run.stands);
                if (run.shared) {
                    // The group has gone on meanwhile: to it, by the way there.
                    rejoin();
                }
            } else if (run.tour.along === 'stay') {
                api.back();
            }
            tell();
        },

        /** On again after stepping off; on one's own, follow the guide. */
        back() {
            if (!run && shared && left === shared.state.run) {
                left = 0;
                say('back');
                return;
            }
            if (!run || run.aboard) {
                return;
            }
            if (run.tour.along === 'own' || !env.ride) {
                env.follow(run.id);
            } else {
                board();
                if (run.ride && run.step !== 'go') {
                    arrive();
                }
            }
            tell();
        },

        /** The next stop, as whoever has the tour of a group asks from the bar. */
        skip() {
            if (shared) {
                say('next-' + shared.state.stop);
            }
        },

        leave() {
            if (shared) {
                if (leadsIt()) {
                    say('end');
                } else {
                    stepOut();
                }
                tell();
                return;
            }
            if (run) {
                run.guide.hush();
                finish();
            }
        },

        /** A headset cannot show the bar or the lines yet: the tour waits, and the visitor is on their own feet. */
        headset() {
            if (run && run.shared) {
                stepOut();
                tell();
                return;
            }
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
            if (run) {
                // By themselves now, and not taken on again unasked.
                run.barred = null;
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

        holds: () => (!!run && run.aboard && run.tour.along === 'stay') || (!!greet && greet.holds()),

        /**
         * Whether a guide's opening question stays until it is answered.
         *
         * @param {string} [id] The guide; any of the room without it.
         * @returns {boolean}
         */
        asks: (id) => !!greet && (id === undefined ? greet.holds() : greet.asks(id)),

        /**
         * A talk came to an ending.
         *
         * @param {string} id Whose.
         */
        ended: (id) => greet && greet.ended(id),

        /** Nobody is held and no tour begins by itself: a preview that starts somewhere in the story. */
        free: () => greet && greet.free(),

        /**
         * Whether a character is running a tour now.
         *
         * @param {string} id
         * @returns {boolean}
         */
        runs(id) {
            const tour = api.isOn(id) ? tourOf(env.data(id)) : null;
            return !!tour && tour.pace === 'run' && tour.along !== 'own';
        },

        /** Answer what the finish waits for. */
        answer() {
            const bar = owesBar();
            if (bar && bar.task) {
                env.ask(bar.task);
            }
        },

        /** Out of sight; the finish is recorded all the same once nothing is missing. */
        dismiss() {
            const bar = owesBar();
            if (bar) {
                owes.get(bar.id).hidden = true;
                tell();
            }
        },

        /** The room is left. */
        end() {
            wanted = null;
            if (greet) {
                greet.leave();
            }
            took(null);
            starting = null;
            crew.drop();
            if (run) {
                const ride = run.ride;
                run = null;
                if (ride) {
                    ride.setDown();
                }
            }
            tell();
        },

        /**
         * Someone in the room asks something of the tour (the browser that drives).
         *
         * @param {string} id The guide.
         * @param {string} who Their peer id.
         * @param {string} word tourgroup.js ask()
         */
        asked(id, who, word) {
            if (inGroup() && env.group.drives()) {
                ask(id, who, word);
            }
        },

        /**
         * The tour of the whole room as shared state (characters.js turnKeys()).
         *
         * @returns {Object}
         */
        keys() {
            const now = crew.shared() || shared;
            return now ? {['tour:' + now.id + '#0']: packTour(now.state), ['tour:' + now.id + '#1']: now.starter} : {};
        },

        /**
         * Take the tour from the driver's shared state (a follower). None in it: it is over.
         *
         * @param {Object} state
         */
        apply(state) {
            const key = Object.keys(state).find((one) => /^tour:.+#0$/.test(one));
            const id = key ? key.slice(5, -2) : '';
            const data = id ? env.data(id) : null;
            const tour = data ? tourOf(data) : null;
            const now = tour ? unpackTour(state[key], waysOf(tour).map((stops) => stops.length)) : null;
            took(now ? {id: id, state: now, starter: String(state['tour:' + id + '#1'] || ''), stuck: false} : null);
        },

        /**
         * Whether a character is on a tour with the room, wherever it is walked.
         *
         * @param {string} id
         * @returns {boolean}
         */
        goesOn: (id) => !!shared && shared.id === id,

        /**
         * Whether a character is on a tour now, this visitor's own or the room's.
         *
         * @param {string} id
         * @returns {boolean}
         */
        isOn: (id) => api.goesOn(id) || (!!run && run.id === id),

        /**
         * This browser drives now: it walks the guide on (characters.js handOver()).
         *
         * @param {string} id
         * @param {Object|null} home The guide's post {at, facing}.
         * @returns {boolean}
         */
        takeOver: (id, home) => !!shared && shared.id === id && crew.takeOver(shared, home),

        state: () => (run ? {id: run.id, stop: run.stop, step: run.step, line: run.line, paused: run.paused, aboard: run.aboard,
            stuck: !!run.stuck} : null),
    };
    return api;
};
