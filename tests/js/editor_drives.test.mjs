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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * What an exhibit sets going, in the room editor (mod_vrroom/editor_inspector-lazy applyDrive(), driveTargets()).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyDrive, driveTargets, MAX_DRIVES} from '../../amd/src/editor_inspector-lazy.js';

test('A thing is chosen, its part, axis, speed and lamps set; no thing takes it away again', () => {
    const crank = {id: 'crank'};
    assert.equal(applyDrive(crank, 'drives.0.object', 'wheel'), true);
    assert.deepEqual(crank.drives, [{object: 'wheel', axis: 'z', speed: 2}]);
    applyDrive(crank, 'drives.0.part', 'rotor');
    applyDrive(crank, 'drives.0.speed', '-2');
    applyDrive(crank, 'drives.0.lamps', true);
    assert.deepEqual(crank.drives, [{object: 'wheel', axis: 'z', speed: -2, part: 'rotor', lamps: true}]);
    ['0', '', '121', 'fast'].forEach((speed) => assert.equal(applyDrive(crank, 'drives.0.speed', speed), false, speed));
    applyDrive(crank, 'drives.0.lamps', false);
    applyDrive(crank, 'drives.0.part', '');
    assert.deepEqual(crank.drives, [{object: 'wheel', axis: 'z', speed: -2}]);
    applyDrive(crank, 'drives.0.object', '');
    assert.equal('drives' in crank, false);
    for (let i = 0; i <= MAX_DRIVES; i++) {
        applyDrive(crank, `drives.${i}.object`, 'wheel');
    }
    assert.equal(crank.drives.length, MAX_DRIVES);
});

test('Things and props of the room are offered, not itself, and one that is gone by its id', () => {
    const crank = {id: 'crank', drives: [{object: 'gone', speed: 1}]};
    const scene = {interactables: [crank, {id: 'w', name: 'Wheel'}], props: [{id: 'p', name: 'Post'}]};
    assert.deepEqual(driveTargets(scene, crank), [{id: 'w', name: 'Wheel'}, {id: 'p', name: 'Post'}, {id: 'gone', name: 'gone'}]);
});
