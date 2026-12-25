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
 * A scene zone whose box stands on the floor counts a visitor standing on that floor as inside
 * (vrroomruntime_builtin/util zoneContains, used by the viewer's zone events).
 *
 * Found building the showcase course (2026-12-22): a lookout and a mezzanine zone, each with its lower edge at its
 * floor's height, never fired with the student standing inside. The box's lower edge is center - size / 2 in
 * doubles (a 3 m zone on a 0.6 m floor: 0.6000000000000001), and the feet stand on a walk mesh of float32 vertices
 * (a 2.6 m floor: 2.5999999046325684): either way the feet were a hair below the box.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/zonefloor.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const {zoneContains} = await import('../../runtime/builtin/amd/src/util.js');

/**
 * A zone standing on a floor, as the editor makes it: its box from the floor up.
 *
 * @param {number} floor The floor's height.
 * @param {number} height The box's height.
 * @returns {Object} the zone
 */
const standing = (floor, height) => ({id: 'z', center: [2, floor + height / 2, -3], size: [2, height, 2]});

test('feet exactly on the floor a zone stands on are inside it (center - size / 2 rounds above the floor)', () => {
    assert.ok(zoneContains(standing(0.6, 3), [2, 0.6, -3]), 'a 3 m zone on a 0.6 m floor');
    assert.ok(zoneContains(standing(0.3, 3), [2, 0.3, -3]), 'a 3 m zone on a 0.3 m floor');
});

test('feet on a walk mesh (float32) floor a zone stands on are inside it', () => {
    assert.ok(zoneContains(standing(2.6, 3), [2, Math.fround(2.6), -3]), 'a 3 m zone on a 2.6 m floor');
    assert.ok(zoneContains(standing(0.45, 2.5), [2, Math.fround(0.45), -3]), 'a 2.5 m zone on a 0.45 m floor');
});

test('feet on a floor a little lower than the zone, which nobody sees when drawing it, are inside it; not above its top', () => {
    assert.ok(zoneContains(standing(0.015, 3), [2, 0, -3]), 'a floor 1.5 cm below the zone');
    assert.ok(zoneContains(standing(0.1, 3), [2, 0, -3]), 'a floor 10 cm below it');
    assert.equal(zoneContains(standing(0, 2.6), [2, 2.65, -3]), false, 'the floor above it');
});

test('a zone still ends: a step below it, above it, or beside it is outside', () => {
    const zone = standing(0.6, 3);
    assert.equal(zoneContains(zone, [2, 0.6 - 0.15, -3]), false, 'a step below the floor');
    assert.equal(zoneContains(zone, [2, 3.8, -3]), false, 'flying over it');
    assert.equal(zoneContains(zone, [3.2, 0.6, -3]), false, 'beside it');
    assert.ok(zoneContains(zone, [2, 1.5, -3]), 'hovering low in it');
});

test('a zone with no box is the point at the origin, as before', () => {
    assert.ok(zoneContains({id: 'z'}, [0, 0, 0]));
    assert.equal(zoneContains({id: 'z'}, [0.5, 0, 0]), false);
});
