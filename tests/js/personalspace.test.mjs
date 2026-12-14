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
 * Tests of personal space (vrroomruntime_builtin/controls): your own walking (and flying with walls) does not take you
 * into another person, a live peer or a scripted character (options.people()); you slide round them as round a wall.
 * Only your own movement is stopped; a step that does not bring you nearer is always allowed (nobody is stuck where
 * they stood up or arrived), and flying through walls (noclip) passes through people too.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/personalspace.test.mjs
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
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {attach, createPeerLead} = await import('../../runtime/builtin/amd/src/controls.js');

/** @var {number} The least centre-to-centre distance (m) two standing people's bodies may come to without overlapping. */
const APART = 0.5;

const floor = () => {
    const v = [-20, 0, -20, -20, 0, 20, 20, 0, 20, -20, 0, -20, 20, 0, 20, 20, 0, -20];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

/**
 * A visitor on the floor at (x, 0, z) facing yaw degrees, keyboard only, who sees the people others() gives.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} yaw
 * @param {Function} others () → [[x, y, z], ...] the other people's feet
 * @returns {Object} {walker, down(code), up(code)}
 */
const visitor = (x, z, yaw, others) => {
    const listeners = {};
    const canvas = {
        addEventListener: (type, fn) => {
            (listeners['c:' + type] = listeners['c:' + type] || []).push(fn);
        },
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
    };
    window.addEventListener = (type, fn) => {
        (listeners['w:' + type] = listeners['w:' + type] || []).push(fn);
    };
    const walk = floor();
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const walker = attach(camera, canvas, {obstacles: () => [], walkmesh: () => walk, isRoom: () => true,
        people: others});
    walker.setBounds({min: [-20, 0, -20], max: [20, 4, 20]});
    walker.teleport([x, 0, z], yaw);
    const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
    const event = (code) => ({code: code, key: code, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false,
        repeat: false, preventDefault: noop});
    return {walker, down: (code) => fire('c:keydown', event(code)), up: (code) => fire('w:keyup', event(code))};
};

const feet = (v) => v.walker.getPosition().slice();
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

// Forward is (-sin yaw, -cos yaw): yaw -90 walks towards +x, 90 towards -x.
test('two people walking straight at each other stop a body apart instead of walking into each other', () => {
    let a = null;
    let b = null;
    a = visitor(-1.5, 0, -90, () => [feet(b)]);
    b = visitor(1.5, 0, 90, () => [feet(a)]);
    a.down('KeyW');
    b.down('KeyW');
    let closest = Infinity;
    for (let i = 0; i < 4 * 60; i++) {
        a.walker.update(1 / 60);
        b.walker.update(1 / 60);
        closest = Math.min(closest, apart(feet(a), feet(b)));
    }
    assert.ok(closest >= APART - 0.01, `they came to ${closest.toFixed(3)} m apart, inside each other's bodies`);
});

test('walking at someone a little to one side slides round them and goes on, as along a wall', () => {
    const other = [0, 0, 0.1];
    const a = visitor(-2, 0, -90, () => [other]);
    a.down('KeyW');
    let closest = Infinity;
    for (let i = 0; i < 5 * 60; i++) {
        a.walker.update(1 / 60);
        closest = Math.min(closest, apart(feet(a), other));
    }
    assert.ok(closest >= APART - 0.01, `came to ${closest.toFixed(3)} m from them`);
    assert.ok(feet(a)[0] > 1, `got past them (x ${feet(a)[0].toFixed(2)})`);
});

test('someone who starts inside another person (standing up beside them) can still walk away', () => {
    const other = [0.2, 0, 0];
    const a = visitor(0, 0, 90, () => [other]);
    a.down('KeyW');
    for (let i = 0; i < 60; i++) {
        a.walker.update(1 / 60);
    }
    assert.ok(feet(a)[0] < -0.5, `walked away (x ${feet(a)[0].toFixed(2)})`);
});

test('flying through walls passes through people too; only one\'s own movement is ever stopped', () => {
    const other = [0, 0, 0];
    const a = visitor(-2, 0, -90, () => [other]);
    a.walker.setAllowedPaces(['walk', 'run', 'fly', 'noclip']);
    a.walker.setPace('noclip');
    a.down('KeyW');
    for (let i = 0; i < 4 * 60; i++) {
        a.walker.update(1 / 60);
    }
    assert.ok(feet(a)[0] > 1, `flew through (x ${feet(a)[0].toFixed(2)})`);
    assert.deepEqual(other, [0, 0, 0]);
});

test('"Bring everyone here" puts each person on their own spot round the teacher, not on top of one another', async() => {
    const {bringSpot} = await import('../../runtime/builtin/amd/src/personview.js');
    const teacher = [0, 0, 0];
    const here = [teacher];
    // Each browser picks its own spot; the worst case is that they all draw the same random angle.
    for (let i = 0; i < 6; i++) {
        here.push(bringSpot(teacher, () => true, () => 0, here.slice()));
    }
    for (let i = 0; i < here.length; i++) {
        for (let j = i + 1; j < here.length; j++) {
            const d = apart(here[i], here[j]);
            assert.ok(d >= APART, `people ${i} and ${j} were brought ${d.toFixed(2)} m apart`);
        }
    }
});

test('two followers sent to the same spot behind their leader stand apart there, and stop walking', () => {
    let a = null;
    let b = null;
    a = visitor(-3, 0.3, -90, () => [feet(b)]);
    b = visitor(-3, -0.3, -90, () => [feet(a)]);
    a.walker.walkToGoal([0, 0, 0], {});
    b.walker.walkToGoal([0, 0, 0], {});
    let closest = Infinity;
    for (let i = 0; i < 8 * 60; i++) {
        a.walker.update(1 / 60);
        b.walker.update(1 / 60);
        closest = Math.min(closest, apart(feet(a), feet(b)));
    }
    assert.ok(closest >= APART - 0.01, `they came to ${closest.toFixed(3)} m apart`);
    assert.ok(Math.min(apart(feet(a), [0, 0, 0]), apart(feet(b), [0, 0, 0])) < 0.3, 'one of them got there');
    assert.equal(a.walker.isWalking() || b.walker.isWalking(), false, 'neither keeps walking into the other');
});

test('someone sitting is a smaller space round their seat: a walker stops nearer, but still does not walk through', () => {
    // A seated person ([x, y, z, r]: the viewer gives the seat and a smaller space, 0.35 m).
    const seated = [0, 0, 0, 0.35];
    const a = visitor(-2, 0, -90, () => [seated]);
    a.down('KeyW');
    let closest = Infinity;
    for (let i = 0; i < 3 * 60; i++) {
        a.walker.update(1 / 60);
        closest = Math.min(closest, apart(feet(a), seated));
    }
    assert.ok(closest >= 0.34, `walked to ${closest.toFixed(3)} m from the seat, into them`);
    assert.ok(closest < APART - 0.05, `stopped ${closest.toFixed(3)} m away: as far as from someone standing`);
});

test('two live people walking at each other, each seeing the other 0.12 s late, still stop about a body apart', () => {
    // Live peers are drawn an interpolation delay (and the network) behind where they are: each walker here sees the
    // other where they were 0.12 s ago, through the viewer's lead (createPeerLead), as viewer.js gives people().
    const DELAY = 0.12;
    const STEP = 1 / 60;
    let t = 0;
    const history = {a: [], b: []};
    const seen = (who) => {
        const list = history[who];
        const back = list.filter((h) => h.t <= t - DELAY);
        return (back.length ? back[back.length - 1] : list[0]).p;
    };
    const leadA = createPeerLead();
    const leadB = createPeerLead();
    let a = null;
    let b = null;
    a = visitor(-1.5, 0, -90, () => leadA([seen('b')], t));
    b = visitor(1.5, 0, 90, () => leadB([seen('a')], t));
    history.a.push({t: 0, p: feet(a)});
    history.b.push({t: 0, p: feet(b)});
    a.down('KeyW');
    b.down('KeyW');
    let closest = Infinity;
    for (let i = 0; i < 4 * 60; i++) {
        t += STEP;
        a.walker.update(STEP);
        b.walker.update(STEP);
        history.a.push({t: t, p: feet(a)});
        history.b.push({t: t, p: feet(b)});
        closest = Math.min(closest, apart(feet(a), feet(b)));
    }
    assert.ok(closest >= 0.45, `they came to ${closest.toFixed(3)} m apart: each stopped at where the other was drawn`);
    assert.ok(apart(feet(a), feet(b)) < 0.7, `they stopped ${apart(feet(a), feet(b)).toFixed(3)} m apart, far short`);
});

test('the lead follows someone walking and lets go of someone who stopped or jumped', () => {
    const lead = createPeerLead(0.15);
    let out = null;
    for (let i = 0; i <= 30; i++) {
        out = lead([[i * 0.02, 0, 0]], i / 60);
    }
    assert.ok(Math.abs(out[0][0] - (0.6 + 1.2 * 0.15)) < 0.02, `walking 1.2 m/s: predicted at ${out[0][0].toFixed(3)}`);
    for (let i = 31; i <= 60; i++) {
        out = lead([[0.6, 0, 0]], i / 60);
    }
    assert.ok(Math.abs(out[0][0] - 0.6) < 0.01, `stopped: still predicted at ${out[0][0].toFixed(3)}`);
    out = lead([[5, 0, 0]], 61 / 60);
    assert.deepEqual(out[0], [5, 0, 0], 'a jump is someone new, not a speed');
    out = lead([[5, 1.2, 0, 0.35]], 62 / 60);
    assert.equal(out[0][3], 0.35, 'the space of someone seated is kept');
});

test('"Bring everyone here" at the same moment: two browsers that see the room the same way take two fixed ring slots 0.7 m apart', async() => {
    const {bringSpot, bringSlot} = await import('../../runtime/builtin/amd/src/personview.js');
    const teacher = [2, 0, -1];
    // The room: a teacher (moderator) and two students. Each browser lists the others, not itself.
    const room = [{peerid: 'p-teacher', moderate: true}, {peerid: 'p-bob'}, {peerid: 'p-amy'}];
    const seenBy = (self) => room.filter((peer) => peer.peerid !== self);
    const slots = ['p-amy', 'p-bob'].map((self) => bringSlot(self, seenBy(self)));
    assert.deepEqual(slots, [0, 1], 'the two students are slots 0 and 1, teachers left out');
    // Both act on the bring at once: neither sees the other's new place, and both draw the same random number.
    const spots = slots.map((slot) => bringSpot(teacher, () => true, () => 0.3, [teacher], slot));
    const d = apart(spots[0], spots[1]);
    assert.ok(d >= 0.7, `the two students were brought ${d.toFixed(2)} m apart`);
    spots.forEach((spot) => assert.ok(Math.abs(apart(spot, teacher) - 1.6) < 1e-6, 'each on the first ring'));
    // A slot whose spot nobody can stand on moves along to the next standable one, the same in every browser.
    const blocked = (spot) => !(Math.abs(spot[0] - spots[0][0]) < 1e-6 && Math.abs(spot[2] - spots[0][2]) < 1e-6);
    assert.ok(apart(bringSpot(teacher, blocked, () => 0.3, [teacher], 0), spots[0]) >= 0.7, 'slot 0 moved off the blocked spot');
});
