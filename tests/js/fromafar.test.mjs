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
 * A thing marked as one reached from afar ("far": true): the Earth over the Moon, 4.2 km off and 1.9 degrees wide. A click, Enter
 * and a headset's ray take it from any place; a wall hides it, a near thing goes before it, and what is not marked keeps its reach.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/fromafar.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {metWithin} from '../../runtime/builtin/amd/src/keytarget.js';
import {nearSmall} from '../../runtime/builtin/amd/src/leastsize.js';
import {createXrInput} from '../../runtime/builtin/amd/src/xrinput.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

/** How far Enter reaches (viewer.js REACH) and how far a headset's ray does (XR_REACH), in metres. */
const REACH = 6;
const XR_REACH = 30;

/** Where the Earth stands over the first landing place. */
const AZIMUTH = 273.08 * Math.PI / 180;
const HEIGHT = 59.07 * Math.PI / 180;
const UP = new THREE.Vector3(Math.sin(AZIMUTH) * Math.cos(HEIGHT), Math.sin(HEIGHT), -Math.cos(AZIMUTH) * Math.cos(HEIGHT));

const mesh = (name, geometry, at, far = false) => {
    const one = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({name: 'solid', side: THREE.DoubleSide}));
    one.name = name;
    one.position.copy(at);
    one.userData.far = far;
    one.updateMatrixWorld(true);
    return one;
};
const earth = (far = true) => {
    const disc = mesh('earth', new THREE.CircleGeometry(70, 32), UP.clone().multiplyScalar(4200), far);
    disc.lookAt(0, 0, 0);
    disc.updateMatrixWorld(true);
    return disc;
};
const box = (name, along, size, far = false) => mesh(name, new THREE.BoxGeometry(size, size, size),
    UP.clone().multiplyScalar(along).add(new THREE.Vector3(0, 1.6, 0)), far);

const env = {
    isShown: () => true,
    isScenery: () => false,
    isFar: (id) => id === 'earth',
    find: (object) => (object.name === 'wall' ? null : object.name),
};
const EYE = new THREE.Vector3(0, 1.6, 0);

/** What somebody meets who stands at a place and looks at the Earth. */
const met = (things, from = EYE, reach = REACH) => {
    const at = UP.clone().multiplyScalar(4200);
    const raycaster = new THREE.Raycaster(from.clone(), at.sub(from).normalize());
    const found = metWithin(raycaster, things, reach, env);
    return found ? found.id : null;
};

test('Enter takes a thing marked far from any distance and any place', () => {
    assert.equal(met([earth()]), 'earth', 'from the arrival place');
    assert.equal(met([earth()], new THREE.Vector3(15, 1.6, 0)), 'earth', '15 m beside it');
    assert.equal(met([earth()], new THREE.Vector3(-90, 40, 120)), 'earth', 'flying, on the other side of the room');
});

test('What stands before it goes first: a near thing is taken, a wall hides it, and so does a thing out of reach', () => {
    assert.equal(met([earth(), box('lever', 3, 0.5)]), 'lever');
    assert.equal(met([earth(), box('wall', 3, 2)]), null, 'a wall 3 m off');
    assert.equal(met([earth(), box('wall', 40, 9)]), null, 'a wall 40 m off, farther than one reaches');
    assert.equal(met([earth(), box('crate', 40, 9)]), null, 'a thing 40 m off that is not marked');
});

test('A thing that is not marked keeps its 6 m', () => {
    assert.equal(met([box('lever', 5, 0.5)]), 'lever');
    assert.equal(met([box('lever', 7, 0.5)]), null);
});

/** What a click a little beside the Earth takes, eight pixels off its edge, on a page 1280 by 720. */
const beside = (thing, seen = () => true) => {
    const camera = new THREE.PerspectiveCamera(70, 1280 / 720, 0.05, 5000);
    camera.position.set(15, 1.6, 0);
    camera.lookAt(UP.clone().multiplyScalar(4200));
    camera.updateMatrixWorld(true);
    const edge = 720 / 2 * Math.tan(70 / 4200) / Math.tan(35 * Math.PI / 180);
    const near = nearSmall(THREE, {x: (edge + 8) / 640, y: 0}, {camera, width: 1280, height: 720, least: 44, far: REACH, seen},
        [thing]);
    return near ? near.thing.id : null;
};

test('A click just beside a far thing that is small on the page takes it, unless something stands before it', () => {
    assert.equal(beside({object: earth(), id: 'earth', far: true}), 'earth');
    assert.equal(beside({object: earth(), id: 'earth', far: true}, () => false), null, 'behind a wall');
    assert.equal(beside({object: earth(false), id: 'earth'}), null, 'one that is not marked');
});

/** What a headset's trigger takes, the controller pointing at the Earth from 15 m beside the arrival place. */
const pulled = (things, walls = []) => {
    const controllers = [new THREE.Group(), new THREE.Group()];
    const renderer = {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => new THREE.PerspectiveCamera()}};
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 5000);
    rig.add(camera);
    let taken = null;
    const input = createXrInput(THREE, renderer, rig, {
        camera: camera,
        getTargets: () => things,
        getBlockers: () => walls,
        isFar: (object) => object.userData.far === true,
        reach: () => XR_REACH,
        teleportAllowed: () => false,
        onSelect: (object) => {
            taken = object ? object.name : null;
            return true;
        },
    });
    const hand = controllers[0];
    hand.position.copy(EYE);
    // A controller points along its own -z; lookAt() turns +z there.
    hand.lookAt(UP.clone().multiplyScalar(4200));
    hand.rotateY(Math.PI);
    hand.updateMatrixWorld(true);
    hand.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right',
        gamepad: {axes: [0, 0, 0, 0], buttons: []}}});
    input.update(1 / 72);
    // The ring of light where the ray ends: on the thing, or none.
    const ring = hand.children.find((child) => child.isMesh && child.visible && child.position.z < -0.1);
    hand.dispatchEvent({type: 'select'});
    input.dispose();
    return {taken, marked: !!ring};
};

test('A headset\'s ray takes a far thing, not through a wall, and leaves what is not marked at 30 m', () => {
    assert.deepEqual(pulled([earth()]), {taken: 'earth', marked: true});
    assert.deepEqual(pulled([earth()], [box('wall', 3, 2)]), {taken: 'wall', marked: false}, 'a wall 3 m off');
    assert.equal(pulled([earth()], [box('wall', 40, 9)]).taken, null, 'a wall 40 m off');
    assert.equal(pulled([earth(), box('lever', 3, 0.5)]).taken, 'lever');
    assert.equal(pulled([earth(false)]).taken, null, 'the same thing, not marked');
});
