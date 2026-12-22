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

/** The steps of a stop: on the way there, saying its line, waiting for the group to answer its question. */
export const GROUP_STEPS = Object.freeze(['go', 'say', 'wait']);

/**
 * How long (ms) the group waits: for everyone's answer at a question; and paused, once the teacher who paused has left the
 * room and no other teacher is there.
 */
export const GROUP = Object.freeze({answers: 90000, alone: 30000});

/** The most a run's number goes to before it starts again. */
const RUNS = 1000;

/**
 * A group's state as one short text.
 *
 * @param {Object} state {run, stop, step, paused, have, of}
 * @returns {string} '3.2.wait.0.5-7'
 */
export const packTour = (state) => [state.run, state.stop, state.step, state.paused ? 1 : 0, state.have + '-' + state.of].join('.');

/**
 * The state in such a text.
 *
 * @param {*} text
 * @param {number} stops How many stops the tour has.
 * @returns {Object|null} {run, stop, step, paused, have, of}, or null: not one of this tour
 */
export const unpackTour = (text, stops) => {
    const found = /^([0-9]{1,3})\.([0-9]{1,2})\.([a-z]+)\.([01])\.([0-9]{1,3})-([0-9]{1,3})$/.exec(String(text));
    if (!found || Number(found[2]) >= stops || !GROUP_STEPS.includes(found[3])) {
        return null;
    }
    return {run: Number(found[1]), stop: Number(found[2]), step: found[3], paused: found[4] === '1', have: Number(found[5]),
        of: Number(found[6])};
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
 *     riders say again what they have answered.
 * @returns {Object} {ask(who, word, people), tick(now), state(), starter()}
 */
export const createGroup = (stops, from = null) => {
    // {run, stop, step, paused, answered: Set of ids, off: Set of ids who left it, since (ms this step has lasted), alone (ms)}
    const begun = (run, stop, step, paused) => ({run: run, stop: stop, step: step, paused: paused, answered: new Set(),
        off: new Set(), lasted: 0, alone: 0});
    let run = from && from.state ? begun(from.state.run, from.state.stop, from.state.step, from.state.paused) : null;
    let starter = run ? String(from.starter || '') : '';
    let last = run ? run.run : 0;
    let counted = {have: 0, of: 0};
    let at = null;

    const count = (people) => {
        const riders = tourPeople(people, starter).riders.filter((id) => !run.off.has(id));
        counted = {have: riders.filter((id) => run.answered.has(id)).length, of: riders.length};
        return riders;
    };

    const goTo = (stop) => {
        Object.assign(run, {stop: stop, step: 'go', lasted: 0, answered: new Set()});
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
        end: () => {
            run = null;
            starter = '';
            return 'end';
        },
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
        on: (stop, who) => {
            run.off.delete(who);
            return '';
        },
    };

    return {
        /**
         * Someone asks for something. What they may not ask, or what is over already, changes nothing.
         *
         * @param {string} who
         * @param {string} word start, pause, resume, end, next-<stop>, answered-<stop>, off, on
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
                return leads(who) ? LEADS[verb](stop) : '';
            }
            return Object.hasOwn(RIDES, verb) && riders.includes(who) ? RIDES[verb](stop, who) : '';
        },

        /**
         * One frame.
         *
         * @param {Object} now {ms (a clock, not summed frames: a slow page reads as fast), people, arrived (the guide is there),
         *     reading (ms the line is read), question (whether the stop waits for an answer), busy (the guide cannot go on now)}
         * @returns {string} What happens now: 'say' (it is there: speak), 'go' (on to the state's stop), 'end', 'resume', or ''
         */
        tick(now) {
            const passed = at === null ? 0 : Math.max(0, now.ms - at);
            at = now.ms;
            if (!run) {
                return '';
            }
            const teachers = now.people.some((one) => one.teacher);
            if (starter ? !now.people.some((one) => one.id === starter) : !count(now.people).length && !teachers) {
                // Whoever had it has left, or nobody is there any more.
                return LEADS.end();
            }
            count(now.people);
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
            if (run.lasted < now.reading && run.step === 'say') {
                return '';
            }
            const waits = now.question && counted.of > 0 && counted.have < counted.of;
            if (waits && run.step === 'say') {
                Object.assign(run, {step: 'wait', lasted: 0});
                return '';
            }
            return waits && run.lasted < GROUP.answers ? '' : moveOn();
        },

        /**
         * The group now.
         *
         * @returns {Object|null} {run, stop, step, paused, have, of}, or null: no tour
         */
        state: () => (run ? {run: run.run, stop: run.stop, step: run.step, paused: run.paused, have: counted.have, of: counted.of}
            : null),

        /**
         * The student who has it, or '' (a teacher's, or none).
         *
         * @returns {string}
         */
        starter: () => starter,
    };
};
