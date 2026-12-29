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
 * Tests of a machine's handles (vrroomruntime_builtin/handles): what a hand's way does to a parameter.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/handles.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {farFrom, usable, grab, grabHand, handleOf, resting, settled} from '../../runtime/builtin/amd/src/handles.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const PARAMS = [{id: 'a', min: 0, max: 12, step: 1}, {id: 'amount', min: 0, max: 1000, step: 1}];

/**
 * A handle in a machine that stands turned and moved in the room, and somebody who looks at it from its front.
 *
 * @param {Object} entry The handle, without its object.
 * @param {number} [start] The parameter's value.
 * @returns {Object} {to(x, y) (points at that place of the handle's plane, in its parent's frame), at(z) (looks from another place), end()}
 */
const machine = (entry, start = 0, eye = [0, 0, 3]) => {
    const parent = new THREE.Group();
    parent.position.set(4, 1, -2);
    parent.rotation.y = 1.1;
    const object = new THREE.Group();
    object.position.set(0.3, 0.2, 0.1);
    parent.add(object);
    parent.updateMatrixWorld(true);
    const [handle] = usable([Object.assign({object: object}, entry)], PARAMS);
    const from = parent.localToWorld(object.position.clone().add(new THREE.Vector3(...eye)));
    const ray = (x, y, z = 0) => {
        const point = parent.localToWorld(object.position.clone().add(new THREE.Vector3(x, y, z)));
        return {ray: new THREE.Ray(from.clone(), point.clone().sub(from).normalize()), point: point};
    };
    return {handle: handle, grab: (x, y, z) => {
        const first = ray(x, y, z);
        const held = grab(THREE, handle, start, first.ray, first.point);
        return {to: (a, b, c) => held.move(ray(a, b, c).ray), end: held.end};
    }};
};

test('A crank follows the hand round, clockwise more, and settles on a step', () => {
    const held = machine({param: 'a', kind: 'turn', axis: [0, 0, 1], from: 0, to: -2 * Math.PI}).grab(0, 0.2);
    assert.ok(Math.abs(held.to(0.2, 0).value - 3) < 1e-6);
    assert.ok(Math.abs(held.to(0.14, -0.14).value - 4.5) < 1e-6, 'between two steps while it is held');
    held.to(0.12, -0.16);
    assert.equal(held.end(), 5);
});

test('More than one turn is added up over the seam, both ways', () => {
    const held = machine({param: 'a', kind: 'turn', axis: [0, 0, 1], from: 0, to: -12 * Math.PI}).grab(0, 0.2);
    const round = (turns) => {
        let last = null;
        for (let i = 1; i <= Math.abs(turns) * 12; i++) {
            const w = Math.sign(turns) * i * Math.PI / 6;
            last = held.to(0.2 * Math.sin(w), 0.2 * Math.cos(w));
        }
        return last.value;
    };
    assert.ok(Math.abs(round(2) - 4) < 1e-6);
    assert.ok(Math.abs(round(-1) - 2) < 1e-6);
});

test('At an end the hand may go on; back again it answers at once', () => {
    const held = machine({param: 'a', kind: 'slide', axis: [1, 0, 0], from: 0, to: 0.6}).grab(0, 0);
    assert.equal(held.to(0.9, 0).value, 12);
    assert.ok(Math.abs(held.to(0.8, 0).value - 10) < 1e-6);
    held.to(-3, 0);
    assert.equal(held.end(), 0);
});

test('A handle without end: a notch at a time, another step for each wheel of the same parameter, stopped at the ends', () => {
    const tenth = machine({param: 'amount', kind: 'turn', axis: [0, 0, 1], step: 10, travel: -Math.PI / 5}, 375).grab(0, 0.2);
    const by = (held, notches) => {
        let last = null;
        for (let i = 1; i <= 20; i++) {
            const w = notches * i / 20 * Math.PI / 5;
            last = held.to(0.2 * Math.sin(w), 0.2 * Math.cos(w));
        }
        return last;
    };
    const first = by(tenth, 3.2);
    assert.equal(first.value, 405, 'ten tenths have become one');
    assert.ok(Math.abs(first.drag - 0.2) < 1e-6);
    const one = machine({param: 'amount', kind: 'turn', axis: [0, 0, 1], step: 100, travel: -Math.PI / 5}, 950).grab(0, 0.2);
    assert.equal(by(one, 2).value, 950, 'no whole one more has room');
    const down = machine({param: 'amount', kind: 'turn', axis: [0, 0, 1], step: 10, travel: -Math.PI / 5}, 25).grab(0, 0.2);
    assert.equal(by(down, -4).value, 5);
});

test('A wheel seen from its edge is rolled', () => {
    // Its axis goes across the view; the hand moves up its rim.
    const held = machine({param: 'a', kind: 'turn', axis: [1, 0, 0], from: 0, to: -Math.PI}).grab(0, 0, 0.2);
    const value = held.to(0, 0.2 * Math.sin(Math.PI / 4), 0.2 * Math.cos(Math.PI / 4)).value;
    assert.ok(Math.abs(value - 3) < 0.05, String(value));
});

test('A sticky handle rests near a step; what cannot be used is left out; a handle is found from its parts', () => {
    const held = machine({param: 'a', kind: 'slide', axis: [0, 1, 0], from: 0, to: 1.2, sticky: 0.3}).grab(0, 0);
    assert.equal(held.to(0, 0.32).value, 3);
    assert.ok(Math.abs(held.to(0, 0.35).value - 3.5) < 1e-6);
    const object = new THREE.Group();
    const part = new THREE.Mesh();
    object.add(new THREE.Group().add(part));
    const list = usable([{object: object, param: 'nope', kind: 'turn', axis: [0, 0, 1], from: 0, to: 1},
        {object: object, param: 'a', kind: 'turn', axis: [0, 0, 1], from: 1, to: 1},
        {object: object, param: 'a', kind: 'slide', axis: [0, 0, 1], from: 0, to: 1}], PARAMS);
    assert.equal(list.length, 1);
    assert.equal(handleOf(list, part), list[0]);
    assert.equal(handleOf(list, new THREE.Mesh()), null);
});

test('A handle with places to rest at settles on the nearest of them, and never between; without them on every step', () => {
    const object = new THREE.Group();
    const params = [{id: 'part', min: 0, max: 1, step: 1 / 24}];
    const slice = {param: 'part', object, kind: 'turn', axis: [0, 0, 1], from: 0, to: -2 * Math.PI, sticky: 0.3};
    const [plain] = usable([slice], params);
    const [chosen] = usable([{...slice, rests: [0, 1 / 4, 1 / 3, 1]}], params);
    assert.equal(settled(plain, 0.21), 0.208333);
    assert.equal(settled(chosen, 0.21), 0.25);
    assert.equal(settled(chosen, 0.3), 0.333333);
    assert.equal(resting(chosen, 0.21), 0.21, 'on the way it follows the hand');
    assert.equal(resting(chosen, 0.255), 0.25);
    assert.equal(settled(chosen, 0.9), 1);
});

test('A wheel seen from its edge stays under the finger, from wherever one looks down on it, and turns on past its rim', () => {
    const parent = new THREE.Group();
    const wheel = new THREE.Group();
    wheel.position.set(0, 0.82, 0.27);
    parent.add(wheel);
    parent.updateMatrixWorld(true);
    const [handle] = usable([{param: 'a', object: wheel, kind: 'turn', axis: [-1, 0, 0], step: 1, travel: Math.PI / 180}],
        [{id: 'a', min: -1000, max: 1000, step: 1}]);
    [[0, 1.6, 2.3], [0, 1.2, 2.3], [0, 1.6, 1.4], [0.5, 1.6, 2.3]].forEach((eye) => {
        const from = new THREE.Vector3(...eye);
        const on = (degrees) => new THREE.Vector3(0, 0.82 + 0.2 * Math.sin(degrees * Math.PI / 180),
            0.27 + 0.2 * Math.cos(degrees * Math.PI / 180));
        const ray = (place) => new THREE.Ray(from, place.clone().sub(from).normalize());
        const hold = grab(THREE, handle, 0, ray(on(-16)), on(-16));
        let last = 0;
        for (let degrees = -15; degrees <= 56; degrees++) {
            last = hold.move(ray(on(degrees))).value;
            assert.ok(Math.abs(last - (degrees + 16)) <= 1, `from ${eye}: ${last} for ${degrees + 16} degrees`);
        }
        // Over the rim, where the finger is on it no more, it goes on the same way.
        for (let up = 0; up < 6; up++) {
            const next = hold.move(ray(new THREE.Vector3(0, 1.1 + up * 0.05, 0.27))).value;
            assert.ok(next > last, `past the rim from ${eye}: ${next} after ${last}`);
            last = next;
        }
    });
});

/**
 * A handle of an author's own thing and a hand at it, in a thing that stands turned, moved and larger.
 *
 * @param {Object} entry The handle, without its object.
 * @returns {Object} {hand(x, y, z, turn) (a hand there, in the frame of the thing; turn: rolled so far, degrees, about its axis),
 *     grab(hand, value)}
 */
const thing = (entry) => {
    const parent = new THREE.Group();
    parent.position.set(-1, 0.5, 2);
    parent.rotation.y = 0.7;
    parent.scale.setScalar(2);
    const object = new THREE.Group();
    parent.add(object);
    parent.updateMatrixWorld(true);
    const [handle] = usable([Object.assign({object: object, param: 'x'}, entry)], [{id: 'x', min: 0, max: 1, step: 0}]);
    const about = new THREE.Vector3(...entry.axis);
    return {hand: (x, y, z, turn = 0) => ({place: parent.localToWorld(new THREE.Vector3(x, y, z)),
        turn: parent.getWorldQuaternion(new THREE.Quaternion())
            .multiply(new THREE.Quaternion().setFromAxisAngle(about, turn * Math.PI / 180))}),
    grab: (hand, value = 0) => grabHand(THREE, handle, value, hand)};
};
const close = (a, b, by = 1e-3) => assert.ok(Math.abs(a - b) < by, `${a}, not ${b}`);

test('A hand walks a wheel three times round, about an axis beside its origin', () => {
    const wheel = thing({kind: 'turn', axis: [0, 1, 0], pivot: [0.5, 0, 0], from: 0, to: 6 * Math.PI});
    const at = (deg) => wheel.hand(0.5 + 0.2 * Math.cos(deg * Math.PI / 180), 0.1, -0.2 * Math.sin(deg * Math.PI / 180));
    const held = wheel.grab(at(0));
    for (let deg = 0; deg < 540; deg += 20) {
        held.move(at(deg));
    }
    close(held.move(at(540)).value, 0.5);
    for (let deg = 540; deg <= 1100; deg += 20) {
        held.move(at(deg));
    }
    close(held.end(), 1);
    // Turned back from its end it answers at once.
    close(held.move(at(1080 + 20 - 108)).value, 0.9);
});

test('At the axis the roll of the wrist turns a key, and letting go to take it anew goes on from there', () => {
    const key = thing({kind: 'turn', axis: [0, 0, 1], from: 0, to: 2 * Math.PI});
    let value = 0;
    for (let i = 0; i < 3; i++) {
        const held = key.grab(key.hand(0, 0.01, 0, -60), value);
        held.move(key.hand(0, 0.01, 0, 0));
        held.move(key.hand(0, 0.01, 0, 60));
        value = held.end();
        close(value, (i + 1) / 3);
    }
});

test('A slide counts in the metres of its thing, wherever the hand strays to', () => {
    const drawer = thing({kind: 'slide', axis: [0, 0, 1], from: 0, to: 0.4});
    const held = drawer.grab(drawer.hand(0, 0, 0));
    close(held.move(drawer.hand(0.3, 0.2, 0.1)).value, 0.25);
    close(held.move(drawer.hand(0, 0, 0.9)).value, 1);
    close(held.move(drawer.hand(0, 0, 0.8)).value, 0.75);
});

test('A ring is drawn out and pressed in, by a hand and by a ray from above and from the side', () => {
    const ring = {kind: 'ring', axis: [0, 1, 0], from: 0.1, to: 0.3};
    const jar = thing(ring);
    const held = jar.grab(jar.hand(0.1, 0, 0));
    close(held.move(jar.hand(0.2, 0.05, 0)).value, 0.5);
    close(held.move(jar.hand(0, 0, 0.15)).value, 0.25);

    const object = new THREE.Group();
    new THREE.Group().add(object);
    const [handle] = usable([Object.assign({object: object, param: 'x'}, ring)], [{id: 'x', min: 0, max: 1, step: 0}]);
    const from = (eye) => (x, y, z) => new THREE.Ray(new THREE.Vector3(...eye),
        new THREE.Vector3(x, y, z).sub(new THREE.Vector3(...eye)).normalize());
    const above = from([0, 2, 0.5]);
    const seen = grab(THREE, handle, 0, above(0.1, 0, 0), new THREE.Vector3(0.1, 0, 0));
    close(seen.move(above(0.2, 0, 0)).value, 0.5);
    const beside = from([0, 0, 2]);
    [1, -1].forEach((side) => {
        const taken = grab(THREE, handle, 0, beside(side * 0.1, 0, 0), new THREE.Vector3(side * 0.1, 0, 0));
        close(taken.move(beside(side * 0.2, 0, 0)).value, 0.5, 0.01);
        close(taken.move(beside(side * 0.1, 0.1, 0)).value, 0);
    });
});

test('How far a hand is from a thing', () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    box.scale.setScalar(2);
    close(farFrom(THREE, box, new THREE.Vector3(1.5, 0, 0)), 0.5);
    close(farFrom(THREE, box, new THREE.Vector3(0.5, 0, 0)), 0);
    box.visible = false;
    assert.equal(farFrom(THREE, box, new THREE.Vector3(0, 0, 0)), Infinity);
});
