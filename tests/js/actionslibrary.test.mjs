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
 * Tests of the library of actions (vrroomruntime_builtin/actions): the server's names are the library's
 * (mod_vrroom\\local\\scene\\actions), each has its words in the room editor, and one added is moved by the avatar's motion
 * by its own steps. A line, an AI turn and a cut scene playing an added one: characterpointtalk and cutscene_facing.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/actionslibrary.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {entryOf, idsOf, lengthOf, needsTarget, register, POINT_OUT} from '../../runtime/builtin/amd/src/actions.js';
import {gestureFrame, targetSteps} from '../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';
import {STRINGS} from './support/lang-en.mjs';

test('the server checks a room\'s data against the library\'s own names', () => {
    const php = readFileSync(new URL('../../classes/local/scene/actions.php', import.meta.url), 'utf8');
    [['gesture', 'GESTURES'], ['move', 'MOVES'], ['act', 'ACTS']].forEach(([kind, name]) => {
        const list = new RegExp('const ' + name + ' = \\[([^\\]]*)\\]').exec(php)[1];
        assert.deepEqual(Array.from(list.matchAll(/'([a-z]+)'/g), (m) => m[1]), idsOf(kind), name);
    });
});

test('every action has its words in the room editor; a point is "Point the way" there', () => {
    idsOf('gesture').forEach((id) => {
        assert.ok(STRINGS['editorgesture_' + id], 'editorgesture_' + id);
        assert.ok(STRINGS['editorcutscenegesture_' + id], 'editorcutscenegesture_' + id);
    });
    idsOf('walk').forEach((id) => assert.ok(STRINGS['editorgesture_' + id], id));
    idsOf('act').forEach((id) => assert.ok(STRINGS['editorcutsceneact_' + id], id));
    idsOf('move').forEach((id) => assert.ok(STRINGS['editorcutscenedance_' + id], id));
    assert.equal(STRINGS.editorgesture_point, 'Point the way');
});

test('to point the way is the owner\'s standard: out, a second\'s look, 1.2 s back, 2.5 s held, down', () => {
    assert.deepEqual(entryOf('gesture', 'point').steps, POINT_OUT);
    assert.deepEqual(POINT_OUT, {out: 280, look: 1000, back: 1200, hold: 2500, down: 700, lead: 150});
    assert.equal(lengthOf('point', {listener: true}), 5680);
    assert.equal(lengthOf('point'), 1800);
    assert.deepEqual(idsOf('gesture').filter(needsTarget), ['point']);
});

test('an action added moves by its own motion and steps, and is gone when taken out', () => {
    const steps = {out: 100, look: 200, back: 300, hold: 400, down: 500, lead: 50};
    const wrist = [0.3, 0.4, -0.2];
    assert.equal(gestureFrame('salute', 300, {}).weight, 0);
    const remove = register('salute', {ms: 900, steps: steps, needs: ['target'], motion: (frame) => {
        frame.hands[1] = {wrist: wrist, up: 1, forward: 0, grip: 0, point: 0};
    }});
    assert.ok(needsTarget('salute') && idsOf('gesture').includes('salute'));
    const frame = gestureFrame('salute', 800, {listener: true});
    assert.deepEqual([frame.weight, frame.hands[1].wrist], [1, wrist]);
    const held = targetSteps('salute', 800, true);
    assert.deepEqual([held.arm, held.head, held.eyes, held.held], [1, 0, 0, true], 'back at the listener, the arm still out');
    assert.throws(() => register('salute', {ms: 900}), 'one name, one action');
    remove();
    assert.equal(entryOf('gesture', 'salute'), null);
});

test('what is not an action is refused', () => {
    [['Bad', {ms: 1}], ['a_b', {ms: 1}], ['ok', {}], ['ok', {ms: 1, steps: {out: 1}}], ['wave', {ms: 1}]]
        .forEach(([id, entry]) => assert.throws(() => register(id, entry), id));
});
