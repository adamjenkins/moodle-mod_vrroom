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
 * The seated bar (Stand up, See yourself, Point, Raise hand) on a narrow room: one row of compact buttons.
 *
 * The rods table on a phone (2026-12-15, 390 px): the bar, absolutely placed with left: 50% and centred by a translate,
 * could be at most half the stage wide (shrink-to-fit), so its four buttons stood in four full rows and, with the
 * keyboard chip, covered the bottom 40 % of the view (two rows at 768 px).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');

/**
 * The bodies of the top-level blocks whose prelude matches, braces balanced (so a media block's rules come whole).
 *
 * @param {RegExp} prelude
 * @returns {string[]}
 */
const blocks = (prelude) => {
    const found = [];
    const re = new RegExp(prelude.source + '\\s*\\{', 'g');
    let m;
    while ((m = re.exec(css)) !== null) {
        let depth = 1;
        let i = m.index + m[0].length;
        const start = i;
        while (depth && i < css.length) {
            depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
            i++;
        }
        found.push(css.slice(start, i - 1));
    }
    return found;
};
const rule = (body, selector) => {
    const m = body.match(new RegExp('(^|[}\\s])' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
    return m ? m[2] : null;
};
const narrow = () => blocks(/@media \(max-width: 575\.98px\)/).join('\n');

test('bug: the seated bar may be as wide as the room, not half of it (left: 50% shrinks it to fit)', () => {
    const base = rule(css, '.vrroom-standup');
    assert.ok(base, 'the .vrroom-standup rule');
    assert.match(base, /width:\s*max-content;/);
    assert.match(base, /max-width:\s*calc\(100% - [^)]+\);/);
});

test('bug: on a narrow room the seated bar is one row of compact buttons, each a 44 px touch target', () => {
    const bar = rule(narrow(), '.vrroom-standup');
    assert.ok(bar, 'a narrow .vrroom-standup rule');
    assert.match(bar, /flex-wrap:\s*nowrap;/);
    const button = rule(narrow(), '.vrroom-standup .btn');
    assert.ok(button, 'a narrow .vrroom-standup .btn rule');
    assert.match(button, /min-height:\s*44px;/);
    assert.match(button, /min-width:\s*44px;/);
    assert.match(button, /flex:\s*1 1 0;/);
});

test('bug: under a finger every button on the stage is a 44 px target: a talk\'s cross was 26 x 23', () => {
    const touch = blocks(/@media \(pointer: coarse\)/).join('\n');
    const body = (touch.match(/\.vrroom-stage button\.btn,[^{]*\.vrroom-npc-close,[^{]*\.btn-close \{([^}]*)\}/) || [])[1];
    assert.ok(body, 'one rule for the buttons, the cross of a talk and the other crosses');
    assert.match(body, /min-width:\s*44px;/);
    assert.match(body, /min-height:\s*44px;/);
});

test('on a narrow room the seated bar and the chip keep 4.5rem from each side, clear of the page\'s corner widgets', () => {
    // The rods table at 390 px (2026-12-15): the page pins its accessibility button (bottom right, up to 60 px in) and its
    // sidebar toggle (bottom left, up to 48 px in) over the room; a full-width row and the chip ran under them.
    assert.match(rule(narrow(), '.vrroom-standup'), /width:\s*calc\(100% - 9rem\);/);
    // The chip's own .vrroom-keycapture rule comes later in the file: the narrow one must outrank it (the first try of
    // 2026-12-15 did not, and the chip stayed 0.75rem from the edge, under the sidebar toggle).
    assert.doesNotMatch(narrow(), /\n\s*\.vrroom-keycapture\s*\{/, 'a narrow .vrroom-keycapture rule loses to the later one');
    const chip = rule(narrow(), '.vrroom-stage .vrroom-keycapture');
    assert.ok(chip, 'a narrow .vrroom-stage .vrroom-keycapture rule');
    assert.match(chip, /left:\s*4\.5rem;/);
    assert.match(chip, /max-width:\s*calc\(100% - 9rem\);/);
});

test('on a touch screen the seated bar\'s buttons are 44 px targets at any width', () => {
    const button = rule(blocks(/@media \(pointer: coarse\)/).join('\n'), '.vrroom-standup .btn');
    assert.ok(button, 'a (pointer: coarse) .vrroom-standup .btn rule');
    assert.match(button, /min-height:\s*44px;/);
    assert.match(button, /min-width:\s*44px;/);
});

test('bug: on a narrow room the keyboard chip keeps to one line', () => {
    // Its hint gives way to its button there (keycapture_css.test.mjs), and the button does not wrap.
    const text = rule(narrow(), '.vrroom-stage .vrroom-keycapture > span');
    assert.ok(text, 'a narrow .vrroom-keycapture > span rule');
    assert.match(text, /display:\s*none;/);
    assert.match(rule(narrow(), '.vrroom-stage .vrroom-keycapture > .btn'), /white-space:\s*nowrap;/);
});
