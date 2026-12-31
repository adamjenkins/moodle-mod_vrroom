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
 * The other views see as far as the visitor's own eyes: the follow view, the seated one and a cut scene are made before the room is
 * there, when the camera sees 300 m, and a large room lets it see up to 5000 m (environment.js viewDistance()).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/viewlens.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCutScene} from '../../runtime/builtin/amd/src/cutscene.js';
import {trace} from './support/cutscene-trace.mjs';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSelfView} = await import('../../runtime/builtin/amd/src/selfview.js');

const element = () => ({addEventListener: noop, removeEventListener: noop, setAttribute: noop,
    classList: {toggle: noop, add: noop, remove: noop, contains: () => false}});

/** The views from outside, of somebody whose own camera is made for a small room: {view, camera, state, step()}. */
const make = async() => {
    const avatar = {group: new THREE.Group(), setGround: noop, sit: noop, stand: noop, update: noop, dispose: noop,
        setPose: noop, setLabelShown: noop};
    const state = {seat: null};
    const camera = new THREE.PerspectiveCamera(60, 1.5, 0.05, 300);
    const view = createSelfView(THREE, {camera, canvas: element(), stage: element(), followbutton: element(), scene: {add: noop},
        seatOf: () => state.seat, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        standing: () => ({position: [0, 0, 0], yaw: 0}), flying: () => false, movement: () => 'walk', reduced: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me', saveFollow: noop,
        announce: noop, strings: {on: '', off: '', followon: '', followoff: ''}});
    let now = 1000;
    const step = () => {
        now += 16;
        view.update(now);
        return view.camera();
    };
    view.toggleFollow();
    step();
    await new Promise((resolve) => setTimeout(resolve, 0));
    step();
    assert.equal(view.active(), true);
    return {view, camera, state, step};
};

/** Whether a view draws what is so far off, straight ahead of it (m). */
const draws = (view, away) => {
    const at = new THREE.Vector3(0, 0, -away).applyMatrix4(view.projectionMatrix);
    return at.z <= 1;
};

/** What a view sees in a small room, in a large one, and in the small one again. */
const throughRooms = ({camera, step}, name) => {
    [300, 5000, 300].forEach((far) => {
        camera.far = far;
        const view = step();
        assert.equal(view.far, far, `${name}: a room of ${far} m`);
        assert.equal(draws(view, 4157), far === 5000, `${name}: the Earth, 4157 m off, in a room of ${far} m`);
    });
    camera.near = 0.02;
    assert.equal(step().near, 0.02, `${name}: as near too`);
};

test('The view from behind sees as far as the room lets one see, at each level, also after a change of room', async() => {
    const own = await make();
    throughRooms(own, 'over the shoulder');
    own.camera.near = 0.05;
    own.view.nextLevel();
    own.view.nextLevel();
    assert.equal(own.view.active(), true);
    throughRooms(own, 'the whole avatar');
    own.view.dispose();
});

test('The seated view sees as far too', async() => {
    const own = await make();
    own.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
    own.view.setSeated(true);
    own.step();
    throughRooms(own, 'seated');
    own.view.dispose();
});

test('A cut scene sees as far as the room it plays in', async() => {
    let camera = null;
    let scene = null;
    await trace((three, env) => {
        ({camera} = env);
        scene = createCutScene(three, env);
        // The room comes after the camera.
        camera.far = 5000;
        return scene;
    }, 'plain');
    assert.equal(scene.camera().far, 5000);
    assert.equal(scene.camera().near, camera.near);
});
