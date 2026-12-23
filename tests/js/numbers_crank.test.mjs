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
 * The crank (vrroomsim_numbers/machines/crank): what may not be, and how it goes with a hand and without.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createKit} from '../../sim/numbers/amd/src/kit.js';
import {create, GIVE, limit, TURNS} from '../../sim/numbers/amd/src/machines/crank.js';

const hand = {byhand: true, letgo: false};

test('A locked crank gives a little and springs back; a free one goes to three turns and, caught, not back', () => {
    assert.equal(limit({turns: 1}, {turns: 0}, {...hand, locked: true}).turns, GIVE);
    assert.equal(limit({turns: 1}, {turns: GIVE}, {...hand, letgo: true, locked: true}).turns, 0);
    assert.equal(limit({turns: 1}, {turns: 0}, hand).turns, 1);
    assert.equal(limit({turns: 9}, {turns: 2.9}, hand).turns, TURNS);
    assert.equal(limit({turns: 1}, {turns: TURNS}, hand).turns, TURNS);
    assert.equal(limit({turns: 0}, {turns: TURNS}).turns, 0, 'a goal may set it back');
});

test('The knob stays in the hand; let go it eases home; caught it spins down and comes to rest; still, it stands at once', () => {
    const made = create(THREE, {parent: new THREE.Group(), kit: createKit(THREE)});
    const [{object}] = made.handles;
    const none = {held: null};
    made.draw({turns: 0}, 0, true, none);
    made.draw({turns: 0.5}, 0.016, false, {held: object});
    assert.ok(Math.abs(object.rotation.z + Math.PI) < 1e-9);
    made.draw({turns: 0}, 0.016, false, none);
    assert.ok(object.rotation.z < -1, 'not in one jump');
    made.draw({turns: TURNS}, 0.016, false, none);
    const before = object.rotation.z;
    made.draw({turns: TURNS}, 0.1, false, none);
    assert.ok(object.rotation.z < before - 0.1, 'it runs on');
    for (let i = 0; i < 200; i++) {
        made.draw({turns: TURNS}, 0.05, false, none);
    }
    const rest = object.rotation.z / (2 * Math.PI);
    assert.ok(Math.abs(rest - Math.round(rest)) < 1e-9, 'upright');
    const calm = create(THREE, {parent: new THREE.Group(), kit: createKit(THREE)});
    calm.draw({turns: TURNS}, 0.1, true, none);
    assert.ok(Math.abs(calm.handles[0].object.rotation.z + 2 * Math.PI * TURNS) < 1e-9);
});
