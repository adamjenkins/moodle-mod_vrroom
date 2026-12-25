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
 * The natural lips of a drawn face can be told from the skin on every skin, by day and by the distance people stand apart.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/lipsseen.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const {drawMouth} = await import('../../runtime/builtin/amd/src/live/avatarface-lazy.js');
const {SKIN_TONES} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

const channels = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** CIE lightness, 0 to 100. */
const lightnessOf = (hex) => {
    const y = channels(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
};

/** The first colour the mouth is filled with: its lips. */
const lipsOf = (skin, look = {}, open = 0) => {
    const fills = [];
    const ctx = new Proxy({}, {get: (t, k) => (k === 'fill' ? () => fills.push(t.fillStyle) : t[k] ?? (() => undefined)),
        set: (t, k, v) => {
            t[k] = v;
            return true;
        }});
    drawMouth(ctx, {px: () => [0, 0], mouthY: 0, feature: {mouth: 1}, width: 512, drawn: true, skin: skin,
        look: {mouth: 'smile', ...look}}, open);
    return fills[0];
};
const apart = (skin, look, open) => Math.abs(lightnessOf(lipsOf(skin, look, open)) - lightnessOf(skin));

/** Every colour in steps of 51: whatever somebody may choose as a skin of their own. */
const ALL = [0, 51, 102, 153, 204, 255].flatMap((r) => [0, 51, 102, 153, 204, 255].flatMap((g) => [0, 51, 102, 153, 204, 255]
    .map((b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''))));

test('on brown and dark skins the lips differ clearly in lightness from the skin, closed and speaking', () => {
    ['brown', 'dark', 'deep'].forEach((name) => ['smile', 'neutral', 'full', 'pout', 'teeth'].forEach((mouth) => [0, 1]
        .forEach((open) => {
            const far = apart(SKIN_TONES[name], {mouth}, open);
            assert.ok(far >= (name === 'brown' ? 13.5 : 16), `${name}, ${mouth}, open ${open}: ${far.toFixed(1)}`);
        })));
});

test('no skin of one\'s own hides the lips either', () => {
    ALL.forEach((skin) => {
        const light = lightnessOf(skin);
        const least = [[38, 16], [48, 13.5], [101, 8.5]].find(([below]) => light < below)[1];
        assert.ok(apart(skin) >= least, `${skin}: ${apart(skin).toFixed(1)}`);
    });
});

test('fair skins keep the lips they had', () => {
    assert.deepEqual(['porcelain', 'fair'].map((name) => lipsOf(SKIN_TONES[name])), ['#e1b9b3', '#dbaa9a']);
});

test('natural: never paler than a rose on a dark skin, never black on a brown one', () => {
    Object.values(SKIN_TONES).forEach((skin) => {
        const [r, g, b] = channels(lipsOf(skin));
        assert.ok(r > g && r > b, `${skin}: warm`);
        assert.ok(apart(skin) <= 21, `${skin}: ${apart(skin).toFixed(1)}, not painted`);
        assert.ok(lightnessOf(lipsOf(skin)) >= 38, `${skin}: not black`);
    });
});

test('brown lips are lighter than the skin, as on dark ones; tan ones deeper and red, not brown black', () => {
    ['brown', 'dark', 'deep'].forEach((name) => assert.ok(lightnessOf(lipsOf(SKIN_TONES[name])) > lightnessOf(SKIN_TONES[name]),
        name));
    const [red, , blue] = channels(lipsOf(SKIN_TONES.brown));
    assert.ok(red - blue >= 85, 'a warm red on brown, not a pale pink');
    assert.ok(apart(SKIN_TONES.brown) <= 15.5, 'and not brighter than the face bears');
    const [r, g] = channels(lipsOf(SKIN_TONES.tan));
    const [skinr, sking] = channels(SKIN_TONES.tan);
    assert.ok(lightnessOf(lipsOf(SKIN_TONES.tan)) < lightnessOf(SKIN_TONES.tan));
    assert.ok(r / g > skinr / sking, 'redder than the skin');
});

test('a colour somebody chose stays exactly as chosen', () => {
    assert.equal(lipsOf(SKIN_TONES.brown, {lips: '#8a5637'}), '#8a5637');
    assert.equal(lipsOf(SKIN_TONES.deep, {lips: 'plum'}), '#6b2a4c');
});
