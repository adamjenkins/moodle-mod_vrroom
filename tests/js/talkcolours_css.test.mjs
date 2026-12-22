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
 * The colours of everything that belongs to a talk with a person in the room (speech bubble and its point, caption, poke
 * bubble, item card, notices, role card): Moodle's design tokens, or those of the accessibility plugin's colour scheme, never
 * colours of their own, so that they follow dark mode and a scheme (the owner, 2026-12-22: "the speech bubbles don't seem to
 * use the MDS ... They're not actually going into dark mode").
 *
 * Run from the repository root: node --test tests/js/talkcolours_css.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const PARTS = /\.vrroom-(npc-|poke-bubble|glitch|notice(?![s\w])|rolecard)/;

// Every rule (those inside @media and @supports too): its selector and its declarations.
const rules = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g)).map((m) => ({selector: m[1].trim().replace(/\s+/g, ' '),
    body: m[2]}));

/**
 * A value without what var() falls back to.
 *
 * @param {string} value
 * @returns {string}
 */
const bare = (value) => {
    let out = value;
    for (let before = ''; before !== out;) {
        before = out;
        out = out.replace(/var\([^()]*\)/g, '').replace(/rgba?\([^()]*\)(?=[^;]*\))/g, '');
    }
    return out;
};
const FIXED = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\b(white|black)\b(?!-)|invert\(/i;

test('bug: no part of a talk has a colour of its own, which stayed white in dark mode and in a colour scheme', () => {
    const parts = rules.filter((rule) => PARTS.test(rule.selector));
    assert.ok(parts.length > 25, 'the rules are found: ' + parts.length);
    const fixed = parts.flatMap((rule) => rule.body.split(';').filter((line) => FIXED.test(bare(line)))
        .map((line) => rule.selector + ' { ' + line.trim() + ' }'));
    // The amber of who listens and of who waits, with the dark letters on it, is the room's own in every mode.
    assert.deepEqual(fixed.filter((line) => !/--vrroom-(gold|ongold): #/.test(line)), []);
});

test('the scheme chosen in the accessibility plugin comes before Moodle\'s tokens, and those before Bootstrap\'s', () => {
    const talk = rules.map((rule) => rule.body).find((body) => body.includes('--vrroom-talk-bg:'));
    assert.ok(talk);
    ['bg', 'text', 'border', 'accent'].forEach((name) => {
        const value = talk.match(new RegExp('--vrroom-talk-' + name + ':\\s*([^;]+);'))[1].replace(/\s+/g, ' ');
        assert.match(value, /^var\(--a11y-[a-z0-9]+, var\(--mds-[a-z-]+, var\(--bs-[a-z-]+, #[0-9a-f]+\)\)\)$/, name);
    });
});
