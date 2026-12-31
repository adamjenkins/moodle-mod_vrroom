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
 * Torches in a dark room (vrroomruntime_builtin/torches-lazy): somebody else's lamp never flickers, whatever their browser says.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/torches.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createTorches} = await import('../../runtime/builtin/amd/src/torches-lazy.js');

const nothing = () => undefined;
const ctx = {createRadialGradient: () => ({addColorStop: nothing}), fillRect: nothing};
globalThis.document = {createElement: () => ({getContext: () => ctx})};

const torch = (id) => ({id: id, kind: 'model', name: id, tool: {does: 'light', part: {kind: 'beam', angle: 14, far: 8}}});

// A room with two torches to have, and a clock.
const roomOf = (t) => {
    let clock = 1000;
    t.mock.method(performance, 'now', () => clock * 1000);
    const root = new THREE.Group();
    const camera = new THREE.PerspectiveCamera();
    const torches = createTorches(THREE, {doc: () => ({interactables: [torch('one'), torch('two')]}), root: () => root,
        camera: camera, view: () => camera, headset: () => false, stage: {querySelector: () => null}, walls: () => [], objectOf: () => null,
        reduced: () => false, dark: () => 1, company: () => true, held: nothing});
    torches.enter();
    return {torches: torches, wait: (dt) => {
        clock += dt;
        torches.update(dt);
    }};
};
const here = [0, 1.2, 0, 0, 0, -1, 0];

/**
 * How often what falls on a place gets brighter by more than a tenth and darker again.
 *
 * @param {Object} t
 * @param {Function} says (n) → what the other's browser says in its n-th message, 30 a second
 * @returns {number} In four seconds.
 */
const flashes = (t, says) => {
    const {torches, wait} = roomOf(t);
    const spot = new THREE.Vector3(0, 1.2, -3);
    const line = new THREE.Vector3();
    let low = 0;
    let high = 0;
    let up = false;
    let count = 0;
    for (let n = 0; n < 120; n++) {
        torches.told('p', says(n), () => null);
        wait(1 / 30);
        const light = torches.lamps().reduce((sum, lamp) => sum + (lamp.shine ?? 1)
            * (line.copy(spot).sub(lamp.at).normalize().angleTo(lamp.way) < 0.3 && spot.distanceTo(lamp.at) < 8 ? 1 : 0), 0);
        if (up) {
            high = Math.max(high, light);
            if (light < high - 0.1) {
                up = false;
                low = light;
            }
        } else {
            low = Math.min(low, light);
            if (light > low + 0.1) {
                up = true;
                high = light;
                count++;
            }
        }
    }
    return count;
};

test('Somebody\'s lamp comes and goes gently', (t) => {
    const {torches, wait} = roomOf(t);
    torches.told('p', here, () => null);
    wait(0.1);
    wait(0.1);
    const [lamp] = torches.lamps();
    assert.ok(lamp.shine > 0.1 && lamp.shine < 0.5, 'it is getting brighter');
    for (let i = 0; i < 10; i++) {
        torches.told('p', here, () => null);
        wait(0.1);
    }
    assert.equal(torches.lamps()[0].shine, 1);
    torches.told('p', null);
    wait(0.1);
    assert.ok(torches.lamps()[0].shine < 1, 'it goes out');
    wait(0.2);
    wait(0.2);
    assert.deepEqual(torches.lamps(), []);
});

test('No browser makes its lamp flash more than three times a second', (t) => {
    const most = 4 * 3;
    const there = [0, 1.2, 40, 0, 0, 1, 0];
    const aside = [0, 1.2, 0, 1, 0, 0, 0];
    const other = [...here.slice(0, 6), 1];
    const count = {};
    const second = {'off and on': null, 'far away and back': there, 'turned away and back': aside, 'another torch': other};
    Object.keys(second).forEach((name) => {
        [1, 2, 4, 6].forEach((every) => {
            count[name] = Math.max(count[name] || 0, flashes(t, (n) => (Math.floor(n / every) % 2 ? second[name] : here)));
        });
    });
    Object.entries(count).forEach(([name, n]) => assert.ok(n <= most, `${name}: ${n} flashes in four seconds`));
});

test('A lamp that stays goes along with the hand', (t) => {
    const {torches, wait} = roomOf(t);
    for (let i = 0; i <= 60; i++) {
        torches.told('p', [i * 0.05, 1.2, 0, 0, 0, -1, 0], () => null);
        wait(1 / 30);
    }
    const [lamp] = torches.lamps();
    assert.equal(lamp.shine, 1);
    assert.ok(Math.abs(lamp.at.x - 3) < 0.3);
});
