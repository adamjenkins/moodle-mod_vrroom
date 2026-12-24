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
 * What stands in the panels of a room can be read in light and in dark mode: the buttons of a machine's panel and of the group's,
 * and the grey badges (2026-12-24: the buttons not chosen in the orrery's panel were nearly white on white).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {element} from './support/smallpage.mjs';
import {contrast, look} from './support/colours.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createExhibits} = await import('../../runtime/builtin/amd/src/exhibit.js');
const {createGroupPanel} = await import('../../runtime/builtin/amd/src/grouppanel.js');

const MODES = ['light', 'dark'];
const LEAST = 4.5;
const REGIONS = ['title', 'body', 'time', 'scrub', 'readouts', 'speed', 'simlist', 'sim', 'markers', 'clock', 'card',
    'xraylist', 'xray', 'speedvalue', 'speedticks', 'simnote', 'playlabel', 'partsbox', 'parts', 'layers', 'layerlist',
    'insidecount', 'insidebox', 'following', 'followbox', 'follow', 'explodebox', 'explode', 'cuton', 'cutat', 'cut',
    'cardtitle', 'cardtext'];

/** The open panel of a machine with a choice of two and an action. */
const machine = () => {
    const root = element('div');
    const panel = element('section');
    // (As in shell.mustache.)
    panel.className = 'vrroom-exhibit vrroom-glass';
    panel.setAttribute('data-region', 'vrroom-exhibit');
    REGIONS.forEach((name) => {
        const r = element('div');
        r.setAttribute('data-region', `vrroom-exhibit-${name}`);
        panel.append(r);
    });
    const play = element('button');
    play.setAttribute('data-action', 'vrroom-exhibit-play');
    panel.append(play);
    root.append(panel);
    window.require = (names, ready) => ready({ACCUMULATORS: [], hashSeed: () => 1, accumulate: () => [],
        create: () => ({draw() {}, dispose() {}, outputs: () => ({})})});
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50);
    camera.position.set(0, 0, 3);
    camera.updateMatrixWorld(true);
    const exhibits = createExhibits(THREE, {camera, canvas: element('canvas'), root, announce() {}, stopWalk() {}, record() {},
        position: () => [0, 0, 3], live: null, renderer: null});
    const [model, group] = [new THREE.Group(), new THREE.Group()];
    group.add(model);
    const exhibit = {title: 'Machine', size: [1, 1, 1], builtin: true, readouts: [], time: {loop: 0, speeds: [1], clips: []},
        sim: {module: 'test', available: true, box: {size: [1, 1, 1], centre: [0, 0, 0]}, outputs: [],
            actions: [{id: 'go', title: 'Next eclipse'}],
            params: [{id: 'span', title: 'Span', unit: '', min: 0, max: 1, step: 1, default: 0,
                choices: [{value: 0, title: 'Year'}, {value: 1, title: 'Month'}]}]}};
    exhibits.setRoom({items: new Map([['m', {kind: 'exhibit', item: {id: 'm', name: 'Machine'}, model, group, clips: [], exhibit}]]),
        pickTargets: () => [], root: new THREE.Group()});
    exhibits.update();
    exhibits.clickItem('m');
    const choices = panel.querySelectorAll('button[data-action="vrroom-exhibit-simchoice"]');
    return {panel, chosen: choices.find((b) => b.getAttribute('aria-pressed') === 'true'),
        other: choices.find((b) => b.getAttribute('aria-pressed') === 'false'),
        action: panel.querySelector('button[data-action="vrroom-exhibit-simaction"]'), dispose: () => exhibits.dispose()};
};

/**
 * The elements around a button, from the panel inwards.
 *
 * @param {Object} panel
 * @param {Object} button
 * @returns {Object[]}
 */
const down = (panel, button) => {
    const line = [];
    for (let el = button; el && el !== panel.parentNode; el = el.parentNode) {
        line.unshift(el);
    }
    return line;
};

test('bug: the choices not chosen and the actions in a machine\'s panel can be read in light mode as in dark', () => {
    const m = machine();
    const low = MODES.flatMap((mode) => ['other', 'chosen', 'action'].map((name) => {
        const {color, back} = look(mode, ...down(m.panel, m[name]));
        return {mode, name, color, back, contrast: Math.round(contrast(color, back) * 100) / 100};
    })).filter((one) => one.contrast < LEAST);
    m.dispose();
    assert.deepEqual(low, []);
});

test('the choice that is chosen is marked by more than its colour', () => {
    const m = machine();
    MODES.forEach((mode) => {
        const [chosen, other] = [m.chosen, m.other].map((b) => look(mode, ...down(m.panel, b)));
        assert.notEqual(chosen.back, other.back);
        assert.match(chosen.ring, /inset 0 0 0 2px/, 'a ring');
        assert.equal(other.ring, 'none');
    });
    m.dispose();
});

test('bug: "Leave" in the group\'s panel can be read in light mode as in dark', () => {
    const stage = element('div');
    const group = createGroupPanel(stage, {str: (key) => key, onLeave() {}});
    group.show({label: 'Group', colour: '#336699', members: [{peerid: 'a', name: 'Aiko', self: true}]});
    const panel = stage.children.find((el) => el.classList.contains('vrroom-group-panel'));
    const leave = panel.querySelector('button');
    const low = MODES.map((mode) => Object.assign({mode}, look(mode, panel, leave)))
        .filter((one) => contrast(one.color, one.back) < LEAST);
    group.dispose();
    assert.deepEqual(low, []);
});

test('bug: a grey badge has dark letters: Bootstrap\'s are white, on a light grey', () => {
    MODES.forEach((mode) => {
        const {color, back} = look(mode, 'badge bg-secondary text-dark');
        assert.ok(contrast(color, back) >= LEAST);
    });
    const root = new URL('../../', import.meta.url);
    const files = ['runtime/builtin/amd/src', 'runtime/builtin/templates', 'amd/src', 'templates', 'classes']
        .flatMap((dir) => readdirSync(new URL(dir, root), {recursive: true}).filter((f) => /\.(js|php|mustache)$/.test(f)
            && !/three|rapier/.test(f)).map((f) => `${dir}/${f}`));
    assert.ok(files.length > 200);
    const white = files.flatMap((file) => readFileSync(new URL(file, root), 'utf8').split('\n')
        .map((line, i) => [line, `${file}:${i + 1}`]).filter(([line]) => /\bbg-secondary\b(?!-)(?! text-dark)/.test(line))
        .map(([, at]) => at));
    assert.deepEqual(white, []);
});
