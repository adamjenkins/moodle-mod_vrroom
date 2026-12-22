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
 * Tests of the yes or no question on a headset's panel (vrroomruntime_builtin/xrpanel ask()).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrpanel_ask.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createXrPanels} from '../../runtime/builtin/amd/src/xrpanel.js';

const TEXTS = {title: 'Leave Sky?', lines: ['You can\'t come back.'], yes: 'Go on', no: 'Stay here'};

/** A 2D context that measures and draws nothing. */
const context = new Proxy({}, {get: (target, key) => (key === 'measureText' ? (text) => ({width: text.length * 10})
    : target[key] || (() => undefined)), set: () => true});
globalThis.document = {createElement: () => ({getContext: () => context, width: 0, height: 0}), documentElement: {dir: 'ltr', getAttribute: () => 'ltr'}};
globalThis.window = globalThis.window || {getComputedStyle: () => ({direction: 'ltr'})};

const panels = () => createXrPanels(THREE, {parent: new THREE.Group(), camera: new THREE.PerspectiveCamera(),
    session: {on: () => () => undefined}});
const button = (panel, action) => panel.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === action);

test('Selecting "Go on" is a yes and closes the panel', async() => {
    const panel = await panels();
    const answer = panel.ask(TEXTS);
    assert.ok(panel.isOpen());
    assert.ok(panel.select(button(panel, 'yes')));
    assert.equal(await answer, true);
    assert.equal(panel.isOpen(), false);
});

test('"Stay here" is a no; a panel closed or replaced is no answer', async() => {
    const panel = await panels();
    let answer = panel.ask(TEXTS);
    panel.select(button(panel, 'close'));
    assert.equal(await answer, false);
    answer = panel.ask(TEXTS);
    panel.close();
    assert.equal(await answer, null);
    answer = panel.ask(TEXTS);
    panel.openInteractable({name: 'Vase', content: {html: ''}});
    assert.equal(await answer, null);
});

test('What the room says while it asks is shown after the answer', async() => {
    const panel = await panels();
    const answer = panel.ask(TEXTS);
    panel.showMessage('The train is late');
    assert.ok(button(panel, 'yes'), 'the question is still there');
    panel.select(button(panel, 'close'));
    assert.equal(await answer, false);
    assert.equal(panel.isMessage(), true);
});
