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
 * Tests of the live text screens (textscreens.js, DESIGN-airport-round §7), with the real three.js and a stand-in
 * canvas: an entry chosen by condition, drawn again only when what it shows changes, the sheet's geometry, a canvas
 * readable in a headset, and a room without text screens getting nothing at all.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/textscreens.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {screensOf, chooseFields, screenLines, canvasSize, drawScreen, createTextScreens}
    from '../../runtime/builtin/amd/src/textscreens.js';

const THREE = T.default || T;

/**
 * A stand-in 2D context that notes what is written, and where.
 *
 * @returns {Object}
 */
const fakeContext = () => {
    const ctx = {texts: [], fills: 0, font: '', fillStyle: '', textAlign: '', textBaseline: ''};
    ctx.fillRect = () => {
        ctx.fills++;
    };
    ctx.measureText = (text) => ({width: String(text).length * 10});
    ctx.fillText = (text, x, y) => ctx.texts.push({text: text, x: x, y: y, font: ctx.font, color: ctx.fillStyle});
    return ctx;
};

/**
 * A stand-in canvas.
 *
 * @param {number} width Width.
 * @param {number} height Height.
 * @returns {Object}
 */
const fakeCanvas = (width, height) => {
    const ctx = fakeContext();
    return {width: width, height: height, ctx: ctx, getContext: () => ctx};
};

const ROOM = {
    id: 'airport',
    environment: {screens: [
        {name: 'gate7', position: [1, 2, 3], yaw: 90, size: [1.2, 0.3], bg: '#101820',
            today: {layout: 'cell', text: 'GATE 7', color: '#ffffff', font: 'bold', align: 'center', textheight: 0.6}},
        {name: 'departures', position: [0, 2.5, -4], yaw: 0, size: [2, 1], bg: '#000000',
            today: {layout: 'sheet', title: 'DEPARTURES', lines: ['VR 214 LONDON 12:30']}},
    ]},
    screens: {
        gate7: [{when: {time: 'boarding', is: 'after'}, text: 'BOARDING {time:boarding}', color: '#40ff40'},
            {text: 'GATE 7 {time:boarding}'}],
    },
};

test('a room without text screens adds nothing at all; a scene\'s screens without the room\'s are ignored', () => {
    assert.deepEqual(screensOf({id: 'old', environment: {}}), []);
    assert.deepEqual(screensOf({id: 'old', environment: {}, screens: {gate7: [{text: 'x'}]}}), []);
    assert.deepEqual(screensOf(null), []);
    const parent = new THREE.Group();
    const screens = createTextScreens(THREE, {parent: parent, makeCanvas: fakeCanvas});
    screens.setRoom({id: 'old', environment: {slots: []}});
    assert.equal(parent.children.length, 0);
    assert.equal(screens.update({}, (t) => t), false);
    assert.deepEqual(screens.list(), []);
    assert.equal(screens.redraws(), 0);
});

test('the entry shown is the first whose condition holds, today\'s fields under it', () => {
    const [gate] = screensOf(ROOM);
    const before = chooseFields(gate, {times: {boarding: 480}, now: 100});
    assert.equal(before.index, 1);
    assert.equal(before.fields.text, 'GATE 7 {time:boarding}');
    assert.equal(before.fields.color, '#ffffff');
    const after = chooseFields(gate, {times: {boarding: 480}, now: 480});
    assert.equal(after.index, 0);
    assert.equal(after.fields.color, '#40ff40');
    assert.deepEqual(screenLines(after.fields, (t) => t.replace('{time:boarding}', '12:08')), ['BOARDING 12:08']);
    // A screen the scene does not name shows today.
    const [, board] = screensOf(ROOM);
    assert.equal(chooseFields(board, {}).index, -1);
    assert.deepEqual(screenLines(chooseFields(board, {}).fields), ['DEPARTURES', 'VR 214 LONDON 12:30']);
});

test('screens are drawn again only when the entry chosen or its text changes', () => {
    const parent = new THREE.Group();
    const canvases = [];
    const screens = createTextScreens(THREE, {parent: parent, makeCanvas: (w, h) => {
        const c = fakeCanvas(w, h);
        canvases.push(c);
        return c;
    }});
    screens.setRoom(ROOM);
    assert.equal(parent.children.length, 1);
    const meshes = parent.children[0].children;
    assert.equal(meshes.length, 2);
    // The plane at its place, turned by its yaw, its texture in sRGB.
    assert.deepEqual(meshes[0].position.toArray(), [1, 2, 3]);
    assert.ok(Math.abs(meshes[0].rotation.y - Math.PI / 2) < 1e-9);
    assert.equal(meshes[0].material.map.colorSpace, THREE.SRGBColorSpace);
    assert.equal(meshes[0].geometry.parameters.width, 1.2);
    assert.equal(meshes[0].geometry.parameters.height, 0.3);
    let time = '12:08';
    const fill = (t) => t.replace('{time:boarding}', time);
    const facts = {times: {boarding: 480}, now: 0};
    assert.equal(screens.update(facts, fill), true);
    assert.equal(screens.redraws(), 2);
    // Nothing changed: nothing drawn.
    assert.equal(screens.update(facts, fill), false);
    assert.equal(screens.update({times: {boarding: 480}, now: 100}, fill), false);
    assert.equal(screens.redraws(), 2);
    // The time came: the gate's entry changes, only the gate is drawn again.
    assert.equal(screens.update({times: {boarding: 480}, now: 480}, fill), true);
    assert.equal(screens.redraws(), 3);
    assert.deepEqual(screens.list(), [{name: 'gate7', lines: ['BOARDING 12:08']},
        {name: 'departures', lines: ['DEPARTURES', 'VR 214 LONDON 12:30']}]);
    // The written time changes (another start): drawn again.
    time = '12:09';
    screens.update({times: {boarding: 480}, now: 480}, fill);
    assert.equal(screens.redraws(), 4);
    assert.equal(canvases[0].ctx.texts.at(-1).text, 'BOARDING 12:09');
    // A new room takes them down.
    screens.setRoom({id: 'old', environment: {}});
    assert.equal(parent.children.length, 0);
});

test('canvas size: about 512 px a metre of height, the screen\'s shape, at most 2048 a side', () => {
    assert.deepEqual(canvasSize(1.2, 0.3), {width: 616, height: 154});
    assert.deepEqual(canvasSize(2, 1), {width: 1024, height: 512});
    assert.deepEqual(canvasSize(4, 1), {width: 2048, height: 512});
    assert.deepEqual(canvasSize(4, 4), {width: 2048, height: 2048});
    assert.deepEqual(canvasSize(4, 0.5), {width: 2048, height: 256});
});

test('a sheet: title at 0.3 lh, lines from 1.6 lh one per lh, from 7% of the width', () => {
    const ctx = fakeContext();
    const fields = {layout: 'sheet', title: 'DEPARTURES', lines: ['A', 'B']};
    drawScreen(ctx, 1000, 440, '#000000', fields, ['DEPARTURES', 'A', 'B']);
    // n = 4, lh = 440 / 4.4 = 100; text drawn at the middle of each box.
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
    near(ctx.texts[0].x, 70);
    near(ctx.texts[0].y, 30 + 50);
    near(ctx.texts[1].y, 160 + 33);
    near(ctx.texts[2].y, 260 + 33);
    assert.match(ctx.texts[0].font, /^bold 100px/);
    assert.match(ctx.texts[1].font, /66px/);
});

test('screens hang in the room\'s own frame (the parent setRoom() is given), named as the server allows', () => {
    const scene = new THREE.Group();
    const root = new THREE.Group();
    root.position.set(10, 0, -5);
    scene.add(root);
    const screens = createTextScreens(THREE, {parent: scene, makeCanvas: fakeCanvas});
    screens.setRoom({id: 'r', environment: {screens: [{name: 'gate-7b', position: [1, 2, 3], yaw: 0, size: [1, 0.5],
        bg: '#000000', today: {layout: 'cell', text: 'GATE 7'}}]}}, root);
    assert.equal(scene.children.length, 1, 'only the room\'s root on the scene');
    assert.equal(root.children.length, 1);
    root.updateMatrixWorld(true);
    const at = root.children[0].children[0].getWorldPosition(new THREE.Vector3());
    assert.deepEqual(at.toArray(), [11, 2, -2]);
    screens.update({}, (t) => t);
    assert.deepEqual(screens.list(), [{name: 'gate-7b', lines: ['GATE 7']}]);
    screens.dispose();
    assert.equal(root.children.length, 0);
});
