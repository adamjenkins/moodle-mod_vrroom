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
 * Tests of the rules of a guided tour for a whole live room (vrroomruntime_builtin/tourgroup): who may do what, when the
 * group goes on, and what a new driver goes on from (DESIGN-guided-tour-2026-12-22, "Live groups").
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tourgroup.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {GROUP, createGroup, packTour, tourPeople, unpackTour} from 'vrroomruntime_builtin/tourgroup';
import {encode, decode} from 'vrroomruntime_builtin/live/codec';

const TEACHER = {id: 'tea', teacher: true};
const ANN = {id: 'ann', teacher: false};
const BOB = {id: 'bob', teacher: false};
const CLASS = [TEACHER, ANN, BOB];

/**
 * A group with a clock: three stops, the second with a question, each line read in 5 s.
 *
 * @param {Object[]} people
 * @param {Object} [from] As createGroup().
 * @returns {Object} {group, people, run(seconds, step) → what happened, ask(who, word)}
 */
const tour = (people, from = null) => {
    const r = {group: createGroup(3, from), people: people, ms: 1e6, arrived: true, busy: false,
        ask: (who, word) => r.group.ask(who, word, r.people),
        run: (seconds, step = 0.1) => {
            const did = [];
            for (const end = r.ms + seconds * 1000; r.ms < end - 1e-6;) {
                r.ms += step * 1000;
                const state = r.group.state();
                did.push(r.group.tick({ms: r.ms, people: r.people, arrived: r.arrived, reading: 5000, busy: r.busy,
                    question: !!state && state.stop === 1}));
            }
            return did.filter((what) => what);
        }};
    r.run(0.1);
    return r;
};

test('a teacher starts it, everyone goes along, and it goes from stop to stop by itself to its end', () => {
    const r = tour(CLASS);
    assert.equal(r.ask('tea', 'start'), 'go');
    assert.deepEqual(r.run(5.5), ['say', 'go', 'say'], 'the first line read, on, and the second begun');
    ['ann', 'bob'].forEach((who) => r.ask(who, 'answered-1'));
    assert.deepEqual(r.run(12).slice(-1), ['end']);
    assert.equal(r.group.state(), null);
});

test('with a teacher there, a student neither starts, pauses, moves on nor ends it', () => {
    const r = tour(CLASS);
    assert.equal(r.ask('ann', 'start'), '');
    assert.equal(r.group.state(), null);
    r.ask('tea', 'start');
    r.run(1);
    ['pause', 'next-0', 'end'].forEach((word) => assert.equal(r.ask('ann', word), '', word));
    assert.deepEqual([r.group.state().stop, r.group.state().paused], [0, false]);
    assert.equal(r.ask('nobody', 'end'), '', 'nor someone who is not in the room');
});

test('with no teacher, whoever starts it has it, and nobody else is taken along', () => {
    const r = tour([ANN, BOB]);
    assert.equal(r.ask('ann', 'start'), 'go');
    r.run(1);
    assert.deepEqual([r.group.starter(), r.group.state().of], ['ann', 1]);
    assert.equal(r.ask('bob', 'pause'), '');
    assert.equal(r.ask('bob', 'start'), '', 'one tour at a time');
    assert.equal(r.ask('ann', 'pause'), 'pause');
    r.ask('ann', 'resume');
    r.people = [BOB];
    assert.deepEqual(r.run(0.5), [], 'a link down for a moment is no leaving');
    r.people = [ANN, BOB];
    r.run(1);
    r.people = [BOB];
    assert.deepEqual(r.run(GROUP.gone / 1000 + 0.5), ['end'], 'she left: nobody has it');
});

test('a teacher who comes in during a student\'s tour may stop it, and is not taken along', () => {
    const r = tour([ANN, BOB]);
    r.ask('ann', 'start');
    r.people = CLASS;
    r.run(1);
    assert.equal(r.group.state().of, 1);
    assert.equal(r.ask('ann', 'pause'), '', 'the teacher has the room now');
    assert.equal(r.ask('tea', 'end'), 'end');
});

test('Next pressed twice, or by two teachers at once, skips nothing', () => {
    const r = tour([...CLASS, {id: 'second', teacher: true}]);
    r.ask('tea', 'start');
    r.run(1);
    assert.equal(r.ask('tea', 'next-0'), 'go');
    assert.equal(r.ask('second', 'next-0'), '', 'it has left that stop');
    assert.equal(r.group.state().stop, 1);
    r.arrived = false;
    r.run(1);
    assert.equal(r.ask('tea', 'next-1'), '', 'nor the stop it is still on its way to');
});

test('at a question it waits for everyone aboard, however many there are, or until 90 s are over', () => {
    const r = tour(CLASS);
    r.ask('tea', 'start');
    r.run(11);
    assert.deepEqual([r.group.state().stop, r.group.state().step, r.group.state().have, r.group.state().of], [1, 'wait', 0, 2]);
    r.ask('ann', 'answered-1');
    r.ask('ann', 'answered-1');
    r.run(3);
    assert.deepEqual([r.group.state().have, r.group.state().stop], [1, 1], 'one of two, once');
    r.ask('bob', 'answered-0');
    r.run(1);
    assert.equal(r.group.state().stop, 1, 'an answer to another stop is none to this');
    r.ask('bob', 'answered-1');
    r.run(0.3);
    assert.equal(r.group.state().stop, 2);
    const slow = tour(CLASS);
    slow.ask('tea', 'start');
    slow.run(11);
    slow.run(GROUP.answers / 1000 - 3);
    assert.equal(slow.group.state().stop, 1);
    slow.run(4);
    assert.equal(slow.group.state().stop, 2, 'nobody holds the class for ever');
});

test('one who leaves the tour, or the room, is not waited for; one who comes in is', () => {
    const r = tour(CLASS);
    r.ask('tea', 'start');
    r.run(11);
    r.ask('ann', 'answered-1');
    r.ask('bob', 'off');
    r.run(0.3);
    assert.equal(r.group.state().stop, 2, 'bob stepped off');
    const s = tour(CLASS);
    s.ask('tea', 'start');
    s.run(11);
    s.ask('ann', 'answered-1');
    s.people = [...CLASS, {id: 'cat', teacher: false}];
    s.run(0.2);
    assert.deepEqual([s.group.state().have, s.group.state().of], [1, 3]);
    s.people = [TEACHER, ANN];
    s.run(0.3);
    assert.equal(s.group.state().stop, 2);
});

test('paused it stands; a teacher who paused and left does not leave the class standing', () => {
    const r = tour(CLASS);
    r.ask('tea', 'start');
    r.run(1);
    r.ask('tea', 'pause');
    assert.deepEqual(r.run(60), [], 'for as long as the teacher likes');
    r.people = [ANN, BOB];
    assert.deepEqual(r.run(GROUP.alone / 1000 - 1), []);
    assert.deepEqual(r.run(1.5), ['resume']);
});

test('a slow page reads no slower: the same tour at 20 and at 2 frames a second', () => {
    const ends = [0.05, 0.5].map((step) => {
        const r = tour([TEACHER, ANN]);
        r.ask('tea', 'start');
        r.ask('ann', 'answered-1');
        let seconds = 0;
        while (r.group.state() && seconds < 300) {
            r.run(1, step);
            r.ask('ann', 'answered-1');
            seconds++;
        }
        return seconds;
    });
    assert.ok(Math.abs(ends[0] - ends[1]) <= 3, `${ends} s`);
});

test('a new driver goes on from what travelled; the answers come again', () => {
    const r = tour(CLASS);
    r.ask('tea', 'start');
    r.run(11);
    r.ask('ann', 'answered-1');
    r.run(0.1);
    const text = packTour(r.group.state());
    assert.equal(text, '1.1.wait.0.1-2');
    const next = tour(CLASS, {state: unpackTour(text, 3), starter: r.group.starter()});
    assert.deepEqual([next.group.state().stop, next.group.state().step, next.group.state().run], [1, 'wait', 1]);
    ['ann', 'bob'].forEach((who) => next.ask(who, 'answered-1'));
    next.run(0.3);
    assert.equal(next.group.state().stop, 2);
    const again = createGroup(3, null, next.group.state().run);
    again.ask('tea', 'start', CLASS);
    assert.equal(again.state().run, 2, 'the next tour in the room has another number');
});

test('what travels fits the room\'s shared state, and nonsense is refused', () => {
    const state = {run: 999, stop: 11, step: 'wait', paused: true, have: 50, of: 50};
    const sent = decode('state', encode('state', {t: 'w', sc: 'hall', n: 1, s: {'tour:anna#0': packTour(state)}}));
    assert.deepEqual(unpackTour(sent.s['tour:anna#0'], 12), state);
    ['', null, 'x', '1.1.fly.0.0-0', '1.3.go.0.0-0', '1.1.go.2.0-0', '1.1.go.0.0', '1.1.go.0.0-0; x'].forEach((text) =>
        assert.equal(unpackTour(text, 3), null, String(text)));
    // Another way of the tour travels last; without it, the first.
    const second = {...state, stop: 1, way: 1};
    const other = decode('state', encode('state', {t: 'w', sc: 'hall', n: 1, s: {'tour:anna#0': packTour(second)}}));
    assert.deepEqual(unpackTour(other.s['tour:anna#0'], [1, 2]), second);
    assert.equal(unpackTour(packTour(second), [2, 1]), null, 'that way has no second stop');
    assert.equal(unpackTour(packTour(second), 3), null, 'nor has the tour a second way');
    assert.equal(createGroup(2, null, 0, 1).state(), null);
    const r = tour(CLASS);
    r.ask('tea', 'start');
    ['constructor', 'toString', 'next', 'next-99', '', null, 'start-0'].forEach((word) =>
        assert.doesNotThrow(() => r.ask('tea', word), String(word)));
    assert.equal(r.group.state().stop, 0);
    assert.deepEqual(tourPeople([], '').riders, []);
});

test('the lines after a stop\'s own are said one by one, and Next leaves them all', () => {
    const group = createGroup(2);
    const people = [TEACHER, ANN];
    let ms = 0;
    const tick = (seconds) => {
        const did = [];
        for (let i = 0; i < seconds * 10; i++) {
            ms += 100;
            did.push(group.tick({ms: ms, people: people, arrived: true, reading: 2000, question: false, more: 2, choice: false}));
        }
        return did.filter((what) => what);
    };
    group.ask('tea', 'start', people);
    assert.deepEqual(tick(6.5), ['say', 'more', 'more', 'go', 'say']);
    tick(2.2);
    assert.equal(group.state().step, 'more1');
    assert.deepEqual(unpackTour(packTour(group.state()), 2).step, 'more1', 'and it travels');
    group.ask('tea', 'on-1', people);
    assert.deepEqual(tick(0.1), ['more'], 'the next line at once, as asked');
    assert.equal(group.ask('tea', 'next-1', people), 'end');
});

test('one who goes alone chooses where there is a choice; a class goes on by itself', () => {
    const after = (people, who) => {
        const group = createGroup(2);
        group.ask(who, 'start', people);
        for (let ms = 0; ms < 60000; ms += 100) {
            group.tick({ms: ms, people: people, arrived: true, reading: 2000, question: false, more: 0, choice: true});
        }
        return group.state();
    };
    assert.equal(after([ANN], 'ann').stop, 0, 'she has all the time she likes');
    assert.equal(after([TEACHER, ANN], 'tea'), null);
});
