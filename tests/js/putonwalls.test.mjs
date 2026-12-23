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
 * Tests that a thing put on an upright surface (a pin board, a wall, a cupboard's side) stands clear of it, not in it; that
 * one aimed at a ledge's lip goes on the ledge; and that a hand letting go inside a wall leaves the thing before it. The
 * whole way: a click in the view, carry.js, physics.js and the engine.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/putonwalls.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics} = await import('../../runtime/builtin/amd/src/physics.js');
const {createCarry} = await import('../../runtime/builtin/amd/src/carry.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

const CARD = {id: 'card', kind: 'grabbable', shape: 'box', size: [0.38, 0.25, 0.02], position: [0, 0.2, 2],
    physics: {mass: 0.3, calm: true}};
const FLOOR = {size: [20, 0.2, 20], at: [0, -0.1, 0]};
// A wall whose face is at z = -1, looking to +z.
const WALL = {size: [6, 3, 0.2], at: [0, 1.5, -1.1]};
// A ledge along it, as at the laboratory's pin board: its top at 1.4, 8 cm deep, a lip 2 cm thick and 14 mm high in front.
const LEDGE = [{size: [3, 0.04, 0.08], at: [0, 1.38, -0.96]}, {size: [3, 0.054, 0.02], at: [0, 1.387, -0.91]}];

/**
 * A room of boxes with things in it, a view and what carries.
 *
 * @param {Object[]} fixed The room's boxes: {size, at, yaw}.
 * @param {Object[]} [things] Interactables.
 * @returns {Promise<Object>}
 */
const place = async(fixed, things = [CARD]) => {
    const root = new THREE.Group();
    const items = new Map();
    const statics = fixed.map((f) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...f.size), new THREE.MeshBasicMaterial());
        mesh.position.set(...f.at);
        mesh.rotation.y = f.yaw || 0;
        root.add(mesh);
        return mesh;
    });
    things.forEach((item) => {
        const group = new THREE.Group();
        group.position.set(...item.position);
        group.add(new THREE.Mesh(new THREE.BoxGeometry(...item.size), new THREE.MeshBasicMaterial()));
        root.add(group);
        items.set(item.id, {item: item, kind: item.kind, group: group});
    });
    root.updateMatrixWorld(true);
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => statics, walkmesh: () => false,
        people: () => [], onPlate: () => null});
    assert.equal(await physics.load({root: root, items: items, props: new Map()}, {id: 'r', interactables: things}), true);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 50);
    camera.position.set(0, 1.6, 0.1);
    const said = [];
    const carry = createCarry(THREE, {camera: camera, physics: physics, surfaces: () => statics.concat(physics.objects()),
        sync: {take: (key) => physics.take(key, 'me'), release: (key, how) => physics.release(key, how),
            pour: () => null}, say: (what) => said.push(what), seated: () => false});
    const self = {physics, carry, camera, said, card: () => physics.get('card').object,
        run(seconds) {
            for (let t = 0; t < seconds; t += 1 / 60) {
                physics.step(1 / 60);
            }
        },
        /**
         * Hold the card at a point, turned.
         *
         * @param {number[]} at
         * @param {number[]} [turn] Euler angles.
         * @param {Object} [hand] A headset's hand.
         */
        hold(at, turn = [0, 0, 0], hand = null) {
            physics.get('card').object.position.set(...at);
            if (hand) {
                assert.equal(carry.grab(physics.get('card').object, hand), true);
            } else {
                assert.equal(carry.take('card'), true);
            }
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn, 'YXZ'));
            physics.hold('card', at, q.toArray());
            self.run(0.1);
        },
        /**
         * Click where a point of the room is seen.
         *
         * @param {number[]} point
         * @param {Object} [more] alt
         */
        click(point, more = {}) {
            camera.lookAt(...point);
            camera.updateMatrixWorld(true);
            assert.equal(carry.click(Object.assign({x: 0, y: 0}, more)), true);
        },
        /**
         * How far the card's nearest corner stands before a plane.
         *
         * @param {number[]} on A point of it.
         * @param {number[]} normal
         * @returns {number} m, below 0 in it
         */
        before(on, normal) {
            const n = new THREE.Vector3(...normal).normalize();
            let least = Infinity;
            [-0.19, 0.19].forEach((x) => [-0.125, 0.125].forEach((y) => [-0.01, 0.01].forEach((z) => {
                const corner = new THREE.Vector3(x, y, z).applyQuaternion(self.card().quaternion).add(self.card().position);
                least = Math.min(least, corner.sub(new THREE.Vector3(...on)).dot(n));
            })));
            return least;
        },
        low: () => new THREE.Box3().setFromObject(self.card()).min.y};
    return self;
};

for (const [name, turn] of [['straight', [0, 0, 0]], ['turned', [0, 0.35, 0]], ['tipped', [0.26, 0, 0]],
    ['rolled', [0, 0, 0.17]]]) {
    test('a card held ' + name + ' and put on the board stands on its ledge, clear of the board', async() => {
        const r = await place([FLOOR, WALL, ...LEDGE]);
        r.hold([0, 1.4, -0.5], turn);
        r.click([0, 1.5, -1]);
        assert.ok(r.before([0, 0, -1], [0, 0, 1]) >= 0, `before the board when put: ${r.before([0, 0, -1], [0, 0, 1])}`);
        r.run(2.5);
        assert.ok(r.before([0, 0, -1], [0, 0, 1]) > -0.001, `before the board at rest: ${r.before([0, 0, -1], [0, 0, 1])}`);
        assert.ok(Math.abs(r.low() - 1.4) < 0.004, `on the ledge: ${r.low()}`);
    });
}

test('a click at the ledge meets its lip: the card goes on the ledge, not to the floor', async() => {
    const r = await place([FLOOR, WALL, ...LEDGE]);
    for (const y of [1.385, 1.4, 1.41]) {
        r.hold([0, 1.4, -0.5], [0, 0.35, 0]);
        r.click([0, y, -0.9]);
        r.run(2.5);
        assert.ok(Math.abs(r.low() - 1.4) < 0.004, `aimed at ${y}, on the ledge: ${r.low()}`);
        assert.ok(r.before([0, 0, -1], [0, 0, 1]) > -0.001, 'and not in the board');
    }
});

test('on a bare wall it falls down along the wall, as in life', async() => {
    const r = await place([FLOOR, WALL]);
    r.hold([0, 1.4, -0.5]);
    r.click([0, 1.5, -1]);
    r.run(4);
    assert.ok(r.low() < 0.01, `on the floor: ${r.low()}`);
    assert.ok(r.before([0, 0, -1], [0, 0, 1]) > -0.001, 'on this side of the wall');
});

test('on a wall that stands askew it lies flat against that wall', async() => {
    const yaw = Math.PI / 5;
    const n = [Math.sin(yaw), 0, Math.cos(yaw)];
    const r = await place([FLOOR, {size: [6, 3, 0.2], at: [-n[0] * 1.1, 1.5, -n[2] * 1.1], yaw: yaw}]);
    r.hold([0, 1.4, -0.4], [0, yaw + 0.2, 0]);
    r.click([-n[0], 1.5, -n[2]]);
    const gap = r.before([-n[0], 0, -n[2]], n);
    assert.ok(gap >= 0 && gap < 0.005, `just before it: ${gap}`);
    const face = new THREE.Vector3(0, 0, 1).applyQuaternion(r.card().quaternion);
    assert.ok(Math.abs(face.dot(new THREE.Vector3(...n))) > 0.9999, 'flat against it');
});

test('put close under a shelf or beside another card, it goes where there is room', async() => {
    const other = Object.assign({}, CARD, {id: 'other', position: [0, 1.526, -0.985]});
    const shelf = {size: [3, 0.02, 0.2], at: [0, 1.7, -0.9]};
    const r = await place([FLOOR, WALL, ...LEDGE, shelf], [CARD, other]);
    r.run(0.5);
    r.hold([0.6, 1.4, -0.4]);
    r.click([0.7, 1.6, -1]);
    assert.ok(new THREE.Box3().setFromObject(r.card()).max.y < 1.69, 'under the shelf, not in it');
    r.run(1);
    r.hold([0.6, 1.4, -0.4]);
    r.click([0.25, 1.45, -1]);
    const boxes = [r.card(), r.physics.get('other').object].map((x) => new THREE.Box3().setFromObject(x));
    assert.ok(!boxes[0].intersectsBox(boxes[1]), 'beside the other card, not in it');
});

test('a click at a table\'s front edge puts it on the table', async() => {
    const r = await place([FLOOR, {size: [2, 0.04, 0.8], at: [0, 0.73, -1]}]);
    r.hold([0, 1.2, -0.3]);
    r.click([0, 0.735, -0.6]);
    r.run(2);
    assert.ok(Math.abs(r.low() - 0.75) < 0.003, `on the table: ${r.low()}`);
});

test('the X key close before a wall puts it on this side of the wall', async() => {
    const r = await place([FLOOR, WALL, ...LEDGE]);
    r.camera.position.set(0, 1.6, -0.4);
    r.hold([0, 1.4, -0.7]);
    r.camera.lookAt(0, 1.6, -1);
    r.camera.updateMatrixWorld(true);
    r.carry.key({code: 'KeyX', repeat: false, preventDefault: () => null});
    r.run(2.5);
    assert.ok(r.before([0, 0, -1], [0, 0, 1]) > -0.001, `before the wall: ${r.before([0, 0, -1], [0, 0, 1])}`);
    assert.ok(Math.abs(r.low() - 1.4) < 0.004, `and on the ledge under it: ${r.low()}`);
});

test('let go with its far side in the wall, it is left before the wall', async() => {
    const r = await place([FLOOR, WALL, ...LEDGE]);
    for (const z of [-0.995, -1.02]) {
        r.hold([0, 1.6, z]);
        r.camera.lookAt(0, 1.6, -1);
        r.camera.updateMatrixWorld(true);
        r.carry.drop();
        r.run(2.5);
        assert.ok(r.before([0, 0, -1], [0, 0, 1]) > -0.001, `held at ${z}: ${r.before([0, 0, -1], [0, 0, 1])}`);
        assert.ok(Math.abs(r.low() - 1.4) < 0.004, `and on the ledge: ${r.low()}`);
    }
});

test('a headset hand reaching into the wall close above the ledge lets the card go before the wall, on the ledge', async() => {
    const r = await place([FLOOR, WALL, ...LEDGE]);
    const hand = new THREE.Group();
    hand.position.set(0, 1.55, -1.02);
    r.camera.lookAt(0, 1.55, -1);
    r.camera.updateMatrixWorld(true);
    r.hold([0, 1.55, -1.02], [0, 0, 0], hand);
    r.carry.letGo(hand);
    r.run(2.5);
    assert.ok(r.before([0, 0, -1], [0, 0, 1]) > -0.001, `before the wall: ${r.before([0, 0, -1], [0, 0, 1])}`);
    assert.ok(Math.abs(r.low() - 1.4) < 0.004, `on the ledge: ${r.low()}`);
});

test('a rod clicked against a rod lying on a table is set beside it, as before', async() => {
    const rod = (id, at) => ({id: id, kind: 'grabbable', shape: 'box', size: [0.1, 0.01, 0.01], position: at,
        physics: {mass: 0.005, calm: true, snap: true}});
    const r = await place([FLOOR, {size: [2, 0.04, 0.8], at: [0, 0.73, -0.6]}],
        [rod('card', [0.3, 0.7555, -0.6]), rod('lying', [0, 0.7555, -0.6])]);
    r.run(0.5);
    r.hold([0, 1, -0.3]);
    r.click([0, 0.755, -0.595]);
    r.run(1);
    const p = r.card().position;
    assert.ok(Math.abs(p.z + 0.589) < 0.001 && Math.abs(p.x) < 0.001 && Math.abs(p.y - 0.755) < 0.001, p.toArray().join());
});
