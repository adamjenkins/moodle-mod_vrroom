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
 * Tests of which way a person of the room faces at a role-play place (vrroomruntime_builtin/characters placeOf()): the
 * other side, in every built-in room. The rooms give those places a visitor's yaw (0 looks along -Z), a person's is an
 * item's (0 faces +Z), and a few places are written the other way: the café's barista stood with their back to the
 * counter until a visitor came near (VR Assign, 2026-12-22).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterspotfacing.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {placeOf} from '../../runtime/builtin/amd/src/characters.js';

const {rooms} = JSON.parse(readFileSync(new URL('../../environments/builtin/environments.json', import.meta.url)));
const off = (a, b) => Math.abs((((a - b) % 360) + 540) % 360 - 180);
const bearing = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]) * 180 / Math.PI;

test('at every role-play place of every built-in room, the two people face each other', () => {
    const wrong = [];
    let sides = 0;
    Object.entries(rooms).forEach(([room, def]) => (def.roleplay || []).forEach((pair) => ['a', 'b'].forEach((side) => {
        const other = pair[side === 'a' ? 'b' : 'a'].position;
        const place = placeOf({place: {spot: `roleplay:${pair.name}:${side}`}}, def);
        const away = off(place.yaw, bearing(place.position, other));
        sides++;
        if (away > 45) {
            wrong.push(`${room} ${pair.name}:${side} ${away.toFixed(0)}° off`);
        }
    })));
    assert.ok(sides >= 60, `${sides} places`);
    assert.equal(wrong.length, 0, `${wrong.length} of ${sides} face away: ${wrong.join(', ')}`);
});

test('a place of the scene\'s own, two side by side: the visitor\'s yaw turned round; a free place and a seat as they are', () => {
    const env = {roleplay: [{name: 'bench', a: {position: [0, 0, 0], yaw: 30}, b: {position: [0.5, 0, 0], yaw: 0}}],
        seats: [{name: 'chair', position: [1, 0.5, 1], yaw: 70}]};
    assert.equal(off(placeOf({place: {spot: 'roleplay:bench:b'}}, env).yaw, 180), 0);
    assert.equal(placeOf({place: {spot: 'seat:chair'}}, env).yaw, 70);
    assert.equal(placeOf({place: {position: [0, 0, 0], yaw: 70}}, env).yaw, 70);
});

test('a visitor put at any role-play place of a built-in room looks towards the other side', () => {
    const wrong = [];
    Object.entries(rooms).forEach(([room, def]) => (def.roleplay || []).forEach((pair) => ['a', 'b'].forEach((side) => {
        const place = pair[side];
        // A visitor's yaw 0 looks along -Z: half a turn from an item's.
        const away = off(place.yaw + 180, bearing(place.position, pair[side === 'a' ? 'b' : 'a'].position));
        if (away > 45) {
            wrong.push(`${room} ${pair.name}:${side} ${away.toFixed(0)}° off`);
        }
    })));
    assert.equal(wrong.length, 0, `${wrong.length} look away: ${wrong.join(', ')}`);
});
