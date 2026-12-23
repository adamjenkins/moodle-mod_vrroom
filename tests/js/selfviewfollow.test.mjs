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
const {createSelfView, followOpacity, slimHits} = await import('../../runtime/builtin/amd/src/selfview.js');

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
        stage: element(), followbutton: element(), scene: {add: noop},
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
    assert.equal(g.view.active(), true, 'the seated view on, seated');
    assert.equal(g.env.followbutton.attributes['aria-pressed'], 'true', 'shown on the follow button (the seated bar has no '
        + 'See yourself button: owner, 2026-12-15)');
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
    const g = make({follow: 1});
    g.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
    // Seated the camera is behind the head (0, 1.25, 0), along +Z and a shoulder aside: the sprite between them.
    g.state.obstacles = [sprite([0.2, 1.4, 0.8])];
    g.view.setSeated(true);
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

/**
 * Walk on at a steady pace with frames coming unevenly (20 to 30 a second, a 100 ms stall now and then, as a busy laptop
 * draws), and read where the follow camera is against the own avatar's head after each frame.
 *
 * @param {Object} f make()'s, following.
 * @param {number} speed m/s along the look (yaw 0: towards -Z).
 * @param {number} seconds How long.
 * @returns {number[]} The camera's distance behind the head (m, along Z) after each frame past the first 2 s.
 */
const walkUneven = (f, speed, seconds) => {
    let seed = 7;
    const random = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
    };
    const behind = [];
    let now = 2000;
    let z = 0;
    for (let n = 0; now < 2000 + seconds * 1000; n++) {
        const dt = n % 13 === 12 ? 100 : 1000 / (20 + 10 * random());
        now += dt;
        z -= speed * dt / 1000;
        f.state.feet = [0, 0, z];
        f.view.update(now);
        if (now > 4000) {
            behind.push(f.view.camera().position.z - z);
        }
    }
    return behind;
};

test('walking on at an uneven frame rate, the follow camera keeps one distance behind the own avatar (no shake)',
    async() => {
    // Owner, 2026-12-15: "as he's walking along, he sort of seems to shake a bit, vibrate a bit, flicker a bit".
    const f = make({follow: 1});
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const behind = walkUneven(f, 1.4, 6);
    const spread = Math.max(...behind) - Math.min(...behind);
    assert.ok(spread < 0.002, `the camera's distance behind the head varies by ${(spread * 1000).toFixed(1)} mm from frame `
        + 'to frame: the avatar shakes on the screen');
    // Still eased: walking, it trails a little further back than standing (the pace times its time constant).
    const mean = behind.reduce((a, b) => a + b, 0) / behind.length;
    assert.ok(Math.abs(mean - (1.3 + 1.4 * 0.12)) < 0.01, 'trails by the pace times the ease: ' + mean);
    f.view.dispose();
});

/**
 * The own avatar's head and feet as the follow camera sees them (-1..1 across the view), standing at feet.
 *
 * @param {Object} camera THREE.PerspectiveCamera
 * @param {number[]} feet [x, y, z]
 * @returns {Object} {head, toe} THREE.Vector3 (projected)
 */
const headToToe = (camera, feet) => ({head: new THREE.Vector3(feet[0], feet[1] + 1.75, feet[2]).project(camera),
    toe: new THREE.Vector3(feet[0], feet[1], feet[2]).project(camera)});

test('Shift+T goes round three levels: over the right shoulder, the left, the whole avatar from further back, the right '
    + 'again; each kept with the preference and said', async() => {
    // Owner, 2026-12-15: "one more though is where you Shift T again, and you go even another couple of meters back so
    // you can see the entire avatar from head to toe".
    const f = make({follow: 1, strings: {followright: 'right', followleft: 'left', followfull: 'whole', followon: 'on',
        followoff: 'off'}});
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const shift = () => f.env.canvas.listeners.keydown({code: 'KeyT', shiftKey: true, preventDefault: noop});
    shift();
    f.view.update(1032);
    assert.ok(f.view.camera().position.x < -0.3, 'over the left: ' + f.view.camera().position.x);
    shift();
    f.view.update(1048);
    const camera = f.view.camera();
    assert.equal(f.view.level(), 3);
    // Yaw 0 looks towards -Z: the camera behind (+Z), in line with the avatar, a good 3 m further back than a shoulder.
    assert.ok(camera.position.z > 1.3 + 3, 'further back: ' + camera.position.z);
    assert.ok(Math.abs(camera.position.x) < 0.01, 'straight behind: ' + camera.position.x);
    assert.ok(camera.position.y > 1.6, 'a little above: ' + camera.position.y);
    const {head, toe} = headToToe(camera, [0, 0, 0]);
    assert.ok(head.y < 0.95 && toe.y > -0.95, 'head to toe in the view: ' + head.y + ', ' + toe.y);
    assert.ok(Math.abs(head.x) < 0.01 && Math.abs((head.y + toe.y) / 2) < 0.1, 'in the middle of the view: '
        + head.toArray() + ' ' + toe.toArray());
    shift();
    f.view.update(1064);
    assert.ok(f.view.camera().position.x > 0.3, 'the right shoulder again: ' + f.view.camera().position.x);
    assert.deepEqual(f.saved, [2, 3, 1], 'each level kept');
    assert.deepEqual(f.said, ['left', 'whole', 'right'], 'each level said');
    f.view.dispose();
});

test('T turns it off and on again at the level last used; 3 from the start is the whole avatar', async() => {
    const f = make({follow: 3});
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    assert.equal(f.view.level(), 3, 'the whole avatar from the start');
    assert.ok(f.view.camera().position.z > 4, 'further back: ' + f.view.camera().position.z);
    f.view.toggleFollow();
    f.view.update(1032);
    assert.equal(f.view.active(), false, 'first person');
    f.view.toggleFollow();
    f.view.update(1048);
    assert.equal(f.view.active(), true);
    assert.equal(f.view.level(), 3, 'back at the whole avatar');
    assert.deepEqual(f.saved, [0, 3]);
    f.view.dispose();
});

test('the button goes round the same: off, the right shoulder, the left, the whole avatar, off', async() => {
    const f = make();
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    const click = () => f.env.followbutton.listeners.click();
    const seen = [];
    for (let n = 0; n < 4; n++) {
        click();
        f.view.update(1016 + 16 * n);
        await wait();
        f.view.update(1024 + 16 * n);
        seen.push([f.view.active(), f.view.level(), f.env.followbutton.attributes['aria-pressed']]);
    }
    assert.deepEqual(seen, [[true, 1, 'true'], [true, 2, 'true'], [true, 3, 'true'], [false, 1, 'false']]);
    assert.deepEqual(f.saved, [1, 2, 3, 0]);
    f.view.dispose();
});

test('the whole avatar flying: further back, the trailing legs in the view too; a wall behind brings the camera in',
    async() => {
    const f = make({follow: 3});
    f.state.reduced = true;
    f.state.movement = 'fly';
    f.state.feet = [0, 3, 0];
    f.env.camera.aspect = 0.6;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    const middle = new THREE.Vector3(0, 3 + 1.75 / 2, 0);
    const camera = f.view.camera();
    const far = camera.position.distanceTo(middle);
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect);
    assert.ok(far * Math.sin(half) >= 1.15, 'a narrow view: back far enough to show 1.15 m round the middle, ' + far);
    f.view.dispose();
    const g = make({follow: 3});
    g.state.reduced = true;
    g.state.obstacles = [wall(2)];
    g.view.update(1000);
    await wait();
    g.view.update(1016);
    assert.ok(g.view.camera().position.z < 2 - 0.1, 'in front of the wall: ' + g.view.camera().position.z);
    g.view.dispose();
});

test('seated at the whole-avatar level, See yourself starts further back and looks at the whole seated avatar', async() => {
    const f = make({follow: 3});
    f.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
    f.view.setSeated(true);
    await wait();
    f.view.update(1000);
    const camera = f.view.camera();
    const far = camera.position.distanceTo(new THREE.Vector3(0, (0 + 0.45 + 0.8 + 0.12) / 2, 0));
    assert.ok(Math.abs(far - 3) < 0.01, 'from 3 m: ' + far);
    const top = new THREE.Vector3(0, 0.45 + 0.8 + 0.12, 0).project(camera);
    const floor = new THREE.Vector3(0, 0, 0).project(camera);
    assert.ok(top.y < 0.95 && floor.y > -0.95, 'the head and the floor under the chair in the view: ' + top.y + ', ' + floor.y);
    f.view.dispose();
});

test('the follow view tells the own avatar and the live layer to face the way it walks, and stops when it ends', async() => {
    // Owner, 2026-12-15: walking, the body faces the way it goes; VR Avatar's setFaceTravel() does the turning.
    const told = [];
    const layer = {watchSelf: noop, setFaceTravel: (on) => told.push(['layer', on])};
    const f = make({follow: 1, avatars: () => layer});
    f.avatar.setFaceTravel = (on) => told.push(['avatar', on]);
    f.state.reduced = true;
    f.view.update(1000);
    await wait();
    f.view.update(1016);
    f.view.update(1032);
    assert.deepEqual(told.filter((t) => t[0] === 'layer'), [['layer', true]], 'the room told once');
    assert.ok(told.filter((t) => t[0] === 'avatar').every((t) => t[1] === true) && told.length > 2, 'the avatar on');
    told.length = 0;
    f.view.toggleFollow();
    f.view.update(1048);
    assert.deepEqual(told, [['avatar', false], ['layer', false]], 'both off when the follow view ends');
    f.view.dispose();
    // Without VR Avatar's calls (an older avatar model), nothing breaks.
    const g = make({follow: 3});
    g.view.update(1000);
    await wait();
    g.view.update(1016);
    assert.equal(g.view.active(), true);
    g.view.dispose();
});

test('bug: seated, the follow view\'s shoulder levels frame the seated avatar over that shoulder, not both from straight '
    + 'behind', async() => {
    // Owner, 2026-12-15 ~16:45 JST: "With the follow view now built, there seems no further need for the see yourself
    // button while seated." Seated, the follow view's right and left levels both put the camera straight behind the
    // head, the same picture, so Shift+T seemed to do nothing in a chair.
    const seatedAt = async(level) => {
        const f = make({follow: level});
        f.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
        f.view.setSeated(true);
        await wait();
        f.view.update(1000);
        const camera = f.view.camera();
        const head = new THREE.Vector3(0, 0.45 + 0.8, 0);
        const at = {x: camera.position.x, back: camera.position.z, onscreen: head.clone().project(camera)};
        f.view.dispose();
        return at;
    };
    const right = await seatedAt(1);
    const left = await seatedAt(2);
    assert.ok(right.x > 0.3, 'level 1: the camera over the right shoulder (look yaw 0: +x): ' + right.x);
    assert.ok(left.x < -0.3, 'level 2: over the left: ' + left.x);
    assert.ok(right.back > 1, 'still behind the seated avatar: ' + right.back);
    assert.ok(right.onscreen.x < -0.05 && Math.abs(right.onscreen.x) < 0.7, 'the head left of the middle, in view: '
        + right.onscreen.x);
    assert.ok(left.onscreen.x > 0.05 && Math.abs(left.onscreen.x) < 0.7, 'the head right of the middle, in view: '
        + left.onscreen.x);
    assert.ok(Math.abs(right.onscreen.y) < 0.8 && Math.abs(left.onscreen.y) < 0.8, 'the head in view, up and down');
});

test('bug: dispose() takes off the follow button\'s own click listener', () => {
    // dispose() removed toggleFollow, but the button listens with buttonLevel, so a disposed room's button still went
    // round the levels and kept the old view alive.
    const added = [];
    const removed = [];
    const followbutton = Object.assign(element(), {
        addEventListener: (type, fn) => added.push([type, fn]),
        removeEventListener: (type, fn) => removed.push([type, fn]),
    });
    const f = make({followbutton});
    f.view.dispose();
    const clicks = added.filter((a) => a[0] === 'click');
    assert.equal(clicks.length, 1, 'one click listener');
    assert.ok(removed.some((r) => r[0] === 'click' && r[1] === clicks[0][1]), 'the same listener taken off');
});

test('bug: seated in the follow view, the own chair\'s back never pulls the camera in onto the avatar\'s back; a wall '
    + 'behind still does', async() => {
    // The rods table (5.3 site, 2026-12-15 17:08): seated at the whole-avatar level on a phone and over the right
    // shoulder on a desktop, the frame was the avatar's back and its chair from 0.4 m: the camera's ray from the head (or,
    // for the whole avatar, from half way up) hit the chair's own back, a hand's width behind the head, and came in.
    const box = (size, at) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshStandardMaterial());
        mesh.position.set(at[0], at[1], at[2]);
        mesh.updateMatrixWorld(true);
        return mesh;
    };
    // The chair the avatar sits in: seat (0, 0.45, 0), facing -z; its back 0.25 m behind, up to 1.1 m.
    const chairback = box([0.45, 0.65, 0.05], [0, 0.775, 0.25]);
    const frame = async(level, obstacles, pitch) => {
        const f = make({follow: level});
        f.state.seat = {position: [0, 0.45, 0], yaw: 0, floor: 0};
        f.state.obstacles = obstacles;
        f.state.pitch = pitch;
        f.view.setSeated(true);
        await wait();
        f.view.update(1000);
        const far = f.view.camera().position.distanceTo(new THREE.Vector3(0, 1.25, 0));
        f.view.dispose();
        return far;
    };
    for (const level of [1, 2, 3]) {
        for (const pitch of [0, 0.3]) {
            const far = await frame(level, [chairback], pitch);
            assert.ok(far > 1.5, `level ${level}, look pitch ${pitch}: the camera stays back, ${far.toFixed(2)} m from the head`);
        }
    }
    const near = await frame(1, [chairback, box([6, 4, 0.2], [0, 2, 1.2])], 0);
    assert.ok(near < 1.2, 'a wall 1.2 m behind still brings the camera in: ' + near.toFixed(2));
});

test('bug: the whole avatar with a wall close behind never fills the view: see-through as it covers more, then hidden', async() => {
    // The Element Hotel, flying at the start (2026-12-24): the cape, solid, from the top to the bottom of the view.
    const shown = async(back, movement, aspect) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.7, 0.2), new THREE.MeshStandardMaterial());
        const f = make({follow: 3, camera: new THREE.PerspectiveCamera(70, aspect, 0.05, 100)});
        f.avatar.group.add(mesh);
        f.state.movement = movement;
        f.state.reduced = true;
        // The wall's face this far behind the visitor; the camera stays 0.2 m off it.
        f.state.obstacles = back ? [wall(back + 0.1)] : [];
        f.view.update(1000);
        await wait();
        f.view.update(1016);
        f.view.update(1032);
        assert.equal(f.view.active(), true);
        return f.avatar.group.visible ? mesh.material.opacity : 0;
    };
    for (const movement of ['walk', 'fly']) {
        for (const aspect of [16 / 9, 844 / 390]) {
            assert.equal(await shown(0, movement, aspect), 1, `${movement}: solid with room behind`);
            assert.equal(await shown(2.4, movement, aspect), 1, `${movement}: solid from 2.2 m`);
            assert.equal(await shown(0.9, movement, aspect), 0, `${movement}: hidden from 0.7 m, where it covers a third`);
        }
        const some = await shown(1.4, movement, 16 / 9);
        assert.ok(some >= 0.3 && some < 0.9, `${movement}: see-through from 1.2 m, ${some}`);
        // Upright, a phone's view is narrow: the same figure covers more of it.
        assert.equal(await shown(1.4, movement, 390 / 844), 0, `${movement}: hidden from 1.2 m on an upright phone`);
    }
    // Flying through walls the walls fade and the camera stays out: its own ghost look, not this.
    assert.equal(await shown(0.9, 'noclip', 16 / 9), 1);
});

test('the own avatar hidden by a wall close behind comes back within a second of a step forwards', async() => {
    // The Element Hotel's start point (2026-12-24): the wall right behind, the whole-avatar view.
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.7, 0.2), new THREE.MeshStandardMaterial());
    const f = make({follow: 3});
    f.avatar.group.add(mesh);
    Object.assign(f.state, {movement: 'walk', obstacles: [wall(0.9)]});
    f.view.update(1000);
    await wait();
    let now = 1016;
    const run = (frames) => {
        for (let i = 0; i < frames; i++) {
            f.view.update(now += 16);
        }
        return f.avatar.group.visible ? mesh.material.opacity : 0;
    };
    assert.equal(run(120), 0, 'hidden at the wall');
    f.state.feet = [0, 0, -2.4];
    assert.equal(run(63), 1, 'three steps on: there, and solid');
    f.state.feet = [0, 0, 0];
    assert.equal(run(120), 0, 'back at the wall: out of the way again');
    f.view.dispose();
});

test('bug: over the shoulder on an upright phone, a wall behind: the own avatar goes see-through as it covers more', async() => {
    const shown = async(back) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.7, 0.2), new THREE.MeshStandardMaterial());
        // The viewer's own view on a phone held upright, 390 x 844.
        const f = make({follow: 1, camera: new THREE.PerspectiveCamera(110, 390 / 844, 0.05, 100)});
        f.avatar.group.add(mesh);
        Object.assign(f.state, {movement: 'fly', reduced: true, obstacles: back ? [wall(back + 0.1)] : []});
        f.view.update(1000);
        await wait();
        f.view.update(1016);
        f.view.update(1032);
        return f.avatar.group.visible ? mesh.material.opacity : 0;
    };
    assert.equal(await shown(0), 1, 'solid with room behind');
    assert.equal(await shown(2), 1, 'solid with a wall 2 m behind');
    const some = await shown(1.5);
    assert.ok(some >= 0.3 && some < 0.9, `see-through with a wall 1.5 m behind: ${some}`);
});

/**
 * A slim post (0.24 m across, 5 m high) at [x, z] (m).
 *
 * @param {number} x
 * @param {number} z
 * @returns {Object} THREE.Mesh
 */
const post = (x, z) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5, 16), new THREE.MeshStandardMaterial());
    mesh.position.set(x, 2.5, z);
    mesh.updateMatrixWorld(true);
    return mesh;
};

/**
 * The share of the view that things nearer than the own avatar cover.
 *
 * @param {Object} camera THREE.PerspectiveCamera
 * @param {Object[]} things Meshes.
 * @param {number} far How far the avatar is (m).
 * @returns {number} 0..1
 */
const covered = (camera, things, far) => {
    const ray = new THREE.Raycaster();
    let hit = 0;
    for (let i = 0; i < 40; i++) {
        for (let k = 0; k < 24; k++) {
            ray.setFromCamera(new THREE.Vector2((i + 0.5) / 20 - 1, (k + 0.5) / 12 - 1), camera);
            ray.far = far;
            hit += ray.intersectObjects(things).length ? 1 : 0;
        }
    }
    return hit / 960;
};

for (const level of [1, 2, 3]) {
    test(`a slim post beside the way between the camera and the own avatar (level ${level}): the camera slips past it, gently`,
        async() => {
            const f = make({follow: level});
            // As at the big crank of the Number Fair (2026-12-24): not on the line to the head, so nothing brought the camera in.
            const side = level === 2 ? -1 : 1;
            const things = [level === 3 ? post(0.2, 3.9) : post(side * 0.1, 0.72)];
            f.view.update(1000);
            await wait();
            let now = 1016;
            f.view.update(now);
            const camera = f.view.camera();
            const head = new THREE.Vector3(0, 1.6, 0);
            const before = covered(camera, things, camera.position.distanceTo(head));
            assert.ok(before > 0.12, 'the post is in the way: ' + before);
            f.state.obstacles = things;
            let last = camera.position.clone();
            let step = 0;
            for (let i = 0; i < 180; i++) {
                f.view.update(now += 16);
                step = Math.max(step, camera.position.distanceTo(last));
                last = camera.position.clone();
            }
            const after = covered(camera, things, camera.position.distanceTo(head));
            assert.ok(after < 0.05, `out of the way: ${after.toFixed(2)} of the view, was ${before.toFixed(2)}`);
            assert.ok(step < 0.08, `gently: ${step.toFixed(3)} m in a frame at most`);
            const there = camera.position.clone();
            for (let i = 0; i < 120; i++) {
                f.view.update(now += 16);
            }
            assert.ok(camera.position.distanceTo(there) < 0.01, 'and it stays there');
            f.view.dispose();
        });
}

for (const [fps, most] of [[60, 2], [10, 2], [2, 4]]) {
    test(`bug: with ${fps} pictures a second the camera is past the post within ${most} s of standing still`, async() => {
        // It looked six rays a picture, however long the picture took: 3.6 s on a slow phone, 15 s at two (2026-12-24).
        const f = make({follow: 1});
        const things = [post(0.1, 0.72)];
        f.view.update(1000);
        await wait();
        let now = 1016;
        f.view.update(now);
        f.state.obstacles = things;
        const camera = f.view.camera();
        const head = new THREE.Vector3(0, 1.6, 0);
        for (let i = 0; i < most * fps; i++) {
            f.view.update(now += 1000 / fps);
        }
        const share = covered(camera, things, camera.position.distanceTo(head));
        assert.ok(share < 0.06, `${share.toFixed(2)} of the view`);
        f.view.dispose();
    });
}

for (const fps of [60, 10]) {
    test(`bug: among several posts the camera chooses once and moves over without a jump (${fps} pictures a second)`, async() => {
        // Places that are all a little covered must not take turns; and gliding past a second post the camera sprang 0.7 m
        // forwards, as for a wall, and glided back.
        const groves = [[[0.1, 0.72], [0.45, 0.8]], [[0.1, 0.72], [-0.2, 0.8], [0.45, 0.8]],
            [[0.1, 0.72], [0.35, 0.72], [0.6, 0.72], [-0.15, 0.72], [-0.4, 0.72]], [[0.25, 1], [-0.1, 0.6]],
            [[0.1, 0.5], [0.5, 1.1], [-0.3, 0.9], [0.9, 0.7]]];
        for (const [n, grove] of groves.entries()) {
            const f = make({follow: 1});
            f.view.update(1000);
            await wait();
            let now = 1016;
            f.view.update(now);
            f.state.obstacles = grove.map(([x, z]) => post(x, z));
            const camera = f.view.camera();
            let last = camera.position.clone();
            let [jump, way] = [0, 0];
            for (let i = 0; i < 23 * fps; i++) {
                f.view.update(now += 1000 / fps);
                const step = camera.position.distanceTo(last);
                // The posts come out of nowhere in the first picture: that one may bring the camera in at once.
                jump = Math.max(jump, i < fps / 4 ? 0 : step);
                way += i >= 3 * fps ? step : 0;
                last = camera.position.clone();
            }
            f.view.dispose();
            assert.ok(jump < (fps === 60 ? 0.08 : 0.32), `posts ${n}: ${jump.toFixed(2)} m in one picture`);
            assert.ok(way < 0.03, `posts ${n}: ${way.toFixed(2)} m to and fro in 20 s`);
        }
    });
}

test('a post beside a fence stands out above it; things as wide as a wall do not count', () => {
    assert.equal(slimHits([[0, 0], [0.1, 0.1], [0.2, 0]]), 3, 'a post');
    assert.equal(slimHits([[0, 0], [0.3, 0], [0.6, 0], [0.9, 0]]), 0, 'a wall');
    assert.equal(slimHits([[0, 0], [2, 0], [2.3, 0], [2.6, 0], [2.9, 0]]), 1, 'both, apart');
    assert.equal(slimHits([]), 0);
});

test('walking past a row of posts the camera does not swing; a wall alongside does not move it either', async() => {
    const walk = async(things) => {
        const f = make({follow: 1});
        f.view.update(1000);
        await wait();
        let now = 1016;
        f.view.update(now);
        f.state.obstacles = things;
        const camera = f.view.camera();
        const asides = [];
        for (let i = 0; i < 400; i++) {
            f.state.feet = [0, 0, -Math.min(i, 300) * 0.016 * 1.4];
            f.view.update(now += 16);
            if (i < 300) {
                asides.push(camera.position.x);
            }
        }
        f.view.dispose();
        return Math.max(...asides) - Math.min(...asides);
    };
    const row = [0, 1, 2, 3, 4, 5].map((i) => post(0.75, -i * 1.2));
    assert.ok(await walk(row) < 0.02, 'steady past the posts');
    const long = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4, 30), new THREE.MeshStandardMaterial());
    long.position.set(0.8, 2, 0);
    long.updateMatrixWorld(true);
    assert.ok(await walk([long]) < 0.02, 'steady along the wall');
});

test('a wide thing the rays meet far apart is no row of posts: the floor by a wall, a counter further off', async() => {
    // The hotel's entrance (2026-12-24): a wall 2.3 m behind the figure, and the lowest rays meet the floor half a metre
    // apart: the camera went to 1.5 m, and the figure lost its head.
    const settle = async(things) => {
        const f = make({follow: 3, camera: new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 100)});
        f.view.update(1000);
        await wait();
        let now = 1016;
        f.view.update(now);
        f.state.obstacles = things;
        const away = [];
        for (let i = 0; i < 500; i++) {
            f.view.update(now += 16);
            away.push(f.view.camera().position.z);
        }
        f.view.dispose();
        return [away[15], away[away.length - 1]];
    };
    const box = (wide, high, deep, y, z) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(wide, high, deep), new THREE.MeshStandardMaterial());
        mesh.position.set(0, y, z);
        mesh.updateMatrixWorld(true);
        return mesh;
    };
    const [before, after] = await settle([box(12, 0.1, 12, -0.05, 0), box(12, 4, 0.2, 2, 2.5)]);
    assert.ok(before > 1.8, 'as far back as the wall lets it: ' + before);
    assert.ok(Math.abs(after - before) < 0.05, 'and there it stays: ' + before + ' to ' + after);
    const [first, last] = await settle([box(8, 0.9, 0.3, 0.45, 1.6)]);
    assert.ok(Math.abs(last - first) < 0.05, 'a counter between moves nothing: ' + first + ' to ' + last);
});

test('the camera does not go out through the gap between two door leaves', async() => {
    // The supermarket's start (2026-12-24): exactly in the middle of a closed double door, 4 cm between its leaves.
    const leaf = (x) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 2.6, 0.04), new THREE.MeshStandardMaterial());
        mesh.position.set(x, 1.3, 0.9);
        mesh.updateMatrixWorld(true);
        return mesh;
    };
    const f = make({follow: 3});
    f.state.obstacles = [leaf(-0.52), leaf(0.52)];
    f.view.update(1000);
    await wait();
    for (let now = 1016; now < 4000; now += 16) {
        f.view.update(now);
    }
    const {z} = f.view.camera().position;
    f.view.dispose();
    assert.ok(z < 0.9, 'on this side of the door: ' + z);
});
