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
 * Portals against walls (vrroomruntime_builtin/portals), walked into with the room's real controls and a real wall.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/portals_wall.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const portals = await import('../../runtime/builtin/amd/src/portals.js');

const WALL = 0.2;

const box = (size, at) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    mesh.position.set(...at);
    mesh.updateMatrixWorld(true);
    return mesh;
};

/** Floor for a walk mesh between two z, 20 m wide. */
const strip = (from, to) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(20, to - from).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
    mesh.position.set(0, 0, (from + to) / 2);
    mesh.updateMatrixWorld(true);
    return mesh;
};

/**
 * A room whose wall has its face at z = 0 and its back at -WALL, with a portal in front of the face.
 *
 * @param {number} off How far in front of the wall the portal stands (m).
 * @param {number|null} cut How far from the wall the walk mesh ends; null: a flat floor without one.
 * @param {Object[]} [things] More solid things.
 * @returns {Object} {controls, walk(seconds), key(down), put(x, z, yaw), gone}
 */
const place = (off, cut, things = []) => {
    const solids = [box([20, 3, WALL], [0, 1.5, -WALL / 2]), ...things];
    let mesh = null;
    if (cut !== null) {
        const root = new THREE.Group();
        root.add(strip(cut, 8), strip(-8, -WALL - cut));
        mesh = createWalk(THREE, root);
    }
    const listeners = {};
    const canvas = {addEventListener: (type, fn) => {
        (listeners[type] = listeners[type] || []).push(fn);
    }, removeEventListener: noop, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
    setPointerCapture: noop, releasePointerCapture: noop, focus: noop, style: {},
    classList: {add: noop, remove: noop, contains: () => false}};
    const controls = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas, {obstacles: () => solids,
        walkmesh: () => mesh, isRoom: () => true, eyeHeight: 1.6});
    const gone = [];
    const local = (point) => [point[0], point[1], point[2] - off];
    const portal = {id: 'p', item: {id: 'p', width: 1.4, height: 2.4}};
    const walker = portals.createPortalWalk({
        portals: () => [portal],
        body: () => {
            const [x, y, z] = controls.getPosition();
            return [x, y + 1, z];
        },
        feet: () => controls.getPosition(),
        toLocal: (one, point) => local(point),
        toWorld: (one, point) => [point[0], point[1], point[2] + off],
        canStand: (point) => controls.canStand(point),
        want: () => controls.takeWanted(),
        open: portals.createOpenBetween ? portals.createOpenBetween(THREE, () => solids, () => []) : null,
        blocked: () => false,
        through: () => gone.push(controls.getPosition().slice()),
    });
    const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
    const run = (seconds) => {
        for (let i = 0; i < seconds * 60 && !gone.length; i++) {
            controls.update(1 / 60);
            walker.update();
        }
    };
    return {gone, controls, walker, fire,
        put: (x, z, yaw) => {
            controls.teleport([x, 0, z], yaw);
            walker.placed();
            run(0.1);
        },
        walk: (seconds) => {
            fire('keydown', {code: 'KeyW', repeat: false, preventDefault: noop});
            run(seconds);
            fire('blur', {});
        }};
};

const FLOORS = [null, 0.05, 0.15, 0.3, 0.4];

test('Walking straight into a portal at a wall goes through, wherever it stands and whatever the floor', () => {
    FLOORS.forEach((cut) => [0, 0.02, 0.05, 0.1, 0.2, 0.3, 0.35, 0.5].forEach((off) => {
        const p = place(off, cut);
        p.put(0.2, 3, 0);
        p.walk(4);
        assert.equal(p.gone.length, 1, `portal ${off} m from the wall, walk mesh ${cut}`);
    }));
});

test('Come at from a slant or along the wall, it works on turning to face it', () => {
    FLOORS.forEach((cut) => {
        [50, 60, 75].forEach((slant) => {
            const p = place(0.05, cut);
            const a = slant * Math.PI / 180;
            p.put(3 * Math.sin(a), 0.4 + 3 * Math.cos(a), slant);
            p.walk(1.2);
            const [x] = p.controls.getPosition();
            if (!p.gone.length && Math.abs(x) > 0.6) {
                return;
            }
            p.controls.setLook(0, 0);
            p.walk(1);
            assert.equal(p.gone.length, 1, `slant ${slant}, walk mesh ${cut}, x ${x}`);
        });
        const p = place(0.05, cut);
        p.put(3, 1, 0);
        p.walk(1);
        p.controls.setLook(90, 0);
        while (p.controls.getPosition()[0] > 0.1 && !p.gone.length) {
            p.walk(0.05);
        }
        assert.equal(p.gone.length, 0, 'sliding past does nothing');
        p.controls.setLook(0, 0);
        p.walk(1);
        assert.equal(p.gone.length, 1, `along the wall, walk mesh ${cut}`);
    });
});

test('Walking along the wall past it does nothing', () => {
    FLOORS.forEach((cut) => {
        const p = place(0.05, cut);
        p.put(3, 0.45, 80);
        p.walk(4);
        assert.ok(p.controls.getPosition()[0] < -1);
        assert.equal(p.gone.length, 0);
    });
});

test('Nobody goes through it from behind its wall', () => {
    FLOORS.forEach((cut) => {
        const p = place(0.05, cut);
        p.put(0, -3, 180);
        p.walk(4);
        assert.equal(p.gone.length, 0, `walk mesh ${cut}`);
    });
});

test('A closed door or a crate in front of it keeps it shut, until it is gone', () => {
    [[1.4, 2.4, 0.05], [1, 0.6, 0.5]].forEach((size) => {
        const thing = box(size, [0, size[1] / 2, 0.12 + size[2] / 2]);
        const p = place(0.05, null, [thing]);
        p.put(0, 3, 0);
        p.walk(4);
        assert.equal(p.gone.length, 0, 'closed ' + size);
        p.controls.teleport([0, 0, 0.75], 0);
        p.walker.jumped([0, 1, 3], [0, 0, 3]);
        assert.equal(p.gone.length, 0, 'nor by a jump to it');
    });
});

test('A key held down since before the question moves nobody after it until it is pressed again', () => {
    const p = place(0.05, null);
    p.put(0, 3, 0);
    const key = (repeat) => p.fire('keydown', {code: 'KeyW', repeat: repeat, preventDefault: noop});
    const moves = () => {
        const z = p.controls.getPosition()[2];
        p.controls.update(0.05);
        return p.controls.getPosition()[2] < z - 0.001;
    };
    key(false);
    p.controls.setEnabled(false);
    p.controls.setEnabled(true);
    key(true);
    assert.equal(moves(), false);
    key(false);
    assert.equal(moves(), true);
});

test('Moved back by "Stay here", a flier goes on flying', () => {
    const p = place(0.05, null);
    p.put(0, 3, 0);
    p.controls.setMovement('fly');
    assert.equal(p.controls.stepBack([0, 1.5, 2]), true);
    assert.equal(p.controls.getMovement(), 'fly');
    assert.deepEqual(p.controls.getPosition().map((v) => Math.round(v * 100) / 100), [0, 1.5, 2]);
});
