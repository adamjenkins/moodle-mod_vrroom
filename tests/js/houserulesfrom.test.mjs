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
 * Tests of a house rule's from (houserules.js, DESIGN-airport-round §4): the airport's "no going back out" rule is in
 * force only once security has let the student through. Walking into its zone before is no strike and records nothing;
 * after, it is a strike; its tape shows only while it is in force. A rule without from works as before.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/houserulesfrom.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rulesOf, ruleStatus, inForce, createHouseRules} from '../../runtime/builtin/amd/src/houserules.js';

const SCENE = {houserules: [
    {id: 'hr-security', name: 'Security', zone: 'airside', until: [{ending: 'c-security-Through'}], strikes: 3,
        warnings: ['Security first.', 'Last warning.']},
    {id: 'hr-no-return', name: 'No return', zone: 'landside', from: [{rule: 'hr-security'}], until: [], strikes: 3,
        warnings: ['Once you have been through security, you cannot go back out.', 'If you try that again...']},
]};

const ev = (verb, type, id) => ({verb: verb, type: type, id: id});

/**
 * House rules over a list of events the test adds to, recording what they record.
 *
 * @param {Object[]} events The attempt's events (recorded ones are added).
 * @returns {Object} {rules, recorded, warned}
 */
const make = (events) => {
    const recorded = [];
    const warned = [];
    let clock = 0;
    const rules = createHouseRules({
        rules: () => rulesOf(SCENE),
        events: () => events,
        completed: () => new Set(),
        zone: (id) => ({id: id, center: [0, 1, 0], size: [2, 2, 2]}),
        inside: () => false,
        feet: () => [0, 0, 5],
        record: (verb, ruleid) => {
            recorded.push([verb, ruleid]);
            events.push(ev(verb, 'rule', ruleid));
        },
        placeOf: () => null,
        warn: (rule, text) => warned.push(text),
        back: () => null,
        reset: () => null,
        now: () => {
            clock += 10000;
            return clock;
        },
        busy: () => false,
        facts: () => ({}),
    });
    return {rules, recorded, warned};
};

test('rulesOf keeps from; a rule without it has an empty one', () => {
    const [security, noreturn] = rulesOf(SCENE);
    assert.deepEqual(security.from, []);
    assert.deepEqual(noreturn.from, [{rule: 'hr-security'}]);
});

test('in force: no from = whenever not cleared; with from = once a from holds, while not cleared', () => {
    const [security, noreturn] = rulesOf(SCENE);
    assert.equal(inForce(security, {cleared: false}, {}), true);
    assert.equal(inForce(security, {cleared: true}, {}), false);
    assert.equal(inForce(noreturn, {cleared: false}, {rules: []}), false);
    assert.equal(inForce(noreturn, {cleared: false}, {rules: ['hr-security']}), true);
    assert.equal(inForce(noreturn, {cleared: true}, {rules: ['hr-security']}), false);
});

test('walking out before security: no strike, nothing recorded; after: a strike with its warning', () => {
    const events = [];
    const {rules, recorded, warned} = make(events);
    assert.equal(rules.inForce('hr-no-return'), false);
    assert.equal(rules.entered('landside'), false);
    assert.deepEqual(recorded, []);
    // Security lets the student through (the conversation's ending): the rule is in force now.
    events.push(ev('interacted', 'object', 'c-security-Through'));
    assert.equal(rules.inForce('hr-security'), false);
    assert.equal(rules.inForce('hr-no-return'), true);
    assert.equal(rules.entered('landside'), true);
    assert.deepEqual(recorded, [['entered', 'hr-no-return']]);
    assert.deepEqual(warned, ['Once you have been through security, you cannot go back out.']);
    assert.equal(ruleStatus(rulesOf(SCENE)[1], events, new Set()).strikes, 1);
});

test('the reset starts every rule again: the no-return rule is out of force until security again', () => {
    const events = [ev('interacted', 'object', 'c-security-Through')];
    const {rules, recorded} = make(events);
    rules.entered('landside');
    rules.entered('landside');
    rules.entered('landside');
    assert.deepEqual(recorded.map((r) => r[0]), ['entered', 'entered', 'entered', 'reset']);
    assert.equal(rules.inForce('hr-no-return'), false);
    assert.equal(rules.entered('landside'), false);
});

test('a rule without from works as before: a strike whenever it is not cleared', () => {
    const events = [];
    const {rules, recorded} = make(events);
    assert.equal(rules.inForce('hr-security'), true);
    assert.equal(rules.entered('airside'), true);
    assert.deepEqual(recorded, [['entered', 'hr-security']]);
    assert.deepEqual(ruleStatus(rulesOf(SCENE)[0], events, new Set()), {strikes: 1, cleared: false, resets: 0});
});
