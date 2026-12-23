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
 * The animals of a room in the editor's list: added in any room, of any kind, with a coat of that kind, a parrot's words and
 * further perches, and the room's own cat.
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editoranimals.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/page.mjs';
import {STRINGS} from './support/lang-en.mjs';
import {createModel} from 'mod_vrroom/editor_model-lazy';
import {ANIMALS, init, wordsFrom} from 'mod_vrroom/editor_characters-lazy';

globalThis.vrroomTestStrings = Object.assign({helpprefix2: 'Help with {$a}'}, STRINGS);
// Moodle's help icon, as its template is asked for: what it was given.
globalThis.vrroomTestCore = {renderForPromise: (name, data) => Promise.resolve({html: `${name}|${data.alt}|${data.text}`})};
globalThis.CSS = {escape: (text) => text};

/**
 * An element of the stand-in page that also takes texts and options.
 *
 * @param {string} tag
 * @returns {Object}
 */
const make = (tag) => {
    const one = element(tag);
    one.append = (...all) => all.forEach((child) => one.appendChild(typeof child === 'string'
        ? Object.assign(element('#text'), {textContent: child}) : child));
    one.add = (option) => one.appendChild(option);
    one.querySelector = () => null;
    return one;
};
document.documentElement = {dir: 'ltr'};
document.createElement = make;
document.createDocumentFragment = () => make('fragment');
globalThis.Option = function(text, value) {
    return Object.assign(make('option'), {textContent: text, value: value});
};

/**
 * Everything in an element, itself first.
 *
 * @param {Object} one
 * @returns {Object[]}
 */
const all = (one) => [one].concat(one.children.flatMap(all));

/**
 * The list of a room without people, seen from a place in it.
 *
 * @param {Object} [presets] The rooms' own things ({'p/r': {creatures: [...]}}).
 * @param {Object[]} [creatures] The animals the room has already.
 * @returns {Promise<Object>}
 */
const editor = async(presets = {}, creatures = undefined) => {
    const model = createModel({scenes: [{id: 's', environment: {type: 'pack', pack: 'p', room: 'r'}, characters: [],
        creatures: creatures}], graph: {}});
    const region = make('div');
    region.querySelector = (what) => all(region).find((one) => `[data-key="${one.dataset.key}"]` === what) || null;
    document.activeElement = null;
    // Two metres in front of the teacher, where the other things go: into a fountain, from the garden's start point.
    const front = [9, 0, 9];
    const here = [1.234, 0, -2];
    const list = init(region, model, {info: {brains: []}, presets: presets},
        {announce: () => undefined, view: {getPlacement: () => front, getStanding: () => here}});
    for (let i = 0; i < 5; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    list.refresh();
    const key = (name) => region.querySelector(`[data-key="animal|${name}"]`);
    return {here: here, key: key, region: region, stored: () => model.getDocument().scenes[0].creatures,
        choose: (name, value) => {
            key(name).value = value;
            key(name).fire('change');
        },
        options: (name) => key(name).children.map((o) => [o.value, o.textContent])};
};

test('an animal is added where the teacher stands, in a room that has none of its own', async() => {
    const e = await editor();
    e.key('add').click();
    assert.deepEqual(e.stored(), [{kind: 'dog', position: [1.23, 0, -2], coat: 'surprise'}]);
    assert.equal(document.activeElement, e.key('0|kind'), 'its kind has the focus');
    assert.deepEqual(e.options('0|kind').map(([, name]) => name), ['Cat', 'Dog', 'Parrot', 'Small bird', 'Hen']);
    assert.deepEqual(e.options('0|coat').map(([value]) => value), ['surprise'].concat(ANIMALS.dog));
    assert.ok(e.options('0|coat').every(([, name]) => name), 'every coat has a name');
    e.here[0] = 3;
    e.key('0|here').click();
    assert.deepEqual(e.stored()[0].position, [3, 0, -2]);
});

test('a parrot has words and further perches; a change of kind takes them away', async() => {
    const e = await editor();
    e.key('add').click();
    assert.equal(e.key('0|words'), null, 'a dog says nothing');
    e.choose('0|kind', 'parrot');
    e.choose('0|words', ' Hello! , Good morning,, a, b');
    e.here[2] = 4;
    e.key('0|perch').click();
    assert.deepEqual(e.stored(), [{kind: 'parrot', position: [1.23, 0, -2], coat: 'surprise', says: ['Hello!', 'Good morning', 'a'],
        perches: [[1.23, 0, 4]]}]);
    e.key('0|perchremove').click();
    assert.deepEqual(e.stored()[0].perches, []);
    e.choose('0|kind', 'hen');
    assert.deepEqual(e.stored(), [{kind: 'hen', position: [1.23, 0, -2], coat: 'surprise'}]);
});

test('the room\'s own cat stays, may go, and there are at most six animals', async() => {
    const e = await editor({'p/r': {creatures: [{name: 'tama', kind: 'cat', coat: 'ginger'}]}});
    assert.equal(e.options('0|kind')[0][0], 'room:tama');
    assert.equal(e.key('0|here'), null, 'its place is the room\'s');
    e.choose('0|coat', 'calico');
    for (let i = 0; i < 5; i++) {
        e.key('add').click();
    }
    assert.equal(e.stored().length, 6);
    assert.deepEqual(e.stored()[0], {template: 'tama', coat: 'calico'});
    assert.equal(e.key('add'), null, 'six are all: no button for one more');
    e.key('0|remove').click();
    assert.equal(e.stored().length, 5);
    assert.ok(e.stored().every((one) => one.kind === 'dog'));
    assert.equal(document.activeElement, e.key('add'));
});

test('only titles: what a teacher may want to know is behind Moodle\'s help icon', async() => {
    const e = await editor();
    const words = STRINGS.editorcats_help;
    assert.equal(all(e.region).filter((one) => one.textContent === words).length, 0, 'no paragraph');
    const icons = all(e.region).filter((one) => String(one.innerHTML || '').startsWith('core/help_icon|'));
    const animals = icons.filter((one) => one.innerHTML.includes('|Help with Animals|'));
    assert.equal(animals.length, 1);
    assert.ok(animals[0].innerHTML.endsWith(words), 'its words are in the help');
});

test('words are read with commas of any script, three at most, 40 letters each', () => {
    assert.deepEqual(wordsFrom('こんにちは、おはよう，Hi'), ['こんにちは', 'おはよう', 'Hi']);
    assert.deepEqual(wordsFrom('  '), []);
    assert.equal(wordsFrom('x'.repeat(60))[0].length, 40);
});

test('bug: the own cat of surroundings that were changed is listed as not in this room, not as a cat', async() => {
    const e = await editor({}, [{template: 'tama', coat: 'black'}]);
    const [first, second] = e.options('0|kind');
    assert.deepEqual(first, ['', 'Not in these surroundings']);
    assert.equal(second[0], 'cat');
    assert.equal(e.key('0|coat'), null, 'and no coat to choose');
    e.choose('0|kind', 'cat');
    assert.deepEqual(e.stored(), [{kind: 'cat', position: [1.23, 0, -2], coat: 'surprise'}], 'a cat chosen comes');
});
