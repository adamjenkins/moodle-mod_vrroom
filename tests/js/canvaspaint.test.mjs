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
 * Painting on a canvas (vrroomruntime_builtin/canvaspaint-lazy): the work of drawing a stroke has an end whatever it is, and a
 * stroke is measured as the server measures it (painting/strokes.php).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/canvaspaint.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const paint = await import('../../runtime/builtin/amd/src/canvaspaint-lazy.js');

let calls = 0;
const ends = 2e7;
const ctx = new Proxy({}, {
    get: (self, name) => (name in self ? self[name] : () => {
        calls++;
        if (calls > ends) {
            throw new Error(`more than ${ends} calls`);
        }
        return {addColorStop: () => undefined, setTransform: () => undefined};
    }),
    set: (self, name, value) => {
        self[name] = value;
        return true;
    },
});
globalThis.DOMMatrix = class {
    scale() {
        return this;
    }
};
globalThis.document = {createElement: () => {
    const canvas = {width: 1, height: 1, getContext: () => {
        ctx.canvas = canvas;
        return ctx;
    }};
    return canvas;
}};

// From one side of the canvas to the other and back, so often.
const across = (points) => Array.from({length: points}, (none, i) => [i ? (i % 2 ? 20000 : -20000) : -5000, 0, 80, 45]).flat();

test('A thin stroke right across the canvas again and again is drawn at once', () => {
    ['dry', 'chalk', 'charcoal', 'pencil', 'wash', 'spray', 'knife'].forEach((brush) => {
        const painting = paint.createPainting({width: 10000, height: 7500, ground: '#ffffff', surface: 'canvas'}, 640);
        calls = 0;
        painting.draw([{b: brush, c: '#000000', s: 2, t: brush === 'knife' ? 10 : 80, w: 5, p: across(6)}]);
        assert.ok(calls < 3e6, `${brush}: ${calls} calls`);
    });
});

test('The work of a stroke is measured as on the server', () => {
    const php = readFileSync(new URL('../../classes/local/painting/strokes.php', import.meta.url), 'utf8');
    const of = (name) => Number(php.match(new RegExp(`const ${name} = ([0-9]+);`))[1]);
    assert.equal(paint.MAX_WAY, of('MAX_WAY'));
    assert.equal(paint.THIN, of('THIN'));
    // Ten canvases long, with a brush of a fiftieth, and with one that counts as a hundredth.
    const long = Array.from({length: 11}, (none, i) => [i ? (i % 2 ? 10000 : -10000) : 0, 0, 80, 45]).flat();
    assert.equal(paint.wayOf({s: 200, p: long}, 10000), 500);
    assert.equal(paint.wayOf({s: 2, p: long}, 10000), 1000);
    assert.equal(paint.workOf({s: 200, p: long}, 10000), 300);
    assert.equal(paint.workOf({s: 9000, p: long}, 10000), 11);
});
