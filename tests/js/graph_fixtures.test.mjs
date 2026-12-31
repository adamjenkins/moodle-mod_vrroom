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
 * Runs the golden graph fixtures against the client evaluator (vrroomruntime_builtin/graph).
 *
 * The same fixtures are run against the PHP evaluator by tests/local/graph/evaluator_test.php.
 * Run from the repository root: node --test tests/js/graph_fixtures.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluate, classify, validate, STATUS, OBJECTIVE} from '../../runtime/builtin/amd/src/graph.js';
import {english} from './support/lang-en.mjs';

const DELTA = 1e-6;
const here = path.dirname(fileURLToPath(import.meta.url));
const fixturedir = path.join(here, '..', 'fixtures', 'graph');
const files = fs.readdirSync(fixturedir).filter((f) => f.endsWith('.json')).sort();
const validatedir = path.join(here, '..', 'fixtures', 'graphvalidate');
const validatefiles = fs.readdirSync(validatedir).filter((f) => f.endsWith('.json')).sort();

/**
 * Whether a value is a plain object.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Compare expected with actual: numbers within DELTA, other scalars exactly. Mirrors
 * evaluator_test::assert_matches() in PHP.
 *
 * Lists compare element by element. Objects must have exactly the expected keys in the same order,
 * except where subset is true (the whole expect block, and each objective entry): there every
 * expected key must exist. So the objectives map must list every objective, in graph order.
 *
 * @param {*} expected
 * @param {*} actual
 * @param {string} where location for failure messages
 * @param {boolean} subset whether the actual object may have extra keys
 */
const assertMatches = (expected, actual, where, subset = false) => {
    if (typeof expected === 'number') {
        assert.equal(typeof actual, 'number', `${where}: number expected`);
        assert.ok(Math.abs(expected - actual) <= DELTA, `${where}: expected ${expected}, got ${actual}`);
        return;
    }
    if (Array.isArray(expected)) {
        assert.ok(Array.isArray(actual), `${where}: list expected`);
        assert.equal(actual.length, expected.length, `${where}: length`);
        expected.forEach((value, i) => assertMatches(value, actual[i], `${where}[${i}]`));
        return;
    }
    if (isObject(expected)) {
        assert.ok(isObject(actual), `${where}: object expected`);
        const expectedKeys = Object.keys(expected);
        const actualKeys = Object.keys(actual);
        if (subset) {
            expectedKeys.forEach((key) => assert.ok(actualKeys.includes(key), `${where}.${key}: missing`));
        } else {
            assert.deepEqual(actualKeys, expectedKeys, `${where}: keys`);
        }
        const childSubset = where.endsWith('.objectives');
        expectedKeys.forEach((key) => assertMatches(expected[key], actual[key], `${where}.${key}`, childSubset));
        return;
    }
    assert.equal(actual, expected, where);
};

test('the fixture set is complete', () => {
    assert.deepEqual(files.map((f) => f.replace(/\.json$/, '')), [
        'again_house_rule_round', 'again_keeps', 'again_marks_once', 'again_meter_days',
        'again_meter_waits', 'again_rounds', 'again_sequence',
        'answer_while_locked', 'carry_deliveries', 'carry_forged_burst', 'collect_keys_lock', 'collect_n_of_set',
        'counted_replies', 'dark_rules', 'empty_graph', 'escape_chain',
        'finish_on_all_required', 'gallery_ordered', 'hide_keeps_done', 'hide_keeps_done_late', 'hint_locked_completed',
        'hint_penalty', 'house_rule_cleared', 'house_rule_reset',
        'interacted_zone_counts', 'items_after_end', 'items_give_take', 'items_reset_clears', 'items_show_note', 'items_showed',
        'laid_wrong', 'lightning_called', 'locked_rules_heard', 'locked_until_after', 'meter_effects', 'meter_kept_going',
        'meter_max_rate', 'meter_runs_out',
        'meter_time_pressure', 'move_and_size_times', 'move_to',
        'pass_fraction_retry', 'people_accompany', 'people_by_rule', 'people_come_and_go', 'people_reset', 'people_walk',
        'question_once_mode',
        'question_retry_mode', 'ride_sent', 'roles_weather', 'rule_when', 'rule_when_strange',
        'rules_show_hide', 'said_to', 'score_at_least',
        'sequence_strict', 'shuffle_all_at_once', 'shuffle_race', 'shuffle_race_begun', 'shuffle_some_again', 'single_visit', 'task_withdrawn', 'tasks_all_done', 'turn_things', 'unlock_action_cascade',
        'visit_then_question', 'weather_reset_clears',
        'weather_rules',
        'zero_points_required_ratio',
    ]);
});

test('the validator fixture set is complete', () => {
    assert.deepEqual(validatefiles.map((f) => f.replace(/\.json$/, '')), [
        'again_invalid',
        'carry_invalid', 'carry_valid', 'digit_objective_id', 'duplicate_hint_id', 'effects_invalid', 'effects_valid',
        'hide_locked_invalid', 'hints_invalid', 'hints_on_sequence', 'items_invalid', 'laid_wrong', 'lightning_invalid',
         'meters_invalid', 'meters_valid', 'move_invalid', 'pass_fraction_invalid', 'people_accompany_invalid',
         'people_invalid', 'people_walk_invalid', 'said_to_invalid', 'shuffles_invalid', 'tasks_all_done_invalid', 'timelimit_invalid',
         'touch_options_invalid', 'turn_invalid',
        'valid_extensions',
        'weather_invalid',
    ]);
});

for (const file of validatefiles) {
    const fixture = JSON.parse(fs.readFileSync(path.join(validatedir, file), 'utf8'));

    test(`validator fixture ${fixture.name}`, () => {
        assert.equal(fixture.name, file.replace(/\.json$/, ''));
        assert.deepEqual(english(validate(fixture.graph)), fixture.errors);
    });
}

for (const file of files) {
    const fixture = JSON.parse(fs.readFileSync(path.join(fixturedir, file), 'utf8'));

    test(`fixture ${fixture.name}`, () => {
        assert.equal(fixture.name, file.replace(/\.json$/, ''));
        assert.deepEqual(validate(fixture.graph), [], 'fixture graph must be valid');

        const options = fixture.options || {};
        const result = evaluate(fixture.graph, fixture.events, options);
        assert.equal(result.eventstatus.length, fixture.events.length);
        assertMatches(fixture.expect, result, 'expect', true);

        // The result is plain JSON data.
        assertMatches(fixture.expect, JSON.parse(JSON.stringify(result)), 'roundtrip', true);

        // Classify agrees with the status evaluate() records for the same event.
        fixture.events.forEach((event, i) => {
            assert.equal(classify(fixture.graph, fixture.events.slice(0, i), event, options), result.eventstatus[i],
                `classify event ${i}`);
        });
    });
}

test('classify and constants', () => {
    const graph = {
        schema: 'vrroom-graph/1',
        objectives: [
            {id: 'v1', type: 'visit_zone', title: 'Visit', zone: 'z1', required: true},
            {id: 'q1', type: 'answer_question', title: 'Answer', slot: 1, points: 2, unlock: {after: ['v1']}},
        ],
        rules: [],
    };
    const visit = {verb: 'entered', type: 'zone', id: 'z1', scene: null, fraction: null};
    const answer = {verb: 'answered', type: 'question', id: '1', scene: null, fraction: 1};
    const other = {verb: 'entered', type: 'zone', id: 'z9', scene: null, fraction: null};
    assert.equal(classify(graph, [], answer), STATUS.LOCKED);
    assert.equal(classify(graph, [], visit), STATUS.APPLIED);
    assert.equal(classify(graph, [], other), STATUS.IGNORED);
    assert.equal(classify(graph, [visit], answer), STATUS.APPLIED);
    assert.equal(classify(graph, [visit, answer], answer), STATUS.APPLIED);
    assert.equal(classify(graph, [visit], {...answer, id: 1}), STATUS.APPLIED);
    assert.equal(classify(graph, [answer], answer), STATUS.LOCKED);
    assert.equal(evaluate(graph, [visit]).objectives.q1.status, OBJECTIVE.AVAILABLE);
});

test('validator messages match the PHP validator', () => {
    const cycle = {
        schema: 'vrroom-graph/1',
        objectives: [
            {id: 'a', type: 'visit_zone', title: 'A', zone: 'z-a', unlock: {after: ['c']}},
            {id: 'b', type: 'visit_zone', title: 'B', zone: 'z-b', unlock: {after: ['a']}},
            {id: 'c', type: 'visit_zone', title: 'C', zone: 'z-c', unlock: {after: ['b']}},
        ],
        rules: [],
    };
    assert.deepEqual(english(validate(cycle)), ['unlock.after cycle: "b" waits for "a"']);

    const bad = {
        schema: 'vrroom-graph/2',
        hidden: ['has space'],
        objectives: [
            {id: 'v-1', type: 'visit_zone', title: 'Visit', zone: 'z-1'},
            {id: 'v-1', type: 'teleport_zone', points: -1},
            {id: 'q-1', type: 'answer_question', title: 'Q', slot: 1.5},
            {id: 'c-1', type: 'collect', title: 'C', targets: ['m-1'], count: 2},
            {id: 's-1', type: 'sequence', title: 'S', steps: ['s-1', 'x']},
        ],
        rules: [
            {id: 'r-1', on: {on: 'timer'}, actions: []},
            {id: 'r-1', on: {on: 'event', verb: 'jumped'}, once: 'no',
                actions: [{do: 'explode'}, {do: 'open_question', slot: 7}, {do: 'unlock', objective: 'nope'}]},
        ],
    };
    assert.deepEqual(english(validate(bad)), [
        'schema must be "vrroom-graph/1"',
        'hidden[0] is not a valid id',
        'duplicate objective id "v-1"',
        'objectives[1].type is unknown',
        'objectives[1].title must be a string',
        'objectives[1].points must be a number >= 0',
        'objectives[2].slot must be an integer >= 1',
        'objectives[3].count must be an integer from 1 to the number of targets',
        'objectives[4].steps cannot contain the sequence itself',
        'objectives[4].steps refers to unknown objective "x"',
        'rules[0].on.on is an unknown trigger',
        'rules[0].actions must be a non-empty array',
        'duplicate rule id "r-1"',
        'rules[1].once must be true or false',
        'rules[1].on.verb is unknown',
        'rules[1].actions[0].do is an unknown action',
        'rules[1].actions[1].slot 7 has no answer_question objective',
        'rules[1].actions[2].objective refers to unknown objective "nope"',
    ]);
});

test('real attempts replay as before the room mechanics', () => {
    // Events of 35 real attempts in the showcase courses (no user data), with what the evaluator gave before meters
    // existed. Replayed now, with each event's t and the attempt evaluated up to its end, nothing may change.
    const file = path.join(here, '..', 'fixtures', 'replay-2026-12-13', 'attempts.json');
    const attempts = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(attempts.length, 35);
    attempts.forEach((a) => {
        const r = evaluate(a.graph, a.events, {...a.options, now: a.end});
        assert.ok(Math.abs(r.score - a.expect.score) < DELTA, `${a.name}: score ${r.score}, was ${a.expect.score}`);
        assert.equal(r.finished, a.expect.finished, a.name);
        assert.equal(r.allrequiredcompleted, a.expect.allrequiredcompleted, a.name);
        assert.deepEqual(r.hidden, a.expect.hidden, a.name);
        assert.deepEqual(r.eventstatus, a.expect.eventstatus, a.name);
        Object.entries(a.expect.objectives).forEach(([id, o]) => {
            assert.equal(r.objectives[id].status, o.status, `${a.name} ${id}`);
            assert.ok(Math.abs(r.objectives[id].earned - o.earned) < DELTA, `${a.name} ${id} earned`);
        });
        assert.equal(r.failed, null, a.name);
    });
});

test('synthetic complete attempts in every real room give what they gave before the room mechanics', () => {
    // For each of the 28 showcase rooms: every task done in order (several passes), questions answered wrong then right
    // (and right first, and in retry mode), hints requested, house rules struck, cleared and reset. Expected: the whole
    // result of the evaluator before meters existed; now only meters (none), failed (null) and ended (false) are added.
    const file = path.join(here, '..', 'fixtures', 'replay-2026-12-13', 'synthetic.json');
    const attempts = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(attempts.length, 44);
    attempts.forEach((a) => {
        const {meters, failed, ended, items, ...rest} = evaluate(a.graph, a.events, {...a.options, now: a.end});
        assert.deepEqual(items, [], a.name);
        assert.deepEqual(meters, {}, a.name);
        assert.equal(failed, null, a.name);
        assert.equal(ended, false, a.name);
        assert.deepEqual(rest, a.expect, a.name);
    });
});
