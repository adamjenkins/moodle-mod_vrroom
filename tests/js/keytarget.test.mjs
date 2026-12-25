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
 * What Enter takes: a low thing, a high one, never one behind a wall, the right one of two; and what light and shade hide.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/keytarget.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createKeyTarget, firstMet, nearestOf} = await import('../../runtime/builtin/amd/src/keytarget.js');

const box = (name, size, at, material = 'solid') => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({name: material}));
    mesh.position.set(...at);
    mesh.name = name;
    mesh.updateMatrixWorld(true);
    return mesh;
};

/** What Enter takes for somebody at the origin, eyes at 1.6 m, looking level along -z. */
const taken = (things, others = []) => {
    const camera = new THREE.PerspectiveCamera(60, 1.5, 0.05, 100);
    camera.position.set(0, 1.6, 0);
    const finder = createKeyTarget(THREE, {camera, isShown: () => true, targets: () => things.concat(others),
        things: () => things.map((object) => ({object, item: {id: object.name}}))});
    const found = nearestOf(finder.nearest());
    return found && found.item.id;
};

test('a bowl on the ground, and a bell overhead', () => {
    assert.equal(taken([box('bowl', [0.3, 0.2, 0.3], [0.2, 0.1, -1.2])]), 'bowl');
    assert.equal(taken([box('bell', [0.4, 0.4, 0.4], [0, 3.2, -1])]), 'bell');
});

test('not too far away, not behind one\'s back, not on the floor above', () => {
    assert.equal(taken([box('far', [0.3, 0.2, 0.3], [0, 0.1, -3])]), null);
    assert.equal(taken([box('behind', [0.3, 0.2, 0.3], [0, 0.1, 1.2])]), null);
    assert.equal(taken([box('above', [0.3, 0.2, 0.3], [0, 6, -0.5])]), null);
});

test('never through a wall; past a beam of light, yes', () => {
    const bowl = box('bowl', [0.3, 0.2, 0.3], [0, 0.1, -1.5]);
    assert.equal(taken([bowl], [box('wall', [4, 3, 0.1], [0, 1.5, -0.8])]), null);
    assert.equal(taken([bowl], [box('beam', [4, 3, 0.1], [0, 1.5, -0.8], 'decal-sun')]), 'bowl');
});

test('of two about equally near the one nearer the middle, else the nearer one', () => {
    const left = box('left', [0.2, 0.2, 0.2], [-0.9, 0.1, -1]);
    assert.equal(taken([left, box('right', [0.2, 0.2, 0.2], [0.2, 0.1, -1.5])]), 'right');
    assert.equal(taken([left, box('right', [0.2, 0.2, 0.2], [0.2, 0.1, -2.3])]), 'left');
});

const met = (objects, scenery = []) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const found = firstMet(ray.intersectObjects(objects), {isShown: () => true, isScenery: (id) => scenery.includes(id),
        find: (object) => (object.name.startsWith('use-') ? object.name : null)});
    return found && found.id;
};

test('a click goes through light and shade to the thing behind, and stops at a wall', () => {
    const ring = box('use-ring', [0.3, 0.3, 0.1], [0, 1, -3]);
    assert.equal(met([box('beam', [2, 2, 0.1], [0, 1, -1], 'decal-beam'), ring]), 'use-ring');
    assert.equal(met([box('wall', [2, 2, 0.1], [0, 1, -1]), ring]), null);
    assert.equal(met([box('beam', [2, 2, 0.1], [0, 1, -1], 'decal-beam'), box('wall', [2, 2, 0.1], [0, 1, -2]), ring]), null);
});

test('a picture one can use stays clickable; a beam that is a thing of the room but does nothing lets the click through', () => {
    const ring = box('use-ring', [0.3, 0.3, 0.1], [0, 1, -3]);
    const sign = box('use-sign', [2, 2, 0.1], [0, 1, -1], 'decal-sign');
    assert.equal(met([sign, ring]), 'use-sign');
    assert.equal(met([sign, ring], ['use-sign']), 'use-ring');
});
