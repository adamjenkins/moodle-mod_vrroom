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
 * Tests of a character's way with the room's own paths (vrroomruntime_builtin/characters, controls, nav): it is a post in
 * the walker's grid, and must not be in its own way. On the test site (cm 1651, 2026-12-22) the shopper never came to the
 * student who had waited: her way began with a step back round herself, and that was taken for a long way round.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterway.test.mjs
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
const element = () => ({style: {}, dataset: {}, className: '', textContent: '', setAttribute: noop, append: noop, appendChild: noop,
    classList: {add: noop, remove: noop, toggle: noop, contains: () => false}, prepend: noop, addEventListener: noop,
    removeEventListener: noop, setPointerCapture: noop, querySelector: () => null, querySelectorAll: () => [],
    replaceChildren: noop, focus: noop, offsetWidth: 100, offsetHeight: 50,
    getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const SHOPPER = {id: 'shopper', name: 'Shopper', place: {position: [0, 0, 0]}, dialogue: {start: 'a', lines: {a: {text: 'Hello.'}}},
    routine: {kind: 'patrol', points: [[0, 0, 0], [10, 0, 0]], pause: 2}};

/**
 * A street with the shopper, seen from the browser that drives it; ann, its visitor, stands beside her.
 *
 * @param {Object[]} [more] More characters.
 * @returns {Promise<Object>} {c, controls, run(seconds, each)}
 */
const street = async(more = []) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), new THREE.MeshBasicMaterial());
    wall.position.set(-8, 1.5, -6);
    wall.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const canvas = element();
    let c = null;
    const controls = attach(camera, canvas, {obstacles: () => [wall], walkmesh: () => null, isRoom: () => true, eyeHeight: 1.6,
        posts: () => (c ? c.posts() : []), bounds: {min: [-20, 0, -8], max: [20, 4, 8]}});
    const ann = [0, 0, -1.3];
    const bob = [3.4, 0, 0];
    controls.teleport(ann, 0);
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop};
    c = createCharacters(THREE, {camera: camera, canvas: canvas, stage: element(), position: () => ann, announce: noop, record: noop,
        isXr: () => false, onPosts: noop, shared: () => true, drives: () => true, where: (who) => (who === 'bob' ? bob : null),
        everyone: () => [{id: 'bob', feet: bob}], people: () => [ann, bob], publish: noop,
        findPath: (from, to) => controls.findPathBetween(from, to), loadModel: () => Promise.resolve({createAvatar: () => avatar})});
    c.setRoom(new THREE.Group(), {characters: [SHOPPER, ...more]});
    for (let i = 0; i < 400 && !controls.findPathBetween([5, 0, 3], [-5, 0, 3]); i++) {
        await pause(5);
    }
    let now = 1e6;
    return {c: c, controls: controls, run: async(seconds, each = noop) => {
        for (let i = 0; i < seconds * 10; i++) {
            now += 100;
            c.update(0.1, now);
            each();
            // The grid is made anew beside the frames, as in a page.
            await pause(2);
        }
    }};
};

[['alone in the street', []], ['with someone else on a round, whose moving makes the grid anew all the time', [{id: 'jogger',
    name: 'Jogger', place: {position: [-15, 0, 5]}, routine: {kind: 'patrol', points: [[-15, 0, 5], [15, 0, 5]], pause: 1}}]]]
    .forEach(([what, more]) => test(`the shopper comes to who waited, on the room's own paths: ${what}`, async() => {
        const {c, run} = await street(more);
        await run(0.5);
        c.activate();
        c.setTalker('shopper', 'me', true);
        c.setTalker('shopper', 'bob', true);
        await run(1);
        c.close();
        c.setTalker('shopper', 'me', false);
        let back = 0;
        await run(5, () => {
            c.setTalker('shopper', 'bob', true);
            back = Math.min(back, c.placeOf('shopper')[0]);
        });
        const at = c.placeOf('shopper');
        assert.equal(c.talkerOf('shopper'), 'bob');
        assert.ok(Math.abs(3.4 - at[0] - 1.3) < 0.05 && Math.abs(at[2]) < 0.05, `beside bob: ${at}`);
        assert.ok(back > -0.01, `straight, not a step back first: ${back}`);
    }));

test('a character is not in its own way, and another one still is', async() => {
    const {controls, run} = await street([{id: 'guard', name: 'Guard', place: {position: [2, 0, 0]}}]);
    await run(0.3);
    const way = controls.findPathBetween([0, 0, 0], [4, 0, 0]);
    assert.ok(way.points.length > 2, 'round the guard');
    assert.ok(way.points.every((p) => p[0] > -0.01), 'not round itself: ' + JSON.stringify(way.points));
    const clear = controls.findPathBetween([0, 0, 0], [0, 0, 5]);
    assert.deepEqual(clear.points.length, 2, 'straight away from its post');
    assert.ok(controls.findPathBetween([-1.5, 0, 0], [1.2, 0, 0]).points.length > 2, 'and the shopper is in others\' way after that');
});
