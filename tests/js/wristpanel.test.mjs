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
 * Tests of the board on the wrist in a headset (vrroomruntime_builtin/xr createWristPanel()): every meter the room shows has a bar
 * drawn on it, not letters a font may lack.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/wristpanel.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

let drawn = [];
const context = () => {
    const now = {};
    return new Proxy(now, {get: (target, key) => (key === 'measureText' ? (text) => ({width: String(text).length * 18})
        : key === 'fillText' ? (text, x, y) => drawn.push({text: text, x: x, y: y})
            : key === 'fillRect' ? (x, y, w, h) => drawn.push({rect: [x, y, w, h], colour: target.fillStyle}) : target[key] || (() => undefined)),
    set: (target, key, value) => {
        target[key] = value;
        return true;
    }});
};
globalThis.document = {createElement: () => {
    const made = {width: 0, height: 0};
    const ctx = context();
    made.getContext = () => ctx;
    return made;
}};
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createWristPanel} = await import('../../runtime/builtin/amd/src/xr.js');
const bar = (name, share, more = {}) => ({name: name, share: share, value: '', low: false, waiting: false, ...more});

test('The task count and all three meters are on the board, one under another, with bars as long as their share', () => {
    const wrist = createWristPanel(THREE, {exitlabel: 'Exit'});
    drawn = [];
    wrist.setLines(['1 of 10 required tasks done', bar('XP', 0.5, {value: '100'}), bar('Communicator', 0.25), bar('Bond', 0)]);
    const texts = drawn.filter((one) => one.text);
    assert.deepEqual(texts.map((one) => one.text), ['1 of 10 required tasks done', 'XP', '100', 'Communicator', 'Bond']);
    assert.ok(texts.every((one, i) => !i || one.y >= texts[i - 1].y));
    assert.ok(!texts.some((one) => /[▮▯]/.test(one.text)));
    // The board itself, then for each meter its track and what is filled of it.
    const rects = drawn.filter((one) => one.rect).slice(1);
    const [xp, xpfill, comm, commfill, bond] = rects;
    assert.equal(rects.length, 5, 'nothing is filled of an empty one');
    assert.ok(Math.abs(xpfill.rect[2] / xp.rect[2] - 0.5) < 0.01 && Math.abs(commfill.rect[2] / comm.rect[2] - 0.25) < 0.01);
    assert.ok(bond.rect[2] === xp.rect[2] && bond.rect[0] === xp.rect[0], 'the bars stand under one another');
});

test('What has not changed is not drawn again; a low meter has another colour; more lines than fit leave the last ones out', () => {
    const wrist = createWristPanel(THREE, {});
    wrist.setLines([bar('XP', 0.5)]);
    const usual = drawn.filter((one) => one.rect).pop().colour;
    drawn = [];
    wrist.setLines([bar('XP', 0.5)]);
    assert.deepEqual(drawn, []);
    wrist.setLines([bar('XP', 0.5, {low: true})]);
    assert.notEqual(drawn.filter((one) => one.rect).pop().colour, usual);
    drawn = [];
    wrist.setLines(Array.from({length: 12}, (one, i) => 'Line ' + i));
    assert.ok(drawn.filter((one) => one.text).length >= 6 && drawn.every((one) => !one.text || one.y < 448));
});

test('The wrist opens the bag: a button of its own, away from Exit, that says how much is in it; none in a room without things', () => {
    const wrist = createWristPanel(THREE, {exitlabel: 'Exit', bag: true});
    new THREE.Group().add(wrist.object);
    drawn = [];
    wrist.setBag('Things you carry (2)');
    assert.deepEqual(drawn.filter((one) => one.text).map((one) => one.text), ['Things you carry (2)']);
    const [exit, bag] = [wrist.isExit, wrist.isBag].map((is) => wrist.getTargets().filter((mesh) => is(mesh)));
    assert.deepEqual([exit.length, bag.length], [1, 1]);
    const flat = (mesh) => [mesh.position.y - mesh.geometry.parameters.height / 2, mesh.position.y + mesh.geometry.parameters.height / 2];
    assert.ok(flat(bag[0])[1] < flat(exit[0])[0], 'one under the other');
    const plain = createWristPanel(THREE, {exitlabel: 'Exit'});
    new THREE.Group().add(plain.object);
    assert.equal(plain.getTargets().length, 1);
});
