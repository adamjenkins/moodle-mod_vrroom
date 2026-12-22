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
 * bubble, item card, notices, role card) and of the panels one reads: Moodle's design tokens, or those of the accessibility plugin's colour scheme, never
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
    // (The rule for the glass names the panels it is not for.)
    const parts = rules.filter((rule) => PARTS.test(rule.selector.replace(/:not\([^)]*\)/g, '')));
    assert.ok(parts.length > 25, 'the rules are found: ' + parts.length);
    const fixed = parts.flatMap((rule) => rule.body.split(';').filter((line) => FIXED.test(bare(line)))
        .map((line) => rule.selector + ' { ' + line.trim() + ' }'));
    assert.deepEqual(fixed, []);
});

test('the scheme chosen in the accessibility plugin comes before Moodle\'s tokens, and those before Bootstrap\'s', () => {
    const page = rules.map((rule) => rule.body).find((body) => body.includes('--vrroom-page-bg:'));
    assert.ok(page);
    ['bg', 'strong', 'hover', 'field', 'text', 'muted', 'border', 'accent', 'good', 'low'].forEach((name) => {
        const value = page.match(new RegExp('--vrroom-page-' + name + ':\\s*([^;]+);'))[1].replace(/\s+/g, ' ');
        assert.match(value, /^var\(--a11y-[a-z0-9]+, var\(--mds-[a-z-]+, var\(--bs-[a-z-]+, #[0-9a-f]+\)\)\)$/, name);
    });
});

// What may keep a colour of its own: what is drawn on the picture itself, and marks that carry their letters with them.
const OWN = /^(:root|from|to|\d+%)$|vrroom-(stage$|viewport:|canvas|crosshair|stick|dialogshade|inside-vignette|lecternzoom|inventory-count|inventory-toggle|preview-)/;

test('bug: the panels one reads, and the list view\'s meters, have no colour of their own either (the owner, 2026-12-22: '
    + '"if there are colors that are specified in the accessibility plugin, they are properly ... respected")', () => {
    const fixed = rules.filter((rule) => !OWN.test(rule.selector)).flatMap((rule) => rule.body.split(';')
        .filter((line) => FIXED.test(bare(line)) && !/^\s*(-webkit-)?(box-shadow|text-shadow|filter|mask)/.test(line))
        .map((line) => rule.selector + ' { ' + line.trim() + ' }'));
    assert.deepEqual(fixed, []);
});

test('toolbar, pills and chips are dark glass until a scheme is chosen, then of its colours', () => {
    const root = rules.find((rule) => rule.selector === ':root').body;
    const glass = Array.from(root.matchAll(/--vrroom-glass-([a-z]+):\s*([^;]+);/g)).filter(([, name]) => !['blur', 'shadow'].includes(name));
    assert.ok(glass.length > 10);
    glass.forEach(([, name, value]) => assert.match(value, /^var\(--a11y-[a-z0-9]+, /, name));
    // A panel gives every one of them the page's.
    const panels = rules.find((rule) => rule.selector.startsWith('.vrroom-progress, .vrroom-settings')).body;
    glass.forEach(([, name]) => assert.match(panels, new RegExp('--vrroom-glass-' + name + ': var\\(--vrroom-page-'), name));
});
