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
 * Tests for live/stage: which stage a head is on, and the two gains of a voice.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanStages, createStageHold, stageAt, stageGains, STAGE_FADE} from '../../runtime/builtin/amd/src/live/stage.js';

// The raked lecture hall's stage (VR EnvRooms, 61fbaf3).
const HALL = [{name: 'stage', min: [-9, 0.55, -11], max: [9, 2.6, -8]}];

test('a standing head on the stage is on it; one on the floor in front is not', () => {
    const stages = cleanStages(HALL);
    assert.equal(stageAt(stages, [0, 0.6 + 1.6, -9.5]), 'stage');
    assert.equal(stageAt(stages, [0, 1.6, -7]), null);
    // Beside the stage, and above its box.
    assert.equal(stageAt(stages, [9.5, 2.2, -9.5]), null);
    assert.equal(stageAt(stages, [0, 3.0, -9.5]), null);
});

test('bad stages are left out, and nothing is on a stage without any', () => {
    const stages = cleanStages([{name: 'flat', min: [0, 0, 0], max: [1, 0, 1]}, {min: [0, 0, 0], max: [1, 1, 1]},
        {name: 'ok', min: [0, 0, 0], max: [1, 2, 1]}, null]);
    assert.deepEqual(stages.map((s) => s.name), ['ok']);
    assert.equal(stageAt([], [0, 1, 0]), null);
    assert.equal(stageAt(stages, null), null);
});

test('on a stage the voice moves from the room path to the PA path, over 0.3 s', () => {
    assert.deepEqual(stageGains(true), {room: 0, stage: 1});
    assert.deepEqual(stageGains(false), {room: 1, stage: 0});
    assert.equal(STAGE_FADE, 0.3);
});

test('a stage state changes only after holding for 300 ms', () => {
    const hold = createStageHold();
    assert.equal(hold.see('stage', 0), false);
    assert.equal(hold.see(null, 100), false, 'back off before it held: no change');
    assert.equal(hold.see('stage', 200), false);
    assert.equal(hold.see('stage', 400), false, 'held 200 ms only');
    assert.equal(hold.see('stage', 520), true);
    assert.equal(hold.value, 'stage');
    assert.equal(hold.see('stage', 600), false);
});
