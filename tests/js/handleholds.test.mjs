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
 * Tests of hands on handles: two hands, a machine's own stop, what stands in between, a finger beside a grip
 * (vrroomruntime_builtin/handleholds).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/handleholds.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {usable} from '../../runtime/builtin/amd/src/handles.js';
import {createHolds} from '../../runtime/builtin/amd/src/handleholds.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

/**
 * A machine of flat grips side by side, looked at along -z.
 *
 * @param {Object} param {id, min, max, step}
 * @param {Object[]} grips {at: [x, y], and the handle's own kind, axis, step, travel, from, to}
 * @param {Object} [more] {start, limit(value), env}
 * @returns {Object} {holds, it (the machine), ray(x, y), value()}
 */
const machine = (param, grips, more = {}) => {
    const top = new THREE.Group();
    let value = more.start || 0;
    const handles = usable(grips.map((grip) => {
        const object = new THREE.Group();
        object.position.set(grip.at[0], grip.at[1], 0);
        object.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()));
        top.add(object);
        return Object.assign({object: object, param: param.id}, grip);
    }), [param]);
    top.updateMatrixWorld(true);
    const it = {handles: handles, hand: {}, value: () => value, set: (i, v) => {
        value = more.limit ? more.limit(v) : v;
    }};
    return {holds: createHolds(THREE, Object.assign({machines: () => [it]}, more.env)), it: it, value: () => value, change: (v) => {
        value = v;
    }, ray: (x, y) => new THREE.Ray(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1))};
};
const SLIDES = (step) => ({kind: 'slide', axis: [0, 1, 0], step: step, travel: 0.1});
const AMOUNT = {id: 'amount', min: 0, max: 1000, step: 1};

test('Two hands on two wheels of one amount: what both turn is added up', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(10)}, {at: [0.5, 0], ...SLIDES(1)}], {start: 200});
    assert.ok(m.holds.take('a', m.ray(0, 0)));
    assert.ok(m.holds.take('b', m.ray(0.5, 0)));
    m.holds.move('a', m.ray(0, 0.3));
    assert.equal(m.value(), 230);
    m.holds.move('b', m.ray(0.5, 0.2));
    assert.equal(m.value(), 232);
    m.holds.move('a', m.ray(0, 0.31));
    assert.equal(m.value(), 232);
    m.holds.drop('b');
    m.holds.drop('a');
    assert.equal(m.value(), 232);
});

/**
 * A headset's hand at a place.
 *
 * @param {number[]} place
 * @param {Object} [more] {most, pinch}
 * @returns {Object}
 */
const hand = (place, more = {}) => Object.assign({place: new THREE.Vector3(...place), turn: new THREE.Quaternion(),
    most: Infinity, pinch: false}, more);

test('A hand at a handle has it wherever it points, and moves it by where it is', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(1)}, {at: [0.5, 0], ...SLIDES(1)}]);
    const away = m.ray(3, 3);
    assert.equal(m.holds.take('xr0', away, [], hand([0.3, 0, 0])), false);
    assert.equal(m.holds.take('xr0', away, [], hand([0.08, 0, 0])), true);
    assert.equal(m.holds.take('xr1', away, [], hand([0.5, 0, 0.08], {pinch: true})), true);
    m.holds.move('xr0', away, hand([0.08, 0.3, 0]));
    m.holds.move('xr1', away, hand([0.5, 0.2, 0.08]));
    assert.equal(m.value(), 5);
    m.holds.drop('xr0');
    m.holds.drop('xr1');
});

test('A handle one hand has is not taken by the other', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(1)}]);
    assert.equal(m.holds.take('xr0', m.ray(0, 0), [], hand([0, 0, 0])), true);
    assert.equal(m.holds.take('xr1', m.ray(0, 0), [], hand([0, 0, 0])), false);
});

test('Something nearer on the ray goes first; a tracked hand must be at the handle', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(1)}]);
    assert.equal(m.holds.take('xr0', m.ray(0, 0), [], hand([0, 0, 2], {most: 1})), false);
    assert.equal(m.holds.take('xr0', m.ray(0, 0), [], hand([0, 0, 2], {pinch: true})), false);
    assert.equal(m.holds.take('xr0', m.ray(0, 0), [], hand([0, 0, 2], {most: 1.95})), true);
});

test('A locked handle is not taken; one that is hears of it, and letting go says whose it was', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(1)}]);
    let locked = true;
    let taken = 0;
    Object.assign(m.it, {may: () => !locked, taken: () => {
        taken++;
    }});
    assert.equal(m.holds.take('a', m.ray(0, 0)), false);
    locked = false;
    assert.equal(m.holds.take('a', m.ray(0, 0)), true);
    assert.equal(taken, 1);
    assert.equal(m.holds.drop('a'), m.it);
    assert.equal(m.holds.drop('a'), null);
});

test('What somebody else changes while a wheel is held stays', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(10)}], {start: 0});
    m.holds.take('a', m.ray(0, 0));
    m.holds.move('a', m.ray(0, 0.3));
    m.change(130);
    m.holds.move('a', m.ray(0, 0.31));
    assert.equal(m.value(), 130);
    m.change(500);
    m.holds.drop('a');
    assert.equal(m.value(), 500);
});

test('Where the machine stops, the hand stops: turned back it answers at once', () => {
    const m = machine({id: 'turns', min: 0, max: 10, step: 0.1}, [{at: [0, 0], kind: 'slide', axis: [0, 1, 0], from: 0, to: 1}],
        {limit: (v) => Math.min(v, 2.5)});
    m.holds.take('a', m.ray(0, 0));
    m.holds.move('a', m.ray(0, 0.2));
    assert.equal(m.value(), 2);
    m.holds.move('a', m.ray(0, 0.4));
    m.holds.move('a', m.ray(0, 0.6));
    assert.equal(m.value(), 2.5);
    m.holds.move('a', m.ray(0, 0.5));
    assert.ok(Math.abs(m.value() - 1.5) < 1e-6, String(m.value()));
});

test('A handle behind something is neither taken nor lit', () => {
    let there = true;
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(10)}], {env: {blocked: () => there}});
    assert.equal(m.holds.point('mouse', m.ray(0, 0)), null);
    assert.equal(m.holds.take('a', m.ray(0, 0)), false);
    there = false;
    assert.ok(m.holds.take('a', m.ray(0, 0)));
});

test('A finger that comes down just beside a grip takes it; the nearest ring first', () => {
    const m = machine(AMOUNT, [{at: [0, 0], ...SLIDES(10)}, {at: [0.3, 0], ...SLIDES(1)}]);
    const beside = [0.03, -0.03].map((d) => m.ray(0.08 + d, 0));
    assert.equal(m.holds.take('a', m.ray(0.08, 0)), false);
    assert.ok(m.holds.take('a', m.ray(0.08, 0), beside));
    m.holds.move('a', m.ray(0.08, 0.1));
    assert.equal(m.value(), 10, 'the left one, and it starts from where the finger is');
});
