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
const {createSelfView, followOpacity} = await import('../../runtime/builtin/amd/src/selfview.js');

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
    const names = [];
    const avatar = {group: new THREE.Group(), setGround: noop, sit: noop, stand: noop, update: noop, dispose: noop,
        setPose: (pose) => poses.push(pose.h.slice()), setLabelShown: (shown) => names.push(shown), names: names};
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
    assert.deepEqual(f.saved, [1], 'kept as the preference (1: over the right shoulder)');
    assert.deepEqual(f.said, ['follow on'], 'announced');
    assert.equal(f.env.followbutton.attributes['aria-pressed'], 'true');
    assert.ok(f.env.stage.classes.has('vrroom-selfview'), 'the crosshair hidden');
    f.view.toggleFollow();
    f.view.update(1064);
    assert.equal(f.view.active(), false, 'off again');
    assert.deepEqual(f.saved, [1, 0]);
    assert.equal(f.said[1], 'follow off');
    f.view.dispose();
});

test('a step behind, over the right shoulder and a little above the own avatar, which stands where the visitor stands and '
    + 'looks where they look, its name plate hidden', async() => {
    const f = make({follow: 1, selflook: {name: 'Me'}});
    f.state.feet = [2, 0, 3];
    f.state.yaw = Math.PI / 2;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    assert.equal(f.view.active(), true, 'the preference was on: it follows from the start');
    const head = f.poses[f.poses.length - 1];
    assert.deepEqual(head.slice(0, 3), [2, 1.6, 3], 'the avatar\'s head at the visitor\'s eyes');
    const camera = f.view.camera();
    // Yaw π/2 looks towards -X, its right is -Z: the camera behind (+X), to the right (-Z), a little above the head.
    assert.ok(Math.abs(camera.position.x - (2 + 1.3)) < 0.01, 'a step behind: ' + camera.position.x);
    assert.ok(Math.abs(camera.position.z - (3 - 0.42)) < 0.01, 'over the right shoulder: ' + camera.position.z);
    assert.ok(camera.position.y > 1.6 + 0.1 && camera.position.y < 1.6 + 0.3, 'a little above: ' + camera.position.y);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    assert.ok(forward.x < -0.95, 'looking where the visitor looks: ' + forward.toArray());
    // The head on the screen: left of the middle, a little below it, the middle clear.
    const onscreen = new THREE.Vector3(2, 1.6, 3).project(camera);
    assert.ok(onscreen.x < -0.2 && onscreen.y < 0, 'the head left of and below the middle: ' + onscreen.toArray());
    assert.deepEqual(f.avatar.names, [false], 'its name plate hidden');
    // Walking on: the avatar goes with the visitor.
    f.state.reduced = true;
    f.state.feet = [0, 0, 3];
    f.view.update(1032);
    assert.deepEqual(f.poses[f.poses.length - 1].slice(0, 3), [0, 1.6, 3]);
    assert.ok(Math.abs(camera.position.x - 1.3) < 0.01, 'the camera with it: ' + camera.position.x);
    f.view.toggleFollow();
    f.view.update(1048);
    assert.deepEqual(f.avatar.names, [false, true], 'its name plate back when the follow view ends');
    f.view.dispose();
});

test('Shift+T: over the other shoulder, kept with the preference; 2 from the start is the left', async() => {
    const f = make({follow: 1});
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    assert.ok(f.view.camera().position.x > 0.3, 'over the right shoulder: ' + f.view.camera().position.x);
    f.env.canvas.listeners.keydown({code: 'KeyT', shiftKey: true, preventDefault: noop});
    f.view.update(1032);
    assert.ok(f.view.camera().position.x < -0.3, 'over the left: ' + f.view.camera().position.x);
    const onscreen = new THREE.Vector3(0, 1.6, 0).project(f.view.camera());
    assert.ok(onscreen.x > 0.2, 'in open space the avatar right of the middle: ' + onscreen.toArray());
    assert.deepEqual(f.saved, [2]);
    assert.equal(f.view.active(), true, 'still following');
    f.view.dispose();
    const g = make({follow: 2});
    g.state.reduced = true;
    g.view.update(1000);
    await wait();
    g.view.update(1016);
    assert.ok(g.view.camera().position.x < -0.3, 'the left from the start: ' + g.view.camera().position.x);
    g.view.dispose();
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
    assert.ok(Math.abs(camera.position.distanceTo(head) - Math.hypot(1.3, 0.42, 0.18)) < 0.01, 'a full step out, through it');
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

test('a pillar over the chosen shoulder: the camera goes over the other one, a full step out, the avatar shown', async() => {
    const f = make({follow: 1});
    // Looking along -Z (yaw 0) the right is +X: a pillar there, between the head and the right-shoulder camera.
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), new THREE.MeshBasicMaterial());
    pillar.position.set(0.32, 1.5, 0.9);
    pillar.updateMatrixWorld(true);
    f.state.obstacles = [pillar];
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const camera = f.view.camera();
    const head = new THREE.Vector3(0, 1.6, 0);
    assert.ok(camera.position.x < 0, 'not over the blocked right shoulder: ' + camera.position.toArray());
    assert.ok(camera.position.distanceTo(head) > 1.2, 'a full step out: ' + camera.position.distanceTo(head));
    assert.equal(f.avatar.group.visible, true, 'the avatar shown');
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
    const target = -1 + 1.3;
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

test('a sprite in the way (a label, a sign) never stops the seated or the follow camera (5.3 site, 2026-12-15: in the '
    + 'airport, See yourself froze on one low frame; three.js Sprite.raycast threw on a raycaster with no camera)', async() => {
    /**
     * A sprite (scale 0.6 m) at a point, among the obstacles.
     *
     * @param {number[]} at [x, y, z]
     * @returns {Object} THREE.Sprite
     */
    const sprite = (at) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial());
        s.position.set(at[0], at[1], at[2]);
        s.scale.set(0.6, 0.6, 1);
        s.updateMatrixWorld(true);
        return s;
    };
    const g = make({follow: false});
    g.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
    // Seated the camera is behind the head (0, 1.25, 0), along +Z: the sprite between them.
    g.state.obstacles = [sprite([0, 1.4, 0.8])];
    g.view.setSeated(true);
    g.view.toggle();
    await wait();
    assert.doesNotThrow(() => g.view.update(1000), 'the seated camera placed');
    assert.ok(g.view.camera().position.z > 0.3, 'behind the seated head: ' + g.view.camera().position.toArray());
    g.view.dispose();

    const f = make({follow: 1});
    f.state.obstacles = [sprite([0.2, 1.7, 0.6])];
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    assert.doesNotThrow(() => f.view.update(1016), 'the follow camera placed');
    assert.ok(f.view.camera().position.z > 0.3, 'behind the head: ' + f.view.camera().position.toArray());
    f.view.dispose();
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

/**
 * A follow view with a wall behind at z, settled; the stand-in avatar has one mesh to fade.
 *
 * @param {number} z Where the wall is (m behind the visitor).
 * @param {Object} state Overrides of the state (reduced, movement).
 * @returns {Promise<Object>} make()'s, with mesh, material and the camera's distance from the head
 */
const wallBehind = async(z, state = {}) => {
    const f = make({follow: true});
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 0.3), new THREE.MeshStandardMaterial({color: 0x3366aa}));
    f.avatar.group.add(mesh);
    const material = mesh.material;
    f.state.obstacles = [wall(z)];
    Object.assign(f.state, {reduced: true}, state);
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const distance = () => f.view.camera().position.distanceTo(new THREE.Vector3(0, 1.6, 0));
    return Object.assign(f, {mesh, material, distance});
};

/**
 * The own avatar's opacity in the follow view against the camera's distance from the head (m): solid from 0.8 m out,
 * down to 0.3 at 0.45 m (a walker's nearest), 0.3 nearer, hidden under 0.3 m.
 *
 * @param {number} d
 * @returns {number}
 */
const expectedOpacity = (d) => (d >= 0.8 ? 1 : d < 0.3 ? 0 : d <= 0.45 ? 0.3 : 0.3 + 0.7 * (d - 0.45) / 0.35);

test('the own avatar\'s opacity against the follow camera\'s distance (followOpacity)', () => {
    assert.equal(followOpacity(1.4), 1, 'a full step out: solid');
    assert.equal(followOpacity(0.8), 1, 'at 0.8 m: solid');
    assert.ok(Math.abs(followOpacity(0.625) - 0.65) < 1e-9, 'half way in: ' + followOpacity(0.625));
    assert.ok(Math.abs(followOpacity(0.45) - 0.3) < 1e-9, 'at 0.45 m, a walker\'s nearest: 30%');
    assert.ok(Math.abs(followOpacity(0.35) - 0.3) < 1e-9, 'nearer, still 30%');
    assert.equal(followOpacity(0.29), 0, 'under 0.3 m: hidden');
    assert.equal(followOpacity(NaN), 1);
});

test('a wall close behind: the camera keeps over the shoulder, so the own head is off to one side, not in the middle',
        async() => {
    const f = await wallBehind(0.6);
    const camera = f.view.camera();
    const head = new THREE.Vector3(0, 1.6, 0);
    // Looking along -Z (yaw 0), over the right shoulder: +X.
    assert.ok(camera.position.x > 0.38, 'still a shoulder aside: ' + camera.position.x.toFixed(3));
    assert.ok(camera.position.z < 0.6 - 0.05, 'this side of the wall: ' + camera.position.z.toFixed(3));
    const seen = head.clone().project(camera);
    assert.ok(Math.abs(seen.x) > 0.3, 'the head off the middle of the view: ' + seen.x.toFixed(3));
    f.view.dispose();
});

test('a wall close behind: the own avatar fades see-through as the camera comes in, hidden only nearer than 0.3 m',
        async() => {
    // In the view: a wall 0.6 m behind brings the camera into the fade (under 0.8 m); the avatar still there, see-through.
    const f = await wallBehind(0.6);
    const d = f.distance();
    assert.ok(d < 0.8 && d > 0.3, 'the camera came in: ' + d);
    assert.equal(f.avatar.group.visible, true, 'the own avatar still shown at ' + d.toFixed(2) + ' m');
    assert.notEqual(f.mesh.material, f.material, 'a see-through copy');
    assert.ok(f.mesh.material.transparent, 'see-through');
    assert.ok(Math.abs(f.mesh.material.opacity - expectedOpacity(d)) < 1e-6,
        'reduced motion: at once, ' + f.mesh.material.opacity + ' for ' + expectedOpacity(d));
    assert.equal(f.material.opacity, 1, 'its own material untouched');
    // The wall gone: solid again, its own material back.
    f.state.obstacles = [];
    f.view.update(1032);
    assert.equal(f.mesh.material, f.material, 'solid again: its own material');
    // Turned off while faded: its own material back.
    f.state.obstacles = [wall(0.6)];
    f.view.update(1048);
    assert.notEqual(f.mesh.material, f.material);
    f.view.toggleFollow();
    f.view.update(1064);
    assert.equal(f.mesh.material, f.material, 'turned off: its own material');
    f.view.dispose();
});

test('the fade eases in without reduced motion; flying through walls keeps the ghost look, not this fade', async() => {
    const f = await wallBehind(0.6, {reduced: false});
    // Let the camera settle in front of the wall, then read the fade one frame after a step.
    for (let t = 1032; t < 3000; t += 16) {
        f.view.update(t);
    }
    const settled = expectedOpacity(f.distance());
    assert.ok(Math.abs(f.mesh.material.opacity - settled) < 0.01, 'eased to ' + settled + ': ' + f.mesh.material.opacity);
    f.state.obstacles = [];
    f.view.update(3016);
    const easing = f.mesh.material === f.material ? 1 : f.mesh.material.opacity;
    assert.ok(easing < 0.99, 'one frame later still easing back: ' + easing);
    f.view.dispose();
    const g = await wallBehind(0.6, {movement: 'noclip'});
    assert.equal(g.mesh.material, g.material, 'ghost flight: no fade copy (the avatar draws its own ghost)');
    assert.equal(g.avatar.group.visible, true);
    g.view.dispose();
});
