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
 * Tests of the pixel ratio a phone draws a room at (vrroomruntime_builtin/render createRenderPipeline()).
 *
 * The bug (REVIEW-rods-readiness-2026-12-15 C.9): on "auto" a phone drew every room at pixel ratio 1, so a 1 cm rod at
 * 0.6 m was about 5 px across. A room with calm things (rods, counters) is drawn at the phone's own ratio, up to 2;
 * other rooms keep 1 on a phone, and "low" or slow frames keep 1 everywhere.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/render_ratio.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/**
 * A browser of the given kind: a phone (coarse pointer, 390×844 screen) or a desktop, and its device pixel ratio.
 *
 * @param {boolean} phone Whether it is a phone.
 * @param {number} ratio window.devicePixelRatio.
 */
const browser = (phone, ratio) => {
    globalThis.window = {
        devicePixelRatio: ratio,
        matchMedia: (query) => ({matches: phone && query === '(pointer: coarse)'}),
        screen: phone ? {width: 390, height: 844} : {width: 1920, height: 1080},
    };
    globalThis.document = {cookie: ''};
};

browser(true, 3);
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createRenderPipeline} = await import('../../runtime/builtin/amd/src/render.js');

/**
 * A renderer stand-in that records its pixel ratio (the environment maps it cannot make are logged, not thrown).
 *
 * @returns {Object}
 */
const fakeRenderer = () => ({
    ratios: [],
    xr: {isPresenting: false},
    setPixelRatio(value) {
        this.ratios.push(value);
    },
});

/**
 * A room handle and scene document: the rods table (calm rods) or a room with nothing calm.
 *
 * @param {boolean} rods Whether the room has calm rods.
 * @returns {Array} [handle, doc]
 */
const room = (rods) => {
    const items = rods
        ? [{id: 'rods', kind: 'object', shape: 'box', physics: {calm: true, set: {count: 10}}}]
        : [{id: 'ball', kind: 'object', shape: 'sphere', physics: {}}, {id: 'sign', kind: 'object'}];
    return [{root: new THREE.Group(), ready: Promise.resolve(), environment: null}, {id: 's1', environment: {}, interactables: items}];
};

/**
 * The pixel ratio the pipeline last set after entering a room.
 *
 * @param {boolean} rods Whether the room has calm rods.
 * @returns {number}
 */
const ratioIn = (rods) => {
    const renderer = fakeRenderer();
    const pipeline = createRenderPipeline(THREE, renderer, new THREE.Scene(), {});
    pipeline.setRoom(...room(rods));
    return renderer.ratios[renderer.ratios.length - 1];
};

test('a phone draws a room with calm rods at its own pixel ratio, up to 2', () => {
    browser(true, 3);
    assert.equal(ratioIn(true), 2, 'a 3× phone in the rods room');
    browser(true, 1.5);
    assert.equal(ratioIn(true), 1.5, 'a 1.5× phone in the rods room');
});

test('a scene-wide calm room counts as calm things too', () => {
    browser(true, 3);
    const renderer = fakeRenderer();
    const pipeline = createRenderPipeline(THREE, renderer, new THREE.Scene(), {});
    const [handle, doc] = room(false);
    pipeline.setRoom(handle, {...doc, physics: {calm: true}});
    assert.equal(renderer.ratios[renderer.ratios.length - 1], 2);
});

test('a phone keeps pixel ratio 1 in a room without calm things', () => {
    browser(true, 3);
    assert.equal(ratioIn(false), 1);
});

test('a desktop is unchanged: its own ratio up to 2 in either room', () => {
    browser(false, 2);
    assert.equal(ratioIn(true), 2);
    assert.equal(ratioIn(false), 2);
});

test('low quality keeps pixel ratio 1 on a phone, even with rods', () => {
    browser(true, 3);
    const renderer = fakeRenderer();
    const pipeline = createRenderPipeline(THREE, renderer, new THREE.Scene(), {});
    pipeline.setRoom(...room(true));
    pipeline.setQuality('low');
    assert.equal(renderer.ratios[renderer.ratios.length - 1], 1);
    pipeline.setQuality('auto');
    assert.equal(renderer.ratios[renderer.ratios.length - 1], 2, 'back to auto in the rods room');
});
