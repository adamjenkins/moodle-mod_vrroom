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
 * The carry bar and pouring (runtime/builtin carry.js and shell.mustache, 0.2.6): the bar's Pour button is shown only
 * for a container and pours it, a headset pours by tilting a held container past POUR_TILT (once per tilt), a headset
 * grab reaches only as far as the view does, the bar's listener goes with dispose(), and every button of the bar has a
 * name. Also the editor's advice on a set and the things a plate may open (mod_vrroom/editor_inspector-lazy).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/carrybar.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createCarry, POUR_TILT, REACH} = await import('../../runtime/builtin/amd/src/carry.js');

/**
 * A stand-in for a class list.
 *
 * @param {string[]} names
 * @returns {Object}
 */
const classes = (names = []) => {
    const set = new Set(names);
    return {
        contains: (n) => set.has(n),
        toggle: (n, on) => (on ? set.add(n) : set.delete(n)),
    };
};

/**
 * A stand-in for the bar: its buttons by data-carry, and its click listeners.
 *
 * @returns {Object}
 */
const fakeBar = () => {
    const listeners = new Set();
    const buttons = {};
    ['turnleft', 'put', 'drop', 'pour'].forEach((what) => {
        buttons[what] = {dataset: {carry: what}, classList: classes(what === 'pour' ? ['d-none'] : [])};
        buttons[what].closest = () => buttons[what];
    });
    return {
        buttons: buttons,
        listeners: listeners,
        classList: classes(['d-none']),
        addEventListener: (type, f) => listeners.add(f),
        removeEventListener: (type, f) => listeners.delete(f),
        querySelector: (selector) => buttons[(/data-carry="([a-z]+)"/.exec(selector) || [])[1]] || null,
        click: (what) => listeners.forEach((f) => f({target: buttons[what]})),
    };
};

/**
 * Carrying with stand-ins: a bucket (a container with one fill) and a ball, at the given places.
 *
 * @param {Object} [at] {bucket: [x, y, z], ball: [x, y, z]}
 * @returns {Object} {carry, pours, taken, bodies, camera}
 */
const setup = (at = {}) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.6, 5);
    camera.updateMatrixWorld(true);
    const bodies = {};
    [['bucket', {capacity: 1}, 1], ['ball', undefined, 0]].forEach(([key, container, fills]) => {
        const object = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3));
        object.position.set(...(at[key] || [0, 1, 1]));
        object.updateMatrixWorld(true);
        bodies[key] = {key: key, object: object, holder: '', carry: true, container: container, fills: fills};
    });
    const pours = [];
    const taken = [];
    const physics = {active: () => true, get: (k) => bodies[k] || null, keyOf: (o) => Object.keys(bodies)
        .find((k) => bodies[k].object === o) || null, hold: () => null, carryables: () => []};
    const sync = {
        take: (k) => {
            taken.push(k);
            bodies[k].holder = 'me';
            return true;
        },
        release: (k) => {
            bodies[k].holder = '';
        },
        pour: (k) => {
            pours.push(k);
            return 'tub';
        },
    };
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null});
    return {carry, pours, taken, bodies, camera};
};

test('the bar shows Pour only for a container, and Pour pours it', () => {
    const {carry, pours} = setup();
    const bar = fakeBar();
    carry.bindBar(bar);
    assert.equal(bar.classList.contains('d-none'), true, 'hidden while nothing is held');
    assert.equal(carry.take('ball'), true);
    assert.equal(bar.classList.contains('d-none'), false, 'shown while something is held');
    assert.equal(bar.buttons.pour.classList.contains('d-none'), true, 'no Pour for a ball');
    assert.equal(carry.take('bucket'), true);
    assert.equal(bar.buttons.pour.classList.contains('d-none'), false, 'Pour for a bucket');
    bar.click('pour');
    assert.deepEqual(pours, ['bucket'], 'Pour pours what is held');
    bar.click('drop');
    assert.equal(carry.holding(), null);
    assert.equal(bar.buttons.pour.classList.contains('d-none'), true, 'Pour hidden again');
});

test('tilting: upright no pour, past POUR_TILT one pour, held tilted no more, upright and tilted again a second', () => {
    const {carry, pours, bodies} = setup();
    const hand = new THREE.Object3D();
    hand.position.set(0, 1.2, 0.5);
    hand.updateMatrixWorld(true);
    assert.equal(carry.grab(bodies.bucket.object, hand), true);
    assert.equal(carry.holding(), 'bucket');
    const tilt = (deg) => {
        hand.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), deg * Math.PI / 180);
        hand.updateMatrixWorld(true);
        carry.update();
    };
    tilt(0);
    tilt(POUR_TILT - 10);
    assert.deepEqual(pours, [], 'not yet');
    tilt(POUR_TILT + 20);
    assert.deepEqual(pours, ['bucket'], 'poured');
    tilt(POUR_TILT + 40);
    assert.deepEqual(pours, ['bucket'], 'once per tilt');
    tilt(10);
    tilt(POUR_TILT + 20);
    assert.deepEqual(pours, ['bucket', 'bucket'], 'again after coming upright');
    // An empty one tilted says nothing and pours nothing.
    bodies.bucket.fills = 0;
    tilt(0);
    tilt(170);
    assert.equal(pours.length, 2);
});

test('a ball tilted in the hand does not pour; a bucket picked up upside down does not pour at once', () => {
    const {carry, pours, bodies} = setup();
    const hand = new THREE.Object3D();
    hand.position.set(0, 1.2, 0.5);
    hand.updateMatrixWorld(true);
    carry.grab(bodies.ball.object, hand);
    hand.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    hand.updateMatrixWorld(true);
    carry.update();
    assert.deepEqual(pours, []);
    carry.letGo(hand);
    bodies.bucket.object.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
    bodies.bucket.object.updateMatrixWorld(true);
    carry.grab(bodies.bucket.object, hand);
    carry.update();
    assert.deepEqual(pours, [], 'held as it lay, upside down: no pour until it has been upright');
});

test('a headset grab reaches only as far as the view does', () => {
    const far = setup({bucket: [0, 1, REACH + 5]});
    const hand = new THREE.Object3D();
    assert.equal(far.carry.grab(far.bodies.bucket.object, hand), true, 'the squeeze is used (not a grabbable item)');
    assert.deepEqual(far.taken, [], 'but nothing is taken out of reach');
    assert.equal(far.carry.holding(), null);
    const near = setup({bucket: [0, 1, REACH - 1]});
    assert.equal(near.carry.grab(near.bodies.bucket.object, hand), true);
    assert.deepEqual(near.taken, ['bucket']);
});

test('the bar has one listener however often it is bound, and none after dispose()', () => {
    const {carry} = setup();
    const bar = fakeBar();
    carry.bindBar(bar);
    carry.bindBar(bar);
    assert.equal(bar.listeners.size, 1);
    const other = fakeBar();
    carry.bindBar(other);
    assert.equal(bar.listeners.size, 0, 'the old bar is let go');
    assert.equal(other.listeners.size, 1);
    carry.take('bucket');
    carry.dispose();
    assert.equal(other.listeners.size, 0);
    assert.equal(carry.holding(), null);
    assert.equal(other.classList.contains('d-none'), true, 'hidden');
});

test('every button of the carry bar is named (title and hidden-on-phones text), its icon hidden, Pour among them', () => {
    const shell = readFileSync(new URL('../../runtime/builtin/templates/shell.mustache', import.meta.url), 'utf8');
    const barhtml = /<div class="vrroom-carrybar[^>]*>([\s\S]*?)\n\s*<\/div>/.exec(shell)[1];
    const buttons = barhtml.match(/<button[\s\S]*?<\/button>/g);
    const actions = buttons.map((b) => /data-carry="([a-z]+)"/.exec(b)[1]);
    assert.deepEqual(actions.sort(), ['down', 'drop', 'further', 'nearer', 'pour', 'push', 'put', 'rollleft', 'rollright',
        'tiltaway', 'tiltback', 'turnleft', 'turnright', 'up']);
    buttons.forEach((b) => {
        const what = /data-carry="([a-z]+)"/.exec(b)[1];
        const key = `carrybar${what}`;
        assert.ok(b.includes(`title="{{#str}}${key}, vrroomruntime_builtin{{/str}}"`), `${what}: a title`);
        assert.ok(b.includes(`<span class="vrroom-carrybtn-name">{{#str}}${key}, vrroomruntime_builtin{{/str}}</span>`),
            `${what}: its name as text`);
        assert.ok(/<svg[^>]*aria-hidden="true"/.test(b), `${what}: the icon is hidden from screen readers`);
    });
    assert.ok(/data-carry="pour"/.test(barhtml) && /vrroom-carrybtn d-none" data-carry="pour"/.test(barhtml),
        'Pour starts hidden');
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    assert.ok(/\.vrroom-carrybar \.vrroom-carrybtn-name \{\s*position: absolute;[\s\S]*?clip: rect\(0, 0, 0, 0\);/.test(css),
        'on a phone the names are visually hidden, not removed');
});

test('the editor advises against a large set and a zero gap, and a plate opens only things that are not physical', async() => {
    const {setAdvice, plateTargets, LARGESET} = await import('../../amd/src/editor_inspector-lazy.js');
    assert.deepEqual(setAdvice(10, 0.1), {count: '', gap: ''});
    assert.deepEqual(setAdvice(LARGESET + 1, 0.1), {count: 'editorphysicscountlarge', gap: ''});
    assert.deepEqual(setAdvice(5, 0), {count: '', gap: 'editorphysicsgapzero'});
    assert.deepEqual(setAdvice(1, 0), {count: '', gap: ''}, 'one copy has no gap');
    const plate = {id: 'tub', physics: {body: 'fixed', plate: {weight: 5, opens: ['gone']}}};
    const scene = {
        interactables: [plate, {id: 'ball', name: 'Ball', physics: {}}, {id: 'rods', name: 'Rods', physics: {set: {count: 9}}},
            {id: 'sign', name: 'Sign $& $1'}],
        props: [{id: 'door', name: 'Door'}, {id: 'crate', physics: {body: 'dynamic'}}],
    };
    assert.deepEqual(plateTargets(scene, plate), [{id: 'sign', name: 'Sign $& $1'}, {id: 'door', name: 'Door'},
        {id: 'gone', name: 'gone'}]);
});
