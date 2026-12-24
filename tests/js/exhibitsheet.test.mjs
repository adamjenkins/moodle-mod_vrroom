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
 * Tests of an exhibit's panel as a sheet at the foot of an upright phone (vrroomruntime_builtin/exhibitsheet).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitsheet.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
let upright = true;
window.matchMedia = () => ({matches: upright});

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSheet, middleOf, sharesHeight} = await import('../../runtime/builtin/amd/src/exhibitsheet.js');

const rect = (top, height) => ({top, height, bottom: top + height});

/**
 * A phone of 400 x 800 with the panel over its lower 40 %.
 *
 * @param {boolean} [still] Reduced motion.
 * @returns {Object} {camera, sheet, folds, folded, at(point) → where one sees it, from -1 to 1}
 */
const phone = (still = true) => {
    const camera = new THREE.PerspectiveCamera(70, 0.5, 0.1, 50);
    camera.position.set(0, 1.6, 3);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld(true);
    const classes = new Set();
    const folds = [];
    const panel = {classList: {contains: (name) => classes.has(name)}, getBoundingClientRect: () => rect(480, 320)};
    const canvas = {clientWidth: 400, clientHeight: 800, getBoundingClientRect: () => rect(0, 800)};
    const ring = {style: {transform: ''}};
    const sheet = createSheet({camera, canvas, panel, ring, isStill: () => still, fold: (on) => {
        folds.push(on);
        classes.add('vrroom-exhibit-collapsed');
    }});
    return {camera, sheet, ring, folds, classes, at: (...point) => new THREE.Vector3(...point).project(camera)};
};

test('what one looks at stands in the middle of the part the sheet leaves free, and the view stays as it was chosen', () => {
    upright = true;
    const {camera, sheet, at} = phone();
    const [place, way] = [camera.position.clone(), camera.quaternion.clone()];
    assert.ok(Math.abs(at(0, 1, 0).y) < 1e-6);
    sheet.update({open: {}, far: 0.5, isWorn: false}, 1000);
    // 40 % of the height is covered: the middle of the rest is 0.4 above the middle, of 1.
    assert.ok(Math.abs(at(0, 1, 0).y - 0.4) < 1e-6, String(at(0, 1, 0).y));
    assert.ok(Math.abs(at(0, 1, 0).x) < 1e-6);
    assert.deepEqual([camera.position.equals(place), camera.quaternion.equals(way)], [true, true]);
    // And one points at what one sees there.
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0.4), camera);
    assert.ok(ray.ray.distanceToPoint(new THREE.Vector3(0, 1, 0)) < 1e-6);
});

test('the ring stands on what one looks at, above the sheet, and what it is on is what one takes', () => {
    upright = true;
    const {camera, sheet, ring, at} = phone();
    assert.deepEqual(middleOf(camera), {x: 0, y: 0});
    sheet.update({open: {}, far: 0.5, isWorn: false}, 1000);
    assert.equal(ring.style.transform, 'translateY(-160px)');
    const middle = middleOf(camera);
    assert.ok(Math.abs(middle.y - at(0, 1, 0).y) < 1e-6 && middle.x === 0, String(middle.y));
    sheet.update({open: null, far: 0.5, isWorn: false}, 2000);
    assert.equal(ring.style.transform, '');
    assert.deepEqual(middleOf(camera), {x: 0, y: 0});
});

test('Enter takes what the ring is on, everywhere', async() => {
    const {readFileSync, readdirSync} = await import('node:fs');
    const dir = new URL('../../runtime/builtin/amd/src/', import.meta.url);
    const fixed = readdirSync(dir).filter((name) => name.endsWith('.js') && !name.startsWith('three')
        && /[(]\{x: 0, y: 0\}|Vector2[(]0, 0[)]/.test(readFileSync(new URL(name, dir), 'utf8')));
    assert.deepEqual(fixed, []);
});

test('closed, folded, worn, or not on an upright phone, the picture is where it always was', () => {
    [['closed', {open: null}], ['worn', {isWorn: true}], ['folded', {}], ['wide', {}]].forEach(([how, more]) => {
        upright = true;
        const {sheet, at, classes} = phone();
        const open = {};
        sheet.update({open, far: 0.5, isWorn: false}, 1000);
        assert.ok(at(0, 1, 0).y > 0.3);
        if (how === 'folded') {
            classes.add('vrroom-exhibit-collapsed');
        }
        upright = how !== 'wide';
        sheet.update({open, far: 0.5, isWorn: false, ...more}, 2000);
        assert.ok(Math.abs(at(0, 1, 0).y) < 1e-6, how);
    });
});

test('the picture glides there, or is there at once with reduced motion', () => {
    upright = true;
    const {sheet, at} = phone(false);
    const state = {open: {}, far: 0.5, isWorn: false};
    const seen = [1000, 1060, 1130, 1400].map((now) => {
        sheet.update(state, now);
        return at(0, 1, 0).y;
    });
    assert.ok(seen[0] < 0.01 && seen[1] > 0.05 && seen[2] > seen[1] && seen[2] < 0.399, String(seen));
    assert.ok(Math.abs(seen[3] - 0.4) < 1e-6, String(seen));
});

test('whoever walks away has it folded, once, from wherever they worked at it', () => {
    upright = true;
    [0.5, 1.7, 3].forEach((stood) => {
        const {sheet, folds, classes} = phone();
        const open = {};
        const go = (far) => sheet.update({open, far, isWorn: false}, 1000);
        // On the way there, and a step to and fro.
        [5, 4, stood, stood + 0.6, stood].forEach(go);
        assert.deepEqual(folds, [], `at ${stood}`);
        go(stood + 2);
        go(stood + 2.5);
        assert.deepEqual(folds, [true], `from ${stood}`);
        // Opened out again from there, it stays.
        classes.clear();
        go(stood + 2.5);
        assert.deepEqual(folds, [true]);
    });
    // Up the stairs is away as well.
    const stairs = phone();
    const open = {};
    [1, Infinity, Infinity].forEach((far) => stairs.sheet.update({open, far, isWorn: false}, 1));
    assert.deepEqual(stairs.folds, [true]);
    upright = false;
    const wide = phone();
    [0.5, 4].forEach((far) => wide.sheet.update({open, far, isWorn: false}, 1));
    assert.deepEqual(wide.folds, [], 'only on a phone');
});

test('it gives way to no more than half the view', () => {
    assert.equal(sharesHeight(rect(0, 800), rect(100, 700)), 0.5);
    assert.equal(sharesHeight(rect(0, 800), rect(600, 200)), 0.25);
    assert.equal(sharesHeight(rect(0, 800), rect(0, 0)), 0);
});
