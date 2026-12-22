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
 * A skin of the person's own colour (local_vravatar's "Custom colour", the owner 2026-12-22: "if I want to have purple
 * skin, I should be able to have purple skin"): the appearance keeps "#rrggbb", and the skin is drawn in it.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarcustomskin.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

// A stand-in 2D context that keeps the fill and line colours it was given.
const inks = new Set();
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        if ((k === 'fillStyle' || k === 'strokeStyle') && typeof v === 'string') {
            inks.add(v);
        }
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {cleanAppearance: clean, createAvatar, skinHex, colourHex, COLOUR_KEYS, COLOURS, SKIN_TONES, SCHEMA, CHOICES,
    DEFAULT_APPEARANCE} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

/**
 * The clean appearance of a document with these keys.
 *
 * @param {Object} keys Keys of the document.
 * @returns {Object|null}
 */
const cleanAppearance = (keys) => clean(Object.assign({schema: SCHEMA}, keys));

test('a custom skin colour is kept, in lower case', () => {
    assert.equal(cleanAppearance({skin: '#7B4BB5'}).skin, '#7b4bb5');
});

test('a skin that is neither a tone, "match" nor "#rrggbb" is the default', () => {
    ['#7b4bb', '7b4bb5', 'purple', '#7b4bb5;x', ''].forEach((skin) => {
        assert.equal(cleanAppearance({skin}).skin, 'match', skin);
    });
});

test('the skin tones and "match" stay as they were', () => {
    assert.equal(cleanAppearance({skin: 'tan'}).skin, 'tan');
    assert.equal(cleanAppearance({skin: 'match'}).skin, 'match');
});

test('the colour of a skin: a tone, a custom colour, or none for the body colour', () => {
    assert.equal(skinHex('tan'), SKIN_TONES.tan);
    assert.equal(skinHex('#7b4bb5'), '#7b4bb5');
    assert.equal(skinHex('match'), '');
    assert.equal(skinHex(undefined), '');
});

test('every colour may be the person\'s own, and nothing else that is no name', () => {
    COLOUR_KEYS.forEach((key) => {
        assert.equal(cleanAppearance({[key]: '#12AB9F'})[key], '#12ab9f', key);
        ['#12ab9', 'url(x)', '#12ab9f ', 'javascript:1'].forEach((bad) =>
            assert.equal(cleanAppearance({[key]: bad})[key], DEFAULT_APPEARANCE[key], `${key}: ${bad}`));
        // The names stay as they were.
        CHOICES[key].forEach((name) => assert.equal(cleanAppearance({[key]: name})[key], name));
    });
    // The other keys take no colour.
    assert.equal(cleanAppearance({metal: '#12ab9f'}).metal, DEFAULT_APPEARANCE.metal);
    assert.equal(cleanAppearance({hair: '#12ab9f'}).hair, DEFAULT_APPEARANCE.hair);
    assert.equal(colourHex(COLOURS, 'teal'), COLOURS.teal);
    assert.equal(colourHex(COLOURS, 'toString'), '');
});

/**
 * The colours an avatar is built with: its materials, and the vertices of the parts coloured by vertex.
 *
 * @param {Object} look The look.
 * @returns {Object[]} THREE.Color
 */
const coloursOf = (look) => {
    const a = createAvatar(THREE, cleanAppearance({face: 'drawn', hands: 'natural', ...look}), {seed: 'own'});
    a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    const found = [];
    a.group.traverse((o) => {
        if (!o.isMesh) {
            return;
        }
        [o.material].flat().forEach((m) => m && m.color && found.push(m.color.clone()));
        const c = o.geometry.attributes.color;
        for (let i = 0; c && i < c.count; i++) {
            found.push(new THREE.Color(c.getX(i), c.getY(i), c.getZ(i)));
        }
    });
    a.dispose();
    return found;
};

test('a colour of one\'s own is worn: hair, beard, body, accent, hands, frame and fabric', () => {
    // A green none of the palettes has: a point is of it when green is much its strongest part.
    const own = '#10e020';
    const green = (list) => list.filter((c) => c.g > 0.12 && c.g > 6 * c.r && c.g > 6 * c.b).length;
    const base = {skin: 'light', hair: 'none', color: 'red', accent: 'red', haircolor: 'black'};
    const looks = {haircolor: {hair: 'long'}, beardcolor: {beard: 'full'}, color: {}, accent: {hat: 'cap'},
        handcolor: {}, eyewearcolor: {eyewear: 'classic'}, fabric: {neckwear: 'scarf'}};
    Object.entries(looks).forEach(([key, look]) => {
        assert.equal(green(coloursOf({...base, ...look})), 0, `${key}: none before`);
        assert.ok(green(coloursOf({...base, ...look, [key]: own})) > 0, `${key}: worn`);
    });
    // "Same as hair" follows a hair colour of one's own, and grey mixes into it.
    assert.ok(green(coloursOf({...base, beard: 'full', beardcolor: 'hair', haircolor: own})) > 0, 'a beard of the hair');
    // (Greying hair is still greener than it is red, and less purely green.)
    const greenish = (list) => list.filter((c) => c.g > 0.12 && c.g > 1.15 * c.r && c.g > 1.15 * c.b).length;
    const plain = coloursOf({...base, hair: 'long', haircolor: own});
    const salt = coloursOf({...base, hair: 'long', haircolor: own, hairgrey: 'salt'});
    assert.ok(greenish(salt) > 100 && green(salt) < green(plain), `greying: ${greenish(salt)} points greenish, `
        + `${green(salt)} pure of ${green(plain)}`);
});

test('a colour of one\'s own is drawn on the face: eyes, eyebrows and lips', () => {
    const drawn = (look) => {
        inks.clear();
        coloursOf({eyes: 'soft', brows: 'thick', mouth: 'full', haircolor: 'black', ...look});
        return new Set(inks);
    };
    const base = drawn({});
    ['eyecolor', 'browcolor', 'lips'].forEach((key) => {
        const one = drawn({[key]: '#10e020'});
        const two = drawn({[key]: '#e01040'});
        const fresh = [...one].filter((ink) => !base.has(ink));
        assert.ok(fresh.length > 0, `${key}: new inks`);
        assert.ok(fresh.some((ink) => !two.has(ink)), `${key}: of the colour chosen`);
    });
});
