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
 * Tests of the follow view (selfview.js; owner, 2026-12-15: "see your avatar in front of you, so that you're sort of just
 * one step behind where your avatar is ... not just when seated, but actually when walking around and running around and
 * flying"): off by default, T or its button turns it on and keeps the choice, never in a headset; standing, the room is
 * drawn from a step behind and above the own avatar, which stands where the visitor stands and looks where they look; a
 * wall in the way brings the camera in, flying through walls fades it instead; reduced motion follows at once; picks aim
 * from the camera the room is drawn from; seated with it on, See yourself turns on.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/selfviewfollow.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSelfView} = await import('../../runtime/builtin/amd/src/selfview.js');

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

/** An element that keeps its listeners, classes and attributes. */
const element = () => {
    const listeners = {};
    const classes = new Set();
    const attributes = {};
    return {listeners, classes, attributes,
        addEventListener: (type, f) => {
            listeners[type] = f;
        },
        removeEventListener: (type) => {
            delete listeners[type];
        },
        classList: {
            toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
            add: (name) => classes.add(name),
            contains: (name) => classes.has(name),
        },
        setAttribute: (name, value) => {
            attributes[name] = value;
        },
    };
};

/**
 * A follow view to drive: a visitor standing at feet, looking along yaw (0: towards -Z), with a stand-in avatar that
 * records its poses.
 *
 * @param {Object} over Overrides of the env.
 * @returns {Object} {view, env, avatar, poses, saved, said, state}
 */
const make = (over = {}) => {
    const poses = [];
    const avatar = {group: new THREE.Group(), setGround: noop, sit: noop, stand: noop, update: noop, dispose: noop,
        setPose: (pose) => poses.push(pose.h.slice())};
    const saved = [];
    const said = [];
    const state = {feet: [0, 0, 0], yaw: 0, pitch: 0, seat: null, xr: false, movement: 'walk', reduced: false,
        obstacles: []};
    const env = Object.assign({camera: new THREE.PerspectiveCamera(60, 1.5, 0.05, 100), canvas: element(),
        stage: element(), button: element(), followbutton: element(), scene: {add: noop},
        seatOf: () => state.seat, look: () => ({yaw: state.yaw, pitch: state.pitch}), obstacles: () => state.obstacles,
        isXr: () => state.xr, standing: () => ({position: state.feet.slice(), yaw: state.yaw}),
        flying: () => state.movement !== 'walk', movement: () => state.movement, reduced: () => state.reduced,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me',
        saveFollow: (on) => saved.push(on), announce: (text) => said.push(text),
        strings: {on: 'see on', off: 'see off', followon: 'follow on', followoff: 'follow off'}}, over);
    const view = createSelfView(THREE, env);
    return {view, env, avatar, poses, saved, said, state};
};

/**
 * Turn it on and let the own avatar load and the camera settle.
 *
 * @param {Object} f make()'s.
 * @returns {Promise}
 */
const followOn = async(f) => {
    f.view.toggleFollow();
    f.view.update(1000);
    await wait();
    f.view.update(1016);
};

/** A wall across the room at z (m), 4 m wide and high, 0.2 m thick. */
const wall = (z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.2), new THREE.MeshStandardMaterial({color: 0x888888}));
    mesh.position.set(0, 2, z);
    mesh.updateMatrixWorld(true);
    return mesh;
};

test('off by default; T turns it on, keeps the choice, says so, and the room is drawn from outside', async() => {
    const f = make();
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    assert.equal(f.view.active(), false, 'off by default');
    assert.equal(f.env.followbutton.attributes['aria-pressed'], 'false');
    f.env.canvas.listeners.keydown({code: 'KeyT', preventDefault: noop});
    f.view.update(1032);
    await wait();
    f.view.update(1048);
    assert.equal(f.view.active(), true, 'on after T');
    assert.deepEqual(f.saved, [true], 'kept as the preference');
    assert.deepEqual(f.said, ['follow on'], 'announced');
    assert.equal(f.env.followbutton.attributes['aria-pressed'], 'true');
    assert.ok(f.env.stage.classes.has('vrroom-selfview'), 'the crosshair hidden');
    f.view.toggleFollow();
    f.view.update(1064);
    assert.equal(f.view.active(), false, 'off again');
    assert.deepEqual(f.saved, [true, false]);
    assert.equal(f.said[1], 'follow off');
    f.view.dispose();
});

test('a step behind and above the own avatar, which stands where the visitor stands and looks where they look', async() => {
    const f = make({follow: true});
    f.state.feet = [2, 0, 3];
    f.state.yaw = Math.PI / 2;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    assert.equal(f.view.active(), true, 'the preference was on: it follows from the start');
    const head = f.poses[f.poses.length - 1];
    assert.deepEqual(head.slice(0, 3), [2, 1.6, 3], 'the avatar\'s head at the visitor\'s eyes');
    const camera = f.view.camera();
    // Yaw π/2 looks towards -X: the camera behind, at +X, above the head.
    assert.ok(Math.abs(camera.position.x - (2 + 2.2)) < 0.01, 'a step behind: ' + camera.position.x);
    assert.ok(Math.abs(camera.position.z - 3) < 0.01, 'straight behind: ' + camera.position.z);
    assert.ok(camera.position.y > 1.6 + 0.3 && camera.position.y < 1.6 + 0.6, 'a little above: ' + camera.position.y);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    assert.ok(forward.x < -0.9, 'looking where the visitor looks: ' + forward.toArray());
    // Walking on: the avatar goes with the visitor.
    f.state.reduced = true;
    f.state.feet = [0, 0, 3];
    f.view.update(1032);
    assert.deepEqual(f.poses[f.poses.length - 1].slice(0, 3), [0, 1.6, 3]);
    assert.ok(Math.abs(camera.position.x - 2.2) < 0.01, 'the camera with it: ' + camera.position.x);
    f.view.dispose();
});

test('a wall in the way brings the camera in; flying through walls fades the wall instead', async() => {
    const f = make({follow: true});
    const w = wall(1);
    const material = w.material;
    f.state.obstacles = [w];
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const camera = f.view.camera();
    const head = new THREE.Vector3(0, 1.6, 0);
    assert.ok(camera.position.distanceTo(head) < 0.9, 'in front of the wall: ' + camera.position.distanceTo(head));
    assert.ok(camera.position.z < 0.9, 'this side of the wall: ' + camera.position.z);
    assert.equal(w.material, material, 'the wall as it is');
    f.state.movement = 'noclip';
    f.view.update(1032);
    assert.ok(Math.abs(camera.position.distanceTo(head) - Math.hypot(2.2, 0.45)) < 0.01, 'a full step out, through it');
    assert.notEqual(w.material, material, 'the wall faded');
    assert.ok(w.material.transparent && w.material.opacity < 0.5, 'see-through: ' + w.material.opacity);
    f.state.movement = 'walk';
    f.view.update(1048);
    assert.equal(w.material, material, 'the wall back as it was');
    f.state.movement = 'noclip';
    f.view.update(1064);
    f.view.toggleFollow();
    f.view.update(1080);
    assert.equal(w.material, material, 'turned off: the wall back');
    f.view.dispose();
});

test('reduced motion follows at once; otherwise the camera eases after the visitor', async() => {
    const run = async(reduced) => {
        const f = make({follow: true});
        f.state.reduced = reduced;
        f.view.update(1000);
        await wait();
        f.view.update(1016);
        f.state.feet = [0, 0, -1];
        f.view.update(1032);
        const z = f.view.camera().position.z;
        f.view.dispose();
        return z;
    };
    const target = -1 + 2.2;
    assert.ok(Math.abs(await run(true) - target) < 1e-6, 'reduced: at once');
    assert.ok(Math.abs(await run(false) - target) > 0.3, 'eased: still catching up');
});

test('picks aim from the camera the room is drawn from while following, and from the eyes otherwise', async() => {
    const f = make({follow: true});
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const eyes = f.env.camera;
    eyes.position.set(0, 1.6, 0);
    eyes.updateMatrixWorld(true);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), eyes);
    assert.ok(raycaster.ray.origin.distanceTo(f.view.camera().position) < 1e-6, 'from the follow camera');
    f.view.toggleFollow();
    f.view.update(1032);
    raycaster.setFromCamera(new THREE.Vector2(0, 0), eyes);
    assert.ok(raycaster.ray.origin.distanceTo(eyes.position) < 1e-6, 'from the eyes');
    const own = THREE.Raycaster.prototype.setFromCamera;
    f.view.dispose();
    assert.notEqual(THREE.Raycaster.prototype.setFromCamera, own, 'put back on dispose');
    raycaster.setFromCamera(new THREE.Vector2(0, 0), eyes);
    assert.ok(raycaster.ray.origin.distanceTo(eyes.position) < 1e-6);
});

test('never in a headset; seated with it on, See yourself turns on', async() => {
    const f = make();
    f.state.xr = true;
    f.view.toggleFollow();
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    assert.equal(f.view.active(), false, 'not in a headset');
    assert.deepEqual(f.saved, [], 'nothing kept');
    f.view.dispose();

    const g = make({follow: true});
    g.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
    g.view.setSeated(true);
    await wait();
    g.view.update(1000);
    assert.equal(g.view.active(), true, 'See yourself on, seated');
    assert.equal(g.env.button.attributes['aria-pressed'], 'true');
    g.view.dispose();
});

test('a click on a thing in the follow view makes the own avatar point at it; a click on the floor does not', async() => {
    const scene = new THREE.Scene();
    const f = make({follow: true, scene: scene});
    f.env.canvas.getBoundingClientRect = () => ({left: 0, top: 0, width: 300, height: 200});
    const gestures = [];
    f.avatar.gesture = (name, options) => gestures.push([name, options.target]);
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    // A cabinet 3 m ahead, at the screen's middle (the follow camera looks past the head along the look).
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 0.4), new THREE.MeshStandardMaterial());
    cabinet.position.set(0, 1.5, -3);
    scene.add(cabinet);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
    scene.add(floor);
    scene.updateMatrixWorld(true);
    const click = (x, y) => {
        f.env.canvas.listeners.pointerdown({clientX: x, clientY: y});
        f.env.canvas.listeners.pointerup({clientX: x, clientY: y});
    };
    click(150, 100);
    assert.equal(gestures.length, 1, 'pointed once');
    assert.equal(gestures[0][0], 'point');
    assert.ok(Math.abs(gestures[0][1][2] - (-2.8)) < 0.05, 'at the cabinet\'s front: ' + gestures[0][1]);
    click(150, 195);
    assert.equal(gestures.length, 1, 'the floor: no point (a click there walks)');
    // A drag is a look, not a click.
    f.env.canvas.listeners.pointerdown({clientX: 150, clientY: 100});
    f.env.canvas.listeners.pointerup({clientX: 190, clientY: 100});
    assert.equal(gestures.length, 1, 'a drag does not point');
    f.view.dispose();
});
