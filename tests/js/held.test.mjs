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
 * What the avatars are told others hold (avatars.setHeld, agreed with VR Avatar on 2026-12-03): worldsync's
 * heldChanges and its onHeld option.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorldSync, heldChanges, MAX_HELD} from '../../runtime/builtin/amd/src/live/worldsync.js';

const objects = new Map();
const objectOf = (key) => {
    if (!objects.has(key)) {
        objects.set(key, {name: key});
    }
    return objects.get(key);
};
// The order between peers does not matter: by peer.
const keys = (out) => out.map(([peer, list]) => [peer, list.map((h) => h.key)]).sort((a, b) => a[0].localeCompare(b[0]));

test('heldChanges tells each change once, by peer, and [] when a peer holds nothing', () => {
    const told = new Map();
    assert.deepEqual(keys(heldChanges(told, [['rod-2', 'p1'], ['rod-1', 'p1'], ['cup', 'p2']], objectOf)),
        [['p1', ['rod-1', 'rod-2']], ['p2', ['cup']]]);
    // Hand is not sent: null.
    assert.equal(told.get('p1')[0].hand, null);
    assert.equal(told.get('p1')[0].object, objectOf('rod-1'));
    // Nothing changed: nothing told.
    assert.deepEqual(heldChanges(told, [['rod-1', 'p1'], ['rod-2', 'p1'], ['cup', 'p2']], objectOf), []);
    // p1 puts one down, p2 puts everything down.
    assert.deepEqual(keys(heldChanges(told, [['rod-1', 'p1']], objectOf)), [['p1', ['rod-1']], ['p2', []]]);
    // And p2 is not told [] again.
    assert.deepEqual(heldChanges(told, [['rod-1', 'p1']], objectOf), []);
});

test('heldChanges tells again when a thing\'s Object3D is replaced (a reset or a rebuild)', () => {
    const told = new Map();
    heldChanges(told, [['rod-1', 'p1']], objectOf);
    objects.set('rod-1', {name: 'rod-1 rebuilt'});
    const out = heldChanges(told, [['rod-1', 'p1']], objectOf);
    assert.deepEqual(keys(out), [['p1', ['rod-1']]]);
    assert.equal(out[0][1][0].object.name, 'rod-1 rebuilt');
});

test('heldChanges leaves out this visitor, nobody, a thing with no object, and more than MAX_HELD', () => {
    const told = new Map();
    const out = heldChanges(told, [['a', 'me'], ['b', ''], ['gone', 'p1'], ['c', 'p1'], ['d', 'p1'], ['e', 'p1']],
        (key) => (key === 'gone' ? null : objectOf(key)));
    assert.deepEqual(keys(out), [['p1', ['c', 'd']]]);
    assert.equal(out[0][1].length, MAX_HELD);
});

test('worldsync calls onHeld from update(), and resendHeld() tells everything again', () => {
    const holds = [['rod-1', 'p1']];
    const physics = {setAuthority: () => undefined, holds: () => holds, get: (key) => ({object: objectOf(key)})};
    const calls = [];
    const w = createWorldSync({physics: physics, live: () => null, sceneid: () => 'rods',
        onHeld: (peer, list) => calls.push([peer, list.map((h) => h.key)])});
    w.update();
    w.update();
    assert.deepEqual(calls, [['p1', ['rod-1']]]);
    holds.push(['rod-2', 'p1']);
    w.update();
    assert.deepEqual(calls.at(-1), ['p1', ['rod-1', 'rod-2']]);
    w.resendHeld();
    w.update();
    assert.equal(calls.length, 3);
    assert.deepEqual(calls.at(-1), ['p1', ['rod-1', 'rod-2']]);
    holds.length = 0;
    w.update();
    assert.deepEqual(calls.at(-1), ['p1', []]);
});
