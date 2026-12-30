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
 * A room that begins in the air: one whose pace is "Fly through walls" goes through them there too, on the screen and in a
 * headset (viewer.js placeAtSpawn).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/airpace.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * The viewer's own placeAtSpawn, cut out of viewer.js, in a room whose start is in the air.
 *
 * @param {string|null} xrmode null (the screen) or 'vr'
 * @param {string} chosen The visitor's pace.
 * @returns {Object} {pace, head (where a headset was put, or null)}
 */
const begin = (xrmode, chosen) => {
    const source = fs.readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const start = source.indexOf('const placeAtSpawn = ');
    assert.ok(start >= 0, 'viewer.js has placeAtSpawn');
    const code = source.slice(start, source.indexOf('\n    };\n', start) + 7);
    const now = {pace: 'walk', head: null};
    const given = {
        xrmode: xrmode,
        xrinput: xrmode ? {moveHeadTo: (at) => {
            now.head = at;
        }} : null,
        placeInAir: () => {
            now.pace = 'fly';
            return true;
        },
        controls: {getPosition: () => [0, 20, 0], getYaw: () => 0, nearestPace: (pace) => pace},
        markPlaced: () => undefined,
        chosenPace: () => chosen,
        resumePace: () => {
            now.pace = chosen;
        },
    };
    new Function(...Object.keys(given), `${code}\nplaceAtSpawn(null);`)(...Object.values(given));
    return now;
};

test('one who flies through walls does so from the start in the air, in a headset as on the screen', () => {
    assert.equal(begin(null, 'noclip').pace, 'noclip', 'on the screen');
    const worn = begin('vr', 'noclip');
    assert.equal(worn.pace, 'noclip', 'in a headset');
    assert.deepEqual(worn.head, [0, 20, 0]);
});

test('anybody else flies there, and walls stop them', () => {
    [null, 'vr'].forEach((mode) => ['walk', 'fly'].forEach((pace) => assert.equal(begin(mode, pace).pace, 'fly')));
});
