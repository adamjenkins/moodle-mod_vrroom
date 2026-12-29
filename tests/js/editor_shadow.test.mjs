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
 * The shadow play in the room editor (mod_vrroom/editor_shadow-lazy): what a new one is, what can be changed, and what goes with a
 * thing that is deleted.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_shadow.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {graphReferences, idsOfScene} from '../../amd/src/editor_layout-lazy.js';
import {applyShadow, settleShadow, shadowFields, SHADOW_STRINGS, shadowTargets} from '../../amd/src/editor_shadow-lazy.js';

const lang = readFileSync(new URL('../../lang/en/vrroom.php', import.meta.url), 'utf8');
const STR = Object.fromEntries(SHADOW_STRINGS.map((key) => {
    const found = lang.match(new RegExp(`\\$string\\['${key}'\\] = '(.*)';`));
    assert.ok(found, 'no string ' + key);
    return [key, found[1]];
}));
const attic = () => ({id: 'attic', spawn: [{id: 'start', position: [1, 0, 2], yaw: 90}], interactables: [
    {id: 'dog', kind: 'grabbable', name: 'The dog'}, {id: 'cat', kind: 'model', name: 'The cat'},
    {id: 'sign', kind: 'text', name: 'Sign'}]});
const made = () => {
    const scene = attic();
    const change = (path, raw = '') => applyShadow(scene, path, raw, STR, (prefix) => `${prefix}-12345678-1234`);
    assert.equal(change('add'), true);
    return {scene, change};
};

test('A new one: one stands in the light, the sheet before one', () => {
    const {scene, change} = made();
    // Looking along minus x.
    assert.deepEqual(scene.shadow, {id: 's-12345678', lamp: [2, 1.5, 2], sheet: {position: [-3, 1.5, 2], rotation: [0, 90, 0],
        size: [4, 3]}, hands: {two: 'Hold up both hands'}});
    assert.equal(change('add'), false);
    assert.ok(idsOfScene(scene).has('s-12345678'));
    assert.equal(change('remove'), true);
    assert.equal(scene.shadow, undefined);
});

test('Lamp and sheet: by numbers and by a click, never so that there would be no shadow', () => {
    const {scene, change} = made();
    assert.equal(change('lamp.1', '2'), true);
    assert.equal(change('lamp.0', '-3'), false, 'in the sheet');
    assert.equal(change('lamp', [1.5, 0.01, 2]), true);
    assert.deepEqual(scene.shadow.lamp, [1.5, 2, 2], 'a click on the floor leaves the height');
    change('sheet', [-3, 1.8, 2]);
    assert.deepEqual(scene.shadow.sheet.position, [-3, 1.8, 2]);
    assert.deepEqual([change('width', '0'), change('width', '6'), change('near', '9'), change('near', '2')],
        [false, true, false, true]);
    assert.deepEqual([scene.shadow.sheet.size, scene.shadow.near], [[6, 3], 2]);
    change('near', '1.2');
    assert.equal(scene.shadow.near, undefined);
});

test('Things: each once, with one name at least; with nothing left it is gone', () => {
    const {scene, change} = made();
    change('thingadd');
    change('thingadd');
    assert.equal(change('thingadd'), false, 'a sign is no thing to hold up');
    assert.deepEqual(scene.shadow.things.map((thing) => thing.object), ['dog', 'cat']);
    assert.deepEqual([change('thing.0.object', 'cat'), change('thing.0.near', ''), change('thing.0.far', 'Far'),
        change('thing.0.near', '')], [false, false, true, true]);
    assert.deepEqual(scene.shadow.things[0], {object: 'dog', far: 'Far'});
    assert.equal(change('hands.two', ''), true);
    assert.equal(scene.shadow.hands, undefined);
    change('thingremove.0');
    scene.interactables = scene.interactables.filter((item) => item.id !== 'cat');
    settleShadow({scenes: [scene]});
    assert.equal(scene.shadow, undefined);
});

test('Tasks and rules are offered it, and need the thing', () => {
    const {scene, change} = made();
    change('thingadd');
    assert.deepEqual(shadowTargets(scene, {off: '{$a}: out', handsoff: 'Hands: out'}).map((one) => `${one.value} ${one.label}`),
        ['s-12345678-dog-near Hold it near the lamp', 's-12345678-dog-off The dog: out',
            's-12345678-hands-two Hold up both hands', 's-12345678-hands-off Hands: out']);
    const uses = (id, target) => graphReferences({scenes: [scene], graph: {objectives: [{type: 'interact', target: target}]}},
        new Set([id])).length;
    assert.deepEqual([uses('dog', 's-12345678-dog-near'), uses('dog', 's-12345678-hands-two'), uses('cat', 's-12345678-dog-near'),
        uses('s-12345678', 's-12345678-hands-two')], [1, 0, 0, 1]);
});

test('Every field has its words, and an id of its own', () => {
    const make = {option: (value, label, selected) => ({value, label, selected}), field: (id, label, path, type, extra) => {
        assert.equal(typeof label, 'string', path);
        assert.ok(!label.includes('undefined'), label);
        return {id, label, path, type, ...extra};
    }};
    const {scene, change} = made();
    change('thingadd');
    const fields = shadowFields(scene, STR, make);
    assert.equal(new Set(fields.map((field) => field.id)).size, fields.length);
    fields.flatMap((field) => field.buttons || []).forEach((button) => assert.ok(button.label && button.title
        && button.name.startsWith('shadow.')));
    assert.deepEqual(shadowFields(attic(), STR, make).map((field) => field.path), ['shadow.title']);
});
