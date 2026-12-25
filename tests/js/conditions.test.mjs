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
 * Tests of the airport round's conditions and room clock in the browser (conditions.js, DESIGN-airport-round §1, §2,
 * §5): holds() against the fixture the PHP twin runs too, the clock's times at each time pressure, {time:name} written
 * as HH:MM in the user's zone, and a conversation opening at the first start entry that holds.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/conditions.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {holds, clockTimes, fillTimes, isCondition, usableZone, firstHolding, clockOf} from '../../runtime/builtin/amd/src/conditions.js';
import {scriptedSource, startLineOf} from '../../runtime/builtin/amd/src/characters.js';

const FIXTURE = new URL('../fixtures/conditions/cases.json', import.meta.url);

/**
 * The fixture's holds cases: {base_facts, holds: [{name, condition, holds, facts?}]}; a case without facts uses
 * base_facts, one with facts those alone.
 *
 * @returns {Object[]} [{name, condition, facts, expected}]
 */
const fixtureCases = () => {
    const raw = JSON.parse(readFileSync(FIXTURE, 'utf8'));
    return raw.holds.map((c, i) => ({name: c.name || `case ${i}`, condition: c.condition,
        facts: c.facts === undefined ? raw.base_facts : c.facts, expected: c.holds}));
};

test('holds() gives what the shared fixture says (the PHP conditions::holds() runs the same cases)', () => {
    const cases = fixtureCases();
    assert.ok(cases.length > 0);
    cases.forEach((c) => {
        assert.equal(typeof c.expected, 'boolean', `${c.name}: the case says whether it holds`);
        assert.equal(holds(c.condition, c.facts), c.expected, c.name);
    });
});

test('holds(): atoms, logic, the clock, and what is not a condition', () => {
    const facts = {used: new Set(['c1-Ok', 'bag']), objectives: ['o1'], activities: [12], rules: ['hr-security'],
        times: {boarding: 480, departure: null}, now: 500};
    assert.equal(holds({ending: 'c1-Ok'}, facts), true);
    assert.equal(holds({object: 'bag'}, facts), true);
    assert.equal(holds({object: 'coat'}, facts), false);
    assert.equal(holds({objective: 'o1'}, facts), true);
    assert.equal(holds({activity: 12}, facts), true);
    assert.equal(holds({activity: '12'}, facts), false);
    assert.equal(holds({rule: 'hr-security'}, facts), true);
    assert.equal(holds({time: 'boarding', is: 'after'}, facts), true);
    assert.equal(holds({time: 'boarding', is: 'before'}, facts), false);
    // A time that never comes is always before; one the clock has not, too.
    assert.equal(holds({time: 'departure', is: 'before'}, facts), true);
    assert.equal(holds({time: 'departure', is: 'after'}, facts), false);
    assert.equal(holds({time: 'lunch', is: 'before'}, facts), true);
    assert.equal(holds({not: {objective: 'o2'}}, facts), true);
    assert.equal(holds({all: [{objective: 'o1'}, {rule: 'hr-security'}]}, facts), true);
    assert.equal(holds({all: [{objective: 'o1'}, {objective: 'o2'}]}, facts), false);
    assert.equal(holds({any: [{objective: 'o2'}, {object: 'bag'}]}, facts), true);
    // Not conditions: two keys, an unknown key, empty logic, nothing.
    assert.equal(holds({ending: 'c1-Ok', object: 'bag'}, facts), false);
    assert.equal(holds({colour: 'red'}, facts), false);
    assert.equal(holds({all: []}, facts), false);
    assert.equal(holds({any: []}, facts), false);
    assert.equal(holds(null, facts), false);
    assert.equal(holds([], facts), false);
});

test('the clock at time pressure 100, 50 and 0: deadlines never come when it is off', () => {
    const clock = {times: {boarding: 8, departure: 12}, deadlines: ['departure']};
    assert.deepEqual(clockTimes(clock, 1), {boarding: 480, departure: 720});
    assert.deepEqual(clockTimes(clock, 0.5), {boarding: 960, departure: 1440});
    assert.deepEqual(clockTimes(clock, 0), {boarding: 480, departure: null});
    // No pressure given: as written. No clock, or one not valid: no times (the server has none either).
    assert.deepEqual(clockTimes(clock), {boarding: 480, departure: 720});
    assert.deepEqual(clockTimes(null, 1), {});
    assert.deepEqual(clockTimes({times: {boarding: 0}}, 1), {});
    assert.deepEqual(clockTimes({times: {boarding: 8}, deadlines: ['gone']}, 1), {});
    assert.deepEqual(clockOf({times: {boarding: 8}, extra: 1}), {times: {}, deadlines: []});
});

test('fillTimes writes HH:MM in the user\'s zone, "no time limit" for a time that never comes', () => {
    // 2026-12-14 03:00:00 UTC is 12:00 in Tokyo.
    const start = Date.UTC(2026, 11, 14, 3, 0, 0) / 1000;
    const clock = {times: {boarding: 480, departure: null}, start: start, zone: 'Asia/Tokyo', never: 'no time limit'};
    assert.equal(fillTimes('Boarding {time:boarding}', clock), 'Boarding 12:08');
    assert.equal(fillTimes('Departs {time:departure}', clock), 'Departs no time limit');
    // A name the clock has not stays as written; a text without times is the same text.
    assert.equal(fillTimes('At {time:lunch}', clock), 'At {time:lunch}');
    assert.equal(fillTimes('Gate 7', clock), 'Gate 7');
    // Past midnight, 24 h.
    assert.equal(fillTimes('{time:boarding}', Object.assign({}, clock, {start: Date.UTC(2026, 11, 14, 14, 55) / 1000})),
        '00:03');
    // In London (UTC in December).
    assert.equal(fillTimes('{time:boarding}', Object.assign({}, clock, {zone: 'Europe/London'})), '03:08');
});

test('a zone the browser cannot use, or Moodle\'s "server default" (99), is the browser\'s own', () => {
    assert.equal(usableZone('Asia/Tokyo'), 'Asia/Tokyo');
    assert.equal(usableZone('99'), undefined);
    assert.equal(usableZone('Not/AZone'), undefined);
    assert.equal(usableZone(''), undefined);
    const start = Date.UTC(2026, 11, 14, 3, 0, 0) / 1000;
    const text = fillTimes('{time:a}', {times: {a: 60}, start: start, zone: '99', never: ''});
    assert.match(text, /^\d\d:\d\d$/);
});

test('a conversation opens at the first start entry whose condition holds; a string start as before', () => {
    const dialogue = {
        start: [{when: {ending: 'c-guard-Through'}, line: 'after'}, {when: {objective: 'o1'}, line: 'task'}, {line: 'hello'}],
        lines: {hello: {text: 'Hello.'}, task: {text: 'Done that?'}, after: {text: 'Boarding at {time:boarding}.',
            replies: [{text: 'At {time:boarding}?', end: 'Ok'}]}},
    };
    assert.equal(startLineOf(dialogue, {}), 'hello');
    assert.equal(startLineOf(dialogue, {objectives: ['o1']}), 'task');
    assert.equal(startLineOf(dialogue, {objectives: ['o1'], used: ['c-guard-Through']}), 'after');
    assert.equal(firstHolding(dialogue.start, {objectives: ['o1']}).index, 1);
    // The lines and replies show the room clock's times.
    const source = scriptedSource(dialogue, {facts: () => ({used: ['c-guard-Through']}),
        fill: (t) => t.replace('{time:boarding}', '12:08')});
    const turn = source.start();
    assert.equal(turn.text, 'Boarding at 12:08.');
    assert.deepEqual(turn.replies, ['At 12:08?']);
    // An old dialogue (a string start, no options) behaves exactly as before.
    const old = scriptedSource({start: 'hello', lines: dialogue.lines});
    assert.deepEqual(old.start(), {text: 'Hello.', gesture: '', replies: [], ending: ''});
    assert.equal(startLineOf({start: 'hello'}, {objectives: ['o1']}), 'hello');
});

test('isCondition() says of a condition what conditions::check() says: size, depth, names and shape', () => {
    const cases = JSON.parse(readFileSync(FIXTURE, 'utf8')).check.filter((c) => !c.context);
    assert.ok(cases.length > 15);
    cases.forEach((c) => assert.equal(isCondition(c.condition), c.valid, c.name));
    [null, undefined, 'x', {}, {not: null}, {all: 'x'}].forEach((c) => assert.equal(isCondition(c), false));
});
