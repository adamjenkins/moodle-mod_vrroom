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
 * A guided tour for everyone in a live room (tour.js runs one visitor's part of it): the rules of the group, with no room,
 * no page and no messages in it. The browser that drives the room keeps the group; the others see its state.
 *
 * With a teacher in the room, only teachers start, pause, move on and end the tour, and every student is taken along. With
 * none, whoever starts it has it: only they go along, and only they may do those things.
 *
 * What travels is short (one shared value holds 64 characters): packTour(), and the peer id of a student who started it.
 *
 * @module     vrroomruntime_builtin/tourgroup
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The steps of a stop: on the way there, saying its line, waiting for the group to answer its question, and then the lines on
 * the way to the next stop, one after the other ("Yes, a suitcase!"; tourwalk.js stopLines()).
 */
export const GROUP_STEPS = Object.freeze(['go', 'say', 'wait', 'more1', 'more2', 'more3']);

/**
 * Which of a stop's lines a step says.
 *
 * @param {string} step
 * @returns {number} 0: the stop's own; 1 to 3: those after it
 */
export const lineOfStep = (step) => (/^more[1-3]$/.test(step) ? Number(step.slice(4)) : 0);

/**
 * How long (ms) the group waits: for everyone's answer at a question; and paused, once the teacher who paused has left the
 * room and no other teacher is there; and for whoever has the tour, when their link is down (a moment without it is no
 * leaving).
 */
export const GROUP = Object.freeze({answers: 90000, alone: 30000, gone: 8000});

/** The most a run's number goes to before it starts again. */
const RUNS = 1000;

/**
 * A group's state as one short text.
 *
 * @param {Object} state {run, stop, step, paused, have, of, way (which way it goes, none for the first)}
 * @returns {string} '3.2.wait.0.5-7'; '3.2.wait.0.5-7.1' on the second way
 */
export const packTour = (state) => [state.run, state.stop, state.step, state.paused ? 1 : 0, state.have + '-' + state.of]
    .concat(state.way ? [state.way] : []).join('.');

/**
 * The state in such a text.
 *
 * @param {*} text
 * @param {number|number[]} stops How many stops the tour has, on each of its ways.
 * @returns {Object|null} {run, stop, step, paused, have, of, way (only on another than the first)}, or null: not one of this tour
 */
export const unpackTour = (text, stops) => {
    const found = /^([0-9]{1,3})\.([0-9]{1,2})\.([a-z]+[1-3]?)\.([01])\.([0-9]{1,3})-([0-9]{1,3})(?:\.([1-9]))?$/
        .exec(String(text));
    const way = found ? Number(found[7] || 0) : 0;
    if (!found || !(Number(found[2]) < [].concat(stops)[way]) || !GROUP_STEPS.includes(found[3])) {
        return null;
    }
    return {run: Number(found[1]), stop: Number(found[2]), step: found[3], paused: found[4] === '1', have: Number(found[5]),
        of: Number(found[6]), ...(way ? {way: way} : {})};
};

/**
 * Who has a tour: whose Pause and Next count, and who is taken along.
 *
 * @param {Object[]} people Everyone in the room: [{id, teacher}].
 * @param {string} starter The student who started it with no teacher there, or ''.
 * @returns {Object} {leads(id) → boolean, riders: [id]}
 */
export const tourPeople = (people, starter) => {
    const teachers = people.filter((one) => one.teacher).map((one) => one.id);
    const students = people.filter((one) => !one.teacher).map((one) => one.id);
    return {leads: (id) => (teachers.length ? teachers.includes(id) : id === starter && students.includes(id)),
        riders: starter ? students.filter((id) => id === starter) : students};
};

/**
 * The group of a tour, in the browser that drives the room.
 *
 * @param {number} stops How many stops the tour has.
 * @param {Object} [from] The state another browser had: {state (unpackTour()), starter}; a new driver goes on from it, and the
 *     riders say again what they have answered, and those who left that they did.
 * @param {number} [before] The number of the last run in this room: the next one has another.
 * @param {number} [way] Which of the tour's ways it goes.
 * @returns {Object} {ask(who, word, people), tick(now), riders(people), state(), starter()}
 */
export const createGroup = (stops, from = null, before = 0, way = 0) => {
    // {run, stop, step, paused, answered: Set of ids, off: Set of ids who left it, since (ms this step has lasted), alone (ms)}
    const begun = (run, stop, step, paused) => ({run: run, stop: stop, step: step, paused: paused, answered: new Set(),
        off: new Set(), lasted: 0, alone: 0, gone: 0, skip: false});
    let run = from && from.state ? begun(from.state.run, from.state.stop, from.state.step, from.state.paused) : null;
    let starter = run ? String(from.starter || '') : '';
    let last = run ? run.run : before;
    let counted = {have: 0, of: 0};
    let at = null;

    const count = (people) => {
        const riders = tourPeople(people, starter).riders.filter((id) => !run.off.has(id));
        counted = {have: riders.filter((id) => run.answered.has(id)).length, of: riders.length};
        return riders;
    };

    const goTo = (stop) => {
        Object.assign(run, {stop: stop, step: 'go', lasted: 0, answered: new Set(), skip: false});
    };

    /** Leave the current stop: for the next one, or home after the last. */
    const moveOn = () => {
        if (run.stop + 1 >= stops) {
            run = null;
            starter = '';
            return 'end';
        }
        goTo(run.stop + 1);
        return 'go';
    };

    /** What may be asked by whoever has the tour. next names the stop it leaves: pressed twice, it skips nothing. */
    const LEADS = {
        pause: () => {
            run.paused = true;
            return 'pause';
        },
        resume: () => {
            run.paused = false;
            return 'resume';
        },
        next: (stop) => (stop === run.stop && run.step !== 'go' ? moveOn() : ''),
        // The line there is over: what comes after it, without waiting for its time or for answers.
        on: (stop) => {
            run.skip = stop === run.stop && run.step !== 'go';
            return '';
        },
        end: () => {
            run = null;
            starter = '';
            return 'end';
        },
    };

    /**
     * Whether the group is not done with the line now: it is still read, or waits for answers; and someone who goes alone
     * chooses for themselves where there is a choice.
     *
     * @param {Object} now As tick().
     * @returns {boolean}
     */
    const stays = (now) => {
        if (run.skip) {
            return false;
        }
        if (run.step !== 'wait' && run.lasted < now.reading) {
            return true;
        }
        if (lineOfStep(run.step)) {
            return false;
        }
        if (now.question && counted.of > 0 && counted.have < counted.of) {
            if (run.step === 'say') {
                Object.assign(run, {step: 'wait', lasted: 0});
            }
            return run.lasted < GROUP.answers;
        }
        return !!now.choice && !!starter;
    };

    /**
     * The stop's next line, or on to the next stop.
     *
     * @param {number} more How many lines come after the stop's own.
     * @returns {string} 'more', 'go' or 'end'
     */
    const nextLine = (more) => {
        const at = lineOfStep(run.step);
        if (at >= Math.min(more, 3)) {
            return moveOn();
        }
        Object.assign(run, {step: 'more' + (at + 1), lasted: 0, skip: false});
        return 'more';
    };

    /**
     * Paused: a teacher who has gone does not leave the group standing for ever.
     *
     * @param {boolean} led Whether someone who may go on is there.
     * @param {number} passed ms
     * @returns {string} 'resume', or ''
     */
    const stand = (led, passed) => {
        run.alone = led ? 0 : run.alone + passed;
        if (run.alone < GROUP.alone) {
            return '';
        }
        run.alone = 0;
        return LEADS.resume();
    };

    /** What everyone on it may say, for themselves. */
    const RIDES = {
        answered: (stop, who) => {
            if (stop === run.stop) {
                run.answered.add(who);
            }
            return '';
        },
        off: (stop, who) => {
            run.off.add(who);
            return '';
        },
        back: (stop, who) => {
            run.off.delete(who);
            return '';
        },
    };

    return {
        /**
         * Someone asks for something. What they may not ask, or what is over already, changes nothing.
         *
         * @param {string} who
         * @param {string} word start (start-<way>), pause, resume, end, next-<stop>, on-<stop> (its next line),
         *     answered-<stop>, off, back
         * @param {Object[]} people As tourPeople().
         * @returns {string} What happens now: 'go' (on to the state's stop), 'pause', 'resume', 'end', or ''
         */
        ask(who, word, people) {
            const [, verb, number] = /^([a-z]+)(?:-([0-9]{1,2}))?$/.exec(String(word)) || [];
            const asker = people.find((one) => one.id === who);
            if (!verb || !asker) {
                return '';
            }
            if (verb === 'start') {
                if (run || (!asker.teacher && people.some((one) => one.teacher))) {
                    return '';
                }
                last = last % (RUNS - 1) + 1;
                run = begun(last, 0, 'go', false);
                starter = asker.teacher ? '' : who;
                count(people);
                return 'go';
            }
            if (!run) {
                return '';
            }
            const {leads, riders} = tourPeople(people, starter);
            const stop = number === undefined ? null : Number(number);
            if (Object.hasOwn(LEADS, verb)) {
                // What a student paused they may go on with, a teacher who has come in or not.
                return leads(who) || (verb === 'resume' && who === starter) ? LEADS[verb](stop) : '';
            }
            return Object.hasOwn(RIDES, verb) && riders.includes(who) ? RIDES[verb](stop, who) : '';
        },

        /**
         * One frame.
         *
         * @param {Object} now {ms (a clock, not summed frames: a slow page reads as fast), people, arrived (the guide is there),
         *     reading (ms the line is read), question (whether the stop waits for an answer), more (how many lines come after the
         *     stop's own), choice (whether one chooses among replies there), busy (the guide cannot go on now)}
         * @returns {string} What happens now: 'say' (it is there: speak), 'more' (the next line), 'go' (on to the state's stop),
         *     'end', 'resume', or ''
         */
        tick(now) {
            const passed = at === null ? 0 : Math.max(0, now.ms - at);
            at = now.ms;
            if (!run) {
                return '';
            }
            const teachers = now.people.some((one) => one.teacher);
            count(now.people);
            if (starter ? !now.people.some((one) => one.id === starter) : !counted.of && !teachers) {
                // Whoever had it has left, or nobody is there any more: it stands, and is over when they do not come back.
                run.gone += passed;
                return run.gone < GROUP.gone ? '' : LEADS.end();
            }
            run.gone = 0;
            if (run.paused) {
                return stand(teachers || !!starter, passed);
            }
            if (now.busy) {
                return '';
            }
            run.lasted += passed;
            if (run.step === 'go') {
                if (!now.arrived) {
                    return '';
                }
                Object.assign(run, {step: 'say', lasted: 0});
                return 'say';
            }
            return stays(now) ? '' : nextLine(now.more || 0);
        },

        /**
         * The group now.
         *
         * @returns {Object|null} {run, stop, step, paused, have, of, way (none for the first)}, or null: no tour
         */
        state: () => (run ? {run: run.run, stop: run.stop, step: run.step, paused: run.paused, have: counted.have, of: counted.of,
            ...(way ? {way: way} : {})} : null),

        /**
         * Who is on it now: taken along, or coming on foot, and has not left it.
         *
         * @param {Object[]} people
         * @returns {string[]}
         */
        riders: (people) => (run ? tourPeople(people, starter).riders.filter((id) => !run.off.has(id)) : []),

        /**
         * The student who has it, or '' (a teacher's, or none).
         *
         * @returns {string}
         */
        starter: () => starter,
    };
};
