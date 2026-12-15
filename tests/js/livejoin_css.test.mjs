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
 * The live room panel's Join on a phone, clear of what the page pins over the screen's bottom corners.
 *
 * A touch phone out of fullscreen (2026-12-15, 390 × 844): the room row's Join (liveroomlist.mustache) lay at the
 * screen's bottom right, (309,743)-(352,774), under the page's accessibility button (322,720)-(366,764), so a tap
 * there opened that instead; scrolled into view at the foot it lay under Moodle's sticky footer.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');

/**
 * The bodies of the top-level blocks whose prelude matches, braces balanced.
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
const narrow = () => blocks(/@media \(max-width: 575\.98px\)/).join('\n');
const JOIN = '.vrroom-liveroom [data-action="vrroom-live-joinroom"]';
const rule = (body, selector) => {
    const m = body.match(new RegExp('(^|[}\\s])' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
    return m ? m[2] : null;
};
const rem = (decl, name) => {
    const m = (decl || '').match(new RegExp(name + ':\\s*([\\d.]+)rem'));
    return m ? Number(m[1]) : 0;
};

test('on a narrow screen the room row\'s Join keeps clear of the bottom-right corner button', () => {
    const decl = rule(narrow(), JOIN);
    assert.ok(decl, 'a narrow rule for the room row\'s Join');
    // The panel's 0.5 rem gutter and the row's own 1 rem padding: 3.5 rem more puts its right edge 5 rem from the
    // screen's, left of the accessibility button (which starts 1.5 rem in and is 2.75 rem wide).
    assert.ok(rem(decl, 'margin-right') >= 3.5, 'margin-right of 3.5 rem or more');
});

test('scrolled or tabbed to on a narrow screen, the Join stops above the sticky footer, however tall the page makes it', () => {
    const decl = rule(narrow(), JOIN) || '';
    // Boost sets --sticky-footer-total-height on body.hasstickyfooter for the footer it shows (the 4 rem footer, the
    // 2.5 rem supplementary one, or both: theme/boost/scss/moodle/core.scss), so the margin follows the page's own
    // footer, not a number copied from it, and is only a small gap on a page with none.
    const m = decl.match(/scroll-margin-bottom:\s*calc\(\s*var\(--sticky-footer-total-height,\s*0(px)?\)\s*\+\s*([\d.]+)rem\s*\)/);
    assert.ok(m, 'scroll-margin-bottom: calc(var(--sticky-footer-total-height, 0px) + a gap)');
    assert.ok(Number(m[2]) >= 0.5, 'a gap of half a rem or more above the footer');
});
