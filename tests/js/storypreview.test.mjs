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
 * The Story tab's "Preview from here" (editor_storypreview): where the teacher preview starts for a time, a task or a
 * person of the flow, and what counts as done before it, worked out from the story itself (the airport, cm 1146), and
 * that working it out changes nothing in the document, for every story fixture.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/storypreview.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const {startPlan, PREVIEW_KEY} = await import('mod_vrroom/editor_storypreview-lazy');
const {BACKGROUND} = await import('mod_vrroom/editor_storyflow-lazy');

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const airport = () => read('../fixtures/story/airport-cm1146.json');
const CHECKEDIN = 'c-airport-checkin-agent-Checked_in';
const READY = 'c-airport-gate-agent-Ready_to_board';

test('a person: the opening their story leads to, and what it needs done (the officer: checked in)', () => {
    const plan = startPlan(airport(), {kind: 'person', id: 'c-airport-security-officer'});
    assert.deepEqual(plan.steps, [{ending: CHECKEDIN}]);
    assert.equal(plan.time, null);
    assert.deepEqual(plan.place, {kind: 'person', id: 'c-airport-security-officer'});
    assert.deepEqual(plan.unmet, []);
});

test('a person who opens on several things: not on their own ending, not after a deadline (the gate: boarding)', () => {
    // The gate agent's openings in order: their own "Ready to board", departure (a deadline: the gate is closed),
    // boarding, coffee. The first the steps before can bring about is boarding.
    const plan = startPlan(airport(), {kind: 'person', id: 'c-airport-gate-agent'});
    assert.deepEqual(plan.steps, []);
    assert.equal(plan.time, 'boarding');
    assert.deepEqual(plan.place, {kind: 'person', id: 'c-airport-gate-agent'});
});

test('a task: the person who completes it opened as their story leads, the task itself not done', () => {
    const plan = startPlan(airport(), {kind: 'objective', id: 'talk-security-officer-through-security'});
    assert.deepEqual(plan.steps, [{ending: CHECKEDIN}]);
    assert.equal(plan.time, null);
    assert.deepEqual(plan.place, {kind: 'objective', id: 'talk-security-officer-through-security'});
});

test('a task after another: that one done as its conversation ends, at the time it needs (boarding)', () => {
    const plan = startPlan(airport(), {kind: 'objective', id: 'board'});
    assert.deepEqual(plan.steps, [{ending: READY}]);
    assert.equal(plan.time, 'boarding');
    assert.deepEqual(plan.place, {kind: 'objective', id: 'board'});
});

test('a time: the clock at it, nothing done, the room\'s start; a deadline 30 s short of it, not passed', () => {
    const plan = startPlan(airport(), {kind: 'time', id: 'departure'});
    assert.deepEqual(plan.steps, []);
    assert.equal(plan.time, 'departure');
    assert.equal(plan.place, null);
    // Departure is a deadline: at it the flight is missed and the attempt ends (the frame, 2026-12-15).
    assert.equal(plan.lead, 30);
    assert.equal(startPlan(airport(), {kind: 'time', id: 'boarding'}).lead, 0, 'boarding comes, as it does');
    assert.equal(startPlan(airport(), {kind: 'objective', id: 'board'}).lead, 0);
});

test('the first task and the background people start as the room does', () => {
    for (const from of [{kind: 'objective', id: 'talk-checkin-agent-checked-in'}, {kind: 'person', id: BACKGROUND},
        {kind: 'person', id: 'c-airport-checkin-agent'}]) {
        const plan = startPlan(airport(), from);
        assert.deepEqual(plan.steps, [], from.id);
        assert.equal(plan.time, null, from.id);
    }
    assert.equal(startPlan(airport(), {kind: 'person', id: BACKGROUND}).place, null);
});

test('a task after a plain task: that task done as a preview task, its own needs first, in order', () => {
    const doc = airport();
    const objectives = doc.graph.objectives;
    objectives.push({id: 'x-wait', type: 'visit_zone', zone: 'z', unlock: {after: ['board']}});
    const plan = startPlan(doc, {kind: 'objective', id: 'x-wait'});
    assert.deepEqual(plan.steps, [{ending: READY}, {objective: 'board'}]);
    assert.equal(plan.time, 'boarding');
});

test('what the preview cannot bring about is said, not guessed; a loop of tasks ends', () => {
    const doc = airport();
    const officer = doc.scenes.flatMap((s) => s.characters || []).find((c) => c.id === 'c-airport-security-officer');
    officer.dialogue.start = [{when: {activity: 99}, line: 'hello'}, {line: 'no_pass'}];
    const plan = startPlan(doc, {kind: 'person', id: officer.id});
    assert.deepEqual(plan.steps, []);
    assert.deepEqual(plan.unmet, [{activity: 99}]);
    doc.graph.objectives.push({id: 'a', type: 'visit_zone', zone: 'z', unlock: {after: ['b']}},
        {id: 'b', type: 'visit_zone', zone: 'z', unlock: {after: ['a']}});
    assert.deepEqual(startPlan(doc, {kind: 'objective', id: 'a'}).steps, [{objective: 'b'}]);
    assert.deepEqual(startPlan(doc, {kind: 'objective', id: 'missing'}).steps, []);
});

test('working out a start changes nothing in any story fixture, and every item of it has a plan', async () => {
    const {storyFlow} = await import('mod_vrroom/editor_storyflow-lazy');
    const dir = new URL('../fixtures/story/', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
    assert.ok(files.length >= 2);
    for (const file of files) {
        const doc = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
        if (!doc || !Array.isArray(doc.scenes)) {
            continue;
        }
        const before = JSON.stringify(doc);
        storyFlow(doc).nodes.filter((n) => ['time', 'objective', 'person'].includes(n.kind)).forEach((node) => {
            const plan = startPlan(doc, {kind: node.kind, id: node.id});
            assert.ok(Array.isArray(plan.steps) && Array.isArray(plan.unmet), file + ' ' + node.id);
        });
        assert.equal(JSON.stringify(doc), before, file);
    }
    assert.equal(PREVIEW_KEY, 'mod_vrroom_story_preview_');
});
